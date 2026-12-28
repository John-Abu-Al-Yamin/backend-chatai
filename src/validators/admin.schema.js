import mongoose from "mongoose";
import { z } from "zod";

export const userIdParamSchema = z.object({
  id: z
    .string({ required_error: "User ID is required." })
    .refine((value) => mongoose.isValidObjectId(value), "Invalid user ID."),
});

export const rejectRestaurantAdminSchema = z
  .object({
    reason: z
      .string({ invalid_type_error: "Rejection reason must be a string." })
      .trim()
      .max(500, "Rejection reason must not exceed 500 characters.")
      .optional(),
  })
  .strict();
