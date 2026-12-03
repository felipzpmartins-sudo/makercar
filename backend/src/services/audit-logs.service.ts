import type { Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "../database/prisma.js";
import { HttpError } from "../utils/http-error.js";
import { isSupremeOwner } from "../utils/permissions.js";
import type { AccessTokenPayload } from "../utils/tokens.js";

/*
 * Auditoria do sistema.
 *
 * A gravacao fica espalhada pelos services (cada um registra o que faz). Aqui
 * moram o helper de gravacao e a leitura — que e exclusiva do Imperador
 * Supremo: a rota exige "audit:read" e o service confere isSupremeOwner() de
 * novo, no mesmo padrao das outras ferramentas do dono.
 */

type AuditClient = Prisma.TransactionClient | PrismaClient;

export interface AuditEntry {
  /** null quando nao ha autor confirmado (login que falhou). */
  userId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  detail?: string | null;
}

export async function recordAudit(client: AuditClient, entry: AuditEntry) {
  await client.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      detail: entry.detail?.trim() ? entry.detail.trim() : null,
    },
  });
}

/**
 * Monta a lista "Campo: antes → depois" so com o que mudou.
 * `format` traduz o valor (status, booleano); `summary` troca a seta por uma
 * frase fixa, para textos longos e fotos ("Descrição alterada").
 */
export function describeChanges<T extends Record<string, unknown>>(
  before: T,
  after: T,
  fields: Array<{
    key: keyof T;
    label: string;
    format?: (value: unknown) => string;
    summary?: string;
  }>,
) {
  const changes: string[] = [];
  for (const field of fields) {
    const previous = before[field.key];
    const next = after[field.key];
    if (JSON.stringify(previous ?? null) === JSON.stringify(next ?? null)) continue;
    if (field.summary) {
      changes.push(field.summary);
      continue;
    }
    const format = field.format ?? ((value: unknown) => (value === null || value === undefined || value === "" ? "vazio" : String(value)));
    changes.push(`${field.label}: ${format(previous)} → ${format(next)}`);
  }
  return changes;
}

export const statusLabels: Record<string, string> = {
  AVAILABLE: "Disponível",
  IN_USE: "Em uso",
  RESERVED: "Reservado",
  MAINTENANCE: "Manutenção",
  UNAVAILABLE: "Indisponível",
};

export function formatStatus(value: unknown) {
  return statusLabels[String(value)] ?? String(value);
}

export function formatYesNo(value: unknown) {
  return value ? "sim" : "não";
}

/** Entidade dos registros de login: fica fora da lista por padrao. */
export const ACCESS_ENTITY = "Access";

export interface ListAuditLogsQuery {
  entity?: string;
  exclude_entity?: string;
  action?: string;
  user_id?: string;
  from?: Date;
  to?: Date;
  page: number;
  page_size: number;
}

interface AuditTarget {
  label: string;
  description?: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertOwner(user: AccessTokenPayload) {
  if (!isSupremeOwner(user)) {
    throw new HttpError(403, "Apenas o Imperador Supremo pode ver a auditoria.");
  }
}

function formatPeriod(start: Date, end: Date) {
  const format = (date: Date) =>
    date.toLocaleString("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  return `${format(start)} a ${format(end)}`;
}

/**
 * Traduz entity + entityId em algo que uma pessoa reconhece ("Strada (ABC1D23)").
 * Busca em lote por tipo de entidade para nao fazer uma consulta por linha.
 */
async function resolveTargets(
  logs: Array<{ entity: string; entityId: string | null }>,
) {
  const idsByEntity = new Map<string, Set<string>>();
  for (const log of logs) {
    if (!log.entityId || !UUID_PATTERN.test(log.entityId)) continue;
    const ids = idsByEntity.get(log.entity) ?? new Set<string>();
    ids.add(log.entityId);
    idsByEntity.set(log.entity, ids);
  }

  const ids = (entity: string) => Array.from(idsByEntity.get(entity) ?? []);
  const targets = new Map<string, AuditTarget>();
  const key = (entity: string, id: string) => `${entity}:${id}`;

  // Login fica em "Access", mas o alvo e a propria conta.
  const userIds = Array.from(new Set([...ids("User"), ...ids(ACCESS_ENTITY)]));

  const [
    reservations,
    equipmentReservations,
    roomReservations,
    vehicles,
    users,
    equipments,
    categories,
    rooms,
  ] = await Promise.all([
      ids("Reservation").length
        ? prisma.reservation.findMany({
            where: { id: { in: ids("Reservation") } },
            select: {
              id: true,
              pickupDate: true,
              returnDate: true,
              vehicle: { select: { name: true, plate: true } },
              user: { select: { name: true } },
            },
          })
        : [],
      ids("EquipmentReservation").length
        ? prisma.equipmentReservation.findMany({
            where: { id: { in: ids("EquipmentReservation") } },
            select: {
              id: true,
              startDate: true,
              endDate: true,
              equipment: { select: { name: true } },
              user: { select: { name: true } },
            },
          })
        : [],
      ids("MeetingRoomReservation").length
        ? prisma.meetingRoomReservation.findMany({
            where: { id: { in: ids("MeetingRoomReservation") } },
            select: {
              id: true,
              title: true,
              startDate: true,
              endDate: true,
              room: { select: { name: true } },
              user: { select: { name: true } },
            },
          })
        : [],
      ids("Vehicle").length
        ? prisma.vehicle.findMany({
            where: { id: { in: ids("Vehicle") } },
            select: { id: true, name: true, plate: true },
          })
        : [],
      userIds.length
        ? prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, name: true, email: true },
          })
        : [],
      ids("Equipment").length
        ? prisma.equipment.findMany({
            where: { id: { in: ids("Equipment") } },
            select: { id: true, name: true, category: { select: { name: true } } },
          })
        : [],
      ids("EquipmentCategory").length
        ? prisma.equipmentCategory.findMany({
            where: { id: { in: ids("EquipmentCategory") } },
            select: { id: true, name: true },
          })
        : [],
      ids("MeetingRoom").length
        ? prisma.meetingRoom.findMany({
            where: { id: { in: ids("MeetingRoom") } },
            select: { id: true, name: true, location: true },
          })
        : [],
    ]);

  for (const item of reservations) {
    targets.set(key("Reservation", item.id), {
      label: `${item.vehicle.name} (${item.vehicle.plate})`,
      description: `Reserva de ${item.user.name} · ${formatPeriod(item.pickupDate, item.returnDate)}`,
    });
  }
  for (const item of equipmentReservations) {
    targets.set(key("EquipmentReservation", item.id), {
      label: item.equipment.name,
      description: `Reserva de ${item.user.name} · ${formatPeriod(item.startDate, item.endDate)}`,
    });
  }
  for (const item of roomReservations) {
    targets.set(key("MeetingRoomReservation", item.id), {
      label: item.room.name,
      description: `${item.title} · ${item.user.name} · ${formatPeriod(item.startDate, item.endDate)}`,
    });
  }
  for (const item of vehicles) {
    targets.set(key("Vehicle", item.id), {
      label: `${item.name} (${item.plate})`,
    });
  }
  for (const item of users) {
    const target = { label: item.name, description: item.email };
    targets.set(key("User", item.id), target);
    targets.set(key(ACCESS_ENTITY, item.id), target);
  }
  for (const item of equipments) {
    targets.set(key("Equipment", item.id), {
      label: item.name,
      description: item.category.name,
    });
  }
  for (const item of categories) {
    targets.set(key("EquipmentCategory", item.id), { label: item.name });
  }
  for (const item of rooms) {
    targets.set(key("MeetingRoom", item.id), {
      label: item.name,
      description: item.location ?? undefined,
    });
  }

  return (entity: string, entityId: string | null) =>
    entityId ? (targets.get(key(entity, entityId)) ?? null) : null;
}

export const auditLogsService = {
  async list(user: AccessTokenPayload, query: ListAuditLogsQuery) {
    assertOwner(user);

    const where: Prisma.AuditLogWhereInput = {
      // Filtrar por um modulo vence o "ocultar acessos".
      entity: query.entity ?? (query.exclude_entity ? { not: query.exclude_entity } : undefined),
      action: query.action,
      userId: query.user_id,
      createdAt:
        query.from || query.to
          ? {
              ...(query.from ? { gte: query.from } : {}),
              // "to" chega como inicio do dia seguinte: limite exclusivo.
              ...(query.to ? { lt: query.to } : {}),
            }
          : undefined,
    };

    const [total, logs] = await prisma.$transaction([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.page_size,
        take: query.page_size,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    const targetOf = await resolveTargets(logs);

    return {
      items: logs.map((log) => ({
        id: log.id,
        action: log.action,
        entity: log.entity,
        entityId: log.entityId,
        detail: log.detail,
        createdAt: log.createdAt,
        user: log.user
          ? {
              id: log.user.id,
              name: log.user.name,
              email: log.user.email,
              role: log.user.role.name,
            }
          : null,
        target: targetOf(log.entity, log.entityId),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  },

  /** Opcoes dos filtros: so o que de fato existe no log. */
  async filters(user: AccessTokenPayload) {
    assertOwner(user);

    const [entities, actions, actors] = await Promise.all([
      prisma.auditLog.findMany({
        distinct: ["entity"],
        select: { entity: true },
        orderBy: { entity: "asc" },
      }),
      prisma.auditLog.findMany({
        distinct: ["action"],
        select: { action: true },
        orderBy: { action: "asc" },
      }),
      prisma.auditLog.findMany({
        where: { userId: { not: null } },
        distinct: ["userId"],
        select: { user: { select: { id: true, name: true, email: true } } },
      }),
    ]);

    return {
      entities: entities.map((item) => item.entity),
      actions: actions.map((item) => item.action),
      users: actors
        .map((item) => item.user)
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    };
  },
};
