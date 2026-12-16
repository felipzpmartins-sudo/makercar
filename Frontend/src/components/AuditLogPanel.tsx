import { ChevronLeft, ChevronRight, FileClock, RefreshCw, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { EmptyState, TableSkeleton } from "@/components/LoadingStates";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { auditService, type AuditLogFilters, type AuditLogPage } from "@/services/auditService";

/*
 * Auditoria do sistema — exclusiva do Imperador Supremo.
 *
 * O backend nega a rota para qualquer outro cargo; esconder a aba no menu e
 * so conforto. Os codigos de acao gravados no banco sao traduzidos aqui.
 */

const PAGE_SIZE = 50;

const entityLabels: Record<string, string> = {
  Reservation: "Frota · reserva",
  Vehicle: "Frota · veículo",
  User: "Usuários",
  Access: "Acessos",
  EquipmentReservation: "Equipamentos · reserva",
  Equipment: "Equipamentos · cadastro",
  EquipmentCategory: "Equipamentos · categoria",
  MeetingRoomReservation: "Salas · reserva",
  MeetingRoom: "Salas · cadastro",
  Whatsapp: "WhatsApp do bot",
};

/** Logins ficam ocultos por padrao: sao muitos e escondem o resto. */
const ACCESS_ENTITY = "Access";
const FAILED_ACCESS_ACTIONS = new Set(["LOGIN_FAILED", "LOGIN_BLOCKED"]);

type Tone = NonNullable<BadgeProps["variant"]>;

const actionLabels: Record<string, { label: string; tone: Tone }> = {
  CREATE: { label: "Criou reserva", tone: "info" },
  APPROVE: { label: "Aprovou", tone: "success" },
  REJECT: { label: "Recusou", tone: "danger" },
  CANCEL: { label: "Cancelou", tone: "danger" },
  COMPLETE: { label: "Concluiu", tone: "neutral" },
  REQUEST_CANCELLATION: { label: "Pediu cancelamento", tone: "warning" },
  UPDATE_SCHEDULE: { label: "Mudou horário", tone: "warning" },
  CHANGE_VEHICLE: { label: "Trocou veículo", tone: "warning" },
  TRANSFER: { label: "Transferiu", tone: "warning" },
  PICKUP: { label: "Registrou retirada", tone: "info" },
  RETURN: { label: "Registrou devolução", tone: "info" },
  ARCHIVE_HISTORY: { label: "Mandou para a lixeira", tone: "danger" },
  RESTORE_HISTORY: { label: "Restaurou da lixeira", tone: "success" },
  RESET_MILEAGE: { label: "Zerou KM", tone: "danger" },
  CREATE_VEHICLE: { label: "Cadastrou veículo", tone: "info" },
  UPDATE_VEHICLE: { label: "Editou veículo", tone: "warning" },
  UPDATE_MILEAGE: { label: "Ajustou KM", tone: "warning" },
  CHANGE_VEHICLE_STATUS: { label: "Mudou status", tone: "warning" },
  DEACTIVATE_VEHICLE: { label: "Removeu veículo", tone: "danger" },
  CREATE_USER: { label: "Criou usuário", tone: "info" },
  UPDATE_USER: { label: "Editou usuário", tone: "warning" },
  CHANGE_ROLE: { label: "Trocou perfil", tone: "brand" },
  RESET_PASSWORD: { label: "Redefiniu senha", tone: "warning" },
  DEACTIVATE_USER: { label: "Desativou usuário", tone: "danger" },
  REACTIVATE_USER: { label: "Reativou usuário", tone: "success" },
  REVIEW_CNH: { label: "Revisou CNH", tone: "info" },
  REGISTER: { label: "Criou a própria conta", tone: "info" },
  SUBMIT_CNH: { label: "Enviou CNH", tone: "info" },
  CHANGE_OWN_PASSWORD: { label: "Trocou a própria senha", tone: "neutral" },
  LOGIN: { label: "Entrou", tone: "success" },
  LOGIN_FAILED: { label: "Errou a senha", tone: "danger" },
  LOGIN_BLOCKED: { label: "Conta desativada tentou entrar", tone: "danger" },
  CREATE_EQUIPMENT: { label: "Cadastrou equipamento", tone: "info" },
  UPDATE_EQUIPMENT: { label: "Editou equipamento", tone: "warning" },
  CHANGE_EQUIPMENT_STATUS: { label: "Mudou status", tone: "warning" },
  DEACTIVATE_EQUIPMENT: { label: "Desativou equipamento", tone: "danger" },
  REACTIVATE_EQUIPMENT: { label: "Reativou equipamento", tone: "success" },
  CREATE_EQUIPMENT_CATEGORY: { label: "Criou categoria", tone: "info" },
  CREATE_ROOM: { label: "Cadastrou sala", tone: "info" },
  UPDATE_ROOM: { label: "Editou sala", tone: "warning" },
  CHANGE_ROOM_STATUS: { label: "Mudou status", tone: "warning" },
  DEACTIVATE_ROOM: { label: "Desativou sala", tone: "danger" },
  REACTIVATE_ROOM: { label: "Reativou sala", tone: "success" },
  CONNECT: { label: "Conectou WhatsApp", tone: "success" },
  DISCONNECT: { label: "Desconectou WhatsApp", tone: "danger" },
  SEND_TEST: { label: "Enviou teste", tone: "info" },
  UPDATE_SETTINGS: { label: "Mudou configurações", tone: "warning" },
};

function actionInfo(action: string) {
  return actionLabels[action] ?? { label: action, tone: "outline" as Tone };
}

function entityLabel(entity: string) {
  return entityLabels[entity] ?? entity;
}

function formatWhen(value: string) {
  const date = new Date(value);
  return {
    day: date.toLocaleDateString("pt-BR"),
    time: date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }),
  };
}

interface Filters {
  entity: string;
  action: string;
  userId: string;
  from: string;
  to: string;
}

const emptyFilters: Filters = { entity: "", action: "", userId: "", from: "", to: "" };

export function AuditLogPanel() {
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [page, setPage] = useState(1);
  const [showAccess, setShowAccess] = useState(false);
  const [result, setResult] = useState<AuditLogPage | null>(null);
  const [options, setOptions] = useState<AuditLogFilters | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [logs, filterOptions] = await Promise.all([
        auditService.list({
          ...filters,
          excludeEntity: showAccess ? undefined : ACCESS_ENTITY,
          page,
          pageSize: PAGE_SIZE,
        }),
        auditService.filters(),
      ]);
      setResult(logs);
      setOptions(filterOptions);
    } catch (loadError) {
      setError(
        loadError instanceof Error ? loadError.message : "Não foi possível carregar a auditoria.",
      );
    } finally {
      setIsLoading(false);
    }
  }, [filters, page, showAccess]);

  useEffect(() => {
    void load();
  }, [load]);

  function updateFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  }

  const hasFilters = Object.values(filters).some(Boolean);
  const totalPages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <div
      id="admin-auditoria"
      className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <FileClock className="h-5 w-5 text-primary" />
            Auditoria
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Quem fez o quê no sistema. Visível apenas para o Imperador Supremo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground">
            {result?.total ?? 0} registros
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => void load()}
            disabled={isLoading}
            title="Atualizar"
          >
            <RefreshCw className={isLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            <span className="sr-only">Atualizar</span>
          </Button>
        </div>
      </div>

      <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
        <NativeSelect
          value={filters.entity}
          onChange={(event) => updateFilter("entity", event.target.value)}
          aria-label="Filtrar por módulo"
        >
          <option value="">Todos os módulos</option>
          {options?.entities.map((entity) => (
            <option key={entity} value={entity}>
              {entityLabel(entity)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          value={filters.action}
          onChange={(event) => updateFilter("action", event.target.value)}
          aria-label="Filtrar por ação"
        >
          <option value="">Todas as ações</option>
          {options?.actions
            .map((action) => ({ action, label: actionInfo(action).label }))
            .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"))
            .map(({ action, label }) => (
              <option key={action} value={action}>
                {label}
              </option>
            ))}
        </NativeSelect>
        <NativeSelect
          value={filters.userId}
          onChange={(event) => updateFilter("userId", event.target.value)}
          aria-label="Filtrar por quem fez"
        >
          <option value="">Todas as pessoas</option>
          {options?.users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </NativeSelect>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="w-6 shrink-0">De</span>
          <Input
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => updateFilter("from", event.target.value)}
            className="h-9"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <span className="w-6 shrink-0">Até</span>
          <Input
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => updateFilter("to", event.target.value)}
            className="h-9"
          />
        </label>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setFilters(emptyFilters);
            setPage(1);
          }}
          disabled={!hasFilters}
        >
          <X className="h-4 w-4" />
          Limpar
        </Button>
      </div>

      {!filters.entity ? (
        <label className="mb-5 flex w-fit cursor-pointer items-center gap-2.5 text-sm text-foreground">
          <Switch
            checked={showAccess}
            onCheckedChange={(checked) => {
              setShowAccess(checked);
              setPage(1);
            }}
          />
          Mostrar acessos
          <span className="text-muted-foreground">(logins e senhas erradas)</span>
        </label>
      ) : null}

      {error ? (
        <p className="mb-4 rounded-md border border-danger/25 bg-danger-subtle p-3 text-sm text-danger-subtle-foreground">
          {error}
        </p>
      ) : null}

      {isLoading && !result ? (
        <TableSkeleton rows={8} columns={5} />
      ) : result && result.items.length === 0 ? (
        <EmptyState
          icon={<FileClock />}
          title={hasFilters ? "Nada encontrado com esses filtros" : "Nenhuma ação registrada ainda"}
          description={
            hasFilters
              ? "Tente outro período ou limpe os filtros."
              : "As ações feitas no sistema passam a aparecer aqui."
          }
        />
      ) : result ? (
        <>
          <div className={isLoading ? "overflow-x-auto opacity-60" : "overflow-x-auto"}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Quando</TableHead>
                  <TableHead>Quem</TableHead>
                  <TableHead>Ação</TableHead>
                  <TableHead>Alvo</TableHead>
                  <TableHead>Detalhe</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((log) => {
                  const when = formatWhen(log.createdAt);
                  const action = actionInfo(log.action);
                  return (
                    <TableRow key={log.id}>
                      <TableCell className="whitespace-nowrap align-top">
                        <p className="font-medium text-foreground">{when.day}</p>
                        <p className="text-xs text-muted-foreground">{when.time}</p>
                      </TableCell>
                      <TableCell className="align-top">
                        {log.user ? (
                          <>
                            <p className="font-medium text-foreground">{log.user.name}</p>
                            <p className="text-xs text-muted-foreground">{log.user.role}</p>
                          </>
                        ) : FAILED_ACCESS_ACTIONS.has(log.action) ? (
                          <>
                            <p className="font-medium text-foreground">Não identificado</p>
                            <p className="text-xs text-muted-foreground">Tentativa de acesso</p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">Sistema</span>
                        )}
                      </TableCell>
                      <TableCell className="align-top">
                        <Badge variant={action.tone} className="whitespace-nowrap">
                          {action.label}
                        </Badge>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {entityLabel(log.entity)}
                        </p>
                      </TableCell>
                      <TableCell className="align-top">
                        {log.target ? (
                          <>
                            <p className="font-medium text-foreground">{log.target.label}</p>
                            {log.target.description ? (
                              <p className="text-xs text-muted-foreground">
                                {log.target.description}
                              </p>
                            ) : null}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Registro removido</span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-sm align-top text-sm text-foreground">
                        {log.detail ?? <span className="text-muted-foreground">-</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {totalPages > 1 ? (
            <div className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground">
              <span>
                Página {result.page} de {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page <= 1 || isLoading}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Anterior
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  disabled={page >= totalPages || isLoading}
                >
                  Próxima
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
