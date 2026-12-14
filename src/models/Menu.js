import mongoose from "mongoose";

const menuSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Menu item name is required"],
      trim: true,
    },

    category: {
      type: String,
      required: [true, "Category is required"],
      enum: [
        "starters",
        "salads",
        "chicken",
        "meat",
        "seafood",
        "pasta",
        "desserts",
        "drinks",
      ],
    },

    course: {
      type: String,
      enum: ["starter", "main", "dessert", "drink", "side"],
      default: null,
    },

    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
    },

    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },

    currency: {
      type: String,
      default: null,
      trim: true,
    },

    // Optional dish size (preserved for existing records)
    size: {
      type: String,
      enum: ["small", "large"],
      default: null,
    },

    ingredients: {
      type: [String],
      default: [],
    },

    preparation: {
      method: {
        type: String,
        enum: ["grilled", "fried", "baked", "sauteed", "boiled", "raw", "slow-cooked", "mixed"],
        default: null,
      },
      sauce: {
        type: String,
        default: null,
        trim: true,
      },
      cookingStyle: {
        type: String,
        default: null,
        trim: true,
      },
    },

    dietary: {
      vegetarian: { type: Boolean, default: null },
      vegan: { type: Boolean, default: null },
      glutenFree: { type: Boolean, default: null },
      dairyFree: { type: Boolean, default: null },
      lowCarb: { type: Boolean, default: null },
    },

    characteristics: {
      flavor: {
        type: [
          {
            type: String,
            enum: ["savory", "sweet", "sour", "spicy", "salty", "tangy", "creamy", "herby", "smoky", "rich"],
          },
        ],
        default: [],
      },
      texture: {
        type: [
          {
            type: String,
            enum: ["crispy", "tender", "creamy", "juicy", "crunchy", "soft", "chewy"],
          },
        ],
        default: [],
      },
      portionSize: {
        type: String,
        enum: ["small", "medium", "large"],
        default: null,
      },
      heaviness: {
        type: String,
        enum: ["light", "medium", "heavy"],
        default: null,
      },
    },

    allergens: {
      contains: { type: [String], default: [] },
      mayContain: { type: [String], default: [] },
      verified: { type: Boolean, default: false },
    },

    imageUrl: {
      type: String,
      default: null,
    },

    images: {
      type: [String],
      default: [],
    },

    available: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

menuSchema.index({ category: 1 });
menuSchema.index({ name: 1 });

const Menu = mongoose.model("Menu", menuSchema);

export default Menu;
