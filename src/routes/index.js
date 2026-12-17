import express from "express";

import { getMenu } from "../controllers/menu.controller.js";
import { getRestaurantInfo } from "../controllers/restaurantInfo.controller.js";
import { sendChatMessage, sendChatMessageStream, getChatWelcome } from "../controllers/chat.controller.js";
import { getReviews, createReview, getFeedback, createFeedback } from "../controllers/feedback.controller.js";

const router = express.Router();

router.get("/menu", getMenu);
router.get("/restaurant-info", getRestaurantInfo);
router.post("/chat", sendChatMessage);
router.post("/chat/stream", sendChatMessageStream);
router.get("/chat/welcome", getChatWelcome);

router.get("/reviews", getReviews);
router.post("/reviews", createReview);
router.get("/feedback", getFeedback);
router.post("/feedback", createFeedback);

export default router;
