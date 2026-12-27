import {ai, model} from "../config/ai.config.js";
import SYSTEM_INSTRUCTIONS from "../config/ai-instructions.js";
import { INTENTS, normalizeIntent } from "../config/intents.js";
import { normalizeLanguageCode } from "../config/suggested-questions.js";
import { formatRestaurantContext } from "../config/restaurant-info.js";
import { detectLanguage, getLanguageLabel } from "./language.service.js";

const AI_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS) || 30000;
const ALLOWED_SUGGESTION_CATEGORIES = new Set([
  "ingredients",
  "allergens",
  "preparation",
  "taste",
  "dietary",
  "similar",
  "portion",
  "recommendation",
  "price",
  "menu",
  "reservation",
  "general",
]);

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

const buildResponseJsonSchema = () => ({
  type: "object",
  properties: {
    reply: { type: "string" },
    intent: {
      type: "string",
      enum: Object.values(INTENTS),
    },
    suggestedQuestions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          category: { type: "string" },
        },
        required: ["text", "category"],
      },
    },
  },
  required: ["reply", "intent", "suggestedQuestions"],
});

const buildLanguageContext = (language) => {
  const lang = normalizeLanguageCode(language);
  const label = getLanguageLabel(lang);

  return [
    `CUSTOMER_LANGUAGE: ${lang} (${label})`,
    `Write both "reply" and every "suggestedQuestions[].text" in ${label}.`,
    `Never write suggested questions in English when the customer language is not English.`,
    `Keep "category" values as fixed lowercase internal identifiers. Do not translate category identifiers.`,
  ].join("\n");
};

const buildSystemInstruction = ({
  systemInstructions = SYSTEM_INSTRUCTIONS,
  language = "en",
  restaurantContext = formatRestaurantContext(null),
  menu,
  retrievedKnowledgeContext = "",
  verifiedMenuFacts = "",
  imageContext = "",
}) => {
  const hasRetrievedContext = typeof retrievedKnowledgeContext === "string" && retrievedKnowledgeContext.trim();
  const hasVerifiedFacts = typeof verifiedMenuFacts === "string" && verifiedMenuFacts.trim();
  const menuContext = !hasRetrievedContext && !hasVerifiedFacts && Array.isArray(menu)
    ? `Restaurant Menu (source of truth for menu facts only):\n${JSON.stringify(menu)}`
    : "";

  const verifiedFactsBlock = hasVerifiedFacts
    ? `VERIFIED MENU FACTS (structured database facts; source of truth for exact prices, availability, currency, IDs):\n${verifiedMenuFacts}`
    : "VERIFIED MENU FACTS (structured database facts):\nNo verified menu facts were retrieved for this request. Do not guess prices, availability, or exact menu fields.";

  const retrievedBlock = hasRetrievedContext
    ? retrievedKnowledgeContext
    : "RETRIEVED KNOWLEDGE CONTEXT:\nNo relevant knowledge chunks were retrieved for this request. Use RESTAURANT INFORMATION and VERIFIED MENU FACTS only. If the answer is not present, say the information is not available.";

  return [
    systemInstructions,
    buildLanguageContext(language),
    restaurantContext,
    verifiedFactsBlock,
    retrievedBlock,
    menuContext,
    imageContext,
  ]
    .filter(Boolean)
    .join("\n\n");
};

const normalizeSuggestedQuestions = (value) => {
  if (!Array.isArray(value)) return [];

  const seen = new Set();
  const normalized = [];

  for (const item of value) {
    const text = typeof item?.text === "string" ? item.text.trim() : "";
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawCategory =
      typeof item?.category === "string" ? item.category.trim().toLowerCase() : "general";
    const category = ALLOWED_SUGGESTION_CATEGORIES.has(rawCategory) ? rawCategory : "general";

    normalized.push({ text, category });
    if (normalized.length === 3) break;
  }

  return normalized;
};

const FALLBACK_SUGGESTED_QUESTIONS = {
  [INTENTS.NONE]: {
    en: [
      { text: "What ingredients are in this dish?", category: "ingredients" },
      { text: "Are there any allergens I should know about?", category: "allergens" },
      { text: "Can you recommend a similar dish?", category: "similar" },
    ],
    ar: [
      { text: "إيه مكونات الطبق ده؟", category: "ingredients" },
      { text: "فيه أي مواد مسببة للحساسية؟", category: "allergens" },
      { text: "تنصحني بطبق مشابه؟", category: "similar" },
    ],
    de: [
      { text: "Welche Zutaten enthält dieses Gericht?", category: "ingredients" },
      { text: "Gibt es Allergene, die ich kennen sollte?", category: "allergens" },
      { text: "Können Sie ein ähnliches Gericht empfehlen?", category: "similar" },
    ],
    fr: [
      { text: "Quels sont les ingrédients de ce plat ?", category: "ingredients" },
      { text: "Y a-t-il des allergènes à connaître ?", category: "allergens" },
      { text: "Pouvez-vous recommander un plat similaire ?", category: "similar" },
    ],
    ru: [
      { text: "Какие ингредиенты в этом блюде?", category: "ingredients" },
      { text: "Есть ли аллергены, о которых стоит знать?", category: "allergens" },
      { text: "Можете посоветовать похожее блюдо?", category: "similar" },
    ],
    el: [
      { text: "Ποια είναι τα υλικά αυτού του πιάτου;", category: "ingredients" },
      { text: "Υπάρχουν αλλεργιογόνα που πρέπει να γνωρίζω;", category: "allergens" },
      { text: "Μπορείτε να προτείνετε ένα παρόμοιο πιάτο;", category: "similar" },
    ],
  },
  [INTENTS.RESERVATION]: {
    en: [
      { text: "How can I check table availability?", category: "reservation" },
      { text: "Can I book a table for tonight?", category: "reservation" },
      { text: "Who can help me with a reservation?", category: "general" },
    ],
    ar: [
      { text: "إزاي أعرف لو فيه ترابيزة متاحة؟", category: "reservation" },
      { text: "ممكن أحجز ترابيزة النهارده؟", category: "reservation" },
      { text: "مين من المطعم يقدر يساعدني في الحجز؟", category: "general" },
    ],
    de: [
      { text: "Wie kann ich einen Tisch reservieren?", category: "reservation" },
      { text: "Gibt es heute Abend einen freien Tisch?", category: "reservation" },
      { text: "Wer kann mir bei der Reservierung helfen?", category: "general" },
    ],
    fr: [
      { text: "Comment puis-je réserver une table ?", category: "reservation" },
      { text: "Y a-t-il une table disponible ce soir ?", category: "reservation" },
      { text: "Qui peut m'aider pour une réservation ?", category: "general" },
    ],
    ru: [
      { text: "Как узнать, есть ли свободный столик?", category: "reservation" },
      { text: "Можно забронировать столик на сегодня?", category: "reservation" },
      { text: "Кто может помочь с бронированием?", category: "general" },
    ],
    el: [
      { text: "Πώς μπορώ να δω αν υπάρχει τραπέζι;", category: "reservation" },
      { text: "Μπορώ να κλείσω τραπέζι για απόψε;", category: "reservation" },
      { text: "Ποιος μπορεί να με βοηθήσει με την κράτηση;", category: "general" },
    ],
  },
  [INTENTS.CONTACT_STAFF]: {
    en: [
      { text: "How can I speak with the restaurant staff?", category: "general" },
      { text: "Can I contact the manager?", category: "general" },
      { text: "Can someone from the restaurant call me?", category: "general" },
    ],
    ar: [
      { text: "إزاي أكلم حد من المطعم؟", category: "general" },
      { text: "ممكن أتواصل مع المسؤول؟", category: "general" },
      { text: "ممكن حد من المطعم يتواصل معايا؟", category: "general" },
    ],
    de: [
      { text: "Wie kann ich mit jemandem vom Restaurant sprechen?", category: "general" },
      { text: "Kann ich den Manager kontaktieren?", category: "general" },
      { text: "Kann mich jemand vom Restaurant anrufen?", category: "general" },
    ],
    fr: [
      { text: "Comment puis-je parler avec l'équipe ?", category: "general" },
      { text: "Puis-je contacter le responsable ?", category: "general" },
      { text: "Quelqu'un de l'équipe peut-il me rappeler ?", category: "general" },
    ],
    ru: [
      { text: "Как поговорить с кем-то из команды ресторана?", category: "general" },
      { text: "Можно связаться с администратором?", category: "general" },
      { text: "Может ли кто-то из ресторана мне позвонить?", category: "general" },
    ],
    el: [
      { text: "Πώς μπορώ να μιλήσω με κάποιον από την ομάδα;", category: "general" },
      { text: "Μπορώ να επικοινωνήσω με τον υπεύθυνο;", category: "general" },
      { text: "Μπορεί κάποιος από το εστιατόριο να με καλέσει;", category: "general" },
    ],
  },
};

const getFallbackSuggestedQuestions = (language = "en", intent = INTENTS.NONE) => {
  const lang = normalizeLanguageCode(language);
  const byIntent = FALLBACK_SUGGESTED_QUESTIONS[normalizeIntent(intent)] || FALLBACK_SUGGESTED_QUESTIONS[INTENTS.NONE];
  const questions = byIntent[lang] || byIntent.en;
  return questions.map((item) => ({ ...item }));
};

const localizeSuggestedQuestions = ({ questions, language, intent = INTENTS.NONE }) => {
  const normalized = normalizeSuggestedQuestions(questions);
  if (!language || normalized.length === 0) return normalized;

  const lang = normalizeLanguageCode(language);
  const hasWrongLanguage = normalized.some((item) => detectLanguage(item.text) !== lang);
  if (hasWrongLanguage) {
    return getFallbackSuggestedQuestions(lang, intent);
  }

  return normalized;
};

const parseAIResult = (rawText, language) => {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { reply: "", intent: INTENTS.NONE, suggestedQuestions: [] };
  }

  try {
    const parsed = JSON.parse(rawText);
    const reply = typeof parsed?.reply === "string" ? parsed.reply.trim() : "";
    const intent = normalizeIntent(parsed?.intent);
    const suggestedQuestions = localizeSuggestedQuestions({
      questions: parsed?.suggestedQuestions,
      language,
      intent,
    });
    return { reply, intent, suggestedQuestions };
  } catch {
    return { reply: rawText.trim(), intent: INTENTS.NONE, suggestedQuestions: [] };
  }
};

const extractReplyFromPartialJson = (rawText) => {
  if (typeof rawText !== "string") return "";
  const key = '"reply"';
  const keyIndex = rawText.indexOf(key);
  if (keyIndex === -1) return "";
  let i = rawText.indexOf(":", keyIndex + key.length);
  if (i === -1) return "";
  i += 1;
  while (i < rawText.length && /\s/.test(rawText[i])) i += 1;
  if (rawText[i] !== '"') return "";
  i += 1;
  let out = "";
  let escaping = false;
  while (i < rawText.length) {
    const ch = rawText[i];
    if (escaping) {
      if (ch === "n") out += "\n";
      else if (ch === "t") out += "\t";
      else if (ch === "r") out += "\r";
      else if (ch === '"') out += '"';
      else if (ch === "\\") out += "\\";
      else out += ch;
      escaping = false;
      i += 1;
      continue;
    }
    if (ch === "\\") {
      escaping = true;
      i += 1;
      continue;
    }
    if (ch === '"') {
      return out;
    }
    out += ch;
    i += 1;
  }
  // unterminated string (stream in progress) - return what we have
  return out;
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
