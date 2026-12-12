import { identifyMenuItems } from "./ai.service.js";

const IMAGE_REQUEST_PATTERN = new RegExp(
  [
    "\\b(?:images?|pictures?|photos?|photographs?|pics?|img|screenshot)\\b",
    "\\b(?:bild(?:er)?|foto(?:s)?|abbildung(?:en)?)\\b",
    "\\b(?:imagen(?:es)?|imágenes?|immagin[ei])\\b",
    "фото|фотограф|картинк|изображени|снимок",
    "φωτογραφ|εικόν|εικον",
    "صورة|صوره|صور|فوتو",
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

const getSignificantTokens = (text) =>
  text.split(" ").filter((token) => token.length > 2);

const isImageRequest = (message) =>
  typeof message === "string" && IMAGE_REQUEST_PATTERN.test(message);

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
  for (let index = conversationHistory.length - 1; index >= 0; index -= 1) {
    const entry = conversationHistory[index];

    if (!entry || typeof entry.content !== "string") {
      continue;
    }

    const matches = findMenuItemsInText(entry.content, menu);

    if (matches.length) {
      return matches;
    }
  }

  return [];
};

const matchMenuItemsByName = (names, menu) => {
  const menuByName = new Map(
    menu.map((item) => [normalizeText(item.name), item]),
  );

  return names
    .map((name) => menuByName.get(normalizeText(name)))
    .filter(Boolean);
};

const dedupeImages = (images) => [
  ...new Map(images.map((image) => [image.url, image])).values(),
];

const buildImageContext = (requestedItems, images) => {
  if (!requestedItems.length) {
    return "IMAGE ATTACHMENTS:\nNo uploaded image could be matched to the customer's request. Politely tell the customer that no image is available and suggest asking restaurant staff.";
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
      `The backend is attaching these uploaded menu images: ${availableNames.join(
        ", ",
      )}. Tell the customer you are showing the image(s). Do not output image URLs.`,
    );
  }

  if (missingNames.length) {
    parts.push(
      `No uploaded image is available for: ${missingNames.join(
        ", ",
      )}. Politely tell the customer and suggest asking restaurant staff.`,
    );
  }

  return `IMAGE ATTACHMENTS:\n${parts.join("\n")}`;
};

const getMenuImages = async ({
  message,
  conversationHistory = [],
  menu = [],
}) => {
  if (!isImageRequest(message)) {
    return { images: [], context: "" };
  }

  let requestedItems = findMenuItemsInText(message, menu);

  if (!requestedItems.length) {
    requestedItems = findRecentMenuItems(conversationHistory, menu);
  }

  if (!requestedItems.length) {
    const identifiedNames = await identifyMenuItems({
      menu,
      message,
      conversationHistory,
    });

    requestedItems = matchMenuItemsByName(identifiedNames, menu);
  }

  const images = dedupeImages(
    requestedItems
      .map((item) => ({
        url: typeof item.imageUrl === "string" ? item.imageUrl.trim() : "",
        alt: item.name,
      }))
      .filter((image) => image.url),
  );

  return {
    images,
    context: buildImageContext(requestedItems, images),
  };
};

export {
  getMenuImages,
  isImageRequest,
  findMenuItemsInText,
  normalizeText,
};
