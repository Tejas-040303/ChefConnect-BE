const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGO_CONN;
    const dbName = process.env.MONGO_DB_NAME;

    if (!mongoURI || !dbName) {
      throw new Error("MongoDB configuration is missing");
    }

    const connection = await mongoose.connect(mongoURI, {
      dbName,
      serverSelectionTimeoutMS: 10000,
    });

    console.log("MongoDB connected successfully");
    console.log(`Database: ${connection.connection.name}`);
  } catch (error) {
    console.error("MongoDB connection failed:", error.name, error.code);
    process.exit(1);
  }
};

module.exports = connectDB;