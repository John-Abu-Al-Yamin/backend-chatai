import { identifyMenuItems } from "./ai.service.js";

const IMAGE_NOUN_PATTERN = new RegExp(
  [
    "\\b(?:images?|pictures?|photos?|photographs?|pics?|img|screenshots?)\\b",
    "\\b(?:bild(?:er)?|foto(?:s)?|abbildung(?:en)?)\\b",
    "\\b(?:imagen(?:es)?|imágenes?|immagin[ei]|foto(?:s)?)\\b",
    "фото|фотограф|картинк|изображени|снимок",
    "φωτογραφ|εικόν|εικον",
    "صورة|صوره|صور|فوتو",
  ].join("|"),
  "iu",
);

const VISUAL_REQUEST_PATTERN = new RegExp(
  [
    "\\b(?:show|display|view|send|share|attach)\\b",
    "\\b(?:can|could|may|would)\\s+i\\s+see\\b",
    "\\b(?:i\\s+(?:want|would\\s+like|'d\\s+like)\\s+to\\s+see|let\\s+me\\s+see)\\b",
    "\\b(?:what\\s+does\\s+(?:it|this|that)\\s+look\\s+like|how\\s+does\\s+(?:it|this|that)\\s+look(?:\\s+like)?|look\\s+like)\\b",
    "\\b(?:zeig|zeigen|schick|sende|sehen|anschau)\\w*\\b",
    "\\b(?:mostrar|muestra|ensen|ver|enviar|manda)\\w*\\b",
    "\\b(?:mostrare|mostra|vedere|vedi|inviare|manda)\\w*\\b",
    "покаж|показать|посмотреть|увидеть|пришл|отправ",
    "δείξ|δωσ|στείλ|δει",
    "وريني|ورينا|أرني|ارني|اعرض|أعرض|عرض|شوف|أشوف|اشوف|بعتلي|ابعتلي|أبعتلي|ابعث|أرسل|ارسل|تشوف|نشوف",
  ].join("|"),
  "iu",
);

const INFORMATION_QUESTION_PATTERN = new RegExp(
  [
    "\\b(?:calories?|ingredients?|prices?|costs?|allergens?|spicy|dairy|prepare[ds]?|cook(?:ed|ing)?|recommend(?:ation)?s?|contain(?:s|ed)?|how\\s+(?:much|many)|what\\s+(?:is|are)|tell\\s+me)\\b",
    "\\b(?:kalorien|zutaten?|preis(?:e)?|kostet|allergene?|scharf|milch|zubereitet|empfehl\\w*|enthält|wie\\s+viel|was\\s+sind)\\b",
    "\\b(?:calorías?|ingredientes?|precios?|cuesta|alérgenos?|picante|lácteos?|preparado|recomiendas?|contiene|cuánto|qué)\\b",
    "\\b(?:calorie|ingredienti|prezzi?|costo|costa|allergeni|piccante|latticini|preparato|consigli|contiene|quanto|cosa)\\b",
    "калори|ингредиент|цен|стоит|аллерген|остр|молочн|готов|рекоменд|содерж|сколько|что",
    "θερμίδ|συστατικ|τιμ|κοστίζ|αλλεργ|καυτερ|γαλακτοκομικ|παρασκευ|προτείν|περιέχ|πόσο|τι",
    "سعرات|سعرة|سعر|مكون|مكونات|بكام|كام|حار|حارة|ألبان|البان|حليب|لبن|بيتحضر|يتحضر|تحضير|ترشح|ينصح|فيه|فيها|إيه|ايه|كم",
  ].join("|"),
  "iu",
);

const DISH_REFERENCE_PATTERN = new RegExp(
  [
    "\\b(?:it|this|that|these|those|dish|meal|plate|item|food)\\b",
    "\\b(?:dies(?:es|e|er|en)?|gericht|speise|teller|essen|davon)\\b",
    "\\b(?:esto|esta|este|plato|platillo|comida|eso|esa)\\b",
    "\\b(?:questo|questa|piatto|pietanza|cibo|quello|quella)\\b",
    "это|этот|эту|блюд|тарелк|еду|его|её|ее",
    "αυτ|πιάτ|φαγητ|πιάτο",
    "ده|دي|دا|هذا|هذه|هذة|الطبق|طبق|الصنف|صنف|الأكل|الاكل|الوجبة|وجبة|منه|منها|بتاعه|بتاع",
  ].join("|"),
  "iu",
);

const normalizeText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const GENERIC_NAME_TOKENS = new Set([
  "dish",
  "dishes",
  "meal",
  "meals",
  "plate",
  "plates",
  "item",
  "items",
  "food",
  "foods",
]);

const getSignificantTokens = (text) =>
  text
    .split(" ")
    .filter((token) => token.length > 2 && !GENERIC_NAME_TOKENS.has(token));

const isImageRequest = (message) => {
  if (typeof message !== "string" || !message.trim()) {
    return false;
  }

  if (IMAGE_NOUN_PATTERN.test(message)) {
    return true;
  }

  return (
    VISUAL_REQUEST_PATTERN.test(message) &&
    DISH_REFERENCE_PATTERN.test(message) &&
    !INFORMATION_QUESTION_PATTERN.test(message)
  );
};

const findMenuItemsInText = (text, menu = []) => {
  const normalizedText = normalizeText(text);

  if (!normalizedText) {
    return [];
  }

  const textTokens = new Set(normalizedText.split(" "));

  const exactMatches = menu.filter((item) => {
    const normalizedName = normalizeText(item.name);

    if (!normalizedName) {
      return false;
    }

    if (normalizedText.includes(normalizedName)) {
      return true;
    }

    const nameTokens = getSignificantTokens(normalizedName);

    return (
      nameTokens.length > 0 &&
      nameTokens.every((token) => textTokens.has(token))
    );
  });

  if (exactMatches.length) {
    return exactMatches;
  }

  const tokenOwners = new Map();

  menu.forEach((item) => {
    getSignificantTokens(normalizeText(item.name)).forEach((token) => {
      const owners = tokenOwners.get(token) || new Set();
      owners.add(item.name);
      tokenOwners.set(token, owners);
    });
  });

  return menu.filter((item) =>
    getSignificantTokens(normalizeText(item.name)).some(
      (token) => textTokens.has(token) && tokenOwners.get(token)?.size === 1,
    ),
  );
};

const findRecentMenuItems = (conversationHistory, menu) => {
  const findLatest = (roles) => {
    for (let index = conversationHistory.length - 1; index >= 0; index -= 1) {
      const entry = conversationHistory[index];

      if (!entry || typeof entry.content !== "string") {
        continue;
      }

      if (roles && !roles.includes(entry.role)) {
        continue;
      }

      const matches = findMenuItemsInText(entry.content, menu);

      if (matches.length) {
        return matches;
      }
    }

    return [];
  };

  const fromUserMessages = findLatest(["user"]);

  return fromUserMessages.length ? fromUserMessages : findLatest();
};

const matchMenuItemsByName = (names, menu) => {
  const menuByName = new Map(
    menu.map((item) => [normalizeText(item.name), item]),
  );

  return names
    .map((name) => menuByName.get(normalizeText(name)))
    .filter(Boolean);
};

const getItemImages = (item) => {
  const raw = Array.isArray(item?.images) && item.images.length ? item.images : (item?.imageUrl ? [item.imageUrl] : []);
  return [...new Set(raw.filter((u) => typeof u === "string").map((u) => u.trim()).filter(Boolean))];
};

const dedupeImages = (images) => [
  ...new Map(images.map((image) => [image.url, image])).values(),
];

const NO_IMAGE_CONTEXT =
  "IMAGE ATTACHMENTS:\nNone. Do not mention, offer, or claim to show/send an image.";

const buildImageContext = (requestedItems, images) => {
  if (!requestedItems.length) {
    return "IMAGE ATTACHMENTS:\nNo specific menu dish was identified for this message. Do not claim that you are showing an image.";
  }

  const imageNames = new Set(images.map((image) => image.alt));
  const availableNames = requestedItems
    .filter((item) => imageNames.has(item.name))
    .map((item) => item.name);
  const missingNames = requestedItems
    .filter((item) => !imageNames.has(item.name))
    .map((item) => item.name);

  const parts = [];

  if (availableNames.length) {
    parts.push(
      `The backend is automatically attaching real menu image(s) for: ${availableNames.join(
        ", ",
      )}. You may briefly acknowledge the dish visuals naturally, but do not output image URLs and do not claim to show images for other dishes.`,
    );
  }

  if (missingNames.length) {
    parts.push(
      `No image is available for: ${missingNames.join(
        ", ",
      )}. Answer normally and do not claim to show an image for it.`,
    );
  }

  return `IMAGE ATTACHMENTS:\n${parts.join("\n")}`;
};

const RECOMMENDATION_INTENT_PATTERN = new RegExp([
  "\\b(?:recommend|recommendation|suggest|suggestion|best\\s+seller|best\\s+sellers|popular|top|favorite|favourites?|favorites?|must\\s+try|what\\s+should\\s+i\\s+try|what\\s+do\\s+you\\s+recommend)\\b",
  "\\b(?:explore\\s+(?:the\\s+)?menu|show\\s+(?:me\\s+)?(?:the\\s+)?menu|see\\s+(?:the\\s+)?menu|menu)\\b",
  "\\b(?:vegetarian|vegan|gluten[- ]?free|dairy[- ]?free)\\b",
  "\\b(?:empfehl|beliebt|bestseller|speisekarte|vegetarisch|vorschlag)\\w*\\b",
  "\\b(?:recommand|populaire|meilleur|menu|végétarien|suggestion)\\w*\\b",
  "رشح|ترشح|اقترح|الأكثر\\s*طلب|الاكثر\\s*طلب|افضل|أفضل|مميز|شائع|نباتي|فيجتريان|منيو|قائمة",
  "порекоменд|рекоменд|посовет|популяр|лучшее|хит|меню|вегетариан",
].join("|"), "iu");

const isRecommendationIntent = (message) =>
  typeof message === "string" && RECOMMENDATION_INTENT_PATTERN.test(message);

const getMenuImages = async ({
  message,
  conversationHistory = [],
  menu = [],
}) => {
  const explicitImageRequest = isImageRequest(message);

  let requestedItems = findMenuItemsInText(message, menu);

  if (!requestedItems.length) {
    requestedItems = findRecentMenuItems(conversationHistory, menu);
  }

  if (!requestedItems.length && explicitImageRequest) {
    const identifiedNames = await identifyMenuItems({
      menu,
      message,
      conversationHistory,
    });

    requestedItems = matchMenuItemsByName(identifiedNames, menu);
  }

  const allImages = dedupeImages(
    requestedItems.flatMap((item) =>
      getItemImages(item).map((url) => ({
        url,
        alt: item.name,
        dishId: item._id ? String(item._id) : undefined,
      })),
    ),
  );

  const referencedDishes = requestedItems.map((item) => ({
    id: item._id ? String(item._id) : undefined,
    name: item.name,
    images: getItemImages(item).map((url) => ({
      url,
      alt: item.name,
      dishId: item._id ? String(item._id) : undefined,
    })),
  })).filter((d) => d.name);

  if (!requestedItems.length) {
    return {
      images: [],
      referencedDishes: [],
      imageRequested: explicitImageRequest,
      context: explicitImageRequest ? buildImageContext([], []) : NO_IMAGE_CONTEXT,
    };
  }

  const recommendation = isRecommendationIntent(message);
  const showImages = explicitImageRequest || (recommendation && requestedItems.length > 0);

  return {
    images: showImages ? allImages : [],
    referencedDishes,
    imageRequested: explicitImageRequest,
    context: showImages ? buildImageContext(requestedItems, allImages) : NO_IMAGE_CONTEXT,
  };
};

export {
  getMenuImages,
  isImageRequest,
  findMenuItemsInText,
  normalizeText,
};
