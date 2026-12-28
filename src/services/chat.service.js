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
import {
  buildKnowledgeQuery,
  detectNeedsExactMenuFacts,
  detectNeedsRag,
  formatVerifiedMenuFacts,
  getKnowledgeForMessage,
  normalizeText,
} from "./chat-knowledge.service.js";

const MAX_HISTORY_MESSAGES = Number(process.env.MAX_HISTORY_MESSAGES) || 20;
const RESERVATION_CONTEXT_PATTERN = /\b(?:book|booking|reserve|reserved|reservation|reservations|table|tables|seat|seats|tisch|tische|platz|plätze|reservieren|reservierung|réserver|réservation|حجز|أحجز|احجز|حجوزات|ترابيزة|طاولة|столик|забронир|τραπέζι|κλείσω)\b/iu;

const IMAGE_ONLY_PATTERN = new RegExp(
  [
    "^(?:can|could|may|would)?\\s*(?:you\\s+)?(?:please\\s+)?(?:show|display|send|share|see|view)\\s+(?:me\\s+)?(?:an?\\s+)?(?:image|images|photo|photos|picture|pictures|pic|pics)\\s*(?:of\\s+)?(?:it|this|that|them|those)?\\s*[.!?]*$",
    "^(?:وريني|ورينا|أرني|ارني|أعرض|اعرض|شوفني|فرجني)\\s*(?:صورة|صور|صوره|صورت[ها])?\\s*(?:ده|دي|دا|هذا|هذه|له|لها|للطبق|الطبق|بتاعه|بتاعتها)?\\s*[.!?]*$",
    "^(?:zeig|zeigen)\\s*(?:mir)?\\s*(?:ein\\s+)?(?:bild|foto)\\s*(?:davon|bitte)?\\s*[.!?]*$",
  ].join("|"),
  "iu",
);

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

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

const toReferenceDish = (item) => ({
  id: item?._id ? String(item._id) : undefined,
  name: item?.name,
  images: [],
});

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
