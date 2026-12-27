import { processChatMessage, processChatMessageStream, getInitialSuggestedQuestions } from "../services/chat.service.js";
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
  intent: result.intent || "none",
  actions: Array.isArray(result.actions) ? result.actions : [],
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

const writeSseEvent = (res, event, data) => {
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
};

const sendChatMessageStream = async (req, res) => {
  let clientClosed = false;
  req.on("close", () => {
    clientClosed = true;
  });

  try {
    const payload = validateChatPayload(req.body);

    res.status(200);
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    const result = await processChatMessageStream({
      ...payload,
      onReplyDelta: (delta, fullReply) => {
        if (clientClosed || res.writableEnded) return;
        writeSseEvent(res, "delta", { delta, reply: fullReply });
      },
    });

    if (!clientClosed && !res.writableEnded) {
      writeSseEvent(res, "done", toChatResponse(result));
      res.end();
    }
  } catch (error) {
    if (clientClosed || res.writableEnded) return;
    const statusCode = error?.statusCode || 500;
    const message =
      statusCode >= 500
        ? "The assistant is temporarily unavailable. Please try again."
        : error?.message || "Unable to process your request.";
    try {
      if (!res.headersSent) {
        res.status(statusCode).json({ success: false, message });
        return;
      }
      writeSseEvent(res, "error", { success: false, message, statusCode });
      res.end();
    } catch {
      if (!res.writableEnded) res.end();
    }
  }
};

const getChatWelcome = async (req, res) => {
  const language = resolveLanguageFromAcceptLanguage(req.headers["accept-language"]);
  res.status(200).json({
    success: true,
    suggestedQuestions: getInitialSuggestedQuestions(language),
  });
};

export { sendChatMessage, sendChatMessageStream, getChatWelcome, MAX_MESSAGE_LENGTH, validateChatPayload };
