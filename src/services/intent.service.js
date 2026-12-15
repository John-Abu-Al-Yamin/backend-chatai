import { INTENTS, isActionableIntent, normalizeIntent } from "../config/intents.js";
import { getLocalizedSuggestedQuestions, normalizeLanguageCode } from "../config/suggested-questions.js";
import { buildWhatsAppAction } from "../config/whatsapp.config.js";

const normalizeForMatch = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const INFORMATION_TABLE_PATTERN =
  /\b(?:table|tables|tabelle|tabellen|tableau|tableaux|جدول|جداول)\b[^.!?]{0,60}\b(?:allergen\w*|allergène|allergene|ingredient\w*|ingrédient\w*|zutat\w*|price\w*|preis\w*|prix|information\w*|content\w*|أسعار|حساسية|مكونات|معلومات)\b|\b(?:allergen\w*|allergène|allergene|ingredient\w*|ingrédient\w*|zutat\w*|price\w*|preis\w*|prix|information\w*|content\w*|أسعار|حساسية|مكونات|معلومات)\b[^.!?]{0,60}\b(?:table|tables|tabelle|tabellen|tableau|tableaux|جدول|جداول)\b/iu;

const RESTAURANT_INFO_QUESTION_PATTERN =
  /\b(?:open|opens|opening|closed|close|closes|closing|hours|weekend|weekends|singer|singers|music|entertainment|event|events|tuesday)\b|مفتوح|بتفتح|بتقفل|ساعات|غنا|مغني|موسيقى|ترفيه|فعالية|مناسبة|الثلاثاء|الثلاثاء|geöffnet|öffnungszeiten|schließt|sänger|musik|unterhaltung|veranstaltung|dienstag|ouvert|horaires|ferme|chanteur|musique|divertissement|événement|mardi/iu;

const EXPLICIT_RESERVATION_PATTERN =
  /\b(?:book|booking|reserve|reserved|reservation|reservations|available|availability|vacant|free|seat|seats|reservieren|reservierung|tisch|tische|platz|plätze|réserver|réservation|disponible|حجز|أحجز|احجز|حجوزات|ترابيزة|طاولة|متاحة|فاضية|زحمة|забронир|столик|свободн\w*|κλείσω|τραπέζι|διαθέσιμ\w*)\b/iu;

const UNSPECIFIED_EVENT_DETAIL_PATTERN =
  /\b(?:what time|when does|start time|ending time|ticket|tickets|price|cost|availability|available|sold out|book|reservation|doors open|eintritt|preis|kostet|verfügbarkeit|verfügbar|uhrzeit|beginn|endzeit|billet|billets|prix|coût|disponibilité|disponible|horaire|heure)\b|مواعيد|ميعاد|معاد|تذاكر|سعر|أسعار|متاح|متاحة|حجز|أماكن|اماكن/iu;

const EVENT_REFERENCE_PATTERN =
  /\b(?:event|events|live music|singer|singers|entertainment|tuesday|veranstaltung|veranstaltungen|live musik|sänger|unterhaltung|dienstag|événement|événements|musique|chanteur|divertissement|mardi|concert)\b|موسيقى|مغني|مغنية|حفلة|الثلاثاء/iu;

const isInformationalTableRequest = (message) =>
  INFORMATION_TABLE_PATTERN.test(typeof message === "string" ? message : "");

const isRestaurantInfoQuestion = (message) =>
  RESTAURANT_INFO_QUESTION_PATTERN.test(typeof message === "string" ? message : "");

const hasExplicitReservationRequest = (message) =>
  EXPLICIT_RESERVATION_PATTERN.test(typeof message === "string" ? message : "");

const isReservationSuggestion = ({ message, language }) => {
  const normalizedMessage = normalizeForMatch(message);
  if (!normalizedMessage) return false;

  return getLocalizedSuggestedQuestions(normalizeLanguageCode(language)).some(
    (question) =>
      question.category === "reservation" &&
      normalizeForMatch(question.text) === normalizedMessage,
  );
};

const resolveChatIntent = ({ intent, message, language }) => {
  const normalized = normalizeIntent(intent);
  if (
    EVENT_REFERENCE_PATTERN.test(typeof message === "string" ? message : "") &&
    UNSPECIFIED_EVENT_DETAIL_PATTERN.test(typeof message === "string" ? message : "")
  ) {
    return INTENTS.CONTACT_STAFF;
  }
  if (
    isActionableIntent(normalized) &&
    isInformationalTableRequest(message) &&
    !hasExplicitReservationRequest(message)
  ) {
    return INTENTS.NONE;
  }
  if (isActionableIntent(normalized)) return normalized;
  if (isReservationSuggestion({ message, language })) return INTENTS.RESERVATION;
  return normalized || INTENTS.NONE;
};

const hasIntentActionBeenShown = ({ conversation, intent }) => {
  if (!isActionableIntent(intent)) return false;
  const messages = conversation?.messages;
  if (!messages || typeof messages.some !== "function") return false;

  return messages.some(
    (entry) => entry?.role === "assistant" && normalizeIntent(entry.intent) === intent,
  );
};

const buildIntentActions = ({ conversation, intent, language }) => {
  if (!isActionableIntent(intent)) return [];
  if (hasIntentActionBeenShown({ conversation, intent })) return [];

  const action = buildWhatsAppAction({ intent, language });
  return action ? [action] : [];
};

export { resolveChatIntent, hasIntentActionBeenShown, buildIntentActions, normalizeForMatch };
