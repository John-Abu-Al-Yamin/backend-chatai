import mongoose from "mongoose";

import Menu from "../models/Menu.js";
import { INTENTS } from "../config/intents.js";
import { retrieveRelevantKnowledge } from "./rag.service.js";

const MAX_VERIFIED_FACT_ITEMS = Number(process.env.RAG_MAX_VERIFIED_ITEMS) || 8;
const ACTIONABLE_INTENTS = new Set([INTENTS.RESERVATION, INTENTS.CONTACT_STAFF]);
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



export {
  buildKnowledgeQuery,
  detectNeedsExactMenuFacts,
  detectNeedsRag,
  formatVerifiedMenuFacts,
  getKnowledgeForMessage,
  normalizeText,
};
