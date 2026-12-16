import bcrypt from "bcryptjs";

import { prisma } from "../database/prisma.js";
import { usersRepository } from "../repositories/users.repository.js";
import { HttpError } from "../utils/http-error.js";
import {
  isSupremeOwner,
  SUPREME_OWNER_EMAIL,
  SUPREME_OWNER_ROLE_NAME,
} from "../utils/permissions.js";

/** Perfil que a conta do dono mostra para os outros administradores. */
const COMMON_ROLE_NAME = "Colaborador";
import type { AccessTokenPayload } from "../utils/tokens.js";
import { recordAudit } from "./audit-logs.service.js";
import { publishUsersUpdate } from "./realtime.service.js";

const userSelect = {
  id: true,
  name: true,
  email: true,
  active: true,
  mustChangePassword: true,
  cnhNumber: true,
  cnhExpiresAt: true,
  cnhPhotoUrl: true,
  cnhStatus: true,
  cnhReviewedAt: true,
  createdAt: true,
  updatedAt: true,
  department: true,
  role: true,
};

type CnhStatusValue = "PENDING" | "APPROVED" | "REJECTED";

const cnhStatusLabels: Record<CnhStatusValue, string> = {
  PENDING: "Pendente",
  APPROVED: "Aprovada",
  REJECTED: "Recusada",
};

function cnhLabel(status: CnhStatusValue | null | undefined) {
  return status ? cnhStatusLabels[status] : "Sem CNH";
}

async function assertRoleAssignmentIsAllowed(data: {
  email?: string;
  role_id?: string;
}) {
  if (!data.role_id) return;

  const role = await prisma.role.findUnique({
    where: { id: data.role_id },
  });
  if (!role) throw new HttpError(404, "Perfil não encontrado.");

  if (
    role.name === SUPREME_OWNER_ROLE_NAME &&
    data.email?.toLowerCase() !== SUPREME_OWNER_EMAIL
  ) {
    throw new HttpError(
      403,
      "Somente a conta do dono pode receber o perfil Imperador Supremo.",
    );
  }
}

function assertSupremeOwnerIsNotRemoved(currentUser: {
  email: string;
  role: { name: string };
}, data: { email?: string; role_id?: string; active?: boolean }) {
  if (
    currentUser.email.toLowerCase() !== SUPREME_OWNER_EMAIL ||
    currentUser.role.name !== SUPREME_OWNER_ROLE_NAME
  ) {
    return;
  }

  if (data.email && data.email.toLowerCase() !== SUPREME_OWNER_EMAIL) {
    throw new HttpError(403, "A conta do dono não pode trocar de e-mail.");
  }
  if (data.role_id) {
    throw new HttpError(403, "A conta do dono não pode trocar de perfil.");
  }
  if (data.active === false) {
    throw new HttpError(403, "A conta do dono não pode ser desativada.");
  }
}

type UserWithRole = { role: { id: string; name: string } };

/**
 * O perfil "Imperador Supremo" e conhecido so pelo dono. Para qualquer outra
 * pessoa que liste usuarios (CEO, Administrador), a conta do dono aparece
 * como um usuario comum: trocamos o perfil pelo de Colaborador antes de a
 * resposta sair do servidor, para que nem a tela nem a API revelem o cargo.
 */
export async function hideOwnerRole<T extends UserWithRole>(
  users: T[],
  viewer: AccessTokenPayload | undefined,
): Promise<T[]> {
  if (isSupremeOwner(viewer)) return users;
  if (!users.some((user) => user.role.name === SUPREME_OWNER_ROLE_NAME)) return users;

  const commonRole = await prisma.role.findUnique({ where: { name: COMMON_ROLE_NAME } });
  if (!commonRole) throw new HttpError(500, "Perfil padrão não encontrado.");

  return users.map((user) =>
    user.role.name === SUPREME_OWNER_ROLE_NAME ? { ...user, role: commonRole } : user,
  );
}

export const usersService = {
  list() {
    return prisma.user.findMany({
      where: { active: true },
      orderBy: { createdAt: "desc" },
      select: userSelect,
    });
  },

  async get(id: string) {
    const user = await usersRepository.findById(id);
    if (!user) throw new HttpError(404, "Usuário não encontrado.");
    return user;
  },

  async create(
    data: {
      name: string;
      email: string;
      password: string;
      department_id: string;
      role_id: string;
      active?: boolean;
    },
    actor: AccessTokenPayload,
  ) {
    await assertRoleAssignmentIsAllowed({
      email: data.email,
      role_id: data.role_id,
    });

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: data.name,
          email: data.email,
          passwordHash,
          departmentId: data.department_id,
          roleId: data.role_id,
          active: data.active ?? true,
          mustChangePassword: false,
        },
        select: userSelect,
      });
      await recordAudit(tx, {
        userId: actor.id,
        action: "CREATE_USER",
        entity: "User",
        entityId: created.id,
        detail: `Perfil: ${created.role.name} · Departamento: ${created.department.name}`,
      });
      return created;
    });
    publishUsersUpdate(user.id);
    return user;
  },

  async update(
    id: string,
    data: Partial<{
      name: string;
      email: string;
      password: string;
      department_id: string;
      role_id: string;
      active: boolean;
      cnh_status: CnhStatusValue;
    }>,
    actor: AccessTokenPayload,
  ) {
    const currentUser = await this.get(id);
    assertSupremeOwnerIsNotRemoved(currentUser, data);
    // Trocar o nome de alguem e exclusivo do Imperador Supremo, mesmo que outro
    // perfil receba "users:manage" no futuro.
    if (
      data.name !== undefined &&
      data.name !== currentUser.name &&
      !isSupremeOwner(actor)
    ) {
      throw new HttpError(403, "Somente o Imperador Supremo pode alterar o nome de um usuário.");
    }
    await assertRoleAssignmentIsAllowed({
      email: data.email ?? currentUser.email,
      role_id: data.role_id,
    });

    const passwordHash = data.password
      ? await bcrypt.hash(data.password, 10)
      : undefined;

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          name: data.name,
          email: data.email,
          passwordHash,
          mustChangePassword: data.password ? true : undefined,
          departmentId: data.department_id,
          roleId: data.role_id,
          active: data.active,
          cnhStatus: data.cnh_status,
          cnhReviewedAt: data.cnh_status ? new Date() : undefined,
        },
        select: userSelect,
      });

      const changes: string[] = [];
      if (updated.role.id !== currentUser.role.id) {
        changes.push(`Perfil: ${currentUser.role.name} → ${updated.role.name}`);
      }
      if (updated.name !== currentUser.name) {
        changes.push(`Nome: ${currentUser.name} → ${updated.name}`);
      }
      if (updated.email !== currentUser.email) {
        changes.push(`E-mail: ${currentUser.email} → ${updated.email}`);
      }
      if (updated.department.id !== currentUser.department.id) {
        changes.push(
          `Departamento: ${currentUser.department.name} → ${updated.department.name}`,
        );
      }
      if (updated.active !== currentUser.active) {
        changes.push(updated.active ? "Conta reativada" : "Conta desativada");
      }
      if (updated.cnhStatus !== currentUser.cnhStatus) {
        changes.push(
          `CNH: ${cnhLabel(currentUser.cnhStatus)} → ${cnhLabel(updated.cnhStatus)}`,
        );
      }
      if (data.password) {
        changes.push("Senha redefinida (troca obrigatória no próximo acesso)");
      }

      if (changes.length > 0) {
        // A acao nomeia a mudanca mais sensivel; o detalhe lista todas.
        const action =
          updated.role.id !== currentUser.role.id
            ? "CHANGE_ROLE"
            : data.password
              ? "RESET_PASSWORD"
              : updated.active !== currentUser.active
                ? updated.active
                  ? "REACTIVATE_USER"
                  : "DEACTIVATE_USER"
                : "UPDATE_USER";

        await recordAudit(tx, {
          userId: actor.id,
          action,
          entity: "User",
          entityId: id,
          detail: changes.join(" · "),
        });
      }

      return updated;
    });
    publishUsersUpdate(user.id);
    return user;
  },

  async reviewCnh(id: string, cnhStatus: CnhStatusValue, actor: AccessTokenPayload) {
    const currentUser = await this.get(id);
    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: {
          cnhStatus,
          cnhReviewedAt: new Date(),
        },
        select: userSelect,
      });
      await recordAudit(tx, {
        userId: actor.id,
        action: "REVIEW_CNH",
        entity: "User",
        entityId: id,
        detail: `CNH: ${cnhLabel(currentUser.cnhStatus)} → ${cnhLabel(cnhStatus)}`,
      });
      return updated;
    });
    publishUsersUpdate(user.id);
    return user;
  },

  async delete(id: string, actor: AccessTokenPayload) {
    const currentUser = await this.get(id);
    if (
      currentUser.email.toLowerCase() === SUPREME_OWNER_EMAIL &&
      currentUser.role.name === SUPREME_OWNER_ROLE_NAME
    ) {
      throw new HttpError(403, "A conta do dono não pode ser excluída.");
    }

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id },
        data: { active: false },
        select: userSelect,
      });
      if (currentUser.active) {
        await recordAudit(tx, {
          userId: actor.id,
          action: "DEACTIVATE_USER",
          entity: "User",
          entityId: id,
          detail: `Conta desativada · Perfil: ${currentUser.role.name}`,
        });
      }
      return updated;
    });
    publishUsersUpdate(user.id);
    return user;
  },
};
