import test from "node:test";
import assert from "node:assert/strict";

import { ragConfig } from "../src/config/rag.config.js";
import {
  getAtlasVectorIndexDefinition,
  getVectorIndexIssues,
  isIndexReady,
} from "../src/services/vector-index.service.js";

test("Atlas vector index definition uses embedding field, cosine, and configured dimensions", () => {
  const def = getAtlasVectorIndexDefinition();

  assert.equal(def.name, ragConfig.vectorIndexName);
  assert.equal(def.type, "vectorSearch");
  assert.ok(Array.isArray(def.definition.fields));

  const vectorField = def.definition.fields.find((field) => field.type === "vector");
  assert.deepEqual(vectorField, {
    type: "vector",
    path: "embedding",
    numDimensions: ragConfig.embeddingDimensions,
    similarity: "cosine",
  });

  const filterPaths = def.definition.fields.filter((f) => f.type === "filter").map((f) => f.path);
  assert.deepEqual(filterPaths, ["sourceType", "isActive"]);
});

test("getVectorIndexIssues accepts a READY matching index", () => {
  const index = {
    name: ragConfig.vectorIndexName,
    type: "vectorSearch",
    status: "READY",
    queryable: true,
    latestDefinition: {
      fields: [
        { type: "vector", path: "embedding", numDimensions: ragConfig.embeddingDimensions, similarity: "cosine" },
        { type: "filter", path: "sourceType" },
        { type: "filter", path: "isActive" },
      ],
    },
  };

  const issues = getVectorIndexIssues(index, { dimensions: ragConfig.embeddingDimensions, similarity: "cosine" });
  assert.deepEqual(issues, []);
  assert.equal(isIndexReady(index, { dimensions: ragConfig.embeddingDimensions, similarity: "cosine" }), true);
});

test("getVectorIndexIssues reports missing/mismatched/not-ready index", () => {
  const missing = getVectorIndexIssues(null, { dimensions: 768, similarity: "cosine" });
  assert.match(missing.join(" "), /not found/i);

  const mismatched = getVectorIndexIssues(
    {
      name: "bad",
      type: "search",
      status: "PENDING",
      queryable: false,
      latestDefinition: {
        fields: [{ type: "vector", path: "embedding", numDimensions: 1536, similarity: "euclidean" }],
      },
    },
    { dimensions: 768, similarity: "cosine" },
  );

  assert.match(mismatched.join(" "), /dimensions/);
  assert.match(mismatched.join(" "), /similarity/);
  assert.match(mismatched.join(" "), /not ready/i);
});
