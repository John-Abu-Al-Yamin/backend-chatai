import test from "node:test";
import assert from "node:assert/strict";

import { ragConfig } from "../src/config/rag.config.js";
import {
  buildVectorSearchStage,
  dedupeChunks,
  formatRetrievedContext,
  retrieveRelevantKnowledge,
} from "../src/services/rag.service.js";

const makeChunk = (overrides = {}) => ({
  _id: overrides._id || "chunk-1",
  sourceType: "menu_item",
  sourceId: "menu-1",
  chunkIndex: 0,
  title: "Moussaka",
  content: "Menu item: Moussaka\nDescription: Layered eggplant and beef.",
  metadata: { menuItemId: "menu-1" },
  score: 0.91,
  ...overrides,
});

test("buildVectorSearchStage uses configured index, embedding path, and safe filters", () => {
  const stage = buildVectorSearchStage({
    queryVector: [0.1, 0.2, 0.3],
    indexName: ragConfig.vectorIndexName,
    numCandidates: 80,
    limit: 5,
    sourceType: "menu_item",
  });

  assert.deepEqual(stage, {
    $vectorSearch: {
      index: ragConfig.vectorIndexName,
      path: "embedding",
      queryVector: [0.1, 0.2, 0.3],
      numCandidates: 80,
      limit: 5,
      filter: { isActive: true, sourceType: "menu_item" },
    },
  });
});

test("formatRetrievedContext preserves key fields and excludes embeddings/internal noise", () => {
  const context = formatRetrievedContext([
    makeChunk({ score: 0.9123 }),
  ], { maxChunks: 3, maxChars: 1000 });

  assert.match(context, /RETRIEVED RESTAURANT KNOWLEDGE/);
  assert.match(context, /Moussaka/);
  assert.match(context, /source: menu_item/);
  assert.match(context, /relevance: 0.912/);
  assert.match(context, /Layered eggplant and beef/);
  assert.doesNotMatch(context, /embedding/);
});

test("formatRetrievedContext dedupes and respects max chunk limit", () => {
  const chunks = [
    makeChunk({ _id: "1", title: "A", content: "same content", score: 0.9 }),
    makeChunk({ _id: "2", title: "A duplicate", content: "same content", score: 0.89 }),
    makeChunk({ _id: "3", title: "B", content: "different content", sourceId: "menu-2", score: 0.88 }),
  ];

  const deduped = dedupeChunks(chunks);
  assert.equal(deduped.length, 2);

  const context = formatRetrievedContext(chunks, { maxChunks: 1, maxChars: 1000 });
  assert.match(context, /\[1\]/);
  assert.doesNotMatch(context, /\[2\]/);
});

test("retrieveRelevantKnowledge returns relevant chunks on success", async () => {
  let embedArgs;
  let aggregatePipeline;

  const result = await retrieveRelevantKnowledge("What is in moussaka?", {
    minScore: 0.5,
    topK: 3,
    maxContextChunks: 2,
    sourceType: "menu_item",
    _ensureVectorIndexReady: async () => ({ ok: true }),
    _embedText: async (args) => {
      embedArgs = args;
      return { values: [0.1, 0.2], model: ragConfig.embeddingModel, dimensions: ragConfig.embeddingDimensions };
    },
    _aggregate: async (pipeline) => {
      aggregatePipeline = pipeline;
      return [
        makeChunk({ _id: "1", score: 0.93 }),
        makeChunk({ _id: "2", sourceId: "menu-2", title: "Pastitsio", content: "Pasta dish", score: 0.8 }),
      ];
    },
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, "ok");
  assert.equal(result.chunks.length, 2);
  assert.match(result.context, /Moussaka/);
  assert.match(result.context, /Pastitsio/);
  assert.equal(embedArgs.taskType, ragConfig.embeddingTaskQuery);
  assert.equal(embedArgs.model, ragConfig.embeddingModel);
  assert.equal(embedArgs.outputDimensionality, ragConfig.embeddingDimensions);
  assert.equal(aggregatePipeline[0].$vectorSearch.index, ragConfig.vectorIndexName);
  assert.equal(aggregatePipeline[0].$vectorSearch.path, "embedding");
  assert.deepEqual(aggregatePipeline[0].$vectorSearch.filter, { isActive: true, sourceType: "menu_item" });
});

test("retrieveRelevantKnowledge applies minScore and maxContextChunks", async () => {
  const result = await retrieveRelevantKnowledge("vegetarian options", {
    minScore: 0.8,
    topK: 5,
    maxContextChunks: 1,
    _ensureVectorIndexReady: async () => ({ ok: true }),
    _embedText: async () => ({ values: [0.1], model: "m", dimensions: 768 }),
    _aggregate: async () => [
      makeChunk({ _id: "1", title: "High", score: 0.91 }),
      makeChunk({ _id: "2", sourceId: "menu-2", title: "Low", content: "low score", score: 0.2 }),
      makeChunk({ _id: "3", sourceId: "menu-3", title: "Mid", content: "mid score", score: 0.85 }),
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.chunks.length, 1);
  assert.equal(result.chunks[0].title, "High");
  assert.equal(result.meta.retrievedCount, 3);
  assert.equal(result.meta.filteredCount, 2);
  assert.equal(result.meta.returnedCount, 1);
});

test("retrieveRelevantKnowledge returns empty result when nothing relevant is found", async () => {
  const result = await retrieveRelevantKnowledge("unknown question", {
    minScore: 0.9,
    _ensureVectorIndexReady: async () => ({ ok: true }),
    _embedText: async () => ({ values: [0.1], model: "m", dimensions: 768 }),
    _aggregate: async () => [makeChunk({ score: 0.2 })],
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, "no_relevant_results");
  assert.deepEqual(result.chunks, []);
  assert.equal(result.context, "");
});

test("retrieveRelevantKnowledge handles invalid question without calling dependencies", async () => {
  let called = false;
  const deps = {
    _ensureVectorIndexReady: async () => { called = true; },
    _embedText: async () => { called = true; },
    _aggregate: async () => { called = true; return []; },
  };

  const result = await retrieveRelevantKnowledge("   ", deps);

  assert.equal(result.ok, false);
  assert.equal(result.reason, "invalid_question");
  assert.equal(called, false);
  assert.match(result.error.message, /required/i);
});

test("retrieveRelevantKnowledge handles embedding failures safely", async () => {
  const result = await retrieveRelevantKnowledge("hours?", {
    _ensureVectorIndexReady: async () => ({ ok: true }),
    _embedText: async () => { throw new Error("embedding down"); },
    _aggregate: async () => [],
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "retrieval_error");
  assert.equal(result.chunks.length, 0);
  assert.match(result.error.message, /embedding down/);
});

test("retrieveRelevantKnowledge handles vector search failures safely", async () => {
  const result = await retrieveRelevantKnowledge("hours?", {
    _ensureVectorIndexReady: async () => ({ ok: true }),
    _embedText: async () => ({ values: [0.1], model: "m", dimensions: 768 }),
    _aggregate: async () => { throw new Error("vector search failed"); },
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "retrieval_error");
  assert.deepEqual(result.chunks, []);
  assert.match(result.error.message, /vector search failed/);
});
