import { z } from "zod";

const emailSchema = z
  .string({ required_error: "Email is required.", invalid_type_error: "Email must be a string." })
  .trim()
  .min(1, "Email is required.")
  .email("A valid email is required.")
  .transform((v) => v.toLowerCase());

export const registerSchema = z
  .object({
    name: z
      .string({ required_error: "Name is required.", invalid_type_error: "Name must be a string." })
      .trim()
      .min(1, "Name is required.")
      .max(80, "Name must not exceed 80 characters."),
    email: emailSchema,
    password: z
      .string({ required_error: "Password is required.", invalid_type_error: "Password must be a string." })
      .min(8, "Password must be at least 8 characters long.")
      .max(128, "Password must not exceed 128 characters."),
    role: z
      .string({ required_error: "Role is required.", invalid_type_error: "Role must be a string." })
      .trim()
      .min(1, "Role is required.")
      .refine((v) => v === "customer" || v === "restaurant_admin", {
        message: "Role must be either customer or restaurant_admin.",
      }),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z
      .string({ required_error: "Password is required.", invalid_type_error: "Password must be a string." })
      .min(1, "Password is required."),
  })
  .strict();
