import express from "express";

import { getMenu } from "../controllers/menu.controller.js";
import { getRestaurantInfo } from "../controllers/restaurantInfo.controller.js";
import { sendChatMessage, sendChatMessageStream, getChatWelcome } from "../controllers/chat.controller.js";
import { getReviews, createReview, getFeedback, createFeedback } from "../controllers/feedback.controller.js";
import { register, login } from "../controllers/auth.controller.js";
import {
  getPendingRestaurantAdmins,
  approveRestaurantAdmin,
  rejectRestaurantAdmin,
} from "../controllers/admin.controller.js";
import { authenticate, authorizeRoles } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.js";
import { registerSchema, loginSchema } from "../validators/auth.schema.js";
import { chatMessageSchema } from "../validators/chat.schema.js";
import { createReviewSchema, createFeedbackSchema } from "../validators/feedback.schema.js";
import { userIdParamSchema, rejectRestaurantAdminSchema } from "../validators/admin.schema.js";

const router = express.Router();

const requireSuperAdmin = [authenticate, authorizeRoles("super_admin")];

router.get(
  "/admin/restaurant-admins/pending",
  ...requireSuperAdmin,
  getPendingRestaurantAdmins
);
router.patch(
  "/admin/restaurant-admins/:id/approve",
  ...requireSuperAdmin,
  validate({ params: userIdParamSchema }),
  approveRestaurantAdmin
);
router.patch(
  "/admin/restaurant-admins/:id/reject",
  ...requireSuperAdmin,
  validate({ params: userIdParamSchema, body: rejectRestaurantAdminSchema }),
  rejectRestaurantAdmin
);

router.post("/auth/register", validate({ body: registerSchema }), register);
router.post("/auth/login", validate({ body: loginSchema }), login);

router.get("/menu", getMenu);
router.get("/restaurant-info", getRestaurantInfo);
router.post("/chat", validate({ body: chatMessageSchema }), sendChatMessage);
router.post("/chat/stream", validate({ body: chatMessageSchema }), sendChatMessageStream);
router.get("/chat/welcome", getChatWelcome);

router.get("/reviews", getReviews);
router.post("/reviews", validate({ body: createReviewSchema }), createReview);
router.get("/feedback", getFeedback);
router.post("/feedback", validate({ body: createFeedbackSchema }), createFeedback);

export default router;
