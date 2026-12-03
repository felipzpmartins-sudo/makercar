import type { Request, Response } from "express";

import { usersService } from "../services/users.service.js";
import { HttpError } from "../utils/http-error.js";

function requireUser(req: Request) {
  if (!req.user) throw new HttpError(401, "Usuário não autenticado.");
  return req.user;
}

export const usersController = {
  async list(_req: Request, res: Response) {
    res.json(await usersService.list());
  },

  async get(req: Request, res: Response) {
    res.json(await usersService.get(String(req.params.id)));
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
    res.json(
      await usersService.reviewCnh(
        String(req.params.id),
        req.body.cnh_status,
        requireUser(req),
      ),
    );
  },

  async delete(req: Request, res: Response) {
    res.json(await usersService.delete(String(req.params.id), requireUser(req)));
  },
};
