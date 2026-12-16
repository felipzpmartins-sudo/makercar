import { Router } from "express";

import { whatsappController } from "../controllers/whatsapp.controller.js";
import { asyncHandler } from "../middlewares/async-handler.js";
import { authenticate, authorize } from "../middlewares/auth.middleware.js";
import { validateBody } from "../middlewares/validate.middleware.js";
import {
  sendWhatsappTestSchema,
  updateWhatsappSettingsSchema,
} from "../validators/whatsapp.validator.js";

// Exclusivo do Imperador Supremo: "audit:read" so ele tem, e o service confere
// isSupremeOwner() de novo.
export const whatsappRoutes = Router();

whatsappRoutes.use(authenticate, authorize("audit:read"));
whatsappRoutes.get("/status", asyncHandler(whatsappController.status));
whatsappRoutes.get("/messages", asyncHandler(whatsappController.messages));
whatsappRoutes.post("/connect", asyncHandler(whatsappController.connect));
whatsappRoutes.post("/disconnect", asyncHandler(whatsappController.disconnect));
whatsappRoutes.post(
  "/test",
  validateBody(sendWhatsappTestSchema),
  asyncHandler(whatsappController.test),
);
whatsappRoutes.get("/settings", asyncHandler(whatsappController.getSettings));
whatsappRoutes.put(
  "/settings",
  validateBody(updateWhatsappSettingsSchema),
  asyncHandler(whatsappController.updateSettings),
);
