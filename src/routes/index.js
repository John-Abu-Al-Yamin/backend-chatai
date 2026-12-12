import express from "express";

import { getMenu } from "../controllers/menu.controller.js";
import { sendChatMessage } from "../controllers/chat.controller.js";

const router = express.Router();

router.get("/menu", getMenu);
router.post("/chat", sendChatMessage);

export default router;
