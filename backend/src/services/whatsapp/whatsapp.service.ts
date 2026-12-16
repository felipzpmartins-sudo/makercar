import { WhatsappMessageStatus } from "@prisma/client";

import { prisma } from "../../database/prisma.js";
import { HttpError } from "../../utils/http-error.js";
import { isSupremeOwner } from "../../utils/permissions.js";
import type { AccessTokenPayload } from "../../utils/tokens.js";
import { recordAudit } from "../audit-logs.service.js";
import { DEFAULT_TEMPLATES, type TemplateKey } from "./whatsapp-templates.js";
import { whatsappClient } from "./whatsapp.client.js";
import {
  isQuietHour,
  normalizeBrazilPhone,
  randomDelayMs,
  stripEmoji,
  typingDurationMs,
  validateSettings,
} from "./whatsapp-utils.js";

/*
 * Fila e configuracoes do bot de WhatsApp.
 *
 * Tudo que aparece no painel e exclusivo do Imperador Supremo: a rota exige
 * "audit:read" e cada funcao confere isSupremeOwner() de novo, como na
 * Auditoria. O laco de envio roda sozinho no processo do backend.
 */

const SETTINGS_ID = 1;
const MAX_ATTEMPTS = 3;
const TICK_MS = 3000;
const DEFAULT_TEST_MESSAGE = "Teste do bot MakerCar ✅";

export interface WhatsappSettingsInput {
  useEmoji?: boolean;
  paused?: boolean;
  minDelaySeconds?: number;
  maxDelaySeconds?: number;
  quietStartHour?: number;
  quietEndHour?: number;
  typingSeconds?: number;
  botName?: string;
  approverPhone?: string;
  pickupTemplate?: string;
  returnTemplate?: string;
  approvalTemplate?: string;
}

function assertOwner(user: AccessTokenPayload) {
  if (!isSupremeOwner(user)) {
    throw new HttpError(403, "Apenas o Imperador Supremo pode usar o WhatsApp do bot.");
  }
}

export function getWhatsappSettingsRow() {
  return prisma.whatsappSettings.upsert({
    where: { id: SETTINGS_ID },
    update: {},
    create: { id: SETTINGS_ID },
  });
}

/**
 * Texto vindo do painel: ausente mantem o salvo; vazio ou igual ao padrao vira
 * null (= usa o padrao do codigo, que pode melhorar em versoes futuras).
 */
function templateOrDefault(input: string | undefined, current: string | null, key: TemplateKey) {
  if (input === undefined) return current;
  const text = input.replace(/\r\n/g, "\n").trim();
  return !text || text === DEFAULT_TEMPLATES[key] ? null : text;
}

/** Inicio do dia de hoje em Brasilia, para as contagens do painel. */
function startOfTodayInBrasilia() {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );
  return new Date(`${today}T00:00:00-03:00`);
}

export async function enqueueWhatsappMessage(input: {
  phone: string;
  body: string;
  requestedById?: string | null;
  ignoreQuietHours?: boolean;
}) {
  const phone = normalizeBrazilPhone(input.phone);
  if (!phone) throw new HttpError(400, "Número de telefone inválido. Use DDD + número.");
  return prisma.whatsappMessage.create({
    data: {
      phone,
      body: input.body,
      requestedById: input.requestedById ?? null,
      ignoreQuietHours: input.ignoreQuietHours ?? false,
    },
  });
}

// ---------------------------------------------------------------------------
// Laco de envio
// ---------------------------------------------------------------------------

let workerStarted = false;
let nextAllowedAt = 0;

async function sendNextMessage() {
  if (whatsappClient.getStatus().state !== "connected") return;
  if (Date.now() < nextAllowedAt) return;

  const settings = await getWhatsappSettingsRow();
  if (settings.paused) return;

  const quiet = isQuietHour(new Date(), settings.quietStartHour, settings.quietEndHour);
  const message = await prisma.whatsappMessage.findFirst({
    where: {
      status: WhatsappMessageStatus.QUEUED,
      ...(quiet ? { ignoreQuietHours: true } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  if (!message) return;

  const text = settings.useEmoji ? message.body : stripEmoji(message.body);
  const attempts = message.attempts + 1;
  try {
    await whatsappClient.sendText(message.phone, text, typingDurationMs(settings.typingSeconds));
    await prisma.whatsappMessage.update({
      where: { id: message.id },
      data: { status: WhatsappMessageStatus.SENT, attempts, sentAt: new Date(), lastError: null },
    });
  } catch (error) {
    await prisma.whatsappMessage.update({
      where: { id: message.id },
      data: {
        attempts,
        status: attempts >= MAX_ATTEMPTS ? WhatsappMessageStatus.FAILED : WhatsappMessageStatus.QUEUED,
        lastError: error instanceof Error ? error.message : "Falha ao enviar.",
      },
    });
  }
  nextAllowedAt = Date.now() + randomDelayMs(settings.minDelaySeconds, settings.maxDelaySeconds);
}

/** Inicia o laco unico que esvazia a fila. Chamar de novo nao cria outro. */
export function startWhatsappWorker() {
  if (workerStarted) return;
  workerStarted = true;
  const loop = async () => {
    try {
      await sendNextMessage();
    } catch (error) {
      console.error("[whatsapp] erro no laço de envio", error);
    }
    setTimeout(loop, TICK_MS);
  };
  setTimeout(loop, TICK_MS);
}

// ---------------------------------------------------------------------------
// Painel do Imperador Supremo
// ---------------------------------------------------------------------------

export const whatsappService = {
  async status(user: AccessTokenPayload) {
    assertOwner(user);
    const since = startOfTodayInBrasilia();
    const [sentToday, queued, failedToday] = await Promise.all([
      prisma.whatsappMessage.count({
        where: { status: WhatsappMessageStatus.SENT, sentAt: { gte: since } },
      }),
      prisma.whatsappMessage.count({ where: { status: WhatsappMessageStatus.QUEUED } }),
      prisma.whatsappMessage.count({
        where: { status: WhatsappMessageStatus.FAILED, createdAt: { gte: since } },
      }),
    ]);
    return { ...whatsappClient.getStatus(), counts: { sentToday, queued, failedToday } };
  },

  async listMessages(user: AccessTokenPayload) {
    assertOwner(user);
    return prisma.whatsappMessage.findMany({
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        phone: true,
        body: true,
        status: true,
        attempts: true,
        lastError: true,
        createdAt: true,
        sentAt: true,
      },
    });
  },

  async connect(user: AccessTokenPayload) {
    assertOwner(user);
    await whatsappClient.connect();
    await recordAudit(prisma, { userId: user.id, action: "CONNECT", entity: "Whatsapp" });
    return whatsappClient.getStatus();
  },

  async disconnect(user: AccessTokenPayload) {
    assertOwner(user);
    await whatsappClient.disconnect();
    await recordAudit(prisma, { userId: user.id, action: "DISCONNECT", entity: "Whatsapp" });
    return whatsappClient.getStatus();
  },

  async sendTest(user: AccessTokenPayload, phone: string, message?: string) {
    assertOwner(user);
    const created = await enqueueWhatsappMessage({
      phone,
      body: message?.trim() || DEFAULT_TEST_MESSAGE,
      requestedById: user.id,
      ignoreQuietHours: true,
    });
    await recordAudit(prisma, {
      userId: user.id,
      action: "SEND_TEST",
      entity: "Whatsapp",
      entityId: created.id,
      detail: `Teste para ${created.phone}`,
    });
    return created;
  },

  async getSettings(user: AccessTokenPayload) {
    assertOwner(user);
    return { ...(await getWhatsappSettingsRow()), defaultTemplates: DEFAULT_TEMPLATES };
  },

  async updateSettings(user: AccessTokenPayload, input: WhatsappSettingsInput) {
    assertOwner(user);
    const current = await getWhatsappSettingsRow();
    const next = {
      useEmoji: input.useEmoji ?? current.useEmoji,
      paused: input.paused ?? current.paused,
      minDelaySeconds: input.minDelaySeconds ?? current.minDelaySeconds,
      maxDelaySeconds: input.maxDelaySeconds ?? current.maxDelaySeconds,
      quietStartHour: input.quietStartHour ?? current.quietStartHour,
      quietEndHour: input.quietEndHour ?? current.quietEndHour,
      typingSeconds: input.typingSeconds ?? current.typingSeconds,
      botName: input.botName?.trim() || current.botName,
      approverPhone:
        input.approverPhone === undefined
          ? current.approverPhone
          : input.approverPhone.trim()
            ? normalizeBrazilPhone(input.approverPhone)
            : null,
      pickupTemplate: templateOrDefault(input.pickupTemplate, current.pickupTemplate, "pickup"),
      returnTemplate: templateOrDefault(input.returnTemplate, current.returnTemplate, "return"),
      approvalTemplate: templateOrDefault(input.approvalTemplate, current.approvalTemplate, "approval"),
    };
    if (input.approverPhone?.trim() && !next.approverPhone) {
      throw new HttpError(400, "WhatsApp de quem aprova inválido. Use DDD + número.");
    }
    const problem = validateSettings(next);
    if (problem) throw new HttpError(400, problem);

    const updated = await prisma.whatsappSettings.update({
      where: { id: SETTINGS_ID },
      data: next,
    });
    await recordAudit(prisma, {
      userId: user.id,
      action: "UPDATE_SETTINGS",
      entity: "Whatsapp",
      detail:
        `Emoji ${next.useEmoji ? "ligado" : "desligado"}; envio ${next.paused ? "pausado" : "ativo"}; ` +
        `pausa ${next.minDelaySeconds}-${next.maxDelaySeconds}s; ` +
        `silêncio ${next.quietStartHour}h-${next.quietEndHour}h; digitando ${next.typingSeconds}s`,
    });
    return { ...updated, defaultTemplates: DEFAULT_TEMPLATES };
  },
};
