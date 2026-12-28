import jwt from "jsonwebtoken";
import User from "../models/User.js";

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

export const authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");

    if (scheme !== "Bearer" || !token) {
      throw createError("Authentication required.", 401);
    }

    const secret = process.env.JWT_SECRET;
    if (!secret) {
      throw createError("JWT_SECRET is not configured.", 500);
    }

    let payload;
    try {
      payload = jwt.verify(token, secret);
    } catch {
      throw createError("Invalid or expired token.", 401);
    }

    const user = await User.findById(payload.sub).select("-password");
    if (!user) {
      throw createError("Authentication failed.", 401);
    }

    if (user.status !== "active") {
      throw createError("Account is not active.", 403);
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
};

export const authorizeRoles = (...roles) => (req, res, next) => {
  if (!req.user) {
    return next(createError("Authentication required.", 401));
  }
  if (!roles.includes(req.user.role)) {
    return next(createError("You do not have permission to perform this action.", 403));
  }
  next();
};
