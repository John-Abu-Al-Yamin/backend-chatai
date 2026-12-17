const RESTAURANT_TIME_ZONE = process.env.RESTAURANT_TIME_ZONE || "Africa/Cairo";

const DAY_ORDER = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const getCurrentLocalWeekday = (date = new Date(), timeZone = RESTAURANT_TIME_ZONE) => {
  try {
    return new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(date);
  }
};

const formatTime = (value) => {
  if (typeof value !== "string" || !value.trim()) return null;
  const [hStr, mStr] = value.trim().split(":");
  const hours = Number(hStr);
  const minutes = Number(mStr);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return value.trim();
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutePart = String(minutes).padStart(2, "0");
  return `${hour12}:${minutePart} ${period}`;
};

const formatWorkingHours = (workingHours = []) => {
  if (!Array.isArray(workingHours) || workingHours.length === 0) {
    return "- Not specified.";
  }

  const byDay = new Map(workingHours.map((item) => [item.day, item]));
  const ordered = DAY_ORDER.filter((day) => byDay.has(day)).map((day) => byDay.get(day));
  const remaining = workingHours.filter((item) => !DAY_ORDER.includes(item.day));
  const items = [...ordered, ...remaining];

  return items
    .map((item) => {
      if (item.isClosed) return `- ${item.day}: Closed`;
      const open = formatTime(item.open) || "Not specified";
      const close = formatTime(item.close) || "Not specified";
      return `- ${item.day}: ${open} - ${close}`;
    })
    .join("\n");
};

const formatRecurringActivities = (activities = []) => {
  const active = Array.isArray(activities) ? activities.filter((item) => item && item.isActive !== false) : [];
  if (active.length === 0) return "- None.";

  return active
    .map((item) => {
      const lines = [`- ${item.name} (every ${item.day}, weekly recurring)`];
      if (item.description) lines.push(`  Description: ${item.description}`);
      if (item.startTime || item.endTime) {
        const start = formatTime(item.startTime) || "Not specified";
        const end = formatTime(item.endTime) || "Not specified";
        lines.push(`  Time: ${start} - ${end}`);
      } else {
        lines.push("  Time: Not specified.");
      }
      const details = item.details || {};
      if (details.performer) lines.push(`  Performer: ${details.performer}`);
      if (details.musicType) lines.push(`  Music type: ${details.musicType}`);
      if (details.atmosphere) lines.push(`  Atmosphere: ${details.atmosphere}`);
      lines.push(`  Entrance fee: ${Number(details.entranceFee) > 0 ? details.entranceFee : "Free"}`);
      lines.push(`  Reservation required: ${details.reservationRequired ? "Yes" : "No"}`);
      if (details.additionalInfo) lines.push(`  Additional info: ${details.additionalInfo}`);
      return lines.join("\n");
    })
    .join("\n");
};

const formatEvents = (events = []) => {
  const active = Array.isArray(events) ? events.filter((item) => item && item.isActive !== false) : [];
  if (active.length === 0) return "- None.";

  return active
    .map((item) => {
      const dateValue = item.date ? new Date(item.date) : null;
      const dateLabel =
        dateValue && !Number.isNaN(dateValue.getTime())
          ? dateValue.toISOString().slice(0, 10)
          : "Date not specified";
      const lines = [`- ${item.name} (${dateLabel})`];
      if (item.description) lines.push(`  Description: ${item.description}`);
      if (item.startTime || item.endTime) {
        const start = formatTime(item.startTime) || "Not specified";
        const end = formatTime(item.endTime) || "Not specified";
        lines.push(`  Time: ${start} - ${end}`);
      }
      const details = item.details || {};
      if (details.performer) lines.push(`  Performer: ${details.performer}`);
      if (details.musicType) lines.push(`  Music type: ${details.musicType}`);
      lines.push(`  Entrance fee: ${Number(details.entranceFee) > 0 ? details.entranceFee : "Free"}`);
      lines.push(`  Reservation required: ${details.reservationRequired ? "Yes" : "No"}`);
      if (details.additionalInfo) lines.push(`  Additional info: ${details.additionalInfo}`);
      return lines.join("\n");
    })
    .join("\n");
};

const formatRestaurantContext = (restaurantInfo, date = new Date()) => {
  if (!restaurantInfo) {
    return [
      "RESTAURANT INFORMATION (source of truth):",
      "Restaurant information is currently unavailable.",
      `Current local weekday (${RESTAURANT_TIME_ZONE}): ${getCurrentLocalWeekday(date)}.`,
      "Do not invent opening hours, activities, or event details.",
    ].join("\n");
  }

  const name = restaurantInfo.restaurantId || "Restaurant";

  return [
    "RESTAURANT INFORMATION (source of truth):",
    `Restaurant ID: ${name}`,
    `Current local weekday (${RESTAURANT_TIME_ZONE}): ${getCurrentLocalWeekday(date)}.`,
    "",
    "Working hours:",
    formatWorkingHours(restaurantInfo.workingHours),
    "",
    "Recurring weekly activities (these happen every week on the specified day, not a one-time date):",
    formatRecurringActivities(restaurantInfo.recurringActivities),
    "",
    "Special events:",
    formatEvents(restaurantInfo.events),
    "",
    "Use the working hours for questions about opening/closing times or whether the restaurant is open on a specific day.",
    "Use recurring activities/events for questions about parties, entertainment, or live music.",
    "Do not invent any details not listed above. For unavailable details, direct the customer to the existing WhatsApp action in the customer's language.",
  ].join("\n");
};

export { RESTAURANT_TIME_ZONE, getCurrentLocalWeekday, formatRestaurantContext };
