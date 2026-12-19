const express = require("express");
require("dotenv").config();
const cors = require("cors");
const http = require("http");
const WebSocket = require("ws");

// common side
const userReviewRoutes = require("./routes/Comman/userReviewRoutes");
const authRoutes = require("./routes/Comman/auth");
const { handleExpiredOrders } = require("./controllers/Chef/customerOrderController");

// user{Chef} side
const chefHProfileRoute = require("./routes/Chef/chefHProfileRoute");
const dishRoutes = require("./routes/Chef/dishRoutes");
const chefSideOrderRoutes = require("./routes/Chef/chefSideOrderRoutes");
const customerOrderRoutes = require("./routes/Chef/customerOrderRoutes");
const chefTrainingRoutes = require("./routes/Chef/chefTrainingRoutes");
const settingsRoutes = require("./routes/Chef/settingsRoutes");
const chefProfileRoutes = require("./routes/Chef/chefProfileRoutes");

// user{Customer} side
const customerProfileRoutes = require("./routes/Customer/customerProfileRoutes");
const customerDashboard = require("./routes/Customer/customerDashboard");
const chefDetailsRoutes = require("./routes/Customer/chefDetailsRoutes");
const customerSettingsRoutes = require("./routes/Customer/customerSettingsRoutes");
const orderedChefRoutes = require("./routes/Customer/orderedChefRoute"); // this is the one which is used for customer to order chef.
const reviewRoutes = require('./routes/Customer/reviewRoutes');
const paymentRoutes = require('./routes/Customer/paymentRoutes'); // this is the one which is used for customer to order chef.
const recommendationRoutes = require('./routes/Customer/recommendationRoutes');

// admin side
const adminRoute = require("./routes/Admin/adminRoute");


const chatRoute = require("./routes/chatRoute"); // to be worked on
const Complaint = require("./models/Admin/Complaint");

const connectDB = require("./config/db");
require("./models/Chef/OrderSchema");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const connections = new Map();
const orderSubscribers = new Map();
app.use(express.json());
app.use("/admin", adminRoute);
app.use(cors());
app.post("/contact/queries", require("./controllers/Admin/queryController").createQuery);

// Comman routes
app.use("/comman/userreviews", userReviewRoutes);
app.use("/comman/auth", authRoutes);// it's in admin route folder as it is required there as well.
app.use("/api/chat", chatRoute); 

const { protect, authorizeRole, verifySession, sockets } = require('./middleware/validate');
app.use('/chef', protect, authorizeRole('Chef'));
app.use('/customer', protect, authorizeRole('Customer'));
app.post('/chef/payment/verify_chef_payment', require('./controllers/Customer/paymentController').verifyChefPayment);

// Chef routes
app.use("/chef/chefprofile", chefProfileRoutes);
app.use("/chef/chefhprofile", chefHProfileRoute);
app.use("/chef/dishes", dishRoutes);  // not in any use for now
app.use("/chef/chefsideorder", chefSideOrderRoutes);
app.use("/chef/customerorder", customerOrderRoutes);
app.use("/chef/training", chefTrainingRoutes);
app.use("/chef/settings", settingsRoutes);

// Customer routes
app.use("/customer/customerprofile", customerProfileRoutes);
app.use("/customer/dashboard", customerDashboard);
app.use("/customer/chefdetails", chefDetailsRoutes);
app.use("/customer/cheforder", orderedChefRoutes);
app.use('/customer/payment', paymentRoutes);
app.use("/customer/settings", customerSettingsRoutes);
app.use('/customer/reviews', reviewRoutes);
app.use('/customer/recommendations', recommendationRoutes);



const PORT = process.env.PORT || 8080;
app.get("/health", (req, res) => {
  const ready = require("mongoose").connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ready });
});

connectDB().then(() => {
  server.listen(PORT, process.env.CHEF_BIND_HOST, () => {
    console.log(`Server running on port ${PORT}`);
  });
  const timer = setInterval(() => handleExpiredOrders(app), 60000);
  server.once("close", () => clearInterval(timer));
});

// WebSocket connection
// Updated WebSocket code for app.js
// Add this at the top with your other imports

// Initialize WebSocket server and maps for connections and order subscribers
// Make these available globally and via app.locals

app.locals.connections = connections;
app.locals.orderSubscribers = orderSubscribers;
global.connections = connections;
global.orderSubscribers = orderSubscribers;

// WebSocket connection handler
wss.on('connection', (ws) => {
  let userId = null;
  
  const timeout = setTimeout(() => ws.close(1008), 10000);
  let expiry;
  let authenticating = false;
  ws.on('message', async (message) => {
    try {
      const data = JSON.parse(message);
      if (data.type === 'AUTHENTICATION' || data.type === 'AUTH') {
        if (userId || authenticating) return ws.close(1008);
        authenticating = true;
        const session = await verifySession(data.token);
        if (!session || ws.readyState !== WebSocket.OPEN) return ws.close(1008);
        clearTimeout(timeout);
        expiry = setTimeout(() => ws.close(1008), session.expires - Date.now());
        userId = session.user.id;
        ws.userId = userId;
        ws.sessionHash = session.sessionHash;
        sockets.add(ws);
        connections.set(userId, ws);
        if (session.user.role === 'Chef') sendPendingOrders(userId, ws);
        return;
      }
      if (!userId) return;

      // Chat typing notification - only send to the intended recipient
      if (data.type === 'CHAT_TYPING') {
        const recipientId = data.recipientId;
        const recipientWs = connections.get(recipientId);
        
        if (recipientWs && recipientWs.readyState === WebSocket.OPEN) {
          recipientWs.send(JSON.stringify({
            type: 'TYPING',
            chatId: data.chatId,
            userId: userId
          }));
        }
      }
      
      // Message read status handling
      if (data.type === 'MARK_READ') {
        handleMarkMessagesRead(userId, data.chatId);
      }
      
      // Global chat join handling
      if (data.type === 'JOIN_GLOBAL_CHAT') {
        console.log(`User ${userId} joined global chat`);
      }
      
    } catch (error) {
      console.error('Error processing WebSocket message:', error);
    }
  });
  
  ws.on('close', () => {
    clearTimeout(timeout);
    clearTimeout(expiry);
    sockets.delete(ws);
    if (userId) {
      if (connections.get(userId) === ws) connections.delete(userId);
      // Clean up any subscriptions
      for (const [orderId, subscribers] of orderSubscribers.entries()) {
        if (subscribers.has(ws)) {
          subscribers.delete(ws);
          if (subscribers.size === 0) {
            orderSubscribers.delete(orderId);
          }
        }
      }
      console.log(`User ${userId} disconnected`);
    }
  });
});

function broadcastPrivateMessage(senderId, recipientId, messageData) {
  const connections = global.connections;
  
  // Only send to the specific sender and recipient
  const senderWs = connections.get(senderId);
  const recipientWs = connections.get(recipientId);
  
  const message = {
    type: 'NEW_PRIVATE_MESSAGE',
    message: {
      ...messageData,
      sender: senderId,
      recipient: recipientId
    }
  };
  
  if (senderWs && senderWs.readyState === WebSocket.OPEN) {
    senderWs.send(JSON.stringify(message));
  }
  
  if (recipientWs && recipientWs.readyState === WebSocket.OPEN) {
    recipientWs.send(JSON.stringify(message));
  }
}

// Helper function to mark messages as read
async function handleMarkMessagesRead(userId, chatId) {
  try {
    const Chat = require('./models/Comman/chatSchema');
    await Chat.updateMany(
      { 
        _id: chatId, users: userId,
        'messages.sender': { $ne: userId },
        'messages.read': false
      },
      { $set: { 'messages.$[elem].read': true } },
      { 
        arrayFilters: [{ 'elem.sender': { $ne: userId }, 'elem.read': false }],
        multi: true
      }
    );
  } catch (error) {
    console.error('Error marking messages as read:', error);
  }
}

app.locals.connections = connections;
global.connections = app.locals.connections;

async function sendPendingOrders(userId, ws) {
  try {
    const Order = require('./models/Chef/OrderSchema');
    
    // Find pending orders for this chef
    const pendingOrders = await Order.find({
      chef: userId,
      status: 'Pending',
      timerExpiry: { $gt: new Date() }
    }).populate('customer', 'name email')
      .populate('dishes.dish', 'name price')
      .sort({ createdAt: -1 });
    
    // Send each pending order
    pendingOrders.forEach(order => {
      ws.send(JSON.stringify({
        type: 'NEW_ORDER',
        order
      }));
    });
  } catch (error) {
    console.error('Error sending pending orders via WebSocket:', error);
  }
}

module.exports = server;
