import {ai, model} from "../config/ai.config.js";
import SYSTEM_INSTRUCTIONS from "../config/ai-instructions.js";
import { formatRestaurantContext } from "../config/restaurant-info.js";
import {
  buildContents,
  buildResponseJsonSchema,
  buildSystemInstruction,
  extractReplyFromPartialJson,
  getFallbackSuggestedQuestions,
  localizeSuggestedQuestions,
  parseAIResult,
} from "./ai-prompt.utils.js";

const AI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 30000;
const createAIError = (message, statusCode, cause) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (cause) {
    error.cause = cause;
  }
  return error;
};


const generateResponse = async ({
  systemInstructions = SYSTEM_INSTRUCTIONS,
  menu,
  conversationHistory = [],
  message,
  language = "en",
  restaurantContext = formatRestaurantContext(null),
  retrievedKnowledgeContext = "",
  verifiedMenuFacts = "",
  imageContext = "",
}) => {
  const fullSystemInstruction = buildSystemInstruction({
    systemInstructions,
    menu,
    language,
    restaurantContext,
    retrievedKnowledgeContext,
    verifiedMenuFacts,
    imageContext,
  });

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: buildContents(conversationHistory, message),
      config: {
        systemInstruction: fullSystemInstruction,
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: buildResponseJsonSchema(),
        httpOptions: {timeout: AI_TIMEOUT_MS},
      },
    });
  } catch (error) {
    console.error("========== GEMINI API ERROR ==========");
    console.error("Name:", error?.name);
    console.error("Message:", error?.message);
    console.error("Status:", error?.status);
    console.error("Code:", error?.code);
    console.error("======================================");

    const isTimeout =
      error?.name === "AbortError" ||
      error?.name === "TimeoutError" ||
      /timeout|timed out/i.test(error?.message || "");

    throw createAIError(
      isTimeout
        ? "The AI service timed out. Please try again."
        : "The AI service is currently unavailable. Please try again.",
      isTimeout ? 504 : 502,
      error,
    );
  }

  const rawText = response?.text;
  const parsed = parseAIResult(rawText, language);

  if (!parsed.reply) {
    throw createAIError(
      "The AI service returned an empty response. Please try again.",
      502,
    );
  }

  return parsed;
};

const generateResponseStream = async ({
  systemInstructions = SYSTEM_INSTRUCTIONS,
  menu,
  conversationHistory = [],
  message,
  language = "en",
  restaurantContext = formatRestaurantContext(null),
  retrievedKnowledgeContext = "",
  verifiedMenuFacts = "",
  imageContext = "",
  onReplyDelta,
}) => {
  const fullSystemInstruction = buildSystemInstruction({
    systemInstructions,
    menu,
    language,
    restaurantContext,
    retrievedKnowledgeContext,
    verifiedMenuFacts,
    imageContext,
  });

  let stream;
  try {
    stream = await ai.models.generateContentStream({
      model,
      contents: buildContents(conversationHistory, message),
      config: {
        systemInstruction: fullSystemInstruction,
        temperature: 0,
        responseMimeType: "application/json",
        responseJsonSchema: buildResponseJsonSchema(),
        httpOptions: {timeout: AI_TIMEOUT_MS},
      },
    });
  } catch (error) {
    console.error("========== GEMINI API STREAM ERROR ==========");
    console.error("Name:", error?.name);
    console.error("Message:", error?.message);
    console.error("Status:", error?.status);
    console.error("Code:", error?.code);
    console.error("=============================================");

    const isTimeout =
      error?.name === "AbortError" ||
      error?.name === "TimeoutError" ||
      /timeout|timed out/i.test(error?.message || "");

    throw createAIError(
      isTimeout
        ? "The AI service timed out. Please try again."
        : "The AI service is currently unavailable. Please try again.",
      isTimeout ? 504 : 502,
      error,
    );
  }

  let accumulated = "";
  let lastReply = "";

  try {
    for await (const chunk of stream) {
      const chunkText = typeof chunk?.text === "string" ? chunk.text : "";
      if (!chunkText) continue;
      accumulated += chunkText;
      const nextReply = extractReplyFromPartialJson(accumulated);
      if (nextReply && nextReply.length > lastReply.length) {
        const delta = nextReply.slice(lastReply.length);
        lastReply = nextReply;
        if (delta && typeof onReplyDelta === "function") {
          onReplyDelta(delta, nextReply);
        }
      }
    }
  } catch (error) {
    console.error("========== GEMINI STREAM READ ERROR ==========");
    console.error("Name:", error?.name);
    console.error("Message:", error?.message);
    console.error("==============================================");
    const isTimeout =
      error?.name === "AbortError" ||
      error?.name === "TimeoutError" ||
      /timeout|timed out/i.test(error?.message || "");
    throw createAIError(
      isTimeout
        ? "The AI service timed out. Please try again."
        : "The AI service is currently unavailable. Please try again.",
      isTimeout ? 504 : 502,
      error,
    );
  }

  const parsed = parseAIResult(accumulated, language);
  const reply = parsed.reply || lastReply;
  if (!reply) {
    throw createAIError("The AI service returned an empty response. Please try again.", 502);
  }
  return {
    reply,
    intent: parsed.intent,
    suggestedQuestions: parsed.suggestedQuestions || [],
  };
};

const identifyMenuItems = async ({
  menu = [],
  message,
  conversationHistory = [],
}) => {
  const names = menu
    .map((item) => item.name)
    .filter((name) => typeof name === "string" && name.trim());

  if (!names.length) {
    return [];
  }

  const systemInstruction = [
    "You identify which dishes a restaurant customer wants to see images of.",
    "Choose only from the available dish names below, exactly as written.",
    "Use the recent conversation history to resolve follow-up requests such as 'it' or 'that dish'.",
    "If the customer is not asking about a specific dish, return an empty list.",
    "Do not invent dish names.",
    "",
    "Available dishes:",
    ...names.map((name) => `- ${name}`),
  ].join("\n");

  try {
    const response = await ai.models.generateContent({
      model,
      contents: buildContents(conversationHistory, message),
      config: {
        systemInstruction,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          properties: {
            dishes: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["dishes"],
        },
        httpOptions: { timeout: AI_TIMEOUT_MS },
      },
    });

    const rawText = response?.text;

    if (typeof rawText !== "string" || !rawText.trim()) {
      return [];
    }

    const parsed = JSON.parse(rawText);

    if (!Array.isArray(parsed?.dishes)) {
      return [];
    }

    return parsed.dishes.filter(
      (name) => typeof name === "string" && name.trim(),
    );
  } catch (error) {
    console.error(
      "[AI dish identification]",
      error?.name || "Error",
      error?.message,
    );
    return [];
  }
};


export {
  buildSystemInstruction,
  generateResponse,
  generateResponseStream,
  identifyMenuItems,
  getFallbackSuggestedQuestions,
  localizeSuggestedQuestions,
};
