import { apiRequest } from "@/services/apiClient";

export interface AuditLogEntry {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  detail: string | null;
  createdAt: string;
  user: { id: string; name: string; email: string; role: string } | null;
  target: { label: string; description?: string } | null;
}

export interface AuditLogPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  page_size: number;
}

export interface AuditLogFilters {
  entities: string[];
  actions: string[];
  users: Array<{ id: string; name: string; email: string }>;
}

export interface AuditLogQuery {
  entity?: string;
  /** Esconde um modulo inteiro; ignorado quando `entity` e informado. */
  excludeEntity?: string;
  action?: string;
  userId?: string;
  /** Data local no formato YYYY-MM-DD (inclusiva). */
  from?: string;
  /** Data local no formato YYYY-MM-DD (inclusiva). */
  to?: string;
  page?: number;
  pageSize?: number;
}

/** Converte o dia local em instante ISO — o backend nao sabe o fuso de quem olha. */
function startOfLocalDay(date: string, offsetDays = 0) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day + offsetDays).toISOString();
}

export const auditService = {
  list(query: AuditLogQuery) {
    const params = new URLSearchParams();
    if (query.entity) params.set("entity", query.entity);
    else if (query.excludeEntity) params.set("exclude_entity", query.excludeEntity);
    if (query.action) params.set("action", query.action);
    if (query.userId) params.set("user_id", query.userId);
    if (query.from) params.set("from", startOfLocalDay(query.from));
    // "to" vai como inicio do dia seguinte para incluir o dia inteiro.
    if (query.to) params.set("to", startOfLocalDay(query.to, 1));
    params.set("page", String(query.page ?? 1));
    params.set("page_size", String(query.pageSize ?? 50));
    return apiRequest<AuditLogPage>(`/audit-logs?${params.toString()}`);
  },

  filters() {
    return apiRequest<AuditLogFilters>("/audit-logs/filters");
  },
};
