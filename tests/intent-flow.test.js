import test from "node:test";
import assert from "node:assert/strict";

import { INTENTS } from "../src/config/intents.js";
import { getLocalizedSuggestedQuestions } from "../src/config/suggested-questions.js";
import {
  WHATSAPP_CONFIG,
  WHATSAPP_MESSAGES,
  getIntentReply,
} from "../src/config/whatsapp.config.js";
import {
  buildIntentActions,
  hasIntentActionBeenShown,
  resolveChatIntent,
} from "../src/services/intent.service.js";

const runIntentFlow = ({ message, aiIntent, language, conversation = null }) => {
  const intent = resolveChatIntent({ intent: aiIntent, message, language });
  const reply = getIntentReply({ intent, language }) || "regular menu reply";
  const actions = buildIntentActions({ conversation, intent, language });
  return { intent, reply, actions };
};

const getWhatsAppText = (action) =>
  new URL(action.url).searchParams.get("text");

test("English book-a-table request returns reservation intent and localized WhatsApp action", () => {
  const result = runIntentFlow({
    message: "I want to book a table.",
    aiIntent: "reservation",
    language: "en",
  });

  assert.equal(result.intent, INTENTS.RESERVATION);
  assert.equal(result.actions.length, 1);
  assert.equal(result.actions[0].type, "whatsapp");
  assert.equal(result.actions[0].phone, WHATSAPP_CONFIG.phone);
  assert.equal(getWhatsAppText(result.actions[0]), WHATSAPP_MESSAGES.reservation.en);
  assert.match(result.reply, /book a table/i);
});

test("Arabic availability request returns reservation intent and Arabic WhatsApp message", () => {
  const result = runIntentFlow({
    message: "فيه أماكن فاضية في المطعم؟",
    aiIntent: "reservation",
    language: "ar",
  });

  assert.equal(result.intent, INTENTS.RESERVATION);
  assert.equal(getWhatsAppText(result.actions[0]), WHATSAPP_MESSAGES.reservation.ar);
  assert.match(result.actions[0].label, /واتساب/);
});

test("German staff request returns contact_staff intent and German WhatsApp message", () => {
  const result = runIntentFlow({
    message: "Ich möchte mit jemandem vom Restaurant-Team sprechen.",
    aiIntent: "contact_staff",
    language: "de",
  });

  assert.equal(result.intent, INTENTS.CONTACT_STAFF);
  assert.equal(getWhatsAppText(result.actions[0]), WHATSAPP_MESSAGES.contact_staff.de);
});

test("French reservation request returns reservation intent and French WhatsApp message", () => {
  const result = runIntentFlow({
    message: "Je voudrais réserver une table.",
    aiIntent: "reservation",
    language: "fr",
  });

  assert.equal(result.intent, INTENTS.RESERVATION);
  assert.equal(getWhatsAppText(result.actions[0]), WHATSAPP_MESSAGES.reservation.fr);
});

test("clicking the localized reservation suggestion triggers the reservation flow", () => {
  const suggestion = getLocalizedSuggestedQuestions("ar").find(
    (item) => item.category === "reservation",
  );
  const result = runIntentFlow({
    message: suggestion.text,
    aiIntent: "none",
    language: "ar",
  });

  assert.equal(suggestion.text, "حجز ترابيزة");
  assert.equal(result.intent, INTENTS.RESERVATION);
  assert.equal(result.actions.length, 1);
});

test("normal menu question keeps the regular reply with no WhatsApp action", () => {
  const result = runIntentFlow({
    message: "What ingredients are in the moussaka?",
    aiIntent: "none",
    language: "en",
  });

  assert.equal(result.intent, INTENTS.NONE);
  assert.equal(result.reply, "regular menu reply");
  assert.deepEqual(result.actions, []);
});

test("asking for unspecified Tuesday event details offers the existing WhatsApp action", () => {
  for (const scenario of [
    { message: "What time does the Tuesday event start?", language: "en" },
    { message: "Wie viel kostet das Konzert am Dienstag?", language: "de" },
    { message: "بكام تذاكر حفلة يوم الثلاثاء؟", language: "ar" },
  ]) {
    const result = runIntentFlow({ ...scenario, aiIntent: "none" });
    assert.equal(result.intent, INTENTS.CONTACT_STAFF);
    assert.equal(result.actions[0]?.type, "whatsapp");
    assert.ok(getWhatsAppText(result.actions[0]));
  }
});

test("ordinary Tuesday music questions do not trigger a WhatsApp handoff", () => {
  const result = runIntentFlow({
    message: "Is there live music every Tuesday?",
    aiIntent: "none",
    language: "en",
  });

  assert.equal(result.intent, INTENTS.NONE);
  assert.deepEqual(result.actions, []);
});

test("mentioning a table in an unrelated context is not a reservation", () => {
  const result = runIntentFlow({
    message: "Can you show me a table of allergens?",
    aiIntent: "none",
    language: "en",
  });

  assert.equal(result.intent, INTENTS.NONE);
  assert.deepEqual(result.actions, []);
});

test("an informational table request is not turned into a reservation by the AI", () => {
  const result = runIntentFlow({
    message: "Can you show me a table of allergens?",
    aiIntent: "reservation",
    language: "en",
  });

  assert.equal(result.intent, INTENTS.NONE);
  assert.deepEqual(result.actions, []);
});

test("follow-up in an existing reservation conversation does not repeat the WhatsApp action", () => {
  const conversation = {
    messages: [
      { role: "user", content: "I want to book a table." },
      { role: "assistant", content: "Contact our team on WhatsApp.", intent: "reservation" },
    ],
  };

  assert.equal(
    hasIntentActionBeenShown({ conversation, intent: INTENTS.RESERVATION }),
    true,
  );

  const result = runIntentFlow({
    message: "Is there a table for two tonight?",
    aiIntent: "reservation",
    language: "en",
    conversation,
  });

  assert.equal(result.intent, INTENTS.RESERVATION);
  assert.deepEqual(result.actions, []);
});

test("WhatsApp URL uses the centralized international phone number", () => {
  assert.equal(WHATSAPP_CONFIG.phone, "201286976691");

  const [action] = buildIntentActions({
    intent: INTENTS.RESERVATION,
    language: "en",
  });
  const url = new URL(action.url);

  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/201286976691");
  assert.equal(url.searchParams.get("text"), WHATSAPP_MESSAGES.reservation.en);
});

test("suggested questions keep the four original entries and add reservation in every language", () => {
  const expectedOriginal = ["en", "ar", "de", "fr", "ru"];

  for (const language of expectedOriginal) {
    const questions = getLocalizedSuggestedQuestions(language);
    assert.equal(questions.length, 5);
    assert.deepEqual(
      questions.slice(0, 4).map((item) => item.category),
      ["menu", "dietary", "recommendation", "recommendation"],
    );

    const reservation = questions.find((item) => item.category === "reservation");
    assert.ok(reservation?.text);
  }
});
