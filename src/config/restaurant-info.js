const RESTAURANT_INFO = Object.freeze({
  name: "Athena Greek Taverna",
  openingHours: Object.freeze({
    days: "Every day (7 days a week, including weekends)",
    opensAt: "10:00 AM",
    closesAt: "12:00 AM (midnight)",
  }),
  weeklyEvents: Object.freeze([
    Object.freeze({
      day: "Every Tuesday",
      event: "Special entertainment night",
      entertainment: Object.freeze(["Live singer", "Music"]),
    }),
  ]),
});

const RESTAURANT_TIME_ZONE = process.env.RESTAURANT_TIME_ZONE || "Africa/Cairo";

const getCurrentLocalWeekday = (date = new Date(), timeZone = RESTAURANT_TIME_ZONE) => {
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(date);
  }
};

const buildRestaurantContext = (date = new Date()) => {
  const events = RESTAURANT_INFO.weeklyEvents
    .map((item) => `- ${item.day}: ${item.event}; entertainment: ${item.entertainment.join(" and ")}`)
    .join("\n");

  return [
    "RESTAURANT INFORMATION (source of truth):",
    `Restaurant: ${RESTAURANT_INFO.name}`,
    `Opening hours: ${RESTAURANT_INFO.openingHours.days}; opens at ${RESTAURANT_INFO.openingHours.opensAt}; closes at ${RESTAURANT_INFO.openingHours.closesAt}.`,
    `Weekly events:`,
    events,
    `Current local weekday (${RESTAURANT_TIME_ZONE}): ${getCurrentLocalWeekday(date)}.`,
    "Regular opening hours apply every day and are separate from weekly events.",
    "Event start/end times, ticket prices, availability, booking requirements, artist names, and other event details are not provided.",
    "For questions about event availability or any unspecified event details, direct the customer to contact the restaurant through the existing WhatsApp action.",
  ].join("\n");
};

export { RESTAURANT_INFO, RESTAURANT_TIME_ZONE, getCurrentLocalWeekday, buildRestaurantContext };
