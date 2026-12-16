import { Router } from "express";

import { auditLogsRoutes } from "./audit-logs.routes.js";
import { authRoutes } from "./auth.routes.js";
import { checklistsRoutes } from "./checklists.routes.js";
import { dashboardRoutes } from "./dashboard.routes.js";
import { departmentsRoutes } from "./departments.routes.js";
import { equipmentReservationsRoutes } from "./equipment-reservations.routes.js";
import { equipmentRoutes } from "./equipment.routes.js";
import { eventsRoutes } from "./events.routes.js";
import { meetingRoomReservationsRoutes } from "./meeting-room-reservations.routes.js";
import { meetingRoomsRoutes } from "./meeting-rooms.routes.js";
import { reservationsRoutes } from "./reservations.routes.js";
import { rolesRoutes } from "./roles.routes.js";
import { usersRoutes } from "./users.routes.js";
import { vehiclesRoutes } from "./vehicles.routes.js";
import { whatsappRoutes } from "./whatsapp.routes.js";

export const routes = Router();

routes.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "makercar-api" });
});

routes.use("/auth", authRoutes);
routes.use("/audit-logs", auditLogsRoutes);
routes.use("/users", usersRoutes);
routes.use("/roles", rolesRoutes);
routes.use("/departments", departmentsRoutes);
routes.use("/events", eventsRoutes);
routes.use("/vehicles", vehiclesRoutes);
routes.use("/reservations", reservationsRoutes);
routes.use("/checklists", checklistsRoutes);
routes.use("/dashboard", dashboardRoutes);
routes.use("/equipment", equipmentRoutes);
routes.use("/equipment-reservations", equipmentReservationsRoutes);
routes.use("/rooms", meetingRoomsRoutes);
routes.use("/room-reservations", meetingRoomReservationsRoutes);
routes.use("/whatsapp", whatsappRoutes);
