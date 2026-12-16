import type { Request, Response } from "express";

import { hideOwnerRole, usersService } from "../services/users.service.js";
import { HttpError } from "../utils/http-error.js";

function requireUser(req: Request) {
  if (!req.user) throw new HttpError(401, "Usuário não autenticado.");
  return req.user;
}

export const usersController = {
  async list(req: Request, res: Response) {
    res.json(await hideOwnerRole(await usersService.list(), req.user));
  },

  async get(req: Request, res: Response) {
    const [user] = await hideOwnerRole([await usersService.get(String(req.params.id))], req.user);
    res.json(user);
  },

  async create(req: Request, res: Response) {
    const user = await usersService.create(req.body, requireUser(req));
    res.status(201).json(user);
  },

  async update(req: Request, res: Response) {
    res.json(
      await usersService.update(String(req.params.id), req.body, requireUser(req)),
    );
  },

  async reviewCnh(req: Request, res: Response) {
    const actor = requireUser(req);
    const user = await usersService.reviewCnh(String(req.params.id), req.body.cnh_status, actor);
    const [visible] = await hideOwnerRole([user], actor);
    res.json(visible);
  },

  async delete(req: Request, res: Response) {
    res.json(await usersService.delete(String(req.params.id), requireUser(req)));
  },
};
