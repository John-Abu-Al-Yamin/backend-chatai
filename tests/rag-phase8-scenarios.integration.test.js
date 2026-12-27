import test from "node:test";
import assert from "node:assert/strict";

import Menu from "../src/models/Menu.js";
import { processChatMessage } from "../src/services/chat.service.js";
import { deleteMenuItemChunks } from "../src/services/ingestion.service.js";
import { fullMenuContextSize, makeGenerationMock, readyIndex, seedAndIngest } from "./helpers/rag-phase8-fixtures.js";
import { createRagHarness } from "./helpers/rag-harness.js";

const scenarios = [
  {
    name: "EN ingredients",
    message: "What ingredients are in the Chicken Souvlaki?",
    language: "en",
    expectRetrieved: /Chicken Souvlaki/,
    expectVerified: [/Chicken Souvlaki/, /720 EGP/],
  },
  {
    name: "AR dairy",
    message: "هل يحتوي Chicken Souvlaki على ألبان؟",
    language: "ar",
    expectRetrieved: /Chicken Souvlaki/,
    expectVerified: [/Chicken Souvlaki/, /Dairy/],
  },
  {
    name: "DE vegetarian",
    message: "Welche vegetarischen Gerichte habt ihr?",
    language: "de",
    expectVerified: [/Greek Salad/, /Falafel Plate/],
  },
  {
    name: "FR price",
    message: "Quel est le prix du Chicken Souvlaki ?",
    language: "fr",
    expectRetrieved: /Chicken Souvlaki/,
    expectVerified: [/720 EGP/],
  },
  {
    name: "RU closing time",
    message: "Во сколько вы закрываетесь?",
    language: "ru",
    expectRestaurant: /12:00 AM/,
  },
  {
    name: "EN unrelated question",
    message: "What is the capital of France?",
    language: "en",
    expectNoVerified: /France/,
  },
  {
    name: "EN missing menu detail",
    message: "What is the calorie count of the Chicken Souvlaki?",
    language: "en",
    expectVerified: [/Chicken Souvlaki/],
    expectNoVerified: /calorie/i,
    expectNoRetrieved: /calorie/i,
  },
];

for (const scenario of scenarios) {
  test(`scenario: ${scenario.name}`, async (t) => {
    const harness = createRagHarness(t, { indexes: [readyIndex] });
    await seedAndIngest(harness);

    const captured = [];
    const result = await processChatMessage({
      message: scenario.message,
      _generateResponse: makeGenerationMock(captured),
    });
    const prompt = captured[0];
    const instruction = [
      prompt.restaurantContext,
      prompt.verifiedMenuFacts,
      prompt.retrievedKnowledgeContext,
    ].join("\n");

    assert.equal(result.language, scenario.language);
    assert.equal(result.reply, "Here is the verified information from our menu and restaurant details.");
    assert.equal(result.suggestedQuestions.length, 3);
    assert.ok(Array.isArray(result.actions));
    if (scenario.expectRetrieved) assert.match(prompt.retrievedKnowledgeContext, scenario.expectRetrieved);
    if (scenario.expectNoRetrieved) assert.doesNotMatch(prompt.retrievedKnowledgeContext, scenario.expectNoRetrieved);
    for (const pattern of scenario.expectVerified || []) assert.match(prompt.verifiedMenuFacts, pattern);
    if (scenario.expectNoVerified) assert.doesNotMatch(prompt.verifiedMenuFacts, scenario.expectNoVerified);
    if (scenario.expectRestaurant) assert.match(prompt.restaurantContext, scenario.expectRestaurant);

    const chunkCount = (prompt.retrievedKnowledgeContext || "").match(/\[\d+\]/g)?.length || 0;
    const hybridChars = (prompt.verifiedMenuFacts || "").length + (prompt.retrievedKnowledgeContext || "").length;
    const fullChars = fullMenuContextSize(harness.store.Menu);
    console.log("[phase8 metrics]", JSON.stringify({
      scenario: scenario.name,
      language: scenario.language,
      chunksRetrieved: chunkCount,
      hybridContextChars: hybridChars,
      fullMenuJsonChars: fullChars,
      reductionPct: Number((((fullChars - hybridChars) / fullChars) * 100).toFixed(1)),
    }));
  });
}

test("scenario: follow-up price uses recent conversation history", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);
  const conversationId = "507f1f77bcf86cd799439500";
  harness.store.Conversation.push({
    _id: conversationId,
    messages: [{ role: "user", content: "Tell me about Chicken Souvlaki" }],
  });

  const captured = [];
  await processChatMessage({
    message: "What about its price?",
    conversationId,
    _generateResponse: makeGenerationMock(captured),
  });

  assert.match(captured[0].verifiedMenuFacts, /Chicken Souvlaki/);
  assert.match(captured[0].verifiedMenuFacts, /720 EGP/);
});

test("edge case: deleted menu item is excluded from verified facts and its chunks are removed", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);
  const deleted = harness.store.Menu.shift();

  const captured = [];
  await processChatMessage({
    message: "What is the current price of Chicken Souvlaki?",
    _generateResponse: makeGenerationMock(captured),
  });
  assert.doesNotMatch(captured[0].verifiedMenuFacts, /Chicken Souvlaki/);

  await deleteMenuItemChunks(deleted._id);
  assert.equal(harness.store.KnowledgeChunk.some((c) => String(c.sourceId) === String(deleted._id)), false);
});

test("edge case: vector index unavailable falls back to verified DB facts", async (t) => {
  const harness = createRagHarness(t, { indexes: [] });
  await seedAndIngest(harness);

  const captured = [];
  const result = await processChatMessage({
    message: "What ingredients are in the Chicken Souvlaki?",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(captured[0].retrievedKnowledgeContext, "");
  assert.match(captured[0].verifiedMenuFacts, /Chicken Souvlaki/);
  assert.match(captured[0].verifiedMenuFacts, /720 EGP/);
  assert.equal(result.suggestedQuestions.length, 3);
});

test("edge case: empty KnowledgeChunk collection still serves verified DB facts", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  harness.store.Menu.push(...(await import("./helpers/rag-phase8-fixtures.js")).menuFixture());

  const captured = [];
  await processChatMessage({
    message: "How much is the Salmon Fillet?",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(captured[0].retrievedKnowledgeContext, "");
  assert.match(captured[0].verifiedMenuFacts, /Salmon Fillet/);
  assert.match(captured[0].verifiedMenuFacts, /980 EGP/);
  assert.equal(harness.embeddingCalls.length, 1);
});

test("edge case: non-retryable embedding error keeps response shape and hides internal details", async (t) => {
  const canary = "AIzaSyDO_NOT_LEAK_THIS_CANARY_KEY";
  const harness = createRagHarness(t, {
    indexes: [readyIndex],
    embedContent: async () => {
      const error = new Error(`Quota rejected for ${canary}`);
      error.status = 400;
      throw error;
    },
  });
  await seedAndIngest(harness);
  harness.embeddingCalls.length = 0;

  const captured = [];
  const result = await processChatMessage({
    message: "What ingredients are in the Chicken Souvlaki?",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(harness.embeddingCalls.length, 1);
  assert.equal(captured[0].retrievedKnowledgeContext, "");
  assert.match(captured[0].verifiedMenuFacts, /Chicken Souvlaki/);
  assert.equal(result.reply, "Here is the verified information from our menu and restaurant details.");
  assert.doesNotMatch(result.reply, new RegExp(canary));
  assert.doesNotMatch(result.reply, /Quota rejected|Embedding service/i);
});

test("edge case: MongoDB exact-fact query failure does not break chat response", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);
  const originalFind = Menu.find;
  Menu.find = (query = {}) => {
    if (query?.$or) throw new Error("Mongo connection lost: secret-password");
    return originalFind(query);
  };
  t.after(() => { Menu.find = originalFind; });

  const captured = [];
  const result = await processChatMessage({
    message: "What is the current price of Chicken Souvlaki?",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(captured[0].verifiedMenuFacts, "");
  assert.equal(result.reply, "Here is the verified information from our menu and restaurant details.");
  assert.doesNotMatch(result.reply, /secret-password|Mongo connection lost/i);
});

test("security: regex metacharacters and script-like input are handled safely", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);

  const captured = [];
  const result = await processChatMessage({
    message: "Chicken (.*) <script>alert('x')</script> $price",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(result.reply, "Here is the verified information from our menu and restaurant details.");
  assert.equal(result.suggestedQuestions.length, 3);
  assert.equal(typeof captured[0].verifiedMenuFacts, "string");
});

test("security: invalid conversationId is rejected with 400", async (t) => {
  createRagHarness(t, { indexes: [readyIndex] });
  await assert.rejects(
    () => processChatMessage({ message: "Hello", conversationId: "not-an-object-id" }),
    (error) => error.statusCode === 400 && /Invalid conversationId/.test(error.message),
  );
});
