import test from "node:test";
import assert from "node:assert/strict";

import { ai } from "../src/config/ai.config.js";
import SYSTEM_INSTRUCTIONS from "../src/config/ai-instructions.js";
import { ragConfig } from "../src/config/rag.config.js";
import { processChatMessage, processChatMessageStream } from "../src/services/chat.service.js";
import { ingestAllKnowledge } from "../src/services/ingestion.service.js";
import { retrieveRelevantKnowledge } from "../src/services/rag.service.js";
import { fullMenuContextSize, makeGenerationMock, readyIndex, seedAndIngest } from "./helpers/rag-phase8-fixtures.js";
import { createRagHarness } from "./helpers/rag-harness.js";

test("integration: ingestion -> vector retrieval -> chat context uses retrieved knowledge and compact menu facts", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  const ingestion = await seedAndIngest(harness);

  assert.equal(ingestion.totals.errors, 0);
  assert.equal(ingestion.totals.created, harness.store.KnowledgeChunk.length);
  assert.equal(harness.embeddingCalls.length, ingestion.totals.created);

  const retrieval = await retrieveRelevantKnowledge("What ingredients are in the Chicken Souvlaki?");
  assert.equal(retrieval.ok, true);
  assert.equal(retrieval.reason, "ok");
  assert.ok(retrieval.chunks.length >= 1 && retrieval.chunks.length <= ragConfig.maxContextChunks);
  assert.match(retrieval.context, /Chicken Souvlaki/);
  assert.match(retrieval.context, /Ingredients: Chicken, Bell peppers, Onions, Oregano/);
  assert.ok(retrieval.meta.latencyMs >= 0);

  const captured = [];
  const result = await processChatMessage({
    message: "What ingredients are in the Chicken Souvlaki?",
    _generateResponse: makeGenerationMock(captured),
  });

  assert.equal(captured.length, 1);
  const prompt = captured[0];
  assert.match(prompt.retrievedKnowledgeContext, /RETRIEVED RESTAURANT KNOWLEDGE/);
  assert.match(prompt.retrievedKnowledgeContext, /Chicken Souvlaki/);
  assert.match(prompt.verifiedMenuFacts, /Chicken Souvlaki/);
  assert.match(prompt.verifiedMenuFacts, /720 EGP/);
  assert.match(prompt.restaurantContext, /athena-gouna/i);
  assert.equal(result.language, "en");
  assert.equal(result.reply, "Here is the verified information from our menu and restaurant details.");
  assert.equal(result.suggestedQuestions.length, 3);
  assert.doesNotMatch(result.reply, /relevance:|latencyMs|vectorSearchScore|embedding/);
});

test("integration: hybrid boundary keeps stale semantic chunks from overriding current DB price/availability", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);

  const staleChunk = harness.store.KnowledgeChunk.find((c) => c.title === "Chicken Souvlaki");
  assert.match(staleChunk.content, /Price \(verify from menu database for exact answer\): 720 EGP/);
  assert.match(staleChunk.content, /Currently available \(verify from menu database for exact answer\): Yes/);

  harness.store.Menu[0].price = 890;
  harness.store.Menu[0].available = false;

  const captured = [];
  await processChatMessage({
    message: "What is the current price of Chicken Souvlaki and is it available?",
    _generateResponse: makeGenerationMock(captured),
  });

  const prompt = captured[0];
  assert.match(prompt.retrievedKnowledgeContext, /720 EGP/);
  assert.match(prompt.verifiedMenuFacts, /890 EGP/);
  assert.match(prompt.verifiedMenuFacts, /available: No/);
});

test("integration: system instruction enforces verified DB precedence and omits whole-menu dump", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);

  const captured = [];
  await processChatMessage({
    message: "Tell me about vegetarian options",
    _generateResponse: makeGenerationMock(captured),
  });

  const prompt = captured[0];
  const instruction = [
    SYSTEM_INSTRUCTIONS,
    prompt.restaurantContext,
    prompt.verifiedMenuFacts,
    prompt.retrievedKnowledgeContext,
    prompt.imageContext,
  ]
    .filter(Boolean)
    .join("\n\n");

  assert.match(instruction, /VERIFIED MENU FACTS/);
  assert.match(instruction, /For exact prices, currency, and availability, use VERIFIED MENU FACTS only/);
  assert.doesNotMatch(instruction, /Restaurant Menu \(source of truth for menu facts only\):/);

  const fullSize = fullMenuContextSize(harness.store.Menu);
  const hybridSize = (prompt.verifiedMenuFacts || "").length + (prompt.retrievedKnowledgeContext || "").length;
  assert.ok(hybridSize > 0 && hybridSize < fullSize, `hybrid=${hybridSize}, fullMenu=${fullSize}`);
  console.log("[phase8 metrics]", JSON.stringify({
    scenario: "Tell me about vegetarian options",
    chunksRetrieved: (prompt.retrievedKnowledgeContext || "").match(/\[\d+\]/g)?.length || 0,
    hybridContextChars: hybridSize,
    fullMenuJsonChars: fullSize,
    reductionPct: Number((((fullSize - hybridSize) / fullSize) * 100).toFixed(1)),
    embeddingCallsDuringIngestion: harness.embeddingCalls.length,
  }));
});

test("integration: streaming path uses the same hybrid context and preserves response shape", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);

  const captured = [];
  const deltas = [];
  const result = await processChatMessageStream({
    message: "How is the Salmon Fillet prepared with lemon and herbs?",
    onReplyDelta: (delta) => deltas.push(delta),
    _generateResponseStream: async (args) => {
      captured.push(args);
      if (typeof args.onReplyDelta === "function") args.onReplyDelta("Salmon ", "Salmon ");
      return {
        reply: "Salmon is oven-baked with lemon and herbs.",
        intent: "none",
        suggestedQuestions: [
          { text: "What time do you close?", category: "hours" },
          { text: "How much is the Salmon?", category: "price" },
          { text: "Do you have vegetarian dishes?", category: "menu" },
        ],
      };
    },
  });

  assert.equal(captured.length, 1);
  assert.match(captured[0].retrievedKnowledgeContext, /Salmon/);
  assert.equal(deltas.length, 1);
  assert.match(result.reply, /oven-baked/);
  assert.equal(result.language, "en");
  assert.ok(Array.isArray(result.suggestedQuestions) && result.suggestedQuestions.length === 3);
});

test("integration: unchanged re-ingestion makes zero embedding calls and ingestion errors preserve valid chunks", async (t) => {
  const harness = createRagHarness(t, { indexes: [readyIndex] });
  await seedAndIngest(harness);
  const callsAfterFirst = harness.embeddingCalls.length;
  const validSnapshot = structuredClone(harness.store.KnowledgeChunk);

  const second = await ingestAllKnowledge();
  assert.equal(second.totals.embedded, 0);
  assert.equal(harness.embeddingCalls.length, callsAfterFirst);

  harness.store.Menu[0].price = 1500;
  const originalEmbed = ai.models.embedContent;
  ai.models.embedContent = async () => {
    const err = new Error("API unavailable");
    err.status = 400;
    throw err;
  };
  const failed = await ingestAllKnowledge();
  ai.models.embedContent = originalEmbed;
  assert.ok(failed.totals.errors > 0);
  assert.deepEqual(harness.store.KnowledgeChunk, validSnapshot);
});
