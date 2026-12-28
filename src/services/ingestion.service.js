import Menu from "../models/Menu.js";
import RestaurantInfo from "../models/RestaurantInfo.js";
import KnowledgeChunk from "../models/KnowledgeChunk.js";
import { embedText, getEmbeddingConfig } from "./embedding.service.js";
import { ragConfig } from "../config/rag.config.js";
import {
  SOURCE_TYPES,
  buildMenuItemChunk,
  buildRestaurantInfoChunks,
  computeContentHash,
  splitIntoChunks,
} from "./knowledge-document.service.js";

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
