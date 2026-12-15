import test from "node:test";
import assert from "node:assert/strict";

import { buildRestaurantContext } from "../src/config/restaurant-info.js";
import SYSTEM_INSTRUCTIONS from "../src/config/ai-instructions.js";
import { buildSystemInstruction } from "../src/services/ai.service.js";

test("restaurant context is separate from menu facts in the shared AI instruction", () => {
  const context = buildRestaurantContext(new Date("2026-12-15T12:00:00Z"));
  const instruction = buildSystemInstruction({
    systemInstructions: SYSTEM_INSTRUCTIONS,
    language: "ar",
    restaurantContext: context,
    menu: [{ name: "Moussaka" }],
  });

  assert.match(instruction, /opens at 10:00 AM/i);
  assert.match(instruction, /closes at 12:00 AM \(midnight\)/i);
  assert.match(instruction, /Every Tuesday: Special entertainment night; entertainment: Live singer and Music/i);
  assert.match(instruction, /Restaurant Menu \(source of truth for menu facts only\)/i);
  assert.match(instruction, /Never say opening hours or weekly event information is unavailable/i);
});
