import type { Request, Response } from "express";

import { whatsappService } from "../services/whatsapp/whatsapp.service.js";
import { HttpError } from "../utils/http-error.js";

function requireUser(req: Request) {
  if (!req.user) throw new HttpError(401, "Usuário não autenticado.");
  return req.user;
}

export const whatsappController = {
  async status(req: Request, res: Response) {
    res.json(await whatsappService.status(requireUser(req)));
  },

  async messages(req: Request, res: Response) {
    res.json(await whatsappService.listMessages(requireUser(req)));
  },

  async connect(req: Request, res: Response) {
    res.json(await whatsappService.connect(requireUser(req)));
  },

  async disconnect(req: Request, res: Response) {
    res.json(await whatsappService.disconnect(requireUser(req)));
  },

  async test(req: Request, res: Response) {
    const { phone, message } = req.body as { phone: string; message?: string };
    res.status(201).json(await whatsappService.sendTest(requireUser(req), phone, message));
  },

  async getSettings(req: Request, res: Response) {
    res.json(await whatsappService.getSettings(requireUser(req)));
  },

  async updateSettings(req: Request, res: Response) {
    res.json(await whatsappService.updateSettings(requireUser(req), req.body));
  },
};
