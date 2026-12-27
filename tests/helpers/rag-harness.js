import crypto from "node:crypto";

import mongoose from "mongoose";

import { ai } from "../../src/config/ai.config.js";
import { ragConfig } from "../../src/config/rag.config.js";
import KnowledgeChunk from "../../src/models/KnowledgeChunk.js";
import Menu from "../../src/models/Menu.js";
import RestaurantInfo from "../../src/models/RestaurantInfo.js";
import Conversation from "../../src/models/conversation.model.js";

const stripFunctions = (value) => {
  if (typeof value === "function") return undefined;
  if (Array.isArray(value)) return value.map(stripFunctions).filter((item) => item !== undefined);
  if (value && typeof value === "object" && !(value instanceof Date) && !(value instanceof RegExp)) {
    const out = {};
    for (const [key, entry] of Object.entries(value)) {
      const clean = stripFunctions(entry);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  return value;
};

const clone = (value) => (value === undefined ? undefined : structuredClone(stripFunctions(value)));

const getPath = (doc, path) =>
  String(path || "").split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), doc);

const matchCondition = (value, condition) => {
  if (condition && typeof condition === "object" && !Array.isArray(condition) && !(condition instanceof RegExp)) {
    const operators = Object.keys(condition).filter((key) => key.startsWith("$"));
    if (operators.length > 0) {
      return operators.every((op) => {
        const expected = condition[op];
        if (op === "$in") return Array.isArray(expected) && expected.some((item) => String(item) === String(value));
        if (op === "$nin") return Array.isArray(expected) && !expected.some((item) => String(item) === String(value));
        if (op === "$regex") {
          const regex = expected instanceof RegExp ? expected : new RegExp(String(expected), condition.$options || "");
          return Array.isArray(value)
            ? value.some((entry) => regex.test(String(entry)))
            : regex.test(String(value ?? ""));
        }
        if (op === "$elemMatch") return Array.isArray(value) && value.some((entry) => matchCondition(entry, expected));
        if (op === "$ne") return String(value) !== String(expected);
        return false;
      });
    }
  }
  if (condition instanceof RegExp) return condition.test(String(value ?? ""));
  if (value instanceof Date || condition instanceof Date) return String(value) === String(condition);
  if (typeof value === "object" && value !== null) return JSON.stringify(value) === JSON.stringify(condition);
  return String(value) === String(condition);
};

const matchDoc = (doc, query = {}) => {
  if (!query || typeof query !== "object") return true;
  return Object.entries(query).every(([key, condition]) => {
    if (key === "$or" && Array.isArray(condition)) {
      return condition.length === 0 || condition.some((clause) => matchDoc(doc, clause));
    }
    if (key === "$and" && Array.isArray(condition)) {
      return condition.every((clause) => matchDoc(doc, clause));
    }
    return matchCondition(getPath(doc, key), condition);
  });
};

const projectDoc = (doc, fields) => {
  if (!fields || typeof fields !== "string") return clone(doc);
  const included = fields.split(/\s+/).filter(Boolean);
  const out = {};
  for (const field of included) {
    const value = getPath(doc, field);
    if (value !== undefined) out[field] = clone(value);
  }
  if (!included.includes("_id") && doc._id !== undefined) out._id = doc._id;
  return out;
};

const cosineSimilarity = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const x = Number(a[i]);
    const y = Number(b[i]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

class FakeQuery {
  constructor(executor, store, modelName, { single = false } = {}) {
    this.executor = executor;
    this.store = store;
    this.modelName = modelName;
    this.single = single;
    this.fields = null;
    this.sortSpec = null;
    this.limitCount = null;
  }

  select(fields) {
    this.fields = fields;
    return this;
  }

  sort(spec) {
    this.sortSpec = spec;
    return this;
  }

  limit(count) {
    this.limitCount = Number(count);
    return this;
  }

  async lean() {
    let docs = await this.executor();
    if (this.single) {
      return docs.length ? projectDoc(docs[0], this.fields) : null;
    }
    if (this.sortSpec) {
      const [[key, direction]] = Object.entries(this.sortSpec);
      docs = [...docs].sort((a, b) => {
        const av = getPath(a, key);
        const bv = getPath(b, key);
        return String(av).localeCompare(String(bv)) * (Number(direction) === -1 ? -1 : 1);
      });
    }
    if (Number.isFinite(this.limitCount)) docs = docs.slice(0, this.limitCount);
    return docs.map((doc) => projectDoc(doc, this.fields));
  }

  then(resolve, reject) {
    return this.lean().then(resolve, reject);
  }
}

const makeFakeModel = (Model, modelName, store, indexes = []) => {
  const originals = {
    find: Model.find,
    findOne: Model.findOne,
    findById: Model.findById,
    updateOne: Model.updateOne,
    deleteMany: Model.deleteMany,
    create: Model.create,
    aggregate: Model.aggregate,
    collection: Model.collection,
  };

  const saveDoc = (doc) => {
    if (!doc._id) doc._id = new mongoose.Types.ObjectId();
    const idx = store[modelName].findIndex((entry) => String(entry._id) === String(doc._id));
    if (idx === -1) {
      store[modelName].push(clone(doc));
    } else {
      store[modelName][idx] = clone(doc);
    }
    return doc;
  };

  const attachSave = (doc) => {
    doc.save = async () => {
      saveDoc(doc);
      return doc;
    };
    return doc;
  };

  Model.find = (query = {}) =>
    new FakeQuery(async () => store[modelName].filter((doc) => matchDoc(doc, query)).map((doc) => attachSave(clone(doc))), store, modelName);

  Model.findOne = (query = {}) =>
    new FakeQuery(async () => {
      const found = store[modelName].find((doc) => matchDoc(doc, query));
      return found ? [attachSave(clone(found))] : [];
    }, store, modelName, { single: true });

  Model.findById = (id) =>
    new FakeQuery(async () => {
      const found = store[modelName].find((doc) => String(doc._id) === String(id));
      return found ? [attachSave(clone(found))] : [];
    }, store, modelName, { single: true });

  Model.updateOne = async (filter, update = {}, options = {}) => {
    const idx = store[modelName].findIndex((doc) => matchDoc(doc, filter));
    const now = new Date();
    if (idx === -1) {
      if (!options.upsert) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
      const created = { ...filter, ...(update.$setOnInsert || {}), ...(update.$set || {}) };
      if (!created._id) created._id = new mongoose.Types.ObjectId();
      created.createdAt = update.$setOnInsert?.createdAt || now;
      created.updatedAt = update.$set?.updatedAt || now;
      store[modelName].push(clone(created));
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1, upsertedId: created._id };
    }
    const before = JSON.stringify(store[modelName][idx]);
    Object.assign(store[modelName][idx], update.$set || {});
    const modifiedCount = JSON.stringify(store[modelName][idx]) === before ? 0 : 1;
    return { matchedCount: 1, modifiedCount, upsertedCount: 0 };
  };

  Model.deleteMany = async (filter = {}) => {
    const before = store[modelName].length;
    store[modelName] = store[modelName].filter((doc) => !matchDoc(doc, filter));
    return { deletedCount: before - store[modelName].length };
  };

  Model.create = async (data) => attachSave(clone({ _id: new mongoose.Types.ObjectId(), ...data }));

  Model.aggregate = async (pipeline = []) => {
    const searchStage = pipeline.find((stage) => stage?.$vectorSearch);
    if (!searchStage) return [];
    const { queryVector, filter = {}, limit = 20 } = searchStage.$vectorSearch;
    const candidates = store[modelName]
      .filter((doc) => matchDoc(doc, filter))
      .map((doc) => ({ doc, score: cosineSimilarity(queryVector, doc.embedding) }))
      .filter(({ doc }) => Array.isArray(doc.embedding) && doc.embedding.length > 0 && Number.isFinite(cosineSimilarity(queryVector, doc.embedding)))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);

    const projectStage = pipeline.find((stage) => stage?.$project);
    return candidates.map(({ doc, score }) => {
      if (!projectStage) return { ...clone(doc), score };
      const out = {};
      for (const [key, value] of Object.entries(projectStage.$project)) {
        if (value === 1) {
          if (doc[key] !== undefined) out[key] = clone(doc[key]);
        } else if (value?.$meta === "vectorSearchScore") {
          out[key] = score;
        }
      }
      return out;
    });
  };

  Model.collection = {
    collectionName: modelName.toLowerCase(),
    listSearchIndexes: async () => ({ toArray: async () => clone(indexes) }),
  };

  return () => Object.assign(Model, originals);
};

const VECTOR_STOP_WORDS = new Set([
  "a", "an", "and", "are", "at", "be", "by", "can", "category", "course", "currently", "database", "description", "do", "does", "exact", "for", "from", "have", "how", "in", "information", "ingredients", "is", "it", "item", "menu", "method", "not", "of", "on", "or", "preparation", "price", "restaurant", "specified", "the", "this", "to", "type", "verify", "what", "with", "your",
]);

const deterministicVector = (text, dimensions = ragConfig.embeddingDimensions) => {
  const tokens = String(text || "")
    .slice(0, 240)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter((token) => token && !VECTOR_STOP_WORDS.has(token));

  const bucketCount = Math.min(24, dimensions);
  const values = new Array(dimensions).fill(0);
  for (const token of tokens) {
    const hash = crypto.createHash("sha1").update(token).digest();
    values[hash.readUInt32BE(0) % bucketCount] += 1;
  }
  if (tokens.length === 0) values[0] = 1;
  const norm = Math.sqrt(values.reduce((sum, value) => sum + value * value, 0)) || 1;
  return values.map((value) => value / norm);
};

const createRagHarness = (t, { indexes = [], embedContent } = {}) => {
  const store = {
    KnowledgeChunk: [],
    Menu: [],
    RestaurantInfo: [],
    Conversation: [],
  };

  const restores = [
    makeFakeModel(KnowledgeChunk, "KnowledgeChunk", store, indexes),
    makeFakeModel(Menu, "Menu", store),
    makeFakeModel(RestaurantInfo, "RestaurantInfo", store),
    makeFakeModel(Conversation, "Conversation", store),
  ];

  const originalEmbedContent = ai.models.embedContent;
  const embeddingCalls = [];
  ai.models.embedContent = async (args) => {
    embeddingCalls.push(args);
    if (embedContent) return embedContent(args, embeddingCalls.length);
    const values = deterministicVector(args?.contents, args?.config?.outputDimensionality || ragConfig.embeddingDimensions);
    return { embeddings: [{ values }] };
  };

  restores.push(() => {
    ai.models.embedContent = originalEmbedContent;
  });

  if (t && typeof t.after === "function") {
    t.after(() => restores.forEach((restore) => restore()));
  }

  return {
    store,
    embeddingCalls,
    restore: () => restores.forEach((restore) => restore()),
  };
};

export {
  createRagHarness,
  deterministicVector,
  matchDoc,
  cosineSimilarity,
};
