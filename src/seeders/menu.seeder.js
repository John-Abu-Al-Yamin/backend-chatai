
import mongoose from "mongoose";
import dotenv from "dotenv";

import connectDB from "../config/db.js";
import Menu from "../models/Menu.js";
import menuData from "../data/data.js";

dotenv.config();

const importData = async () => {
  try {
    await connectDB();

    await Menu.deleteMany({});

    await Menu.insertMany(menuData);

    console.log("Menu data imported successfully!");

    process.exit(0);
  } catch (error) {
    console.error("Error importing menu:", error);

    process.exit(1);
  }
};

importData();
