
import mongoose from "mongoose";

const menuSchema = new mongoose.Schema(
  {
    // Dish name
    name: {
      type: String,
      required: [true, "Menu item name is required"],
      trim: true,
    },

    // Menu category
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

    // Dish description
    description: {
      type: String,
      required: [true, "Description is required"],
      trim: true,
    },

    // Dish price
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },

    // Optional dish size
    size: {
      type: String,
      enum: ["small", "large"],
      default: null,
    },

    // Dish ingredients
    ingredients: {
      type: [String],
      default: [],
    },

    // Allergens information
    allergens: {
      type: [String],
      default: [],
    },

    // Dish image
    imageUrl: {
      type: String,
      default: null,
    },

    // Availability status
    available: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// Indexes for frequently used queries
menuSchema.index({ category: 1 });
menuSchema.index({ name: 1 });

const Menu = mongoose.model("Menu", menuSchema);

export default Menu;
