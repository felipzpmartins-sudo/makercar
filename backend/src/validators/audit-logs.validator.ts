import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  entity: z.string().trim().min(1).max(60).optional(),
  exclude_entity: z.string().trim().min(1).max(60).optional(),
  action: z.string().trim().min(1).max(60).optional(),
  user_id: z.string().uuid().optional(),
  // O front manda instantes ISO ja convertidos do fuso local: "from" e o
  // inicio do primeiro dia e "to" o inicio do dia seguinte ao ultimo.
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(50),
});
