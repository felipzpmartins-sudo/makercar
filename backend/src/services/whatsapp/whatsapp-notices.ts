import { ReservationStatus } from "@prisma/client";

import { env } from "../../config/env.js";
import { prisma } from "../../database/prisma.js";
import { DEFAULT_TEMPLATES, formatBrasiliaDateTime, renderTemplate } from "./whatsapp-templates.js";
import { enqueueWhatsappMessage, getWhatsappSettingsRow } from "./whatsapp.service.js";

/*
 * Avisos automaticos do bot:
 * - Juliana (WhatsApp de quem aprova) recebe cada reserva de veiculo nova.
 * - Quem reservou recebe lembrete de registrar a retirada e a devolucao,
 *   5 min depois do horario, uma vez so. So reservas cujo horario passou nas
 *   ultimas 2 h entram: as antigas travadas nunca recebem nada.
 * Nada aqui pode derrubar a requisicao que disparou o aviso.
 */

const REMINDER_DELAY_MS = 5 * 60 * 1000;
const REMINDER_WINDOW_MS = 2 * 60 * 60 * 1000;
const SCAN_INTERVAL_MS = 60 * 1000;

interface ReservationForNotice {
  pickupDate: Date;
  returnDate: Date;
  reason: string;
  user: { name: string; phone: string | null };
  vehicle: { name: string; plate: string };
}

function frontendLink(path: string) {
  return env.FRONTEND_URL ? new URL(path, env.FRONTEND_URL).toString() : "";
}

function reservationVars(reservation: ReservationForNotice, botName: string, linkPath: string) {
  const fullName = reservation.user.name.trim();
  return {
    nome: fullName.split(/\s+/)[0] ?? fullName,
    nome_completo: fullName,
    bot: botName,
    veiculo: reservation.vehicle.name,
    placa: reservation.vehicle.plate,
    retirada: formatBrasiliaDateTime(reservation.pickupDate),
    devolucao: formatBrasiliaDateTime(reservation.returnDate),
    motivo: reservation.reason,
    link: frontendLink(linkPath),
  };
}

const noticeInclude = {
  user: { select: { name: true, phone: true } },
  vehicle: { select: { name: true, plate: true } },
} as const;

/** Avisa quem aprova que ha reserva de veiculo nova. Nunca lanca erro. */
export async function notifyApproverOfNewReservation(reservationId: string) {
  try {
    const settings = await getWhatsappSettingsRow();
    if (!settings.approverPhone) return;
    const reservation = await prisma.reservation.findUnique({
      where: { id: reservationId },
      include: noticeInclude,
    });
    if (!reservation) return;
    const template = settings.approvalTemplate ?? DEFAULT_TEMPLATES.approval;
    await enqueueWhatsappMessage({
      phone: settings.approverPhone,
      body: renderTemplate(template, reservationVars(reservation, settings.botName, "/admin")),
    });
  } catch (error) {
    console.error("[whatsapp] falha ao avisar quem aprova", error);
  }
}

/** Enfileira os lembretes vencidos. Devolve quantos foram enfileirados. */
export async function runReminderScan(now: Date): Promise<number> {
  const settings = await getWhatsappSettingsRow();
  const windowStart = new Date(now.getTime() - REMINDER_WINDOW_MS);
  const due = new Date(now.getTime() - REMINDER_DELAY_MS);
  let queued = 0;

  const kinds = [
    {
      status: ReservationStatus.APPROVED,
      dateField: "pickupDate",
      sentField: "pickupReminderSentAt",
      template: settings.pickupTemplate ?? DEFAULT_TEMPLATES.pickup,
    },
    {
      status: ReservationStatus.ACTIVE,
      dateField: "returnDate",
      sentField: "returnReminderSentAt",
      template: settings.returnTemplate ?? DEFAULT_TEMPLATES.return,
    },
  ] as const;

  for (const kind of kinds) {
    const reservations = await prisma.reservation.findMany({
      where: {
        status: kind.status,
        deletedAt: null,
        [kind.sentField]: null,
        [kind.dateField]: { gte: windowStart, lte: due },
        user: { phone: { not: null } },
      },
      include: noticeInclude,
    });

    for (const reservation of reservations) {
      // Marca antes de enfileirar: se outra varredura pegar a mesma reserva,
      // so uma consegue a marcacao.
      const claimed = await prisma.reservation.updateMany({
        where: { id: reservation.id, [kind.sentField]: null },
        data: { [kind.sentField]: now },
      });
      if (claimed.count !== 1 || !reservation.user.phone) continue;
      await enqueueWhatsappMessage({
        phone: reservation.user.phone,
        body: renderTemplate(kind.template, reservationVars(reservation, settings.botName, "/frota")),
      });
      queued += 1;
    }
  }
  return queued;
}

let scannerStarted = false;

/** Varre os lembretes a cada minuto. Chamar de novo nao cria outro laco. */
export function startReminderScanner() {
  if (scannerStarted) return;
  scannerStarted = true;
  setInterval(() => {
    runReminderScan(new Date()).catch((error) => {
      console.error("[whatsapp] falha na varredura de lembretes", error);
    });
  }, SCAN_INTERVAL_MS);
}
