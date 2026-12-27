import test from "node:test";
import assert from "node:assert/strict";

import {
  buildMenuItemChunk,
  buildRestaurantInfoChunks,
  computeContentHash,
  splitIntoChunks,
} from "../src/services/ingestion.service.js";

const sampleMenuItem = {
  _id: "507f1f77bcf86cd799439011",
  name: "Chicken Souvlaki",
  category: "chicken",
  course: "main",
  description: "Grilled chicken skewers.",
  price: 720,
  currency: null,
  ingredients: ["Chicken", "Peppers", "Onions"],
  preparation: { method: "grilled", sauce: null, cookingStyle: "skewers" },
  dietary: { vegetarian: false, vegan: false, glutenFree: null, dairyFree: null, lowCarb: null },
  characteristics: { flavor: ["savory"], texture: ["juicy"], portionSize: null, heaviness: null },
  allergens: { contains: [], mayContain: [], verified: false },
  available: true,
};

test("buildMenuItemChunk creates one deterministic chunk per menu item", () => {
  const a = buildMenuItemChunk(sampleMenuItem);
  const b = buildMenuItemChunk(sampleMenuItem);

  assert.ok(a);
  assert.equal(a.sourceType, "menu_item");
  assert.equal(a.sourceId, sampleMenuItem._id);
  assert.equal(a.chunkIndex, 0);
  assert.equal(a.title, "Chicken Souvlaki");
  assert.match(a.content, /Menu item: Chicken Souvlaki/);
  assert.match(a.content, /Ingredients: Chicken, Peppers, Onions/);
  assert.match(a.content, /Price \(verify from menu database for exact answer\): 720 EGP/);
  assert.equal(a.contentHash, b.contentHash);
  assert.equal(a.content, b.content);
});

test("buildMenuItemChunk hash changes when source content changes", () => {
  const before = buildMenuItemChunk(sampleMenuItem);
  const after = buildMenuItemChunk({ ...sampleMenuItem, price: 750, ingredients: ["Chicken", "Onions"] });

  assert.ok(before);
  assert.ok(after);
  assert.notEqual(before.contentHash, after.contentHash);
  assert.match(after.content, /Price \(verify from menu database for exact answer\): 750 EGP/);
});

test("buildRestaurantInfoChunks creates working-hours and info chunks with stable hashes", () => {
  const restaurantInfo = {
    _id: "rest1",
    restaurantId: "athena",
    workingHours: [{ day: "Sunday", open: "10:00", close: "00:00", isClosed: false }],
    recurringActivities: [
      {
        name: "Tuesday Live Music",
        description: "Live music every Tuesday at the restaurant.",
        day: "Tuesday",
        startTime: null,
        endTime: null,
        details: { performer: "Live Singer", musicType: "Greek and International Music", atmosphere: "Relaxing evening atmosphere", entranceFee: 0, reservationRequired: false, additionalInfo: "" },
        isActive: true,
      },
    ],
    events: [],
  };

  const chunksA = buildRestaurantInfoChunks(restaurantInfo);
  const chunksB = buildRestaurantInfoChunks(restaurantInfo);

  assert.ok(chunksA.length >= 2);
  assert.deepEqual(chunksA.map((c) => c.sourceType), chunksB.map((c) => c.sourceType));
  assert.deepEqual(chunksA.map((c) => c.chunkIndex), chunksB.map((c) => c.chunkIndex));
  assert.deepEqual(chunksA.map((c) => c.contentHash), chunksB.map((c) => c.contentHash));
  assert.equal(chunksA[0].title, "Restaurant working hours");
  assert.match(chunksA[0].content, /Sunday: 10:00 - 00:00/);
  assert.match(chunksA.map((c) => c.content).join("\n"), /Tuesday Live Music/);
});

test("splitIntoChunks preserves content and respects max size", () => {
  const text = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} ${"lorem ipsum ".repeat(8)}`).join("\n\n");
  const chunks = splitIntoChunks(text, { maxChars: 300, overlapChars: 40 });

  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.length <= 300));
  assert.match(chunks[0], /Paragraph 1/);
  assert.match(chunks[chunks.length - 1], /Paragraph 40/);
});

test("computeContentHash is stable for same content", () => {
  assert.equal(computeContentHash("abc"), computeContentHash("abc"));
  assert.notEqual(computeContentHash("abc"), computeContentHash("abcd"));
});
