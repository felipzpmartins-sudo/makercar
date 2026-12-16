import { apiRequest } from "@/services/apiClient";

/* Bot de WhatsApp — rotas exclusivas do Imperador Supremo. */

export type WhatsappState = "disconnected" | "connecting" | "qr" | "connected";

export interface WhatsappStatus {
  state: WhatsappState;
  qrDataUrl: string | null;
  phone: string | null;
  lastError: string | null;
  counts?: { sentToday: number; queued: number; failedToday: number };
}

export interface WhatsappSettings {
  useEmoji: boolean;
  paused: boolean;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  quietStartHour: number;
  quietEndHour: number;
  /** Segundos mostrando "digitando..." antes de cada mensagem (0 desliga). */
  typingSeconds: number;
  botName: string;
  /** Recebe o aviso de reserva nova (Juliana). */
  approverPhone: string | null;
  /** null = usa o texto padrao. */
  pickupTemplate: string | null;
  returnTemplate: string | null;
  approvalTemplate: string | null;
  defaultTemplates?: Record<WhatsappTemplateKey, string>;
}

export type WhatsappTemplateKey = "pickup" | "return" | "approval";

export interface WhatsappMessage {
  id: string;
  phone: string;
  body: string;
  status: "QUEUED" | "SENT" | "FAILED";
  attempts: number;
  lastError: string | null;
  createdAt: string;
  sentAt: string | null;
}

// O apiRequest ja manda Content-Type: application/json.
const json = (body: unknown): RequestInit => ({ body: JSON.stringify(body) });

export const whatsappService = {
  status() {
    return apiRequest<WhatsappStatus>("/whatsapp/status");
  },
  messages() {
    return apiRequest<WhatsappMessage[]>("/whatsapp/messages");
  },
  connect() {
    return apiRequest<WhatsappStatus>("/whatsapp/connect", { method: "POST" });
  },
  disconnect() {
    return apiRequest<WhatsappStatus>("/whatsapp/disconnect", { method: "POST" });
  },
  sendTest(phone: string, message?: string) {
    return apiRequest<WhatsappMessage>("/whatsapp/test", {
      method: "POST",
      ...json({ phone, message: message?.trim() || undefined }),
    });
  },
  settings() {
    return apiRequest<WhatsappSettings>("/whatsapp/settings");
  },
  updateSettings(settings: Partial<WhatsappSettings>) {
    return apiRequest<WhatsappSettings>("/whatsapp/settings", { method: "PUT", ...json(settings) });
  },
};
