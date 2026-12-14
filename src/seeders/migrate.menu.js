import dotenv from "dotenv";

import connectDB from "../config/db.js";
import Menu from "../models/Menu.js";

dotenv.config();

const toCourse = (category) => {
  if (category === "desserts") return "dessert";
  if (category === "drinks") return "drink";
  if (["chicken", "meat", "seafood", "pasta"].includes(category)) return "main";
  if (["starters", "salads"].includes(category)) return "starter";
  return null;
};

const migrate = async () => {
  try {
    await connectDB();

    const items = await Menu.find({}).lean();

    for (const item of items) {
      const allergens = Array.isArray(item.allergens)
        ? { contains: item.allergens, mayContain: [], verified: false }
        : {
            contains: Array.isArray(item.allergens?.contains) ? item.allergens.contains : [],
            mayContain: Array.isArray(item.allergens?.mayContain) ? item.allergens.mayContain : [],
            verified: typeof item.allergens?.verified === "boolean" ? item.allergens.verified : false,
          };

      const images = Array.isArray(item.images) && item.images.length
        ? item.images.filter((u) => typeof u === "string" && u.trim())
        : (typeof item.imageUrl === "string" && item.imageUrl.trim() ? [item.imageUrl.trim()] : []);

      const update = {
        course: item.course ?? toCourse(item.category),
        currency: item.currency ?? null,
        preparation: {
          method: item.preparation?.method ?? null,
          sauce: item.preparation?.sauce ?? null,
          cookingStyle: item.preparation?.cookingStyle ?? null,
        },
        dietary: {
          vegetarian: item.dietary?.vegetarian ?? null,
          vegan: item.dietary?.vegan ?? null,
          glutenFree: item.dietary?.glutenFree ?? null,
          dairyFree: item.dietary?.dairyFree ?? null,
          lowCarb: item.dietary?.lowCarb ?? null,
        },
        characteristics: {
          flavor: Array.isArray(item.characteristics?.flavor) ? item.characteristics.flavor : [],
          texture: Array.isArray(item.characteristics?.texture) ? item.characteristics.texture : [],
          portionSize: item.characteristics?.portionSize ?? (item.size ?? null),
          heaviness: item.characteristics?.heaviness ?? null,
        },
        allergens,
        images,
      };

      await Menu.updateOne({ _id: item._id }, { $set: update });
    }

    console.log(`Menu migration complete. Updated ${items.length} item(s).`);
    process.exit(0);
  } catch (error) {
    console.error("Error migrating menu:", error);
    process.exit(1);
  }
};

migrate();
