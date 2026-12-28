import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import User from "../models/User.js";

const getJwtConfig = () => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw createError("JWT_SECRET is not configured.", 500);
  }
  return { secret, expiresIn: process.env.JWT_EXPIRES_IN || "7d" };
};

const signToken = (user) => {
  const { secret, expiresIn } = getJwtConfig();
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, status: user.status },
    secret,
    { expiresIn }
  );
};

export const toSafeUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

export const register = async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body;

    const existingUser = await User.findOne({ email }).select("_id").lean();
    if (existingUser) {
      throw createError("An account with this email already exists.", 409);
    }

    const status = role === "restaurant_admin" ? "pending" : "active";
    const hashedPassword = await bcrypt.hash(password, 12);

    const user = await User.create({
      name,
      email,
      password: hashedPassword,
      role,
      status,
    });

    const response = {
      success: true,
      message:
        status === "pending"
          ? "Registration successful. Your account is pending super admin approval."
          : "Registration successful.",
      data: {
        user: toSafeUser(user),
      },
    };

    if (status === "active") {
      response.data.token = signToken(user);
    }

    res.status(201).json(response);
  } catch (error) {
    if (error?.code === 11000) {
      return next(createError("An account with this email already exists.", 409));
    }
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      throw createError("Invalid email or password.", 401);
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      throw createError("Invalid email or password.", 401);
    }

    switch (user.status) {
      case "active": {
        const token = signToken(user);
        return res.status(200).json({
          success: true,
          message: "Login successful.",
          data: {
            token,
            user: toSafeUser(user),
          },
        });
      }
      case "pending":
        throw createError("Your account is pending super admin approval.", 403);
      case "rejected":
        throw createError("Your registration was rejected.", 403);
      case "suspended":
        throw createError("Your account is suspended.", 403);
      default:
        throw createError("Account status is not allowed to log in.", 403);
    }
  } catch (error) {
    next(error);
  }
};
