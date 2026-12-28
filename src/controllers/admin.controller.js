import User from "../models/User.js";
import { toSafeUser } from "./auth.controller.js";

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const findPendingRestaurantAdmin = async (id, reqUser) => {
  if (reqUser?._id && reqUser._id.toString() === id) {
    throw createError("You cannot change your own account status.", 403);
  }

  const user = await User.findById(id).select("-password");
  if (!user) {
    throw createError("User not found.", 404);
  }
  if (user.role !== "restaurant_admin") {
    throw createError("User is not a restaurant admin.", 400);
  }
  if (user.status !== "pending") {
    throw createError("Restaurant admin request has already been processed.", 409);
  }

  return user;
};

export const getPendingRestaurantAdmins = async (_req, res, next) => {
  try {
    const users = await User.find({ role: "restaurant_admin", status: "pending" })
      .select("-password")
      .sort({ createdAt: -1 })
      .lean();

    res.status(200).json({
      success: true,
      count: users.length,
      data: users.map(toSafeUser),
    });
  } catch (error) {
    next(error);
  }
};

export const approveRestaurantAdmin = async (req, res, next) => {
  try {
    const user = await findPendingRestaurantAdmin(req.params.id, req.user);
    user.status = "active";
    await user.save();

    res.status(200).json({
      success: true,
      message: "Restaurant admin approved successfully.",
      data: { user: toSafeUser(user) },
    });
  } catch (error) {
    next(error);
  }
};

export const rejectRestaurantAdmin = async (req, res, next) => {
  try {
    const user = await findPendingRestaurantAdmin(req.params.id, req.user);
    user.status = "rejected";
    if (req.body?.reason) {
      user.rejectionReason = req.body.reason;
    }
    await user.save();

    const safeUser = toSafeUser(user);
    if (user.rejectionReason) {
      safeUser.rejectionReason = user.rejectionReason;
    }

    res.status(200).json({
      success: true,
      message: "Restaurant admin rejected successfully.",
      data: { user: safeUser },
    });
  } catch (error) {
    next(error);
  }
};
