import "dotenv/config";
import { generateResponse } from "../src/services/ai.service.js";
import { INTENTS } from "../src/config/intents.js";
import { getLocalizedSuggestedQuestions } from "../src/config/suggested-questions.js";
import { buildWhatsAppAction, getIntentReply } from "../src/config/whatsapp.config.js";
import { resolveChatIntent } from "../src/services/intent.service.js";
import { detectLanguage } from "../src/services/language.service.js";

const menu = [{ name: "Moussaka", price: 12, currency: "EUR", ingredients: ["eggplant", "beef"] }];

const scenarios = [
  {
    name: "book a table in English",
    message: "I want to book a table.",
    language: "en",
    expected: INTENTS.RESERVATION,
  },
  {
    name: "available tables in Arabic",
    message: "فيه أماكن فاضية في المطعم؟",
    language: "ar",
    expected: INTENTS.RESERVATION,
  },
  {
    name: "speak with staff in German",
    message: "Ich möchte mit jemandem vom Restaurant-Team sprechen.",
    language: "de",
    expected: INTENTS.CONTACT_STAFF,
  },
  {
    name: "reservation in French",
    message: "Je voudrais réserver une table.",
    language: "fr",
    expected: INTENTS.RESERVATION,
  },
  {
    name: "reservation suggested question",
    message: getLocalizedSuggestedQuestions("ar").find((item) => item.category === "reservation").text,
    language: "ar",
    expected: INTENTS.RESERVATION,
  },
  {
    name: "normal menu question",
    message: "What ingredients are in the moussaka?",
    language: "en",
    expected: INTENTS.NONE,
  },
  {
    name: "table in an unrelated context",
    message: "Can you show me a table of allergens?",
    language: "en",
    expected: INTENTS.NONE,
  },
  {
    name: "follow-up on an existing reservation conversation",
    message: "What about two people tonight?",
    language: "en",
    history: [
      { role: "user", content: "I want to book a table." },
      { role: "assistant", content: "Contact our restaurant team on WhatsApp." },
    ],
    expected: INTENTS.RESERVATION,
  },
  {
    name: "opening time in Arabic",
    message: "المطعم بيفتح الساعة كام؟",
    language: "ar",
    expected: INTENTS.NONE,
    replyMatches: /10:00|١٠:٠٠|العشرة|10 صباح/i,
    replyLanguage: "ar",
  },
  {
    name: "weekend opening hours in English",
    message: "Are you open on weekends, and what time do you close?",
    language: "en",
    expected: INTENTS.NONE,
    replyMatches: /(?=.*(?:every day|weekends))(?=.*(?:10:00|10\s*am))(?=.*(?:12:00|midnight))/i,
    replyLanguage: "en",
  },
  {
    name: "Tuesday live music in German",
    message: "Gibt es jeden Dienstag Live-Musik?",
    language: "de",
    expected: INTENTS.NONE,
    replyMatches: /(?=.*Dienstag)(?=.*(?:Sänger|Musik|Live))/i,
    replyLanguage: "de",
  },
  {
    name: "unspecified event time routes to WhatsApp in English",
    message: "What time does the singer start, and how much are tickets?",
    language: "en",
    expected: INTENTS.CONTACT_STAFF,
    replyLanguage: "en",
    forbidsReply: /\b\d{1,2}:\d{2}\b|(?:€|\$)\s*\d/,
  },
];

let failures = 0;

for (const scenario of scenarios) {
  try {
    const aiResult = await generateResponse({
      menu,
      conversationHistory: scenario.history || [],
      message: scenario.message,
      language: scenario.language,
      imageContext: "",
    });
    const intent = resolveChatIntent({
      intent: aiResult.intent,
      message: scenario.message,
      language: scenario.language,
    });

    if (intent !== scenario.expected) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: expected ${scenario.expected}, got ${intent}`);
      continue;
    }

    if (!aiResult.reply) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: empty reply`);
      continue;
    }

    if (scenario.replyMatches && !scenario.replyMatches.test(aiResult.reply)) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: reply did not include the expected restaurant fact`);
      continue;
    }
    if (scenario.replyLanguage && detectLanguage(aiResult.reply) !== scenario.replyLanguage) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: reply is not in ${scenario.replyLanguage}`);
      continue;
    }
    if (scenario.forbidsReply?.test(aiResult.reply)) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: reply invented an unsupported event time or price`);
      continue;
    }

    const questions = aiResult.suggestedQuestions;
    if (
      !Array.isArray(questions) ||
      questions.length !== 3 ||
      questions.some((item) => detectLanguage(item.text) !== scenario.language)
    ) {
      failures += 1;
      console.error(`FAIL ${scenario.name}: suggestions are not in ${scenario.language}`);
      continue;
    }

    if (intent === INTENTS.NONE) {
      if (questions.some((item) => typeof item.category !== "string" || !item.category.trim())) {
        failures += 1;
        console.error(`FAIL ${scenario.name}: invalid suggestion category`);
        continue;
      }
    } else {
      const action = buildWhatsAppAction({ intent, language: scenario.language });
      const url = new URL(action.url);
      const prefilled = url.searchParams.get("text");
      const reply = getIntentReply({ intent, language: scenario.language });
      if (url.origin !== "https://wa.me" || url.pathname !== `/${action.phone}` || !prefilled || !reply) {
        failures += 1;
        console.error(`FAIL ${scenario.name}: invalid WhatsApp action`);
        continue;
      }
    }

    console.log(`PASS ${scenario.name}`);
  } catch (error) {
    failures += 1;
    console.error(`FAIL ${scenario.name}: ${error?.message || error}`);
  }
}

if (failures > 0) {
  process.exitCode = 1;
} else {
  console.log(`PASS ${scenarios.length} live AI intent scenarios`);
}
