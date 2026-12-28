import { z } from "zod";

export const createReviewSchema = z
  .object({
    rating: z.coerce
      .number({ invalid_type_error: "Rating must be an integer between 1 and 5." })
      .int("Rating must be an integer between 1 and 5.")
      .min(1, "Rating must be an integer between 1 and 5.")
      .max(5, "Rating must be an integer between 1 and 5."),
    message: z
      .string({ required_error: "Review message is required.", invalid_type_error: "Review message is required." })
      .trim()
      .min(1, "Review message is required.")
      .max(600, "Review message must not exceed 600 characters."),
  });

export const createFeedbackSchema = z
  .object({
    name: z
      .string({ invalid_type_error: "Name must be a string." })
      .trim()
      .max(80, "Name must not exceed 80 characters.")
      .optional()
      .default(""),
    contact: z
      .string({ invalid_type_error: "Contact must be a string." })
      .trim()
      .max(120, "Contact must not exceed 120 characters.")
      .optional()
      .default(""),
    message: z
      .string({ required_error: "Message is required.", invalid_type_error: "Message is required." })
      .trim()
      .min(1, "Message is required.")
      .max(1200, "Message must not exceed 1200 characters."),
    type: z
      .string()
      .trim()
      .toLowerCase()
      .optional()
      .default("feedback")
      .transform((v) => (v === "complaint" ? "complaint" : "feedback")),
  });
