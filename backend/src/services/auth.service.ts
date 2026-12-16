import bcrypt from "bcryptjs";

import { prisma } from "../database/prisma.js";
import { usersRepository } from "../repositories/users.repository.js";
import { HttpError } from "../utils/http-error.js";
import { getPermissions } from "../utils/permissions.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../utils/tokens.js";
import { formatClientInfo, type ClientInfo } from "../utils/request-context.js";
import { ACCESS_ENTITY, recordAudit } from "./audit-logs.service.js";
import { uploadCnhPhoto } from "./photo-storage.service.js";
import { normalizeBrazilPhone } from "./whatsapp/whatsapp-utils.js";
import { publishUsersUpdate } from "./realtime.service.js";

function toTokenUser(user: {
  id: string;
  name: string;
  email: string;
  departmentId: string;
  role: { name: string };
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    departmentId: user.departmentId,
    role: user.role.name,
  };
}

export const authService = {
  async register(data: {
    name: string;
    email: string;
    password: string;
    department: string;
  }, client?: ClientInfo) {
    const existingUser = await usersRepository.findByEmail(data.email);
    if (existingUser) {
      throw new HttpError(409, "Já existe uma conta com este e-mail.");
    }

    const [department, role] = await Promise.all([
      prisma.department.upsert({
        where: { name: data.department },
        update: {},
        create: { name: data.department },
      }),
      prisma.role.findUnique({ where: { name: "Colaborador" } }),
    ]);

    if (!role) {
      throw new HttpError(500, "Perfil Colaborador não configurado.");
    }

    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: {
        name: data.name,
        email: data.email,
        passwordHash,
        departmentId: department.id,
        roleId: role.id,
        active: true,
      },
      include: { department: true, role: true },
    });
    await recordAudit(prisma, {
      userId: user.id,
      action: "REGISTER",
      entity: "User",
      entityId: user.id,
      detail: [`Departamento: ${department.name}`, formatClientInfo(client)]
        .filter(Boolean)
        .join(" · "),
    });
    publishUsersUpdate(user.id);

    const tokenUser = toTokenUser(user);

    return {
      access_token: signAccessToken(tokenUser),
      refresh_token: signRefreshToken(tokenUser),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        department: user.department,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        cnhNumber: user.cnhNumber,
        cnhExpiresAt: user.cnhExpiresAt,
        cnhPhotoUrl: user.cnhPhotoUrl,
        cnhStatus: user.cnhStatus,
        phone: user.phone,
      },
      permissions: getPermissions(user.role.name),
    };
  },

  async login(email: string, password: string, client?: ClientInfo) {
    const user = await usersRepository.findByEmail(email);
    // E-mail que nao existe nao e registrado: nao ha conta para apontar, e o
    // campo pode conter qualquer coisa que a pessoa digitou (ate a senha).
    if (!user) {
      throw new HttpError(401, "E-mail ou senha inválidos.");
    }

    // Tentativas que falham nao tem autor confirmado: userId fica vazio e a
    // conta visada vai como alvo.
    if (!user.active) {
      await recordAudit(prisma, {
        userId: null,
        action: "LOGIN_BLOCKED",
        entity: ACCESS_ENTITY,
        entityId: user.id,
        detail: ["Conta desativada", formatClientInfo(client)].filter(Boolean).join(" · "),
      });
      throw new HttpError(401, "E-mail ou senha inválidos.");
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      await recordAudit(prisma, {
        userId: null,
        action: "LOGIN_FAILED",
        entity: ACCESS_ENTITY,
        entityId: user.id,
        detail: ["Senha incorreta", formatClientInfo(client)].filter(Boolean).join(" · "),
      });
      throw new HttpError(401, "E-mail ou senha inválidos.");
    }

    await recordAudit(prisma, {
      userId: user.id,
      action: "LOGIN",
      entity: ACCESS_ENTITY,
      entityId: user.id,
      detail: formatClientInfo(client),
    });

    const tokenUser = toTokenUser(user);

    return {
      access_token: signAccessToken(tokenUser),
      refresh_token: signRefreshToken(tokenUser),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        department: user.department,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        cnhNumber: user.cnhNumber,
        cnhExpiresAt: user.cnhExpiresAt,
        cnhPhotoUrl: user.cnhPhotoUrl,
        cnhStatus: user.cnhStatus,
        phone: user.phone,
      },
      permissions: getPermissions(user.role.name),
    };
  },

  async refresh(refreshToken: string) {
    const payload = verifyRefreshToken(refreshToken);
    const user = await prisma.user.findUnique({
      where: { id: payload.id },
      include: { department: true, role: true },
    });

    if (!user || !user.active) {
      throw new HttpError(401, "Refresh token inválido.");
    }

    const tokenUser = toTokenUser(user);
    return {
      access_token: signAccessToken(tokenUser),
      refresh_token: signRefreshToken(tokenUser),
    };
  },

  async updateCnh(
    userId: string,
    data: {
      cnh_number: string;
      cnh_expires_at: Date;
      cnh_photo_data_url: string;
    },
  ) {
    if (data.cnh_expires_at.getTime() < Date.now()) {
      throw new HttpError(400, "A CNH informada esta vencida.");
    }
    const duplicate = await prisma.user.findFirst({
      where: { cnhNumber: data.cnh_number, id: { not: userId } },
    });
    if (duplicate) throw new HttpError(409, "Esta CNH já está cadastrada.");

    const photo = await uploadCnhPhoto(data.cnh_photo_data_url, userId);
    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        cnhNumber: data.cnh_number,
        cnhExpiresAt: data.cnh_expires_at,
        cnhPhotoUrl: photo.url,
        cnhPhotoPublicId: photo.publicId,
        cnhStatus: "PENDING",
        cnhReviewedAt: null,
      },
      include: { department: true, role: true },
    });
    await recordAudit(prisma, {
      userId,
      action: "SUBMIT_CNH",
      entity: "User",
      entityId: userId,
      detail: `Validade: ${data.cnh_expires_at.toLocaleDateString("pt-BR", { timeZone: "UTC" })}`,
    });
    publishUsersUpdate(user.id);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      department: user.department,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      cnhNumber: user.cnhNumber,
      cnhExpiresAt: user.cnhExpiresAt,
      cnhPhotoUrl: user.cnhPhotoUrl,
      cnhStatus: user.cnhStatus,
      phone: user.phone,
    };
  },

  /** WhatsApp corporativo de quem esta logado (pedido no login, editavel no perfil). */
  async updatePhone(userId: string, rawPhone: string) {
    const phone = normalizeBrazilPhone(rawPhone);
    if (!phone) throw new HttpError(400, "Número de WhatsApp inválido. Use DDD + número.");
    const user = await prisma.user.update({
      where: { id: userId },
      data: { phone },
      include: { department: true, role: true },
    });
    await recordAudit(prisma, {
      userId,
      action: "UPDATE_PHONE",
      entity: "User",
      entityId: userId,
      detail: `WhatsApp: +${phone}`,
    });
    publishUsersUpdate(user.id);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      department: user.department,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      cnhNumber: user.cnhNumber,
      cnhExpiresAt: user.cnhExpiresAt,
      cnhPhotoUrl: user.cnhPhotoUrl,
      cnhStatus: user.cnhStatus,
      phone: user.phone,
    };
  },

  async changePassword(userId: string, newPassword: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { department: true, role: true },
    });

    if (!user || !user.active) {
      throw new HttpError(404, "Usuário não encontrado.");
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
      include: { department: true, role: true },
    });
    await recordAudit(prisma, {
      userId,
      action: "CHANGE_OWN_PASSWORD",
      entity: "User",
      entityId: userId,
      detail: user.mustChangePassword
        ? "Trocou a senha provisória"
        : "Trocou a própria senha",
    });
    publishUsersUpdate(updatedUser.id);

    const tokenUser = toTokenUser(updatedUser);
    return {
      access_token: signAccessToken(tokenUser),
      refresh_token: signRefreshToken(tokenUser),
      user: {
        id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        department: updatedUser.department,
        role: updatedUser.role,
        mustChangePassword: updatedUser.mustChangePassword,
        cnhNumber: updatedUser.cnhNumber,
        cnhExpiresAt: updatedUser.cnhExpiresAt,
        cnhPhotoUrl: updatedUser.cnhPhotoUrl,
        cnhStatus: updatedUser.cnhStatus,
        phone: updatedUser.phone,
      },
      permissions: getPermissions(updatedUser.role.name),
    };
  },
};
