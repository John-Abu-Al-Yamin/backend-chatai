import KnowledgeChunk from "../models/KnowledgeChunk.js";
import { ragConfig } from "../config/rag.config.js";

const VECTOR_INDEX_DEFINITION = Object.freeze({
  name: ragConfig.vectorIndexName,
  type: "vectorSearch",
  definition: {
    fields: [
      {
        type: "vector",
        path: "embedding",
        numDimensions: ragConfig.embeddingDimensions,
        similarity: "cosine",
      },
      {
        type: "filter",
        path: "sourceType",
      },
      {
        type: "filter",
        path: "isActive",
      },
    ],
  },
});

const createVectorIndexError = (message, statusCode = 503, details) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  if (details) error.details = details;
  return error;
};

const toIndexSummary = (index) => {
  if (!index || typeof index !== "object") return null;
  return {
    name: index.name,
    type: index.type || null,
    status: index.status || null,
    queryable: index.queryable ?? null,
    latestDefinition: index.latestDefinition || index.definition || null,
  };
};

const extractVectorField = (definition) => {
  const fields = Array.isArray(definition?.fields) ? definition.fields : [];
  return fields.find((field) => field?.type === "vector" && field?.path === "embedding") || null;
};

const getVectorIndexIssues = (index, expected = {}) => {
  const issues = [];
  const summary = toIndexSummary(index);
  const definition = summary?.latestDefinition || {};
  const vectorField = extractVectorField(definition);

  if (!summary) {
    issues.push("Index not found.");
    return issues;
  }

  if (summary.type && summary.type !== "vectorSearch") {
    issues.push(`Index type is "${summary.type}", expected "vectorSearch".`);
  }

  if (!vectorField) {
    issues.push('Vector field for path "embedding" is missing from index definition.');
  } else {
    const dims = Number(vectorField.numDimensions);
    if (Number.isFinite(expected.dimensions) && dims !== expected.dimensions) {
      issues.push(
        `Index dimensions (${dims}) do not match configured GEMINI_EMBEDDING_DIMENSIONS (${expected.dimensions}).`,
      );
    }
    if (expected.similarity && vectorField.similarity !== expected.similarity) {
      issues.push(
        `Index similarity "${vectorField.similarity}" does not match expected "${expected.similarity}".`,
      );
    }
  }

  const status = String(summary.status || "").toUpperCase();
  const queryable = summary.queryable;
  const ready = status === "READY" || queryable === true;
  if (!ready) {
    issues.push(
      `Index is not ready (status=${summary.status ?? "unknown"}, queryable=${String(summary.queryable)}).`,
    );
  }

  return issues;
};

const isIndexReady = (index, expected = {}) => getVectorIndexIssues(index, expected).length === 0;

const listSearchIndexesSafe = async () => {
  const collection = KnowledgeChunk.collection;
  if (!collection) {
    throw createVectorIndexError("KnowledgeChunk collection is not available.", 500);
  }

  if (typeof collection.listSearchIndexes !== "function") {
    throw createVectorIndexError(
      "MongoDB driver does not support listSearchIndexes() in this runtime. Use Atlas UI/API to verify the vector index.",
      500,
    );
  }

  try {
    const cursor = await collection.listSearchIndexes();
    return await cursor.toArray();
  } catch (error) {
    const message = String(error?.message || "");
    // Some local/non-Atlas environments don't support $listSearchIndexes.
    if (/listSearchIndexes|command not found|not supported|Atlas/i.test(message)) {
      throw createVectorIndexError(
        "Unable to list Atlas Search indexes. Vector Search requires a MongoDB Atlas cluster with Search enabled.",
        503,
        { cause: error.message },
      );
    }
    throw createVectorIndexError("Failed to list MongoDB search indexes.", 503, {
      cause: error.message,
    });
  }
};

const getVectorIndexStatus = async ({
  indexName = ragConfig.vectorIndexName,
  expectedDimensions = ragConfig.embeddingDimensions,
  expectedSimilarity = "cosine",
} = {}) => {
  const indexes = await listSearchIndexesSafe();
  const index = indexes.find((item) => item?.name === indexName) || null;
  const issues = getVectorIndexIssues(index, {
    dimensions: expectedDimensions,
    similarity: expectedSimilarity,
  });

  return {
    ok: issues.length === 0,
    indexName,
    expectedDimensions,
    expectedSimilarity,
    collection: KnowledgeChunk.collection?.collectionName || "knowledgechunks",
    found: Boolean(index),
    ready: Boolean(index) && issues.every((issue) => !issue.startsWith("Index is not ready")),
    issues,
    index: toIndexSummary(index),
    availableIndexes: indexes.map((item) => ({
      name: item?.name,
      type: item?.type || null,
      status: item?.status || null,
      queryable: item?.queryable ?? null,
    })),
  };
};

const ensureVectorIndexReady = async (options = {}) => {
  const status = await getVectorIndexStatus(options);
  if (status.ok) return status;

  const details = status.issues.join(" ");
  const message = status.found
    ? `MongoDB Atlas vector index "${status.indexName}" is not usable. ${details}`
    : `MongoDB Atlas vector index "${status.indexName}" was not found on collection "${status.collection}". ${details}`;

  console.error("[rag-index]", message);
  throw createVectorIndexError(message, 503, status);
};

const logVectorIndexStatus = async (options = {}) => {
  try {
    const status = await getVectorIndexStatus(options);
    if (status.ok) {
      console.log(
        `[rag-index] Ready: ${status.indexName} (dims=${status.expectedDimensions}, similarity=${status.expectedSimilarity}, collection=${status.collection})`,
      );
    } else {
      console.warn(`[rag-index] Not ready: ${status.issues.join(" ")}`);
    }
    return status;
  } catch (error) {
    console.warn(`[rag-index] Check failed: ${error.message}`);
    return { ok: false, error: error.message, details: error.details || null };
  }
};

const getAtlasVectorIndexDefinition = () => VECTOR_INDEX_DEFINITION;

export {
  VECTOR_INDEX_DEFINITION,
  getAtlasVectorIndexDefinition,
  getVectorIndexIssues,
  isIndexReady,
  listSearchIndexesSafe,
  getVectorIndexStatus,
  ensureVectorIndexReady,
  logVectorIndexStatus,
};
