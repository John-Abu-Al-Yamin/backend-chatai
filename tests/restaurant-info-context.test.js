import test from "node:test";
import assert from "node:assert/strict";

import { formatRestaurantContext } from "../src/config/restaurant-info.js";
import SYSTEM_INSTRUCTIONS from "../src/config/ai-instructions.js";
import { buildSystemInstruction } from "../src/services/ai.service.js";

test("restaurant context is built from DB data and kept separate from menu facts", () => {
  const context = formatRestaurantContext({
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
        details: {
          performer: "Live Singer",
          musicType: "Greek and International Music",
          atmosphere: "Relaxing evening atmosphere",
          entranceFee: 0,
          reservationRequired: false,
          additionalInfo: "",
        },
        isActive: true,
      },
    ],
    events: [],
  }, new Date("2026-12-15T12:00:00Z"));

  const instruction = buildSystemInstruction({
    systemInstructions: SYSTEM_INSTRUCTIONS,
    language: "ar",
    restaurantContext: context,
    menu: [{ name: "Moussaka" }],
  });

  assert.match(context, /Sunday: 10:00 AM - 12:00 AM/);
  assert.match(context, /Tuesday: 10:00 AM - 12:00 AM/);
  assert.match(context, /Tuesday Live Music \(every Tuesday, weekly recurring\)/);
  assert.match(context, /Performer: Live Singer/);
  assert.match(context, /Music type: Greek and International Music/);
  assert.match(context, /Entrance fee: Free/);
  assert.match(context, /Reservation required: No/);
  assert.match(instruction, /Restaurant Menu \(source of truth for menu facts only\)/);
  assert.match(instruction, /Never say opening hours or activity\/event information is unavailable/);
  assert.match(instruction, /Restaurant ID: athena-gouna/);
});
