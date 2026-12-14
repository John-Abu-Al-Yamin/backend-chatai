import mongoose from "mongoose";

import Conversation from "../models/conversation.model.js";
import Menu from "../models/Menu.js";
import { generateResponse, generateResponseStream, getFallbackSuggestedQuestions } from "./ai.service.js";
import { getMenuImages } from "./image.service.js";
import { getLocalizedSuggestedQuestions } from "../config/suggested-questions.js";

const MAX_HISTORY_MESSAGES = Number(process.env.MAX_HISTORY_MESSAGES) || 20;

const createError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const detectLanguage = (text) => {
  if (/[\u0600-\u06FF\u0750-\u077F]/.test(text)) {
    return "ar";
  }

  if (/[\u0400-\u04FF]/.test(text)) {
    return "ru";
  }

  if (/[\u0370-\u03FF\u1F00-\u1FFF]/.test(text)) {
    return "el";
  }

  const germanMarkers = /[äöüß]/i;
  const germanWords =
    /\b(ich|du|wir|ihr|kann|können|möchte|möchten|sehen|zeigen|kostet|kosten|gerne|guten|für|über|speisekarte|gericht|zutaten|enthält|enthalten|allergene|preis|bitte|danke|haben|hat|ist|und|nicht|mit|gibt|wie|welche|welcher|der|die|das|den|dem|des|ein|eine|einen|von)\b/i;

  if (germanMarkers.test(text) || germanWords.test(text)) {
    return "de";
  }

  const frenchMarkers = /[éèêëàâçîïôûùÿœ]/;
  const frenchWords =
    /\b(est|et|pas|avec|pour|prix|plat|carte|quel|quelle|bonjour|bonsoir|merci|je|vous|nous|voudrais|combien|coûte|être|avoir|sont|dans|sur|mais|oui|non)\b/i;

  if (frenchMarkers.test(text) || frenchWords.test(text)) {
    return "fr";
  }

  return "en";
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

const buildMenuContext = (menu) =>
  menu.map(({ imageUrl, images, __v, createdAt, updatedAt, ...item }) => item);

const buildHistory = (messages = []) =>
  messages
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ role, content }) => ({ role, content }));

const getInitialSuggestedQuestions = (language = "en") =>
  getLocalizedSuggestedQuestions(language);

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

  const menu = await getMenuForAI();
  const history = conversation ? buildHistory(conversation.messages) : [];
  const imageResult = await getMenuImages({ message, conversationHistory: history, menu });
  let { images, referencedDishes, imageRequested, context: imageContext } = imageResult;

  return { conversation, menu, history, images, referencedDishes, imageRequested, imageContext };
};

const augmentReferencedDishesFromReply = ({ message, reply, menu, imageRequested, referencedDishes, images }) => {
  let nextReferencedDishes = Array.isArray(referencedDishes) ? referencedDishes : [];
  let nextImages = Array.isArray(images) ? images : [];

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
        const getItemImages = (item) => {
          const raw = Array.isArray(item?.images) && item.images.length ? item.images : (item?.imageUrl ? [item.imageUrl] : []);
          return [...new Set(raw.filter((u) => typeof u === "string").map((u) => u.trim()).filter(Boolean))];
        };
        nextReferencedDishes = deduped.map((item) => ({
          id: item._id ? String(item._id) : undefined,
          name: item.name,
          images: getItemImages(item).map((url) => ({ url, alt: item.name, dishId: item._id ? String(item._id) : undefined })),
        }));
        nextImages = nextReferencedDishes.flatMap((d) => d.images);
      }
    }
  }

  return { referencedDishes: nextReferencedDishes, images: nextImages };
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
}) => {
  let safeQuestions = suggestedQuestions;
  if (!isValidSuggestedQuestions(safeQuestions)) {
    if (Array.isArray(safeQuestions) && safeQuestions.length > 0) {
      console.warn("[AI suggestions] Invalid suggestedQuestions received; using fallback.");
    }
    safeQuestions = getFallbackSuggestedQuestions(language);
  }

  const newMessages = [
    { role: "user", content: message },
    { role: "assistant", content: reply },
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
  };
};

const processChatMessage = async ({ message, conversationId }) => {
  const { conversation, menu, history, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const aiResult = await generateResponse({
    menu: buildMenuContext(menu),
    conversationHistory: history,
    message,
    imageContext,
  });

  const reply = typeof aiResult === "string" ? aiResult : aiResult.reply;
  const augmented = augmentReferencedDishesFromReply({ message, reply, menu, imageRequested, referencedDishes, images });
  const language = detectLanguage(message);
  const suggestedQuestions = typeof aiResult === "object" && aiResult ? aiResult.suggestedQuestions : [];

  return finalizeChatResult({
    conversation,
    message,
    reply,
    suggestedQuestions,
    language,
    images: augmented.images,
    referencedDishes: augmented.referencedDishes,
    imageRequested,
  });
};

const processChatMessageStream = async ({ message, conversationId, onReplyDelta }) => {
  const { conversation, menu, history, images, referencedDishes, imageRequested, imageContext } =
    await prepareChatContext({ message, conversationId });

  const aiResult = await generateResponseStream({
    menu: buildMenuContext(menu),
    conversationHistory: history,
    message,
    imageContext,
    onReplyDelta,
  });

  const reply = aiResult.reply;
  const augmented = augmentReferencedDishesFromReply({ message, reply, menu, imageRequested, referencedDishes, images });
  const language = detectLanguage(message);

  return finalizeChatResult({
    conversation,
    message,
    reply,
    suggestedQuestions: aiResult.suggestedQuestions,
    language,
    images: augmented.images,
    referencedDishes: augmented.referencedDishes,
    imageRequested,
  });
};

export { processChatMessage, processChatMessageStream, detectLanguage, MAX_HISTORY_MESSAGES, getInitialSuggestedQuestions };
