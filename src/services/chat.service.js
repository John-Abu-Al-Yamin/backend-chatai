import mongoose from "mongoose";

import Conversation from "../models/conversation.model.js";
import Menu from "../models/Menu.js";
import { generateResponse } from "./ai.service.js";
import { getMenuImages } from "./image.service.js";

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
      "name category description price size ingredients allergens imageUrl"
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
  menu.map(({ imageUrl, ...item }) => item);

const buildHistory = (messages = []) =>
  messages
    .slice(-MAX_HISTORY_MESSAGES)
    .map(({ role, content }) => ({ role, content }));

const processChatMessage = async ({ message, conversationId }) => {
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

  const { images, context: imageContext } = await getMenuImages({
    message,
    conversationHistory: history,
    menu,
  });

  const reply = await generateResponse({
    menu: buildMenuContext(menu),
    conversationHistory: history,
    message,
    imageContext,
  });

  const language = detectLanguage(message);

  const newMessages = [
    { role: "user", content: message },
    { role: "assistant", content: reply },
  ];

  if (conversation) {
    conversation.messages.push(...newMessages);
    await conversation.save();
  } else {
    conversation = await Conversation.create({ messages: newMessages });
  }

  return {
    conversationId: conversation._id.toString(),
    reply,
    language,
    images,
  };
};

export { processChatMessage, detectLanguage, MAX_HISTORY_MESSAGES };
