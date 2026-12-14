import { processChatMessage, getInitialSuggestedQuestions } from "../services/chat.service.js";
import { resolveLanguageFromAcceptLanguage } from "../config/suggested-questions.js";

const MAX_MESSAGE_LENGTH = Number(process.env.MAX_MESSAGE_LENGTH) || 2000;

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const validateChatPayload = (body) => {
  const { message, conversationId } = body ?? {};

  if (typeof message !== "string") {
    throw createError("Message is required and must be a string.", 400);
  }

  const trimmedMessage = message.trim();
  if (!trimmedMessage) {
    throw createError("Message cannot be empty.", 400);
  }

  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    throw createError(`Message must not exceed ${MAX_MESSAGE_LENGTH} characters.`, 400);
  }

  if (
    conversationId !== undefined &&
    conversationId !== null &&
    typeof conversationId !== "string"
  ) {
    throw createError("conversationId must be a string or null.", 400);
  }

  return { message: trimmedMessage, conversationId };
};

const toChatResponse = (result) => ({
  success: true,
  conversationId: result.conversationId,
  reply: result.reply,
  message: result.message,
  language: result.language,
  images: Array.isArray(result.images) ? result.images : [],
  dishes: Array.isArray(result.dishes) ? result.dishes : [],
  referencedDishes: Array.isArray(result.referencedDishes) ? result.referencedDishes : [],
  imageRequested: Boolean(result.imageRequested),
  suggestedQuestions: Array.isArray(result.suggestedQuestions) ? result.suggestedQuestions : [],
});

const sendChatMessage = async (req, res, next) => {
  try {
    const payload = validateChatPayload(req.body);
    const result = await processChatMessage(payload);
    res.status(200).json(toChatResponse(result));
  } catch (error) {
    next(error);
  }
};

const getChatWelcome = async (req, res) => {
  const language = resolveLanguageFromAcceptLanguage(req.headers["accept-language"]);
  res.status(200).json({
    success: true,
    suggestedQuestions: getInitialSuggestedQuestions(language),
  });
};

export { sendChatMessage, getChatWelcome, MAX_MESSAGE_LENGTH };
