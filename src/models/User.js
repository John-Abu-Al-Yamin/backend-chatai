import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },

    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: [true, "Password is required"],
      select: false,
    },

    role: {
      type: String,
      enum: ["customer", "restaurant_admin", "super_admin"],
      default: "customer",
    },

    status: {
      type: String,
      enum: ["active", "pending", "rejected", "suspended"],
      default: "active",
    },

    rejectionReason: {
      type: String,
      trim: true,
      maxlength: [500, "Rejection reason must not exceed 500 characters"],
      default: null,
    },
  },
  { timestamps: true }
);

const User = mongoose.model("User", userSchema);

export default User;
