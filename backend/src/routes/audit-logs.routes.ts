import { Router } from "express";

import { auditLogsController } from "../controllers/audit-logs.controller.js";
import { asyncHandler } from "../middlewares/async-handler.js";
import { authenticate, authorize } from "../middlewares/auth.middleware.js";
import { validateQuery } from "../middlewares/validate.middleware.js";
import { listAuditLogsQuerySchema } from "../validators/audit-logs.validator.js";

export const auditLogsRoutes = Router();

auditLogsRoutes.use(authenticate, authorize("audit:read"));
auditLogsRoutes.get("/filters", asyncHandler(auditLogsController.filters));
auditLogsRoutes.get(
  "/",
  validateQuery(listAuditLogsQuerySchema),
  asyncHandler(auditLogsController.list),
);
