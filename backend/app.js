const express = require("express");
require("dotenv").config();
require("./services/capacity").mode();
require("./services/visitRoute").config();
require("./services/visitClock").validate();
const { origin } = require('./config/security')(process.env);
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


const chatRoute = require("./routes/chatRoute");
const Complaint = require("./models/Admin/Complaint");

const connectDB = require("./config/db");
require("./models/Chef/OrderSchema");

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({
  server, maxPayload: 64 * 1024,
  verifyClient: ({ req }, done) => done(!req.headers.origin || req.headers.origin === origin, 403),
});
const connections = new Map();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  if (req.headers.origin && req.headers.origin !== origin) return res.sendStatus(403);
  next();
});
app.use(express.json());
app.use("/admin", adminRoute);
app.use(cors({ origin }));
app.post("/contact/queries", require("./controllers/Admin/queryController").createQuery);

// Comman routes
app.use("/comman/userreviews", userReviewRoutes);
app.use("/comman/auth", authRoutes);// it's in admin route folder as it is required there as well.
app.use("/api/chat", chatRoute); 

const { protect, authorizeRole, verifySession, sockets } = require('./middleware/validate');
app.use('/api/v2', require('./routes/marketplace')(process.env, protect, authorizeRole));
app.use('/chef', protect, authorizeRole('Chef'));
app.use('/customer', protect, authorizeRole('Customer'));
const locations = require('./routes/locations')(process.env);
app.use('/chef/locations', locations);
app.use('/customer/locations', locations);
app.use(['/customer/recovery', '/chef/recovery'], require('./routes/recovery'));
app.use(['/customer/changes', '/chef/changes'], require('./routes/changes'));
app.use(['/customer/dispatch', '/chef/dispatch'], require('./routes/dispatch'));
app.use('/chef/collaborations', require('./routes/collaborations'));
app.use(['/customer/team-visits', '/chef/team-visits'], require('./routes/teamVisits'));
app.use('/customer/discovery', require('./routes/discovery')(process.env));
if (require('./services/travel').policy(process.env)) {
  app.locals.travelPreview = true;
  app.use('/api/v2/serviceability', protect, authorizeRole('Customer'), require('./routes/travel')(process.env));
} else if (process.env.TRAVEL_PREVIEW === 'true') {
  console.warn('Travel preview disabled. Check catalog, locations and zone settings.');
}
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

app.locals.connections = connections;

// WebSocket connection handler
wss.on('connection', (ws) => {
  ws.on('error', () => ws.terminate());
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
        let group = connections.get(userId);
        if (!group) {
          const tabs = new Set();
          group = { tabs, readyState: WebSocket.OPEN, send(payload) {
            for (const tab of tabs) if (tab.readyState === WebSocket.OPEN) tab.send(payload);
          }};
          connections.set(userId, group);
        }
        group.tabs.add(ws);
        ws.send(JSON.stringify({ type: 'READY' }));
        return;
      }
      if (!userId) return;

      if (data.type === 'CHAT_TYPING') {
        const { chatId, recipientId } = data;
        if (![chatId, recipientId].every(value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value))
            || recipientId === userId) return;
        const Chat = require('./models/Comman/chatSchema');
        if (await Chat.exists({ _id: chatId, chatType: 'private', users: { $all: [userId, recipientId], $size: 2 } }))
          connections.get(recipientId)?.send(JSON.stringify({ type: 'CHAT_TYPING', userId, chatId }));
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
      const group = connections.get(userId);
      group?.tabs.delete(ws);
      if (!group?.tabs.size) connections.delete(userId);
      console.log(`User ${userId} disconnected`);
    }
  });
});

module.exports = server;
