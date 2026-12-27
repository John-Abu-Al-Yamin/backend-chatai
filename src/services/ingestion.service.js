import crypto from "node:crypto";

import Menu from "../models/Menu.js";
import RestaurantInfo from "../models/RestaurantInfo.js";
import KnowledgeChunk from "../models/KnowledgeChunk.js";
import { embedText, getEmbeddingConfig } from "./embedding.service.js";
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

const getExistingChunksByKey = async ({ sourceType, sourceIds }) => {
  const query = { sourceType };
  if (Array.isArray(sourceIds) && sourceIds.length > 0) {
    query.sourceId = { $in: sourceIds.map(String) };
  }
  const existing = await KnowledgeChunk.find(query)
    .select("sourceType sourceId chunkIndex contentHash embeddingModel embeddingDimensions")
    .lean();
  const map = new Map();
  for (const chunk of existing) {
    map.set(`${chunk.sourceType}:${chunk.sourceId}:${chunk.chunkIndex}`, chunk);
  }
  return map;
};

const sameEmbeddingConfig = (existing, embeddingConfig) =>
  existing &&
  existing.embeddingModel === embeddingConfig.model &&
  Number(existing.embeddingDimensions) === Number(embeddingConfig.dimensions);

const upsertChunk = async (chunk, embeddingConfig) => {
  const now = new Date();
  const payload = {
    ...chunk,
    embeddingModel: embeddingConfig.model,
    embeddingDimensions: embeddingConfig.dimensions,
    isActive: true,
    updatedAt: now,
  };

  const result = await KnowledgeChunk.updateOne(
    {
      sourceType: chunk.sourceType,
      sourceId: chunk.sourceId,
      chunkIndex: chunk.chunkIndex,
    },
    {
      $set: payload,
      $setOnInsert: { createdAt: now },
    },
    { upsert: true },
  );

  if (result.upsertedCount > 0) return "created";
  if (result.modifiedCount > 0) return "updated";
  return "unchanged";
};

const deleteStaleChunks = async ({ sourceType, sourceId, keepChunkIndexes }) => {
  const keep = Array.isArray(keepChunkIndexes) ? keepChunkIndexes : [];
  const result = await KnowledgeChunk.deleteMany({
    sourceType,
    sourceId: String(sourceId),
    chunkIndex: { $nin: keep },
  });
  return result.deletedCount || 0;
};

const syncChunks = async (desiredChunks, { dryRun = false } = {}) => {
  const summary = {
    sourceType: desiredChunks[0]?.sourceType || null,
    total: desiredChunks.length,
    created: 0,
    updated: 0,
    skipped: 0,
    deleted: 0,
    embedded: 0,
    errors: [],
  };
  if (!Array.isArray(desiredChunks) || desiredChunks.length === 0) {
    return summary;
  }

  const embeddingConfig = getEmbeddingConfig();
  const sourceType = desiredChunks[0]?.sourceType;
  const sourceIds = [...new Set(desiredChunks.map((chunk) => String(chunk.sourceId)))];
  const existingByKey = await getExistingChunksByKey({ sourceType, sourceIds });

  for (const chunk of desiredChunks) {
    const key = `${chunk.sourceType}:${chunk.sourceId}:${chunk.chunkIndex}`;
    const existing = existingByKey.get(key);
    const canSkip =
      existing &&
      existing.contentHash === chunk.contentHash &&
      sameEmbeddingConfig(existing, embeddingConfig);

    if (canSkip) {
      summary.skipped += 1;
      continue;
    }

    try {
      if (!dryRun) {
        const embedding = await embedText({
          text: chunk.content,
          taskType: ragConfig.embeddingTaskDocument,
          title: chunk.title,
          model: embeddingConfig.model,
          outputDimensionality: embeddingConfig.dimensions,
        });
        summary.embedded += 1;
        const outcome = await upsertChunk(
          {
            ...chunk,
            embedding: embedding.values,
          },
          embeddingConfig,
        );
        summary[outcome] += 1;
      } else {
        summary.embedded += 1;
        summary.updated += 1;
      }
    } catch (error) {
      summary.errors.push({
        sourceType: chunk.sourceType,
        sourceId: chunk.sourceId,
        chunkIndex: chunk.chunkIndex,
        message: error?.message || "Unknown ingestion error",
      });
      console.error("[ingestion] Failed to sync chunk", {
        sourceType: chunk.sourceType,
        sourceId: chunk.sourceId,
        chunkIndex: chunk.chunkIndex,
        message: error?.message,
      });
    }
  }

  if (!dryRun) {
    const desiredBySource = new Map();
    for (const chunk of desiredChunks) {
      const list = desiredBySource.get(String(chunk.sourceId)) || [];
      list.push(chunk.chunkIndex);
      desiredBySource.set(String(chunk.sourceId), list);
    }
    for (const [sourceId, keepChunkIndexes] of desiredBySource.entries()) {
      summary.deleted += await deleteStaleChunks({ sourceType, sourceId, keepChunkIndexes });
    }
  }

  return summary;
};

const syncMenuItem = async (menuItemOrId, options = {}) => {
  const menuItem =
    menuItemOrId && typeof menuItemOrId === "object" && menuItemOrId._id
      ? menuItemOrId
      : await Menu.findById(menuItemOrId).lean();

  if (!menuItem) {
    const sourceId = String(menuItemOrId?._id || menuItemOrId || "");
    if (!sourceId) return { sourceType: SOURCE_TYPES.MENU_ITEM, total: 0, created: 0, updated: 0, skipped: 0, deleted: 0, embedded: 0, errors: [] };
    const deleted = await deleteMenuItemChunks(sourceId);
    return { sourceType: SOURCE_TYPES.MENU_ITEM, total: 0, created: 0, updated: 0, skipped: 0, deleted, embedded: 0, errors: [] };
  }

  const chunk = buildMenuItemChunk(menuItem);
  if (!chunk) {
    return { sourceType: SOURCE_TYPES.MENU_ITEM, total: 0, created: 0, updated: 0, skipped: 0, deleted: 0, embedded: 0, errors: [{ message: "Menu item has no usable content." }] };
  }

  const summary = await syncChunks([chunk], options);
  // Ensure only the single current chunk exists for this menu item.
  if (!options.dryRun) {
    summary.deleted += await deleteStaleChunks({
      sourceType: SOURCE_TYPES.MENU_ITEM,
      sourceId: chunk.sourceId,
      keepChunkIndexes: [0],
    });
  }
  return summary;
};

const deleteMenuItemChunks = async (menuItemId) => {
  const result = await KnowledgeChunk.deleteMany({
    sourceType: SOURCE_TYPES.MENU_ITEM,
    sourceId: String(menuItemId),
  });
  return result.deletedCount || 0;
};

const syncRestaurantInfo = async (restaurantInfoOrId, options = {}) => {
  const restaurantInfo =
    restaurantInfoOrId && typeof restaurantInfoOrId === "object" && (restaurantInfoOrId.workingHours || restaurantInfoOrId.recurringActivities || restaurantInfoOrId.events)
      ? restaurantInfoOrId
      : await RestaurantInfo.findById(restaurantInfoOrId).lean();

  const target = restaurantInfo || await RestaurantInfo.findOne({}).lean();
  if (!target) {
    return { sourceType: SOURCE_TYPES.RESTAURANT_INFO, total: 0, created: 0, updated: 0, skipped: 0, deleted: 0, embedded: 0, errors: [{ message: "No restaurant info found." }] };
  }

  const chunks = buildRestaurantInfoChunks(target);
  const summary = await syncChunks(chunks, options);
  if (!options.dryRun) {
    summary.deleted += await deleteStaleChunks({
      sourceType: SOURCE_TYPES.RESTAURANT_INFO,
      sourceId: String(target._id || target.restaurantId || "restaurant-info"),
      keepChunkIndexes: chunks.map((c) => c.chunkIndex),
    });
  }
  return summary;
};

const deleteRestaurantInfoChunks = async (restaurantInfoId) => {
  const result = await KnowledgeChunk.deleteMany({
    sourceType: SOURCE_TYPES.RESTAURANT_INFO,
    sourceId: String(restaurantInfoId),
  });
  return result.deletedCount || 0;
};

const ingestAllMenuItems = async (options = {}) => {
  const items = await Menu.find({}).lean();
  const chunks = items.map(buildMenuItemChunk).filter(Boolean);
  const summary = await syncChunks(chunks, options);

  if (!options.dryRun) {
    const keepIds = new Set(chunks.map((chunk) => String(chunk.sourceId)));
    const existing = await KnowledgeChunk.find({ sourceType: SOURCE_TYPES.MENU_ITEM }).select("sourceId").lean();
    const staleIds = [...new Set(existing.map((c) => String(c.sourceId)).filter((id) => !keepIds.has(id)))];
    for (const sourceId of staleIds) {
      summary.deleted += await deleteMenuItemChunks(sourceId);
    }
  }

  summary.menuItems = items.length;
  return summary;
};

const ingestRestaurantKnowledge = async (options = {}) => {
  const restaurantInfo = await RestaurantInfo.findOne({}).lean();
  if (!restaurantInfo) {
    return { sourceType: SOURCE_TYPES.RESTAURANT_INFO, total: 0, created: 0, updated: 0, skipped: 0, deleted: 0, embedded: 0, errors: [{ message: "No restaurant info found." }] };
  }
  return syncRestaurantInfo(restaurantInfo, options);
};

const ingestAllKnowledge = async (options = {}) => {
  const [menu, restaurant] = await Promise.all([
    ingestAllMenuItems(options),
    ingestRestaurantKnowledge(options),
  ]);
  return {
    menu,
    restaurant,
    totals: {
      created: (menu.created || 0) + (restaurant.created || 0),
      updated: (menu.updated || 0) + (restaurant.updated || 0),
      skipped: (menu.skipped || 0) + (restaurant.skipped || 0),
      deleted: (menu.deleted || 0) + (restaurant.deleted || 0),
      embedded: (menu.embedded || 0) + (restaurant.embedded || 0),
      errors: (menu.errors?.length || 0) + (restaurant.errors?.length || 0),
    },
  };
};

export {
  SOURCE_TYPES,
  buildMenuItemChunk,
  buildRestaurantInfoChunks,
  computeContentHash,
  splitIntoChunks,
  syncMenuItem,
  deleteMenuItemChunks,
  syncRestaurantInfo,
  deleteRestaurantInfoChunks,
  ingestAllMenuItems,
  ingestRestaurantKnowledge,
  ingestAllKnowledge,
};
