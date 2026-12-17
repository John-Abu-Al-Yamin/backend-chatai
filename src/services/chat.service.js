import mongoose from "mongoose";

import Conversation from "../models/conversation.model.js";
import Menu from "../models/Menu.js";
import {
  generateResponse,
  generateResponseStream,
  getFallbackSuggestedQuestions,
  localizeSuggestedQuestions,
} from "./ai.service.js";
import { getMenuImages } from "./image.service.js";
import { getLocalizedSuggestedQuestions } from "../config/suggested-questions.js";
import { INTENTS } from "../config/intents.js";
import { getIntentReply } from "../config/whatsapp.config.js";
import { buildIntentActions, resolveChatIntent } from "./intent.service.js";
import { detectLanguage } from "./language.service.js";
import RestaurantInfo from "../models/RestaurantInfo.js";
import { formatRestaurantContext } from "../config/restaurant-info.js";

const MAX_HISTORY_MESSAGES = Number(process.env.MAX_HISTORY_MESSAGES) || 20;

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const getMenuForAI = async () => {
  const menu = await Menu.find({ available: true })
    .select(
      "name category course description price currency size ingredients preparation dietary characteristics allergens imageUrl images available"
    )
    .lean();

  if (!menu.length) {
    throw createError(
      "The menu is currently unavailable. Please try again later.",
      503
    );
  }

  return menu;
};

const getRestaurantInfoForAI = async () => {
  const restaurantInfo = await RestaurantInfo.findOne({}).lean();
  return formatRestaurantContext(restaurantInfo);
};

const buildMenuContext = (menu) =>
  menu.map(({ imageUrl, images, __v, createdAt, updatedAt, ...item }) => item);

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

  const [menu, restaurantContext] = await Promise.all([getMenuForAI(), getRestaurantInfoForAI()]);
  const history = conversation ? buildHistory(conversation.messages) : [];
  const imageResult = await getMenuImages({ message, conversationHistory: history, menu });
  let { images, referencedDishes, imageRequested, context: imageContext } = imageResult;

  return { conversation, menu, restaurantContext, history, images, referencedDishes, imageRequested, imageContext };
};

const augmentReferencedDishesFromReply = ({ message, reply, menu, imageRequested, referencedDishes, images }) => {
  let nextReferencedDishes = Array.isArray(referencedDishes) ? referencedDishes : [];

  if (!imageRequested && nextReferencedDishes.length === 0 && typeof reply === "string") {
    const recPattern = /\b(recommend|recommendation|suggest|suggestion|best\s+seller|best\s+sellers|popular|top|favorite|favourites?|favorites?|must\s+try|vegetarian|vegan|menu|empfehl|beliebt|bestseller|speisekarte|vegetarisch|recommand|populaire|meilleur|végétarien|رشح|ترشح|اقترح|الأكثر\s*طلب|الاكثر\s*طلب|افضل|أفضل|مميز|شائع|نباتي|منيو|قائمة|порекоменд|рекоменд|посовет|популяр|лучшее|меню|вегетариан)\b/iu;
    if (recPattern.test(message)) {
      const normalizeText = (value) => String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const replyNorm = normalizeText(reply);
      const matched = menu.filter((item) => {
        const name = normalizeText(item.name);
        return name && replyNorm.includes(name);
      });
      const deduped = [...new Map(matched.map((i) => [String(i._id || i.name), i])).values()];
      if (deduped.length > 0) {
        nextReferencedDishes = deduped.map((item) => ({
          id: item._id ? String(item._id) : undefined,
          name: item.name,
          images: [],
        }));
      }
    }
  }

  return { referencedDishes: nextReferencedDishes, images: Array.isArray(images) ? images : [] };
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

const processChatMessage = async ({ message, conversationId }) => {
  const language = detectLanguage(message);
  const { conversation, menu, restaurantContext, history, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const aiResult = await generateResponse({
    menu: buildMenuContext(menu),
    restaurantContext,
    conversationHistory: history,
    message,
    language,
    imageContext,
  });

  const aiReply = typeof aiResult === "string" ? aiResult : aiResult.reply;
  const intent = resolveChatIntent({
    intent: typeof aiResult === "object" && aiResult ? aiResult.intent : undefined,
    message,
    language,
  });
  const reply = buildResponseReply({ reply: aiReply, intent, language });
  const actions = buildIntentActions({ conversation, intent, language });
  const augmented = augmentReferencedDishesFromReply({ message, reply, menu, imageRequested, referencedDishes, images });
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

const processChatMessageStream = async ({ message, conversationId, onReplyDelta }) => {
  const language = detectLanguage(message);
  const { conversation, menu, restaurantContext, history, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const aiResult = await generateResponseStream({
    menu: buildMenuContext(menu),
    restaurantContext,
    conversationHistory: history,
    message,
    language,
    imageContext,
    onReplyDelta,
  });

  const intent = resolveChatIntent({ intent: aiResult.intent, message, language });
  const reply = buildResponseReply({ reply: aiResult.reply, intent, language });
  const actions = buildIntentActions({ conversation, intent, language });
  const augmented = augmentReferencedDishesFromReply({ message, reply, menu, imageRequested, referencedDishes, images });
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

export { processChatMessage, processChatMessageStream, detectLanguage, MAX_HISTORY_MESSAGES, getInitialSuggestedQuestions };
