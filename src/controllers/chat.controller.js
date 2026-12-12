import { processChatMessage } from "../services/chat.service.js";

const MAX_MESSAGE_LENGTH = Number(process.env.MAX_MESSAGE_LENGTH) || 2000;

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const sendChatMessage = async (req, res, next) => {
  try {
    const { message, conversationId } = req.body ?? {};

    if (typeof message !== "string") {
      throw createError("Message is required and must be a string.", 400);
    }

    const trimmedMessage = message.trim();

    if (!trimmedMessage) {
      throw createError("Message cannot be empty.", 400);
    }

    if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
      throw createError(
        `Message must not exceed ${MAX_MESSAGE_LENGTH} characters.`,
        400
      );
    }

    if (
      conversationId !== undefined &&
      conversationId !== null &&
      typeof conversationId !== "string"
    ) {
      throw createError("conversationId must be a string or null.", 400);
    }

    const result = await processChatMessage({
      message: trimmedMessage,
      conversationId,
    });

    res.status(200).json({
      success: true,
      conversationId: result.conversationId,
      reply: result.reply,
      language: result.language,
      images: Array.isArray(result.images) ? result.images : [],
    });
  } catch (error) {
    next(error);
  }
};

export { sendChatMessage, MAX_MESSAGE_LENGTH };
