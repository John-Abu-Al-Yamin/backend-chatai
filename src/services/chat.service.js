import mongoose from "mongoose";

import Conversation from "../models/conversation.model.js";
import Menu from "../models/Menu.js";
import RestaurantInfo from "../models/RestaurantInfo.js";
import { formatRestaurantContext } from "../config/restaurant-info.js";
import { INTENTS } from "../config/intents.js";
import { getIntentReply } from "../config/whatsapp.config.js";
import { getLocalizedSuggestedQuestions } from "../config/suggested-questions.js";
import {
  generateResponse,
  generateResponseStream,
  getFallbackSuggestedQuestions,
  localizeSuggestedQuestions,
} from "./ai.service.js";
import { getMenuImages } from "./image.service.js";
import { buildIntentActions, resolveChatIntent } from "./intent.service.js";
import { detectLanguage } from "./language.service.js";
import { retrieveRelevantKnowledge } from "./rag.service.js";

const MAX_HISTORY_MESSAGES = Number(process.env.MAX_HISTORY_MESSAGES) || 20;
const MAX_VERIFIED_FACT_ITEMS = Number(process.env.RAG_MAX_VERIFIED_ITEMS) || 8;
const ACTIONABLE_INTENTS = new Set([INTENTS.RESERVATION, INTENTS.CONTACT_STAFF]);
const RESERVATION_CONTEXT_PATTERN = /\b(?:book|booking|reserve|reserved|reservation|reservations|table|tables|seat|seats|tisch|tische|platz|plätze|reservieren|reservierung|réserver|réservation|حجز|أحجز|احجز|حجوزات|ترابيزة|طاولة|столик|забронир|τραπέζι|κλείσω)\b/iu;

const IMAGE_ONLY_PATTERN = new RegExp(
  [
    "^(?:can|could|may|would)?\\s*(?:you\\s+)?(?:please\\s+)?(?:show|display|send|share|see|view)\\s+(?:me\\s+)?(?:an?\\s+)?(?:image|images|photo|photos|picture|pictures|pic|pics)\\s*(?:of\\s+)?(?:it|this|that|them|those)?\\s*[.!?]*$",
    "^(?:وريني|ورينا|أرني|ارني|أعرض|اعرض|شوفني|فرجني)\\s*(?:صورة|صور|صوره|صورت[ها])?\\s*(?:ده|دي|دا|هذا|هذه|له|لها|للطبق|الطبق|بتاعه|بتاعتها)?\\s*[.!?]*$",
    "^(?:zeig|zeigen)\\s*(?:mir)?\\s*(?:ein\\s+)?(?:bild|foto)\\s*(?:davon|bitte)?\\s*[.!?]*$",
  ].join("|"),
  "iu",
);

const PRICE_QUERY_PATTERN = /\b(?:price|prices|cost|costs|how much|priced?)\b|سعر|اسعار|أسعار|بكام|بتكلف|تكلفة|كم\s+سعر|كم\s+ثمن|preis|kosten|wieviel|wie viel|prix|co[uû]te|combien|цена|сколько стоит|πόσο κοστίζει|τιμή/iu;
const AVAILABILITY_QUERY_PATTERN = /\b(?:available|availability|in stock|out of stock|sold out|do you have|have you got|is there)\b|متاح|متوفر|موجود|عندكم|فيه|هل يوجد|متوافر|غير متوفر|نفد|verfügbar|gibt es|haben sie|disponible|avez[- ]vous|есть ли|в наличии|διαθέσιμ/iu;
const CURRENCY_QUERY_PATTERN = /\b(?:currency|egp|usd|eur|dollar|euro|pound)\b|عملة|جنيه|دولار|يورو|währung|devise|валюта|νόμισμα/iu;
const MENU_BROWSE_PATTERN = /\b(?:menu|full menu|whole menu|show menu|list|all dishes|everything)\b|منيو|قائمة|كل الاطباق|كل الأطباق|اكلاتكم|ايه عندكم|إيه عندكم|speisekarte|carte|меню|μενού/iu;
const DIETARY_QUERY_PATTERN = /\b(?:vegetarian|vegan|gluten[- ]?free|dairy[- ]?free|low carb|keto|halal)\b|نباتي|فيجان|خالي من الجلوتين|خال من الجلوتين|بدون جلوتين|بدون ألبان|قليل الكربوهيدرات|вегетариан|веган|χορτοφαγ/iu;

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "of", "to", "for", "is", "are", "do", "you", "have", "any", "me", "please", "what", "how", "much", "does", "it", "this", "that", "there", "with", "without", "about", "can", "i", "in", "on", "your", "tell", "show",
  "من", "في", "على", "هل", "ايه", "إيه", "ما", "هو", "هي", "ده", "دي", "عن", "انا", "عايز", "عاوزه", "ممكن", "لو", "فيه", "هل", "عندكم", "سعر", "بكام",
  "der", "die", "das", "ist", "und", "mit", "ohne", "haben", "sie", "mir", "bitte",
  "le", "la", "les", "est", "et", "vous", "avec", "sans", "prix",
]);

const MENU_CONTEXT_FIELDS = "name category course description price currency size ingredients preparation dietary characteristics allergens available";

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const normalizeText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const getSignificantTokens = (value) =>
  normalizeText(value)
    .split(" ")
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token));

const buildHistory = (messages = []) =>
  messages
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ role, content }) => ({ role, content }));

const getInitialSuggestedQuestions = (language = "en") =>
  getLocalizedSuggestedQuestions(language);

const buildResponseReply = ({ reply, intent, language }) =>
  getIntentReply({ intent, language }) || reply;

const isValidSuggestedQuestions = (value) =>
  Array.isArray(value) &&
  value.length === 3 &&
  value.every(
    (q) =>
      q &&
      typeof q.text === "string" &&
      q.text.trim() &&
      typeof q.category === "string" &&
      q.category.trim(),
  );

const detectNeedsExactMenuFacts = (message) => {
  const text = typeof message === "string" ? message : "";
  return (
    PRICE_QUERY_PATTERN.test(text) ||
    AVAILABILITY_QUERY_PATTERN.test(text) ||
    CURRENCY_QUERY_PATTERN.test(text) ||
    MENU_BROWSE_PATTERN.test(text)
  );
};

const detectNeedsRag = ({ message, intent, imageOnly }) => {
  if (ACTIONABLE_INTENTS.has(intent)) return false;
  if (imageOnly) return false;
  return typeof message === "string" && message.trim().length > 0;
};

const buildKnowledgeQuery = ({ message, history = [] }) => {
  const parts = [typeof message === "string" ? message.trim() : ""];
  if (parts[0] && parts[0].split(/\s+/).length < 4) {
    const recentUser = [...history].reverse().find((m) => m?.role === "user" && typeof m.content === "string");
    if (recentUser?.content) parts.push(recentUser.content.slice(0, 180));
  }
  return parts.filter(Boolean).join("\nPrevious user context: ").trim();
};

const scoreMenuItemMatch = (item, queryTokens) => {
  const name = normalizeText(item?.name);
  if (!name) return 0;
  const haystack = new Set(
    normalizeText(
      [
        item.name,
        item.category,
        item.course,
        item.description,
        ...(Array.isArray(item.ingredients) ? item.ingredients : []),
      ].join(" "),
    ).split(" ").filter(Boolean),
  );

  let score = 0;
  for (const token of queryTokens) {
    if (name.includes(token)) score += 3;
    else if (haystack.has(token)) score += 1;
  }

  const joined = queryTokens.join(" ");
  if (joined && name.includes(joined)) score += 4;
  return score;
};

const formatMoney = (price, currency) => {
  if (price === null || price === undefined || price === "") return "Not specified";
  const n = Number(price);
  if (!Number.isFinite(n)) return "Not specified";
  const cur = typeof currency === "string" && currency.trim() ? currency.trim() : "EGP";
  return `${n} ${cur}`;
};

const formatVerifiedMenuFacts = (items) => {
  if (!Array.isArray(items) || items.length === 0) return "";
  return items
    .slice(0, MAX_VERIFIED_FACT_ITEMS)
    .map((item) => {
      const lines = [
        `- ${item.name}`,
        `  id: ${item._id}`,
        `  category: ${item.category || "Not specified"}`,
        `  price: ${formatMoney(item.price, item.currency)}`,
        `  available: ${item.available === true ? "Yes" : "No"}`,
      ];
      if (item.description) lines.push(`  description: ${item.description}`);
      if (Array.isArray(item.ingredients) && item.ingredients.length > 0) {
        lines.push(`  ingredients: ${item.ingredients.join(", ")}`);
      }
      const allergens = Array.isArray(item?.allergens?.contains) ? item.allergens.contains.filter(Boolean) : [];
      if (allergens.length > 0) lines.push(`  allergens: ${allergens.join(", ")}`);
      return lines.join("\n");
    })
    .join("\n");
};

const toReferenceDish = (item) => ({
  id: item?._id ? String(item._id) : undefined,
  name: item?.name,
  images: [],
});

const getExactMenuFacts = async ({ message, retrieval = null }) => {
  const queryTokens = getSignificantTokens(message).slice(0, 8);
  const metadataNames = Array.isArray(retrieval?.chunks)
    ? retrieval.chunks.map((chunk) => chunk?.metadata?.name).filter(Boolean)
    : [];
  const metadataIds = Array.isArray(retrieval?.chunks)
    ? retrieval.chunks.map((chunk) => chunk?.sourceId || chunk?.metadata?.menuItemId).filter(Boolean)
    : [];

  const orClauses = [];
  for (const token of queryTokens) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    orClauses.push({ name: { $regex: escaped, $options: "i" } });
    orClauses.push({ description: { $regex: escaped, $options: "i" } });
    orClauses.push({ ingredients: { $elemMatch: { $regex: escaped, $options: "i" } } });
  }
  for (const name of metadataNames.slice(0, 4)) {
    orClauses.push({ name });
  }
  const objectIds = [...new Set(metadataIds)]
    .filter((id) => mongoose.isValidObjectId(id))
    .map((id) => new mongoose.Types.ObjectId(id));
  if (objectIds.length > 0) {
    orClauses.push({ _id: { $in: objectIds } });
  }

  const shouldFetchMenu = detectNeedsExactMenuFacts(message) || queryTokens.length > 0 || orClauses.length > 0;
  if (!shouldFetchMenu) {
    return { items: [], context: "", source: "none" };
  }

  let items = [];
  if (orClauses.length > 0) {
    items = await Menu.find({ $or: orClauses })
      .select(MENU_CONTEXT_FIELDS)
      .limit(MAX_VERIFIED_FACT_ITEMS)
      .lean();
  }

  if (items.length === 0 && (MENU_BROWSE_PATTERN.test(message) || DIETARY_QUERY_PATTERN.test(message))) {
    const query = { available: true };
    if (DIETARY_QUERY_PATTERN.test(message) && /vegetarian|نباتي|вегетариан|χορτοφαγ|vegetarisch|végétarien/iu.test(message)) {
      query["dietary.vegetarian"] = true;
    }
    items = await Menu.find(query)
      .select(MENU_CONTEXT_FIELDS)
      .sort({ category: 1, name: 1 })
      .limit(MAX_VERIFIED_FACT_ITEMS)
      .lean();
  }

  const ranked = items
    .map((item) => ({ item, score: scoreMenuItemMatch(item, queryTokens) }))
    .sort((a, b) => b.score - a.score || String(a.item.name).localeCompare(String(b.item.name)))
    .map(({ item }) => item);

  const deduped = [...new Map(ranked.map((item) => [String(item._id), item])).values()].slice(0, MAX_VERIFIED_FACT_ITEMS);
  return {
    items: deduped,
    context: formatVerifiedMenuFacts(deduped),
    source: deduped.length > 0 ? "mongo" : "none",
  };
};

const safeRetrieveKnowledge = async ({ question }) => {
  try {
    return await retrieveRelevantKnowledge(question);
  } catch (error) {
    console.error("[chat][rag] retrieval exception:", error?.message || error);
    return {
      ok: false,
      reason: "retrieval_exception",
      chunks: [],
      context: "",
      error: { message: error?.message || "RAG retrieval failed." },
      meta: {},
    };
  }
};

const RECOMMENDATION_PATTERN = /\b(recommend|recommendation|suggest|suggestion|best\s+seller|best\s+sellers|popular|top|favorite|favourites?|favorites?|must\s+try|vegetarian|vegan|menu|empfehl|beliebt|bestseller|speisekarte|vegetarisch|recommand|populaire|meilleur|végétarien|رشح|ترشح|اقترح|الأكثر\s*طلب|الاكثر\s*طلب|افضل|أفضل|مميز|شائع|نباتي|منيو|قائمة|порекоменд|рекоменд|посовет|популяр|лучшее|меню|вегетариан)\b/iu;

const augmentReferencedDishesFromReply = ({ message, reply, menu, imageRequested, referencedDishes, images }) => {
  let nextReferencedDishes = Array.isArray(referencedDishes) ? referencedDishes : [];
  const nextImages = Array.isArray(images) ? images : [];

  if (!imageRequested && nextReferencedDishes.length === 0 && typeof reply === "string" && RECOMMENDATION_PATTERN.test(message)) {
    const replyNorm = normalizeText(reply);
    const matched = (Array.isArray(menu) ? menu : []).filter((item) => {
      const name = normalizeText(item?.name);
      return name && replyNorm.includes(name);
    });
    const deduped = [...new Map(matched.map((i) => [String(i._id || i.name), i])).values()];
    if (deduped.length > 0) {
      nextReferencedDishes = deduped.map(toReferenceDish);
    }
  }

  return { referencedDishes: nextReferencedDishes, images: nextImages };
};

const prepareChatContext = async ({ message, conversationId }) => {
  let conversation = null;

  if (conversationId !== undefined && conversationId !== null && conversationId !== "") {
    if (typeof conversationId !== "string" || !mongoose.isValidObjectId(conversationId)) {
      throw createError("Invalid conversationId format.", 400);
    }
    conversation = await Conversation.findById(conversationId);
    if (!conversation) {
      throw createError("Conversation not found.", 404);
    }
  }

  const history = conversation ? buildHistory(conversation.messages) : [];
  const restaurantInfo = await RestaurantInfo.findOne({}).lean();
  const restaurantContext = formatRestaurantContext(restaurantInfo);

  const imageMenu = await Menu.find({ available: true }).select("name category imageUrl images").lean();
  if (!imageMenu.length) {
    throw createError(
      "The menu is currently unavailable. Please try again later.",
      503,
    );
  }
  const imageResult = await getMenuImages({ message, conversationHistory: history, menu: imageMenu });
  const { images, referencedDishes, imageRequested, context: imageContext } = imageResult;

  return { conversation, history, restaurantContext, imageMenu, images, referencedDishes, imageRequested, imageContext };
};

const finalizeChatResult = async ({
  conversation,
  message,
  reply,
  suggestedQuestions,
  language,
  images,
  referencedDishes,
  imageRequested,
  intent = INTENTS.NONE,
  actions = [],
}) => {
  let safeQuestions = suggestedQuestions;
  if (!isValidSuggestedQuestions(safeQuestions)) {
    if (Array.isArray(safeQuestions) && safeQuestions.length > 0) {
      console.warn("[AI suggestions] Invalid suggestedQuestions received; using fallback.");
    }
    safeQuestions = getFallbackSuggestedQuestions(language, intent);
  }

  const newMessages = [
    { role: "user", content: message },
    { role: "assistant", content: reply, intent },
  ];

  let savedConversation = conversation;
  if (savedConversation) {
    savedConversation.messages.push(...newMessages);
    await savedConversation.save();
  } else {
    savedConversation = await Conversation.create({ messages: newMessages });
  }

  const allDishIds = [
    ...(Array.isArray(referencedDishes) ? referencedDishes : []).map((d) => d && d.id),
    ...(Array.isArray(images) ? images : []).map((img) => img && img.dishId),
  ].filter(Boolean);
  const referencedDishIds = [...new Set(allDishIds)];

  return {
    conversationId: savedConversation._id.toString(),
    reply,
    message: reply,
    language,
    images: Array.isArray(images) ? images : [],
    dishes: referencedDishIds,
    referencedDishes: Array.isArray(referencedDishes) ? referencedDishes : [],
    imageRequested: Boolean(imageRequested),
    suggestedQuestions: safeQuestions,
    intent,
    actions: Array.isArray(actions) ? actions : [],
  };
};

const resolveIntentForFlow = ({ aiIntent, message, language }) =>
  resolveChatIntent({ intent: aiIntent, message, language });

const getKnowledgeForMessage = async ({ message, history, intent, imageOnly }) => {
  const shouldUseRag = detectNeedsRag({ message, intent, imageOnly });
  const shouldUseExactFacts = !ACTIONABLE_INTENTS.has(intent) && !imageOnly;

  let retrieval = { ok: false, reason: "skipped", chunks: [], context: "", meta: {} };
  if (shouldUseRag) {
    const question = buildKnowledgeQuery({ message, history });
    retrieval = await safeRetrieveKnowledge({ question });
    if (!retrieval.ok) {
      console.warn("[chat][rag] using fallback without retrieved chunks:", retrieval?.error?.message || retrieval.reason);
    }
  }

  let exactFacts = { items: [], context: "", source: "none" };
  if (shouldUseExactFacts) {
    try {
      exactFacts = await getExactMenuFacts({ message, retrieval });
    } catch (error) {
      console.error("[chat][db] exact menu fact lookup failed:", error?.message || error);
      exactFacts = { items: [], context: "", source: "error" };
    }
  }

  console.log("[chat][context]", {
    intent,
    ragUsed: shouldUseRag,
    ragOk: retrieval.ok,
    ragChunks: Array.isArray(retrieval.chunks) ? retrieval.chunks.length : 0,
    exactFactsCount: exactFacts.items.length,
    exactFactsSource: exactFacts.source,
  });

  return { retrieval, exactFacts };
};

const processChatMessage = async ({ message, conversationId, _generateResponse }) => {
  const language = detectLanguage(message);
  const { conversation, history, restaurantContext, imageMenu, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const imageOnly = imageRequested && IMAGE_ONLY_PATTERN.test(String(message || "").trim());
  const preIntent = resolveIntentForFlow({
    aiIntent: RESERVATION_CONTEXT_PATTERN.test(String(message || "")) ? INTENTS.RESERVATION : undefined,
    message,
    language,
  });
  const { retrieval, exactFacts } = await getKnowledgeForMessage({ message, history, intent: preIntent, imageOnly });

  const aiResult = await (_generateResponse || generateResponse)({
    restaurantContext,
    retrievedKnowledgeContext: retrieval.context || "",
    verifiedMenuFacts: exactFacts.context || "",
    conversationHistory: history,
    message,
    language,
    imageContext,
  });

  const aiReply = typeof aiResult === "string" ? aiResult : aiResult.reply;
  const intent = resolveIntentForFlow({
    aiIntent: typeof aiResult === "object" && aiResult ? aiResult.intent : undefined,
    message,
    language,
  });
  const reply = buildResponseReply({ reply: aiReply, intent, language });
  const actions = buildIntentActions({ conversation, intent, language });
  const augmented = augmentReferencedDishesFromReply({
    message,
    reply,
    menu: imageMenu,
    imageRequested,
    referencedDishes,
    images,
  });
  const suggestedQuestions = localizeSuggestedQuestions({
    questions: typeof aiResult === "object" && aiResult ? aiResult.suggestedQuestions : [],
    language,
    intent,
  });

  return finalizeChatResult({
    conversation,
    message,
    reply,
    suggestedQuestions,
    language,
    images: augmented.images,
    referencedDishes: augmented.referencedDishes,
    imageRequested,
    intent,
    actions,
  });
};

const processChatMessageStream = async ({ message, conversationId, onReplyDelta, _generateResponseStream }) => {
  const language = detectLanguage(message);
  const { conversation, history, restaurantContext, imageMenu, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const imageOnly = imageRequested && IMAGE_ONLY_PATTERN.test(String(message || "").trim());
  const preIntent = resolveIntentForFlow({
    aiIntent: RESERVATION_CONTEXT_PATTERN.test(String(message || "")) ? INTENTS.RESERVATION : undefined,
    message,
    language,
  });
  const { retrieval, exactFacts } = await getKnowledgeForMessage({ message, history, intent: preIntent, imageOnly });

  const aiResult = await (_generateResponseStream || generateResponseStream)({
    restaurantContext,
    retrievedKnowledgeContext: retrieval.context || "",
    verifiedMenuFacts: exactFacts.context || "",
    conversationHistory: history,
    message,
    language,
    imageContext,
    onReplyDelta,
  });

  const intent = resolveIntentForFlow({ aiIntent: aiResult.intent, message, language });
  const reply = buildResponseReply({ reply: aiResult.reply, intent, language });
  const actions = buildIntentActions({ conversation, intent, language });
  const augmented = augmentReferencedDishesFromReply({
    message,
    reply,
    menu: imageMenu,
    imageRequested,
    referencedDishes,
    images,
  });
  const suggestedQuestions = localizeSuggestedQuestions({
    questions: aiResult.suggestedQuestions,
    language,
    intent,
  });

  return finalizeChatResult({
    conversation,
    message,
    reply,
    suggestedQuestions,
    language,
    images: augmented.images,
    referencedDishes: augmented.referencedDishes,
    imageRequested,
    intent,
    actions,
  });
};

export {
  processChatMessage,
  processChatMessageStream,
  detectLanguage,
  MAX_HISTORY_MESSAGES,
  getInitialSuggestedQuestions,
  detectNeedsExactMenuFacts,
  detectNeedsRag,
  buildKnowledgeQuery,
  formatVerifiedMenuFacts,
  augmentReferencedDishesFromReply,
};
