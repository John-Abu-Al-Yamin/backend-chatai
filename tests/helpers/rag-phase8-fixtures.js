import { ragConfig } from "../../src/config/rag.config.js";
import { ingestAllKnowledge } from "../../src/services/ingestion.service.js";

const readyIndex = {
  name: ragConfig.vectorIndexName,
  type: "vectorSearch",
  status: "READY",
  queryable: true,
  latestDefinition: {
    fields: [
      { type: "vector", path: "embedding", numDimensions: ragConfig.embeddingDimensions, similarity: "cosine" },
      { type: "filter", path: "sourceType" },
      { type: "filter", path: "isActive" },
    ],
  },
};

const menuFixture = () => [
  {
    _id: "507f1f77bcf86cd799439001",
    name: "Chicken Souvlaki",
    category: "chicken",
    course: "main",
    description: "Grilled chicken skewers with peppers and onions.",
    price: 720,
    currency: "EGP",
    ingredients: ["Chicken", "Bell peppers", "Onions", "Oregano"],
    preparation: { method: "grilled", sauce: "Tzatziki", cookingStyle: "skewers" },
    dietary: { vegetarian: false, vegan: false, glutenFree: true, dairyFree: false, lowCarb: true },
    characteristics: { flavor: ["savory", "smoky"], texture: ["juicy"], portionSize: "large", heaviness: "medium" },
    allergens: { contains: ["Dairy"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439002",
    name: "Salmon Fillet",
    category: "seafood",
    course: "main",
    description: "Oven-baked salmon with lemon and herbs.",
    price: 980,
    currency: "EGP",
    ingredients: ["Salmon", "Lemon", "Dill", "Olive oil"],
    preparation: { method: "baked", sauce: "Lemon butter", cookingStyle: "oven-baked" },
    dietary: { vegetarian: false, vegan: false, glutenFree: true, dairyFree: false, lowCarb: true },
    characteristics: { flavor: ["savory"], texture: ["tender"], portionSize: "medium", heaviness: "light" },
    allergens: { contains: ["Fish", "Dairy"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439003",
    name: "Greek Salad",
    category: "salads",
    course: "starter",
    description: "Tomatoes, cucumber, olives, and feta cheese.",
    price: 340,
    currency: "EGP",
    ingredients: ["Tomatoes", "Cucumber", "Olives", "Feta"],
    preparation: { method: "raw", sauce: "Olive oil", cookingStyle: "fresh" },
    dietary: { vegetarian: true, vegan: false, glutenFree: true, dairyFree: false, lowCarb: true },
    characteristics: { flavor: ["tangy", "salty"], texture: ["crunchy"], portionSize: "medium", heaviness: "light" },
    allergens: { contains: ["Dairy"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439004",
    name: "Falafel Plate",
    category: "starters",
    course: "starter",
    description: "Crispy chickpea falafel with tahini.",
    price: 290,
    currency: "EGP",
    ingredients: ["Chickpeas", "Parsley", "Cumin", "Tahini"],
    preparation: { method: "fried", sauce: "Tahini", cookingStyle: "crispy" },
    dietary: { vegetarian: true, vegan: true, glutenFree: false, dairyFree: true, lowCarb: false },
    characteristics: { flavor: ["herby"], texture: ["crispy"], portionSize: "medium", heaviness: "medium" },
    allergens: { contains: ["Sesame"], mayContain: ["Gluten"], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439005",
    name: "Moussaka",
    category: "meat",
    course: "main",
    description: "Layered eggplant, minced beef, and béchamel.",
    price: 560,
    currency: "EGP",
    ingredients: ["Eggplant", "Minced beef", "Milk", "Potatoes"],
    preparation: { method: "baked", sauce: "Béchamel", cookingStyle: "layered" },
    dietary: { vegetarian: false, vegan: false, glutenFree: false, dairyFree: false, lowCarb: false },
    characteristics: { flavor: ["rich", "savory"], texture: ["soft"], portionSize: "large", heaviness: "heavy" },
    allergens: { contains: ["Dairy", "Gluten"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439006",
    name: "Pastitsio",
    category: "pasta",
    course: "main",
    description: "Baked pasta with spiced beef and cream sauce.",
    price: 590,
    currency: "EGP",
    ingredients: ["Pasta", "Minced beef", "Milk", "Cheese"],
    preparation: { method: "baked", sauce: "Cream sauce", cookingStyle: "layered" },
    dietary: { vegetarian: false, vegan: false, glutenFree: false, dairyFree: false, lowCarb: false },
    characteristics: { flavor: ["rich"], texture: ["soft"], portionSize: "large", heaviness: "heavy" },
    allergens: { contains: ["Gluten", "Dairy"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439007",
    name: "Baklava",
    category: "desserts",
    course: "dessert",
    description: "Layered pastry with pistachios and honey syrup.",
    price: 220,
    currency: "EGP",
    ingredients: ["Pistachios", "Honey", "Phyllo pastry", "Butter"],
    preparation: { method: "baked", sauce: "Honey syrup", cookingStyle: "layered" },
    dietary: { vegetarian: true, vegan: false, glutenFree: false, dairyFree: false, lowCarb: false },
    characteristics: { flavor: ["sweet"], texture: ["crispy"], portionSize: "small", heaviness: "medium" },
    allergens: { contains: ["Nuts", "Gluten", "Dairy"], mayContain: [], verified: true },
    available: true,
  },
  {
    _id: "507f1f77bcf86cd799439008",
    name: "Greek Coffee",
    category: "drinks",
    course: "drink",
    description: "Traditional finely ground coffee brewed in a briki.",
    price: 95,
    currency: "EGP",
    ingredients: ["Coffee", "Water"],
    preparation: { method: "boiled", sauce: null, cookingStyle: "briki" },
    dietary: { vegetarian: true, vegan: true, glutenFree: true, dairyFree: true, lowCarb: true },
    characteristics: { flavor: ["rich"], texture: ["creamy"], portionSize: "small", heaviness: "light" },
    allergens: { contains: [], mayContain: [], verified: true },
    available: true,
  },
];

const restaurantFixture = () => ({
  _id: "507f1f77bcf86cd799439099",
  restaurantId: "athena-gouna",
  workingHours: [
    { day: "Sunday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Monday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Tuesday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Wednesday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Thursday", open: "10:00", close: "00:00", isClosed: false },
    { day: "Friday", open: "10:00", close: "01:00", isClosed: false },
    { day: "Saturday", open: "10:00", close: "01:00", isClosed: false },
  ],
  recurringActivities: [
    {
      name: "Tuesday Live Music",
      description: "Live Greek and international music every Tuesday evening.",
      day: "Tuesday",
      details: { performer: "Live Singer", musicType: "Greek and International Music", atmosphere: "Relaxing", entranceFee: 0, reservationRequired: false },
      isActive: true,
    },
  ],
  events: [],
});

const fullMenuContextSize = (menu) =>
  JSON.stringify(
    menu.map(({ imageUrl, images, __v, createdAt, updatedAt, ...item }) => item),
  ).length;

const seedAndIngest = async (harness) => {
  harness.store.Menu.push(...menuFixture());
  harness.store.RestaurantInfo.push(restaurantFixture());
  return ingestAllKnowledge();
};

const makeGenerationMock = (captured, overrides = {}) => async (args) => {
  captured.push(args);
  return {
    reply: "Here is the verified information from our menu and restaurant details.",
    intent: "none",
    suggestedQuestions: [
      { text: "What vegetarian dishes do you have?", category: "menu" },
      { text: "How much is the Salmon Fillet?", category: "price" },
      { text: "What time do you close?", category: "hours" },
    ],
    ...overrides,
  };
};

export { readyIndex, menuFixture, restaurantFixture, fullMenuContextSize, seedAndIngest, makeGenerationMock };
