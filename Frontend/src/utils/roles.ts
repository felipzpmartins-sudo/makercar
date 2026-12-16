export const SUPREME_OWNER_ROLE = "Imperador Supremo";

/**
 * Cargo que administra so os equipamentos.
 *
 * Nao entra em canAccessAdminRole de proposito: quem tem este cargo cuida
 * dos robos, e nao da frota — nao deve ver o painel de veiculos nem revisar
 * CNH.
 */
export const EQUIPMENT_ADMIN_ROLE = "Administrador de Equipamentos";

export function canAccessAdminRole(roleName?: string) {
  return [SUPREME_OWNER_ROLE, "CEO", "Administrador"].includes(roleName ?? "");
}

/** Apenas a administração operacional da frota pode mudar horários de reservas. */
export function canEditReservationScheduleRole(roleName?: string) {
  return [SUPREME_OWNER_ROLE, "Administrador"].includes(roleName ?? "");
}

/**
 * Administracao de equipamentos.
 *
 * Vale para os administradores gerais e para quem tem o cargo dedicado
 * (ver backend/src/utils/permissions.ts). Preferimos o cargo a
 * session.permissions porque o refresh de token renova apenas os tokens — as
 * permissoes gravadas no navegador podem estar desatualizadas ate o novo login.
 */
export function canManageEquipmentRole(roleName?: string) {
  return canAccessAdminRole(roleName) || roleName === EQUIPMENT_ADMIN_ROLE;
}

/**
 * Administracao de salas de reuniao.
 *
 * Fica com os administradores gerais. O "Administrador de Equipamentos" cuida
 * dos robos e, na sala, e um usuario como qualquer outro — reserva a sua e
 * cancela a sua.
 */
export function canManageRoomsRole(roleName?: string) {
  return canAccessAdminRole(roleName);
}

/** Nome do perfil como aparece na tela: "Colaborador" e mostrado como "Usuário". */
export function roleLabel(roleName: string) {
  return roleName === "Colaborador" ? "Usuário" : roleName;
}

export function isSupremeOwnerRole(roleName?: string) {
  return roleName === SUPREME_OWNER_ROLE;
}

/**
 * Permissoes efetivas que o backend calculou para a sessao e devolveu no login.
 * Preferir esta checagem a comparar nome de perfil ou e-mail no cliente: o
 * backend continua sendo quem decide, e aqui so escondemos o que ele negaria.
 */
export function sessionHasPermission(permissions: string[] | undefined, permission: string) {
  return permissions?.includes(permission) ?? false;
}
