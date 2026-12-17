import mongoose from "mongoose";
import dotenv from "dotenv";

import connectDB from "../config/db.js";
import RestaurantInfo from "../models/RestaurantInfo.js";

dotenv.config();

const restaurantInfoData = {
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
};

const seedRestaurantInfo = async () => {
  try {
    await connectDB();

    await RestaurantInfo.findOneAndUpdate(
      { restaurantId: restaurantInfoData.restaurantId },
      { $set: restaurantInfoData },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    console.log("Restaurant info seeded successfully!");
    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    console.error("Error seeding restaurant info:", error);
    try {
      await mongoose.disconnect();
    } catch {
      // ignore disconnect error on failure
    }
    process.exit(1);
  }
};

seedRestaurantInfo();
