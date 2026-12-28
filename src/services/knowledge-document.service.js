import crypto from "node:crypto";

import { ragConfig } from "../config/rag.config.js";

const SOURCE_TYPES = Object.freeze({
  MENU_ITEM: "menu_item",
  RESTAURANT_INFO: "restaurant_info",
});

const normalizeWhitespace = (value) =>
  String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const hasText = (value) => typeof value === "string" && value.trim().length > 0;

const listOrNone = (value) => {
  if (!Array.isArray(value)) return "Not specified";
  const items = value.map((item) => normalizeWhitespace(item)).filter(Boolean);
  return items.length ? items.join(", ") : "Not specified";
};

const boolLabel = (value) => {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Not specified";
};

const formatMoney = (price, currency) => {
  if (price === null || price === undefined || price === "") return "Not specified";
  const n = Number(price);
  if (!Number.isFinite(n)) return "Not specified";
  const cur = hasText(currency) ? String(currency).trim() : "EGP";
  return `${n} ${cur}`;
};

const computeContentHash = (content) =>
  crypto.createHash("sha256").update(String(content || ""), "utf8").digest("hex");

const splitIntoChunks = (text, { maxChars = ragConfig.maxChunkChars, overlapChars = ragConfig.chunkOverlapChars } = {}) => {
  const normalized = normalizeWhitespace(text);
  const safeMaxChars = Math.max(1, Math.floor(Number(maxChars) || ragConfig.maxChunkChars));
  const safeOverlapChars = Math.min(
    Math.max(0, Math.floor(Number(overlapChars) || 0)),
    Math.floor(safeMaxChars / 2),
  );
  if (!normalized) return [];
  if (normalized.length <= safeMaxChars) return [normalized];

  const paragraphs = normalized.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
  const chunks = [];
  let current = "";

  const pushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = "";
  };

  for (const paragraph of paragraphs) {
    if (!current) {
      if (paragraph.length <= safeMaxChars) {
        current = paragraph;
      } else {
        let remaining = paragraph;
        while (remaining.length > safeMaxChars) {
          let cut = remaining.lastIndexOf(". ", safeMaxChars);
          if (cut < Math.floor(safeMaxChars * 0.5)) cut = remaining.lastIndexOf(" ", safeMaxChars);
          if (cut < Math.floor(safeMaxChars * 0.5)) cut = safeMaxChars;
          chunks.push(remaining.slice(0, cut + 1).trim());
          const overlapStart = Math.max(0, cut + 1 - safeOverlapChars);
          remaining = remaining.slice(overlapStart).trim();
        }
        if (remaining.trim()) current = remaining.trim();
      }
      continue;
    }

    const candidate = `${current}\n\n${paragraph}`;
    if (candidate.length <= safeMaxChars) {
      current = candidate;
    } else {
      pushCurrent();
      if (paragraph.length <= safeMaxChars) {
        current = paragraph;
      } else {
        let remaining = paragraph;
        while (remaining.length > safeMaxChars) {
          let cut = remaining.lastIndexOf(". ", safeMaxChars);
          if (cut < Math.floor(safeMaxChars * 0.5)) cut = remaining.lastIndexOf(" ", safeMaxChars);
          if (cut < Math.floor(safeMaxChars * 0.5)) cut = safeMaxChars;
          chunks.push(remaining.slice(0, cut + 1).trim());
          const overlapStart = Math.max(0, cut + 1 - safeOverlapChars);
          remaining = remaining.slice(overlapStart).trim();
        }
        current = remaining.trim();
      }
    }
  }

  pushCurrent();
  return chunks;
};

const buildMenuItemChunk = (item) => {
  const name = normalizeWhitespace(item?.name);
  if (!name) return null;

  const category = normalizeWhitespace(item?.category) || "Not specified";
  const course = normalizeWhitespace(item?.course) || "Not specified";
  const description = normalizeWhitespace(item?.description) || "Not specified";
  const ingredients = listOrNone(item?.ingredients);
  const prep = item?.preparation || {};
  const dietary = item?.dietary || {};
  const chars = item?.characteristics || {};
  const allergens = item?.allergens || {};

  const lines = [
    `Menu item: ${name}`,
    `Category: ${category}`,
    `Course: ${course}`,
    `Description: ${description}`,
    `Ingredients: ${ingredients}`,
    `Preparation method: ${hasText(prep.method) ? prep.method : "Not specified"}`,
    `Preparation sauce: ${hasText(prep.sauce) ? prep.sauce : "Not specified"}`,
    `Preparation cooking style: ${hasText(prep.cookingStyle) ? prep.cookingStyle : "Not specified"}`,
    `Dietary - vegetarian: ${boolLabel(dietary.vegetarian)}`,
    `Dietary - vegan: ${boolLabel(dietary.vegan)}`,
    `Dietary - gluten free: ${boolLabel(dietary.glutenFree)}`,
    `Dietary - dairy free: ${boolLabel(dietary.dairyFree)}`,
    `Dietary - low carb: ${boolLabel(dietary.lowCarb)}`,
    `Flavor notes: ${listOrNone(chars.flavor)}`,
    `Texture: ${listOrNone(chars.texture)}`,
    `Portion size: ${hasText(chars.portionSize) ? chars.portionSize : "Not specified"}`,
    `Heaviness: ${hasText(chars.heaviness) ? chars.heaviness : "Not specified"}`,
    `Allergens - contains: ${listOrNone(allergens.contains)}`,
    `Allergens - may contain: ${listOrNone(allergens.mayContain)}`,
    `Allergen information verified: ${boolLabel(allergens.verified)}`,
    // Keep price/availability in text for semantic context, but chat must still verify exact facts from DB.
    `Price (verify from menu database for exact answer): ${formatMoney(item?.price, item?.currency)}`,
    `Currently available (verify from menu database for exact answer): ${boolLabel(item?.available)}`,
  ];

  const content = normalizeWhitespace(lines.join("\n"));
  return {
    sourceType: SOURCE_TYPES.MENU_ITEM,
    sourceId: String(item?._id),
    chunkIndex: 0,
    title: name,
    content,
    contentHash: computeContentHash(content),
    metadata: {
      menuItemId: String(item?._id),
      name,
      category,
      course: hasText(item?.course) ? item.course : null,
      available: item?.available === true,
      price: Number.isFinite(Number(item?.price)) ? Number(item.price) : null,
      currency: hasText(item?.currency) ? item.currency : null,
    },
  };
};

const formatWorkingHoursLines = (workingHours = []) => {
  if (!Array.isArray(workingHours) || workingHours.length === 0) {
    return ["Working hours: Not specified."];
  }
  const lines = ["Working hours:"];
  for (const item of workingHours) {
    if (!item) continue;
    const day = hasText(item.day) ? item.day : "Unknown day";
    if (item.isClosed) {
      lines.push(`- ${day}: Closed`);
    } else {
      const open = hasText(item.open) ? item.open : "Not specified";
      const close = hasText(item.close) ? item.close : "Not specified";
      lines.push(`- ${day}: ${open} - ${close}`);
    }
  }
  return lines;
};

const formatActivity = (activity) => {
  if (!activity) return null;
  const name = normalizeWhitespace(activity.name) || "Activity";
  const day = hasText(activity.day) ? activity.day : "Not specified";
  const lines = [`Activity: ${name}`, `Day: ${day} (weekly recurring)`];
  if (hasText(activity.description)) lines.push(`Description: ${normalizeWhitespace(activity.description)}`);
  lines.push(`Start time: ${hasText(activity.startTime) ? activity.startTime : "Not specified"}`);
  lines.push(`End time: ${hasText(activity.endTime) ? activity.endTime : "Not specified"}`);
  const details = activity.details || {};
  lines.push(`Performer: ${hasText(details.performer) ? details.performer : "Not specified"}`);
  lines.push(`Music type: ${hasText(details.musicType) ? details.musicType : "Not specified"}`);
  lines.push(`Atmosphere: ${hasText(details.atmosphere) ? details.atmosphere : "Not specified"}`);
  lines.push(`Entrance fee: ${Number(details.entranceFee) > 0 ? details.entranceFee : "Free / not specified"}`);
  lines.push(`Reservation required: ${boolLabel(details.reservationRequired)}`);
  if (hasText(details.additionalInfo)) lines.push(`Additional info: ${normalizeWhitespace(details.additionalInfo)}`);
  lines.push(`Active: ${boolLabel(activity.isActive !== false)}`);
  return lines.join("\n");
};

const formatEvent = (event) => {
  if (!event) return null;
  const name = normalizeWhitespace(event.name) || "Event";
  const dateValue = event.date ? new Date(event.date) : null;
  const dateLabel = dateValue && !Number.isNaN(dateValue.getTime())
    ? dateValue.toISOString().slice(0, 10)
    : "Not specified";
  const lines = [`Event: ${name}`, `Date: ${dateLabel}`];
  if (hasText(event.description)) lines.push(`Description: ${normalizeWhitespace(event.description)}`);
  lines.push(`Start time: ${hasText(event.startTime) ? event.startTime : "Not specified"}`);
  lines.push(`End time: ${hasText(event.endTime) ? event.endTime : "Not specified"}`);
  const details = event.details || {};
  lines.push(`Performer: ${hasText(details.performer) ? details.performer : "Not specified"}`);
  lines.push(`Music type: ${hasText(details.musicType) ? details.musicType : "Not specified"}`);
  lines.push(`Entrance fee: ${Number(details.entranceFee) > 0 ? details.entranceFee : "Free / not specified"}`);
  lines.push(`Reservation required: ${boolLabel(details.reservationRequired)}`);
  if (hasText(details.additionalInfo)) lines.push(`Additional info: ${normalizeWhitespace(details.additionalInfo)}`);
  lines.push(`Active: ${boolLabel(event.isActive !== false)}`);
  return lines.join("\n");
};

const buildRestaurantInfoChunks = (restaurantInfo) => {
  if (!restaurantInfo) return [];

  const sourceId = String(restaurantInfo._id || restaurantInfo.restaurantId || "restaurant-info");
  const restaurantLabel = hasText(restaurantInfo.restaurantId)
    ? normalizeWhitespace(restaurantInfo.restaurantId)
    : "Athena";

  const chunks = [];

  const hoursContent = normalizeWhitespace([
    `Restaurant: ${restaurantLabel}`,
    "Information type: Working hours",
    ...formatWorkingHoursLines(restaurantInfo.workingHours),
    "Note: Use these hours for questions about opening/closing times and whether the restaurant is open.",
  ].join("\n"));
  chunks.push({
    sourceType: SOURCE_TYPES.RESTAURANT_INFO,
    sourceId,
    chunkIndex: 0,
    title: "Restaurant working hours",
    content: hoursContent,
    contentHash: computeContentHash(hoursContent),
    metadata: { kind: "working_hours", restaurantKey: restaurantLabel },
  });

  const activeActivities = (Array.isArray(restaurantInfo.recurringActivities) ? restaurantInfo.recurringActivities : [])
    .filter((item) => item && item.isActive !== false);

  const activitiesContent = activeActivities.length
    ? normalizeWhitespace([
        `Restaurant: ${restaurantLabel}`,
        "Information type: Recurring weekly activities",
        "These activities happen every week on the specified day unless stated otherwise.",
        ...activeActivities.map((activity) => formatActivity(activity)).filter(Boolean),
      ].join("\n\n"))
    : normalizeWhitespace([
        `Restaurant: ${restaurantLabel}`,
        "Information type: Recurring weekly activities",
        "No recurring weekly activities are currently listed.",
      ].join("\n"));

  const activityChunks = splitIntoChunks(activitiesContent);
  for (const [index, content] of activityChunks.entries()) {
    chunks.push({
      sourceType: SOURCE_TYPES.RESTAURANT_INFO,
      sourceId,
      chunkIndex: 1 + index,
      title: index === 0 ? "Restaurant recurring activities" : `Restaurant recurring activities (part ${index + 1})`,
      content,
      contentHash: computeContentHash(content),
      metadata: { kind: "recurring_activities", restaurantKey: restaurantLabel },
    });
  }

  const activeEvents = (Array.isArray(restaurantInfo.events) ? restaurantInfo.events : [])
    .filter((item) => item && item.isActive !== false);
  const eventsContent = activeEvents.length
    ? normalizeWhitespace([
        `Restaurant: ${restaurantLabel}`,
        "Information type: Special events",
        ...activeEvents.map((event) => formatEvent(event)).filter(Boolean),
      ].join("\n\n"))
    : normalizeWhitespace([
        `Restaurant: ${restaurantLabel}`,
        "Information type: Special events",
        "No special events are currently listed.",
      ].join("\n"));

  const eventBaseIndex = 1 + activityChunks.length;
  for (const [index, content] of splitIntoChunks(eventsContent).entries()) {
    chunks.push({
      sourceType: SOURCE_TYPES.RESTAURANT_INFO,
      sourceId,
      chunkIndex: eventBaseIndex + index,
      title: index === 0 ? "Restaurant special events" : `Restaurant special events (part ${index + 1})`,
      content,
      contentHash: computeContentHash(content),
      metadata: { kind: "special_events", restaurantKey: restaurantLabel },
    });
  }

  return chunks;
};



export {
  SOURCE_TYPES,
  buildMenuItemChunk,
  buildRestaurantInfoChunks,
  computeContentHash,
  splitIntoChunks,
};
