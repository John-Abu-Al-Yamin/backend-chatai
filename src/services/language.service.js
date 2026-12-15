const LANGUAGE_LABELS = Object.freeze({
  ar: "Arabic",
  en: "English",
  de: "German",
  fr: "French",
  ru: "Russian",
  el: "Greek",
});

const detectLanguage = (value) => {
  const text = typeof value === "string" ? value : String(value || "");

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
    /\b(ich|du|wir|ihr|kann|können|könnte|möchte|möchten|würde|sehen|zeigen|kostet|kosten|gerne|guten|für|über|speisekarte|gericht|gerichte|zutaten|enthält|enthalten|allergene|preis|bitte|danke|haben|hat|ist|und|nicht|mit|gibt|wie|wer|wen|welche|welcher|der|die|das|den|dem|des|ein|eine|einen|von|tisch|tische|reservieren|reservierung|kontaktieren|sprechen|jemand|jemandem)\b/i;

  const frenchMarkers = /[éèêëàâçîïôûùÿœ]/;

  if (germanMarkers.test(text)) {
    return "de";
  }

  if (frenchMarkers.test(text)) {
    return "fr";
  }

  if (germanWords.test(text)) {
    return "de";
  }

  const frenchWords =
    /\b(est|et|pas|avec|pour|prix|plat|plats|carte|quel|quelle|bonjour|bonsoir|merci|je|vous|nous|voudrais|combien|coûte|être|avoir|sont|dans|sur|mais|oui|non|réserver|réservation|disponible|contacter|équipe|responsable|parler|quelqu|puis|pourrais|soir)\b/i;

  if (frenchWords.test(text)) {
    return "fr";
  }

  return "en";
};

const getLanguageLabel = (language) =>
  LANGUAGE_LABELS[String(language || "en").toLowerCase().split("-")[0]] || "English";

export { LANGUAGE_LABELS, detectLanguage, getLanguageLabel };
