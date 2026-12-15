const SUGGESTED_QUESTIONS_BY_LANGUAGE = {
  ar: [
    { text: "استكشف قائمة الطعام", category: "menu" },
    { text: "الأطباق النباتية", category: "dietary" },
    { text: "الأكثر طلباً", category: "recommendation" },
    { text: "رشّح لي طبقاً", category: "recommendation" },
    { text: "حجز ترابيزة", category: "reservation" },
  ],
  en: [
    { text: "Explore the Menu", category: "menu" },
    { text: "Vegetarian Options", category: "dietary" },
    { text: "Best Sellers", category: "recommendation" },
    { text: "Recommend Something", category: "recommendation" },
    { text: "Book a table", category: "reservation" },
  ],
  fr: [
    { text: "Explorer le menu", category: "menu" },
    { text: "Options végétariennes", category: "dietary" },
    { text: "Les plats préférés", category: "recommendation" },
    { text: "Recommandez-moi un plat", category: "recommendation" },
    { text: "Réserver une table", category: "reservation" },
  ],
  ru: [
    { text: "Посмотреть меню", category: "menu" },
    { text: "Вегетарианские блюда", category: "dietary" },
    { text: "Популярные блюда", category: "recommendation" },
    { text: "Посоветуйте мне блюдо", category: "recommendation" },
    { text: "Забронировать столик", category: "reservation" },
  ],
  de: [
    { text: "Speisekarte entdecken", category: "menu" },
    { text: "Vegetarische Gerichte", category: "dietary" },
    { text: "Beliebte Gerichte", category: "recommendation" },
    { text: "Empfiehl mir ein Gericht", category: "recommendation" },
    { text: "Tisch reservieren", category: "reservation" },
  ],
  el: [
    { text: "Δείτε το μενού", category: "menu" },
    { text: "Χορτοφαγικά πιάτα", category: "dietary" },
    { text: "Τα δημοφιλέστερα πιάτα", category: "recommendation" },
    { text: "Προτείνετέ μου ένα πιάτο", category: "recommendation" },
    { text: "Κλείστε ένα τραπέζι", category: "reservation" },
  ],
};

const SUPPORTED_SUGGESTION_LANGUAGES = Object.keys(SUGGESTED_QUESTIONS_BY_LANGUAGE);

const normalizeLanguageCode = (value) => {
  if (typeof value !== "string" || !value.trim()) return "en";
  const base = value.trim().toLowerCase().split(/[-_]/)[0];
  return SUGGESTED_QUESTIONS_BY_LANGUAGE[base] ? base : "en";
};

const resolveLanguageFromAcceptLanguage = (headerValue) => {
  if (typeof headerValue !== "string" || !headerValue.trim()) return "en";

  const candidates = headerValue
    .split(",")
    .map((part) => {
      const [tagPart, ...params] = part.trim().split(";");
      let q = 1;
      for (const param of params) {
        const [key, val] = param.trim().split("=");
        if (key?.toLowerCase() === "q") {
          const parsed = Number.parseFloat(val);
          if (!Number.isNaN(parsed)) q = parsed;
        }
      }
      return { tag: tagPart?.trim() || "", q };
    })
    .filter((c) => c.tag)
    .sort((a, b) => b.q - a.q);

  for (const candidate of candidates) {
    if (candidate.tag === "*") continue;
    const base = candidate.tag.toLowerCase().split(/[-_]/)[0];
    if (SUGGESTED_QUESTIONS_BY_LANGUAGE[base]) {
      return base;
    }
  }

  return "en";
};

const getLocalizedSuggestedQuestions = (language) => {
  const lang = normalizeLanguageCode(language);
  return SUGGESTED_QUESTIONS_BY_LANGUAGE[lang].map((item) => ({ ...item }));
};

export {
  SUGGESTED_QUESTIONS_BY_LANGUAGE,
  SUPPORTED_SUGGESTION_LANGUAGES,
  normalizeLanguageCode,
  resolveLanguageFromAcceptLanguage,
  getLocalizedSuggestedQuestions,
};
