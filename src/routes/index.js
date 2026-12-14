import express from "express";

import { getMenu } from "../controllers/menu.controller.js";
import { sendChatMessage, getChatWelcome } from "../controllers/chat.controller.js";

const router = express.Router();

router.get("/menu", getMenu);
router.post("/chat", sendChatMessage);
router.get("/chat/welcome", getChatWelcome);

export default router;
