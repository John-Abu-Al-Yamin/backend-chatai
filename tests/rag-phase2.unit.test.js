import test from "node:test";
import assert from "node:assert/strict";

import KnowledgeChunk from "../src/models/KnowledgeChunk.js";
import { ragConfig } from "../src/config/rag.config.js";
import { normalizeVector, getEmbeddingConfig } from "../src/services/embedding.service.js";

test("KnowledgeChunk schema has required RAG fields and unique source key", () => {
  const paths = KnowledgeChunk.schema.paths;
  assert.ok(paths.sourceType);
  assert.ok(paths.sourceId);
  assert.ok(paths.chunkIndex);
  assert.ok(paths.title);
  assert.ok(paths.content);
  assert.ok(paths.contentHash);
  assert.ok(paths.embedding);
  assert.ok(paths.embeddingModel);
  assert.ok(paths.embeddingDimensions);

  assert.equal(paths.sourceType.options.required[0], true);
  assert.equal(paths.sourceId.options.required[0], true);
  assert.equal(paths.contentHash.options.required[0], true);

  const indexes = KnowledgeChunk.schema.indexes();
  const hasUniqueSourceIndex = indexes.some(([fields, options]) =>
    fields.sourceType === 1 &&
    fields.sourceId === 1 &&
    fields.chunkIndex === 1 &&
    options?.unique === true,
  );
  assert.equal(hasUniqueSourceIndex, true);
});

test("ragConfig exposes embedding/vector defaults", () => {
  assert.equal(ragConfig.embeddingModel, process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001");
  assert.equal(ragConfig.embeddingDimensions, Number(process.env.GEMINI_EMBEDDING_DIMENSIONS) || 768);
  assert.equal(ragConfig.embeddingTaskDocument, process.env.GEMINI_EMBEDDING_DOCUMENT_TASK || "RETRIEVAL_DOCUMENT");
  assert.equal(ragConfig.embeddingTaskQuery, process.env.GEMINI_EMBEDDING_QUERY_TASK || "RETRIEVAL_QUERY");
  assert.equal(typeof ragConfig.vectorIndexName, "string");
  assert.ok(ragConfig.retrievalTopK > 0);
});

test("normalizeVector normalizes non-unit vectors", () => {
  const normalized = normalizeVector([3, 4]);
  assert.equal(normalized.length, 2);
  assert.ok(Math.abs(normalized[0] - 0.6) < 1e-9);
  assert.ok(Math.abs(normalized[1] - 0.8) < 1e-9);
  const magnitude = Math.sqrt(normalized[0] ** 2 + normalized[1] ** 2);
  assert.ok(Math.abs(magnitude - 1) < 1e-9);
});

test("normalizeVector keeps already-normalized vectors stable", () => {
  const input = [1 / Math.sqrt(2), 1 / Math.sqrt(2)];
  const normalized = normalizeVector(input);
  assert.ok(Math.abs(normalized[0] - input[0]) < 1e-9);
  assert.ok(Math.abs(normalized[1] - input[1]) < 1e-9);
});

test("getEmbeddingConfig returns runtime config summary", () => {
  const config = getEmbeddingConfig();
  assert.equal(config.model, ragConfig.embeddingModel);
  assert.equal(config.dimensions, ragConfig.embeddingDimensions);
  assert.equal(config.documentTaskType, ragConfig.embeddingTaskDocument);
  assert.equal(config.queryTaskType, ragConfig.embeddingTaskQuery);
  assert.equal(config.vectorIndexName, ragConfig.vectorIndexName);
});
