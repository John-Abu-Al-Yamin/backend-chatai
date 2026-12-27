import test from "node:test";
import assert from "node:assert/strict";

import { ai } from "../src/config/ai.config.js";
import { ragConfig } from "../src/config/rag.config.js";
import { embedText, embedTexts, normalizeVector } from "../src/services/embedding.service.js";
import {
  SOURCE_TYPES,
  buildMenuItemChunk,
  buildRestaurantInfoChunks,
  computeContentHash,
  deleteMenuItemChunks,
  ingestAllKnowledge,
  ingestAllMenuItems,
  ingestRestaurantKnowledge,
  splitIntoChunks,
  syncMenuItem,
  syncRestaurantInfo,
} from "../src/services/ingestion.service.js";
import { createRagHarness, deterministicVector } from "./helpers/rag-harness.js";

const sampleMenu = (overrides = {}) => ({
  _id: "507f1f77bcf86cd799439011",
  name: "Chicken Souvlaki",
  category: "chicken",
  course: "main",
  description: "Grilled chicken skewers with peppers and onions.",
  price: 720,
  currency: null,
  ingredients: ["Chicken", "Peppers", "Onions"],
  preparation: { method: "grilled", sauce: "Tzatziki", cookingStyle: "skewers" },
  dietary: { vegetarian: false, vegan: false, glutenFree: true, dairyFree: false, lowCarb: true },
  characteristics: { flavor: ["savory"], texture: ["juicy"], portionSize: "large", heaviness: "medium" },
  allergens: { contains: ["Dairy"], mayContain: [], verified: true },
  available: true,
  ...overrides,
});

const sampleRestaurant = (overrides = {}) => ({
  _id: "507f1f77bcf86cd799439099",
  restaurantId: "athena-gouna",
  workingHours: [{ day: "Sunday", open: "10:00", close: "00:00", isClosed: false }],
  recurringActivities: [
    {
      name: "Tuesday Live Music",
      description: "Live music every Tuesday.",
      day: "Tuesday",
      details: { performer: "Live Singer", musicType: "Greek and International Music", entranceFee: 0, reservationRequired: false },
      isActive: true,
    },
  ],
  events: [],
  ...overrides,
});

test("embedText calls Gemini with configured model/task/dimensions and normalizes non-3072 vectors", async (t) => {
  const harness = createRagHarness(t, {
    embedContent: () => ({ embeddings: [{ values: [3, 4, 0, 0] }] }),
  });

  const result = await embedText({
    text: "Chicken Souvlaki ingredients",
    taskType: "RETRIEVAL_DOCUMENT",
    title: "Chicken Souvlaki",
    outputDimensionality: 4,
  });

  assert.equal(result.model, ragConfig.embeddingModel);
  assert.equal(result.taskType, "RETRIEVAL_DOCUMENT");
  assert.equal(result.dimensions, 4);
  assert.deepEqual(result.values.map((v) => Number(v.toFixed(6))), [0.6, 0.8, 0, 0]);
  assert.equal(harness.embeddingCalls.length, 1);
  assert.equal(harness.embeddingCalls[0].contents, "Chicken Souvlaki ingredients");
  assert.equal(harness.embeddingCalls[0].config.taskType, "RETRIEVAL_DOCUMENT");
  assert.equal(harness.embeddingCalls[0].config.outputDimensionality, 4);
  assert.equal(harness.embeddingCalls[0].config.title, "Chicken Souvlaki");
});

test("embedText omits title for RETRIEVAL_QUERY and rejects empty text", async (t) => {
  const harness = createRagHarness(t, {
    embedContent: () => ({ embeddings: [{ values: [1, 0] }] }),
  });

  await embedText({ text: "hours", taskType: "RETRIEVAL_QUERY", title: "Ignored", outputDimensionality: 2 });
  assert.equal(harness.embeddingCalls[0].config.title, undefined);

  await assert.rejects(() => embedText({ text: "   " }), (err) => err.statusCode === 400 && /empty text/i.test(err.message));
  assert.equal(harness.embeddingCalls.length, 1);
});

test("embedText rejects dimension mismatch, non-numeric vectors, and empty responses", async (t) => {
  let mode = "wrong-dim";
  createRagHarness(t, {
    embedContent: () => {
      if (mode === "wrong-dim") return { embeddings: [{ values: [0.1, 0.2, 0.3] }] };
      if (mode === "non-numeric") return { embeddings: [{ values: ["bad", 0.2] }] };
      return { embeddings: [] };
    },
  });

  await assert.rejects(
    () => embedText({ text: "test", outputDimensionality: 2 }),
    (err) => err.statusCode === 502 && /returned 3 dimensions, expected 2/.test(err.message),
  );

  mode = "non-numeric";
  await assert.rejects(
    () => embedText({ text: "test", outputDimensionality: 2 }),
    (err) => err.statusCode === 502 && /non-numeric/.test(err.message),
  );

  mode = "empty";
  await assert.rejects(
    () => embedText({ text: "test", outputDimensionality: 2 }),
    (err) => err.statusCode === 502 && /no embedding values/.test(err.message),
  );
});

test("embedText retries transient 429 once, stops on non-retryable errors, and does not retry fatal validation errors", async (t) => {
  let failMode = "429-then-success";
  const harness = createRagHarness(t, {
    embedContent: () => {
      if (failMode === "429-then-400") {
        if (harness.embeddingCalls.length === 1) {
          const err = new Error("rate limit exceeded");
          err.status = 429;
          throw err;
        }
        const err = new Error("SECRET_API_KEY_SHOULD_NOT_LEAK");
        err.status = 400;
        throw err;
      }
      if (failMode === "429-then-success") {
        if (harness.embeddingCalls.length === 1) {
          const err = new Error("rate limit exceeded");
          err.status = 429;
          throw err;
        }
        return { embeddings: [{ values: [1, 0] }] };
      }
      return { embeddings: [{ values: [1, 2] }] };
    },
  });

  const ok = await embedText({ text: "retry me", outputDimensionality: 2, maxRetries: 2 });
  assert.equal(ok.dimensions, 2);
  assert.equal(harness.embeddingCalls.length, 2);

  failMode = "429-then-400";
  await assert.rejects(
    () => embedText({ text: "bad request", outputDimensionality: 2, maxRetries: 2 }),
    (err) => err.statusCode === 502 && /temporarily unavailable/.test(err.message) && !/SECRET_API_KEY/.test(err.message),
  );
  assert.equal(harness.embeddingCalls.length, 3);

  failMode = "fatal";
  const beforeFatal = harness.embeddingCalls.length;
  await assert.rejects(
    () => embedText({ text: "fatal", outputDimensionality: 3, maxRetries: 3 }),
    (err) => /returned 2 dimensions, expected 3/.test(err.message),
  );
  assert.equal(harness.embeddingCalls.length - beforeFatal, 1);
});

test("embedText wraps timeout after retries without leaking underlying error text", async (t) => {
  const harness = createRagHarness(t, {
    embedContent: () => new Promise(() => {}),
  });

  await assert.rejects(
    () => embedText({ text: "timeout", outputDimensionality: 2, timeoutMs: 15, maxRetries: 0 }),
    (err) => err.statusCode === 504 && /timed out/.test(err.message) && !/SECRET/.test(err.message),
  );
  assert.equal(harness.embeddingCalls.length, 1);
});

test("embedTexts processes each text sequentially", async (t) => {
  const harness = createRagHarness(t, {
    embedContent: () => ({ embeddings: [{ values: [1, 0] }] }),
  });

  const result = await embedTexts({ texts: ["a", "b", "c"], outputDimensionality: 2 });
  assert.equal(result.length, 3);
  assert.equal(harness.embeddingCalls.length, 3);
  assert.deepEqual(harness.embeddingCalls.map((c) => c.contents), ["a", "b", "c"]);
  await assert.rejects(() => embedTexts({ texts: "not-an-array" }), { statusCode: 400 });
});

test("normalizeVector rejects invalid vectors and handles zero vectors", () => {
  assert.throws(() => normalizeVector([1, "bad"]), { statusCode: 502 });
  assert.deepEqual(normalizeVector([0, 0]), [0, 0]);
  assert.deepEqual(normalizeVector([]), []);
});

test("splitIntoChunks respects max size, overlap, and terminates with oversized overlap config", () => {
  const longParagraph = Array.from({ length: 40 }, (_, i) => `Sentence ${i + 1}.`).join(" ");
  const chunks = splitIntoChunks(longParagraph, { maxChars: 120, overlapChars: 120 });
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 120));
  assert.match(chunks[0], /Sentence 1\./);

  const overlapped = splitIntoChunks("alpha beta gamma delta epsilon zeta eta theta iota kappa", {
    maxChars: 30,
    overlapChars: 10,
  });
  assert.ok(overlapped.length > 1);
  assert.ok(overlapped.every((chunk) => chunk.length <= 30));
  assert.match(overlapped[1], /epsilon/);
  assert.match(overlapped[0], /epsilon/);
});

test("computeContentHash and buildMenuItemChunk are deterministic semantic representations", () => {
  assert.equal(computeContentHash("abc"), computeContentHash("abc"));
  assert.notEqual(computeContentHash("abc"), computeContentHash("abd"));

  const chunk = buildMenuItemChunk(sampleMenu());
  assert.equal(chunk.sourceType, SOURCE_TYPES.MENU_ITEM);
  assert.equal(chunk.chunkIndex, 0);
  assert.match(chunk.content, /Ingredients: Chicken, Peppers, Onions/);
  assert.match(chunk.content, /Preparation method: grilled/);
  assert.match(chunk.content, /Dietary - vegetarian: No/);
  assert.match(chunk.content, /Allergens - contains: Dairy/);
  assert.match(chunk.content, /Price \(verify from menu database for exact answer\): 720 EGP/);
  assert.match(chunk.content, /Currently available \(verify from menu database for exact answer\): Yes/);
  assert.equal(chunk.contentHash, computeContentHash(chunk.content));
  assert.equal(buildMenuItemChunk({ ...sampleMenu(), description: "   " }).contentHash, computeContentHash(buildMenuItemChunk({ ...sampleMenu(), description: "   " }).content));
  assert.equal(buildMenuItemChunk({}), null);
});

test("buildRestaurantInfoChunks covers hours, activities, and events with stable hashes", () => {
  const info = sampleRestaurant({
    events: [{ name: "New Year's Dinner", date: new Date("2026-12-31"), isActive: true }],
  });
  const a = buildRestaurantInfoChunks(info);
  const b = buildRestaurantInfoChunks(info);

  assert.deepEqual(a.map((c) => c.contentHash), b.map((c) => c.contentHash));
  assert.equal(a[0].title, "Restaurant working hours");
  assert.match(a[0].content, /Sunday: 10:00 - 00:00/);
  assert.match(a.map((c) => c.content).join("\n"), /Tuesday Live Music/);
  assert.match(a.map((c) => c.content).join("\n"), /New Year's Dinner/);
  assert.deepEqual(buildRestaurantInfoChunks(null), []);
});

test("ingestion is idempotent, prevents duplicates, and skips unchanged embeddings", async (t) => {
  const harness = createRagHarness(t);
  harness.store.Menu.push(sampleMenu());

  const first = await syncMenuItem(sampleMenu()._id);
  assert.equal(first.created, 1);
  assert.equal(first.embedded, 1);
  assert.equal(harness.store.KnowledgeChunk.length, 1);
  assert.equal(harness.embeddingCalls.length, 1);

  const second = await syncMenuItem(sampleMenu()._id);
  assert.equal(second.created, 0);
  assert.equal(second.updated, 0);
  assert.equal(second.skipped, 1);
  assert.equal(second.embedded, 0);
  assert.equal(harness.store.KnowledgeChunk.length, 1);
  assert.equal(harness.embeddingCalls.length, 1);

  const updated = await syncMenuItem(sampleMenu({ price: 900 }));
  assert.equal(updated.updated, 1);
  assert.equal(updated.embedded, 1);
  assert.equal(harness.store.KnowledgeChunk.length, 1);
  assert.equal(harness.embeddingCalls.length, 2);
  assert.equal(harness.store.KnowledgeChunk[0].embeddingDimensions, ragConfig.embeddingDimensions);
  assert.equal(harness.store.KnowledgeChunk[0].embeddingModel, ragConfig.embeddingModel);
});

test("ingestion handles create/update/delete primitives and cleans stale chunks", async (t) => {
  const harness = createRagHarness(t);
  harness.store.Menu.push(sampleMenu());

  await syncMenuItem(sampleMenu()._id);
  assert.equal(harness.store.KnowledgeChunk.length, 1);

  harness.store.Menu[0] = sampleMenu({ available: false, price: 999 });
  await syncMenuItem(sampleMenu()._id);
  assert.equal(harness.store.KnowledgeChunk.length, 1);
  assert.match(harness.store.KnowledgeChunk[0].content, /999 EGP/);
  assert.match(harness.store.KnowledgeChunk[0].content, /Currently available .*: No/);

  const deleted = await deleteMenuItemChunks(sampleMenu()._id);
  assert.equal(deleted, 1);
  assert.equal(harness.store.KnowledgeChunk.length, 0);

  const missing = await syncMenuItem("507f1f77bcf86cd799439000");
  assert.equal(missing.deleted, 0);
  assert.equal(missing.errors.length, 0);
});

test("syncRestaurantInfo deletes obsolete chunk indexes when activities shrink", async (t) => {
  const harness = createRagHarness(t);
  const full = sampleRestaurant({
    recurringActivities: [
      {
        name: "Tuesday Live Music",
        description: "Live music every Tuesday. ".repeat(60),
        day: "Tuesday",
        details: { performer: "Live Singer", musicType: "Greek", entranceFee: 0, reservationRequired: false },
        isActive: true,
      },
    ],
    events: [{ name: "Summer Fest", date: new Date("2026-07-01"), isActive: true }],
  });
  harness.store.RestaurantInfo.push(full);

  const first = await syncRestaurantInfo(full);
  assert.ok(first.created >= 4);
  assert.equal(harness.store.KnowledgeChunk.length, first.created);

  const shorter = sampleRestaurant({ recurringActivities: [], events: [] });
  harness.store.RestaurantInfo[0] = shorter;
  const second = await syncRestaurantInfo(shorter);
  assert.equal(second.skipped, 1);
  assert.equal(second.deleted, first.created - 3);
  assert.equal(harness.store.KnowledgeChunk.length, 3);
  assert.ok(harness.store.KnowledgeChunk.every((c) => c.sourceType === SOURCE_TYPES.RESTAURANT_INFO));
});

test("ingestAllKnowledge and ingestAllMenuItems remove stale menu sources", async (t) => {
  const harness = createRagHarness(t);
  harness.store.Menu.push(sampleMenu(), sampleMenu({ _id: "507f1f77bcf86cd799439012", name: "Greek Salad", category: "salads" }));
  harness.store.RestaurantInfo.push(sampleRestaurant());

  const first = await ingestAllKnowledge();
  assert.equal(first.totals.created, 5);
  assert.equal(first.totals.errors, 0);
  assert.equal(harness.embeddingCalls.length, 5);

  const second = await ingestAllKnowledge();
  assert.equal(second.totals.embedded, 0);
  assert.equal(second.totals.skipped, 5);
  assert.equal(harness.embeddingCalls.length, 5);

  harness.store.Menu = harness.store.Menu.slice(0, 1);
  const third = await ingestAllMenuItems();
  assert.equal(third.deleted, 1);
  assert.equal(harness.store.KnowledgeChunk.length, 4);
  assert.ok(harness.store.KnowledgeChunk.every((c) => c.sourceId !== "507f1f77bcf86cd799439012"));
});

test("failed embedding does not destroy previously valid embeddings", async (t) => {
  let failEmbeddings = false;
  const harness = createRagHarness(t, {
    embedContent: (args, callNumber) => {
      if (failEmbeddings) {
        const err = new Error("Invalid embedding request");
        err.status = 400;
        throw err;
      }
      return { embeddings: [{ values: deterministicVector(args.contents, args.config.outputDimensionality) }] };
    },
  });
  harness.store.Menu.push(sampleMenu());

  await syncMenuItem(sampleMenu()._id);
  const original = structuredClone(harness.store.KnowledgeChunk[0]);
  failEmbeddings = true;

  const result = await syncMenuItem(sampleMenu({ price: 1200 }));
  assert.equal(result.errors.length, 1);
  assert.equal(result.updated, 0);
  assert.deepEqual(harness.store.KnowledgeChunk[0], original);
});

test("ingestRestaurantKnowledge reports missing restaurant info safely", async (t) => {
  createRagHarness(t);
  const result = await ingestRestaurantKnowledge();
  assert.equal(result.total, 0);
  assert.match(result.errors[0].message, /No restaurant info found/);
});
