const INTENTS = Object.freeze({
  NONE: "none",
  RESERVATION: "reservation",
  CONTACT_STAFF: "contact_staff",
});

const INTENT_ALIASES = Object.freeze({
  none: INTENTS.NONE,
  general: INTENTS.NONE,
  menu: INTENTS.NONE,
  reservation: INTENTS.RESERVATION,
  booking: INTENTS.RESERVATION,
  book_table: INTENTS.RESERVATION,
  table_reservation: INTENTS.RESERVATION,
  contact_staff: INTENTS.CONTACT_STAFF,
  contact: INTENTS.CONTACT_STAFF,
  staff: INTENTS.CONTACT_STAFF,
  speak_to_staff: INTENTS.CONTACT_STAFF,
});

const ACTIONABLE_INTENTS = new Set([INTENTS.RESERVATION, INTENTS.CONTACT_STAFF]);

const normalizeIntent = (value) => {
  if (typeof value !== "string") return INTENTS.NONE;
  const key = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return INTENT_ALIASES[key] || INTENTS.NONE;
};

const isActionableIntent = (value) => ACTIONABLE_INTENTS.has(normalizeIntent(value));

export { INTENTS, ACTIONABLE_INTENTS, normalizeIntent, isActionableIntent };
