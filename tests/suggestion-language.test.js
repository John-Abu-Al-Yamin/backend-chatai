import test from "node:test";
import assert from "node:assert/strict";

import { INTENTS } from "../src/config/intents.js";
import { SUPPORTED_SUGGESTION_LANGUAGES } from "../src/config/suggested-questions.js";
import { detectLanguage } from "../src/services/language.service.js";
import {
  getFallbackSuggestedQuestions,
  localizeSuggestedQuestions,
} from "../src/services/ai.service.js";

const INTERNAL_CATEGORIES = new Set([
  "ingredients",
  "allergens",
  "preparation",
  "taste",
  "dietary",
  "similar",
  "portion",
  "recommendation",
  "price",
  "menu",
  "reservation",
  "general",
]);

test("English questions on an Arabic response are replaced with Arabic questions", () => {
  const result = localizeSuggestedQuestions({
    questions: [
      { text: "How can I contact the restaurant staff?", category: "reservation" },
      { text: "What is the best way to book a table?", category: "reservation" },
      { text: "Are you open for dinner tonight?", category: "reservation" },
    ],
    language: "ar",
    intent: INTENTS.RESERVATION,
  });

  assert.equal(result.length, 3);
  assert.ok(result.every((item) => detectLanguage(item.text) === "ar"));
  assert.ok(result.every((item) => INTERNAL_CATEGORIES.has(item.category)));
});

test("correctly localized AI questions are preserved", () => {
  const questions = [
    { text: "إزاي أعرف لو فيه ترابيزة متاحة؟", category: "reservation" },
    { text: "ممكن أحجز ترابيزة النهارده؟", category: "reservation" },
    { text: "مين من المطعم يقدر يساعدني في الحجز؟", category: "general" },
  ];

  const result = localizeSuggestedQuestions({
    questions,
    language: "ar",
    intent: INTENTS.RESERVATION,
  });

  assert.deepEqual(result, questions);
});

test("fallback questions use the detected language for every supported language and intent", () => {
  for (const language of SUPPORTED_SUGGESTION_LANGUAGES) {
    for (const intent of [INTENTS.NONE, INTENTS.RESERVATION, INTENTS.CONTACT_STAFF]) {
      const questions = getFallbackSuggestedQuestions(language, intent);
      assert.equal(questions.length, 3);
      assert.ok(
        questions.every((item) => detectLanguage(item.text) === language),
        `${language}/${intent}: ${JSON.stringify(questions)}`,
      );
      assert.ok(questions.every((item) => INTERNAL_CATEGORIES.has(item.category)));
    }
  }
});

test("detected language is shared by the customer message and its suggestions", () => {
  const examples = [
    { message: "Can I reserve a table for tonight?", language: "en" },
    { message: "فيه أماكن فاضية في المطعم؟", language: "ar" },
    { message: "Können wir einen Tisch reservieren?", language: "de" },
    { message: "Je voudrais réserver une table.", language: "fr" },
  ];

  for (const example of examples) {
    assert.equal(detectLanguage(example.message), example.language);

    const questions = getFallbackSuggestedQuestions(example.language, INTENTS.RESERVATION);
    assert.ok(questions.every((item) => detectLanguage(item.text) === example.language));
  }
});
