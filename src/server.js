import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"]);

import "dotenv/config";

import express from "express";
import cors from "cors";
import morgan from "morgan";

import connectDB from "./config/db.js";
import routes from "./routes/index.js";

const app = express();

// Middleware
app.use(
  cors({
    // origin: process.env.FRONTEND_URL || "http://localhost:5173",
    origin: "*",
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(morgan("dev"));
app.use(express.json({limit: "10kb"}));

// test route
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to the Chat AI API",
  });
});

// API Routes
app.use("/api", routes);

// Not Found Middleware
app.use((req, res, next) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// Global Error Handling Middleware
app.use((err, req, res, next) => {
  const isOperational = Boolean(err.statusCode || err.status);
  const statusCode = err.statusCode || err.status || 500;

  console.error(
    `[${req.method} ${req.originalUrl}]`,
    err.name || "Error",
    err.message,
  );

  res.status(statusCode).json({
    success: false,
    message: isOperational
      ? err.message || "Request failed"
      : "Internal Server Error",
  });
});

// Start Server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, "0.0.0.0",() => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
};

startServer();
