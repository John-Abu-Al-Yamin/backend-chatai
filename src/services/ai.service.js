import {ai, model} from "../config/ai.config.js";
import SYSTEM_INSTRUCTIONS from "../config/ai-instructions.js";

const AI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 30000;

const createAIError = (message, statusCode, cause) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (cause) {
    error.cause = cause;
  }
  return error;
};

const buildContents = (conversationHistory = [], message) => {
  const history = conversationHistory
    .filter((entry) => entry && typeof entry.content === "string")
    .map((entry) => ({
      role: entry.role === "assistant" ? "model" : "user",
      parts: [{text: entry.content}],
    }));

  return [...history, {role: "user", parts: [{text: message}]}];
};

const generateResponse = async ({
  systemInstructions = SYSTEM_INSTRUCTIONS,
  menu,
  conversationHistory = [],
  message,
  imageContext = "",
}) => {
  const menuContext = `Restaurant Menu (source of truth):\n${JSON.stringify(menu)}`;
  const fullSystemInstruction = [systemInstructions, menuContext, imageContext]
    .filter(Boolean)
    .join("\n\n");

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: buildContents(conversationHistory, message),
      config: {
        systemInstruction: fullSystemInstruction,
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
  const text = typeof rawText === "string" ? rawText.trim() : "";

  if (!text) {
    throw createAIError(
      "The AI service returned an empty response. Please try again.",
      502,
    );
  }

  return text;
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

export {generateResponse, identifyMenuItems};
