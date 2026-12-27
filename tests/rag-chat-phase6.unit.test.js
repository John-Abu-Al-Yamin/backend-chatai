import test from "node:test";
import assert from "node:assert/strict";

import { buildSystemInstruction } from "../src/services/ai.service.js";
import {
  augmentReferencedDishesFromReply,
  buildKnowledgeQuery,
  detectNeedsExactMenuFacts,
  detectNeedsRag,
  formatVerifiedMenuFacts,
} from "../src/services/chat.service.js";

test("detectNeedsExactMenuFacts detects price/availability/currency/menu-browse questions", () => {
  assert.equal(detectNeedsExactMenuFacts("How much is the Moussaka?"), true);
  assert.equal(detectNeedsExactMenuFacts("هل عندكم مكرونة متاحة؟"), true);
  assert.equal(detectNeedsExactMenuFacts("Show me the menu"), true);
  assert.equal(detectNeedsExactMenuFacts("What currency do you use?"), true);
  assert.equal(detectNeedsExactMenuFacts("Tell me about the ingredients of moussaka"), false);
});

test("detectNeedsRag skips actionable intents and image-only messages, uses RAG for semantic questions", () => {
  assert.equal(detectNeedsRag({ message: "I want to book a table", intent: "reservation", imageOnly: false }), false);
  assert.equal(detectNeedsRag({ message: "Show me a photo", intent: "none", imageOnly: true }), false);
  assert.equal(detectNeedsRag({ message: "What are the ingredients in moussaka?", intent: "none", imageOnly: false }), true);
  assert.equal(detectNeedsRag({ message: "Do you have vegetarian options?", intent: "none", imageOnly: false }), true);
});

test("buildKnowledgeQuery adds recent user context for short follow-ups", () => {
  const query = buildKnowledgeQuery({
    message: "And price?",
    history: [{ role: "user", content: "Tell me about moussaka" }, { role: "assistant", content: "..." }],
  });
  assert.match(query, /And price\?/);
  assert.match(query, /moussaka/);
});

test("formatVerifiedMenuFacts includes exact DB facts and stays compact", () => {
  const text = formatVerifiedMenuFacts([
    { _id: "1", name: "Moussaka", category: "meat", price: 450, currency: "EGP", available: true, ingredients: ["Eggplant"] },
  ]);
  assert.match(text, /Moussaka/);
  assert.match(text, /id: 1/);
  assert.match(text, /price: 450 EGP/);
  assert.match(text, /available: Yes/);
  assert.match(text, /ingredients: Eggplant/);
});

test("buildSystemInstruction uses retrieved/verified context and omits full menu dump", () => {
  const fullMenu = Array.from({ length: 30 }, (_, i) => ({ name: `Dish ${i}`, price: i, description: "x".repeat(120) }));
  const instruction = buildSystemInstruction({
    language: "en",
    retrievedKnowledgeContext: "RETRIEVED RESTAURANT KNOWLEDGE:\n[1] Moussaka (source: menu_item, relevance: 0.900)\nIngredients: Eggplant",
    verifiedMenuFacts: "- Moussaka\n  id: 1\n  price: 450 EGP\n  available: Yes",
    menu: fullMenu,
  });

  assert.match(instruction, /VERIFIED MENU FACTS/);
  assert.match(instruction, /RETRIEVED RESTAURANT KNOWLEDGE/);
  assert.match(instruction, /450 EGP/);
  assert.doesNotMatch(instruction, /Restaurant Menu \(source of truth for menu facts only\):/);
  assert.doesNotMatch(instruction, /Dish 29/);
  assert.doesNotMatch(instruction, /"name":"Dish 10"/);
});

test("buildSystemInstruction falls back to menu context for backward compatibility when no RAG context is provided", () => {
  const instruction = buildSystemInstruction({
    language: "en",
    menu: [{ name: "Moussaka", price: 450 }],
  });
  assert.match(instruction, /Restaurant Menu \(source of truth for menu facts only\):/);
  assert.match(instruction, /Moussaka/);
});

test("buildSystemInstruction omits empty menu line when chat provides no retrieved or verified facts", () => {
  const instruction = buildSystemInstruction({ language: "en" });
  assert.doesNotMatch(instruction, /Restaurant Menu \(source of truth for menu facts only\):/);
  assert.doesNotMatch(instruction, /"name":"Dish/);
  assert.match(instruction, /No relevant knowledge chunks were retrieved/);
  assert.match(instruction, /No verified menu facts were retrieved/);
});

test("augmentReferencedDishesFromReply preserves recommendation dish tagging using lightweight menu", () => {
  const result = augmentReferencedDishesFromReply({
    message: "Can you recommend a vegetarian dish?",
    reply: "I recommend our Moussaka.",
    menu: [{ _id: "507f1f77bcf86cd799439011", name: "Moussaka", category: "Main" }],
    imageRequested: false,
    referencedDishes: [],
    images: [],
  });
  assert.equal(result.referencedDishes.length, 1);
  assert.equal(result.referencedDishes[0].id, "507f1f77bcf86cd799439011");
  assert.equal(result.referencedDishes[0].name, "Moussaka");
});
