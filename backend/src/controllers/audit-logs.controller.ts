import type { Request, Response } from "express";

import type { RequestWithValidatedQuery } from "../middlewares/validate.middleware.js";
import {
  auditLogsService,
  type ListAuditLogsQuery,
} from "../services/audit-logs.service.js";
import { HttpError } from "../utils/http-error.js";

function requireUser(req: Request) {
  if (!req.user) throw new HttpError(401, "Usuário não autenticado.");
  return req.user;
}

export const auditLogsController = {
  async list(req: Request, res: Response) {
    const query = (req as RequestWithValidatedQuery<ListAuditLogsQuery>).validatedQuery;
    if (!query) throw new HttpError(400, "Filtros inválidos.");
    res.json(await auditLogsService.list(requireUser(req), query));
  },

  async filters(req: Request, res: Response) {
    res.json(await auditLogsService.filters(requireUser(req)));
  },
};
