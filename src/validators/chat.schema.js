import { z } from "zod";

export const MAX_MESSAGE_LENGTH = Number(process.env.MAX_MESSAGE_LENGTH) || 2000;

export const chatMessageSchema = z
  .object({
    message: z
      .string({ required_error: "Message is required and must be a string.", invalid_type_error: "Message is required and must be a string." })
      .transform((v) => v.trim())
      .refine((v) => v.length > 0, { message: "Message cannot be empty." })
      .refine((v) => v.length <= MAX_MESSAGE_LENGTH, {
        message: `Message must not exceed ${MAX_MESSAGE_LENGTH} characters.`,
      }),
    conversationId: z
      .union([
        z.string({ invalid_type_error: "conversationId must be a string or null." }),
        z.null(),
      ])
      .optional(),
  });
