import "dotenv/config";
import { generateResponse } from "../src/services/ai.service.js";
import { detectLanguage } from "../src/services/language.service.js";
import { formatRestaurantContext } from "../src/config/restaurant-info.js";

const menu = [{ name: "Moussaka", price: 12, currency: "EUR", ingredients: ["eggplant", "beef"] }];
const restaurantContext = formatRestaurantContext({
  restaurantId: "athena-gouna",
  workingHours: [
    { day: "Sunday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Monday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Tuesday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Wednesday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Thursday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Friday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Saturday", open: "10:00", close: "00:00", isClosed: false },
  ],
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
});
const hours = /(?=.*(?:10:00|١٠[:：]٠٠|10\s*(?:am|صباح)|١٠\s*صباح))(?=.*(?:12:00|١٢[:：]٠٠|midnight|منتصف الليل|١٢.*ليل))/iu;
const everyDay = /every day|daily|weekends|كل يوم|كل أيام الأسبوع|يوميًا|يوميا|طوال الأسبوع/iu;
const scenarios = [
  { message: "المطعم بيفتح الساعة كام؟", language: "ar", validate: (reply) => hours.test(reply) },
  { message: "المطعم بيقفل الساعة كام؟", language: "ar", validate: (reply) => /12:00|١٢[:：]٠٠|منتصف الليل|١٢.*ليل|midnight/iu.test(reply) },
  { message: "هل المطعم مفتوح يوم الأحد؟", language: "ar", validate: (reply) => everyDay.test(reply) && hours.test(reply) },
  { message: "What time do you open?", language: "en", validate: (reply) => /10:00|10\s*am/i.test(reply) },
  { message: "What time do you close?", language: "en", validate: (reply) => /12:00|midnight/i.test(reply) },
  { message: "Are you open on weekends?", language: "en", validate: (reply) => everyDay.test(reply) && hours.test(reply) },
  { message: "هل عندكم حفلة يوم الثلاثاء؟", language: "ar", validate: (reply) => /الثلاثاء|ثلاثاء/u.test(reply) && /مغني|مغنية|مطرب|موسيقى|غنا/u.test(reply) && /كل\s*ثلاثاء|كل\s*أسبوع|أسبوعي/u.test(reply) },
  { message: "Do you have live music every Tuesday?", language: "en", validate: (reply) => /Tuesday/i.test(reply) && /singer|music/i.test(reply) && /every\s+(week|tuesday)|weekly/i.test(reply) },
];

let failed = false;
for (const scenario of scenarios) {
  try {
    let result;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        result = await generateResponse({
          menu,
          restaurantContext,
          message: scenario.message,
          language: scenario.language,
          conversationHistory: [],
          imageContext: "",
        });
        break;
      } catch (error) {
        if (error?.cause?.status !== 503 || attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 2000));
      }
    }
    const replyLanguage = detectLanguage(result.reply);
    const valid = replyLanguage === scenario.language && scenario.validate(result.reply);
    console.log(`${valid ? "PASS" : "FAIL"} ${scenario.message}`);
    console.log(`  AI: ${result.reply}`);
    if (!valid) {
      console.error(`  Expected language ${scenario.language}; detected ${replyLanguage}. Restaurant facts did not match.`);
      failed = true;
    }
  } catch (error) {
    failed = true;
    console.error(`FAIL ${scenario.message}: ${error?.message || error}`);
  }
}

if (failed) process.exitCode = 1;
