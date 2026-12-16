import { z } from "zod";

export const sendWhatsappTestSchema = z.object({
  phone: z.string().trim().min(8).max(30),
  message: z.string().trim().max(1000).optional(),
});

// As regras entre campos (minimo <= maximo, inicio != fim) ficam em
// validateSettings(), que tambem considera os valores ja salvos.
export const updateWhatsappSettingsSchema = z.object({
  useEmoji: z.boolean().optional(),
  paused: z.boolean().optional(),
  minDelaySeconds: z.number().int().min(5).max(3600).optional(),
  maxDelaySeconds: z.number().int().min(5).max(3600).optional(),
  quietStartHour: z.number().int().min(0).max(23).optional(),
  quietEndHour: z.number().int().min(0).max(23).optional(),
  // 0 desliga o "digitando..."; ate 2 minutos.
  typingSeconds: z.number().int().min(0).max(120).optional(),
  botName: z.string().trim().min(1).max(30).optional(),
  // Vazio apaga o numero de quem aprova.
  approverPhone: z.string().trim().max(30).optional(),
  // Vazio volta ao texto padrao.
  pickupTemplate: z.string().max(1000).optional(),
  returnTemplate: z.string().max(1000).optional(),
  approvalTemplate: z.string().max(1000).optional(),
});
