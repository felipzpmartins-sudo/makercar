import {
  Ban,
  BarChart3,
  Car,
  ClipboardCheck,
  ClipboardList,
  Crown,
  ExternalLink,
  IdCard,
  KeyRound,
  ArrowRightLeft,
  Pencil,
  XCircle,
  RotateCcw,
  ShieldCheck,
  Trash2,
  CheckCircle2,
  Users,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useMemo, useState } from "react";

import {
  CnhPreviewDialog,
  statusLabel as cnhStatusLabel,
  type CnhPreviewTarget,
} from "@/components/CnhPreviewDialog";
import { AuditLogPanel } from "@/components/AuditLogPanel";
import { WhatsappPanel } from "@/components/WhatsappPanel";
import { EmptyState, TableSkeleton } from "@/components/LoadingStates";
import { ReservationDatePicker } from "@/components/ReservationDatePicker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getVehicleStatusLabel,
  getVehicleStatusStyle,
  reservationStatusStyles,
  type Reservation,
  type ReservationStatus,
  type Vehicle,
  type VehicleStatus,
} from "@/data/vehicles";
import { adminService } from "@/services/adminService";
import { openProtectedMedia } from "@/services/apiClient";
import { reservationService, type TransferCandidate } from "@/services/reservationService";
import type { AdminRole, AdminUser } from "@/services/userService";
import { vehicleService } from "@/services/vehicleService";
import {
  describeFreeIntervals,
  findPeriodConflict,
  formatBusyPeriod,
  getFullyReservedDates,
  getPartiallyReservedDates,
  type BusyPeriod,
} from "@/utils/availability";
import { isSupremeOwnerRole, roleLabel } from "@/utils/roles";
import { toast } from "sonner";

interface AdminPanelProps {
  isAdmin: boolean;
  activeSection: AdminSection;
  vehicles: Vehicle[];
  reservations: Reservation[];
  deletedReservations: Reservation[];
  users: AdminUser[];
  roles: AdminRole[];
  isLoadingUsers: boolean;
  canReviewCnh: boolean;
  canManageUsers: boolean;
  canEditReservationSchedule: boolean;
  canUseOwnerTools: boolean;
  /** Auditoria: so o Imperador Supremo. O backend confere de novo. */
  canViewAudit: boolean;
  /** Trocar o nome de alguem: so o Imperador Supremo. O backend confere de novo. */
  canRenameUsers: boolean;
  currentUserId: string;
  onChangeUserRole: (userId: string, roleId: string) => void;
  onChangeCnhStatus: (userId: string, status: "PENDING" | "APPROVED" | "REJECTED") => void;
  onDeleteUser: (userId: string) => void;
  onRenameUser: (userId: string, name: string) => Promise<boolean> | boolean | void;
  onResetUserPassword: (userId: string, password: string) => Promise<boolean> | boolean | void;
  onChangeVehicleStatus: (vehicleId: string, status: VehicleStatus) => void;
  onChangeVehicleSupportOnly: (vehicleId: string, supportOnly: boolean) => void;
  onChangeVehicleSimplifiedChecklist: (vehicleId: string, simplifiedChecklist: boolean) => void;
  onUpdateVehicleMileage: (vehicleId: string, mileage: number) => Promise<boolean> | boolean | void;
  onResetVehicleMileage: (vehicleId: string) => Promise<boolean> | boolean | void;
  onCancelReservation: (
    reservationId: string,
    reason?: string,
  ) => Promise<boolean> | boolean | void;
  onTransferReservation: (
    reservationId: string,
    userId: string,
  ) => Promise<boolean> | boolean | void;
  onApproveReservation: (reservationId: string) => Promise<boolean> | boolean | void;
  onChangeReservationVehicle: (
    reservationId: string,
    vehicleId: string,
  ) => Promise<boolean> | boolean | void;
  onUpdateReservationSchedule: (
    reservationId: string,
    schedule: { pickupDate: string; pickupTime: string; returnDate: string; returnTime: string },
  ) => Promise<boolean> | boolean | void;
  onRejectReservation: (reservationId: string, reason: string) => Promise<boolean> | boolean | void;
  onDeleteReservationHistory: (reservationId: string) => Promise<boolean> | boolean | void;
  onRestoreReservationHistory: (reservationId: string) => Promise<boolean> | boolean | void;
  onRequestAccess: () => void;
}

export type AdminSection =
  | "dashboard"
  | "usuarios"
  | "veiculos"
  | "historicoVeiculos"
  | "historicoGeral"
  | "historicoExcluidas"
  | "auditoria"
  | "whatsapp";

const reservationStatuses: Array<ReservationStatus | "Todos"> = [
  "Todos",
  "Pendente",
  "Reservado",
  "Recusada",
  "Em uso",
  "Finalizada",
  "Cancelada",
];

const reservationGroups = [
  "Todos",
  "Pendentes de aprovação",
  "Reservadas",
  "Recusadas",
  "Em andamento",
  "Solicitações de cancelamento",
  "Finalizadas",
  "Canceladas",
] as const;

type ChecklistPreview = {
  title: string;
  reservation: Reservation;
  notes?: string;
  photoUrl?: string | null;
  performedBy?: {
    name: string;
    email: string;
  };
  kmLabel: string;
  kmValue?: number;
  dateLabel: string;
  dateValue: string;
};

export function AdminPanel({
  isAdmin,
  activeSection,
  vehicles,
  reservations,
  deletedReservations,
  users,
  roles,
  isLoadingUsers,
  canReviewCnh,
  canManageUsers,
  canEditReservationSchedule,
  canUseOwnerTools,
  canViewAudit,
  canRenameUsers,
  currentUserId,
  onChangeUserRole,
  onChangeCnhStatus,
  onDeleteUser,
  onRenameUser,
  onResetUserPassword,
  onChangeVehicleStatus,
  onChangeVehicleSupportOnly,
  onChangeVehicleSimplifiedChecklist,
  onUpdateVehicleMileage,
  onResetVehicleMileage,
  onCancelReservation,
  onTransferReservation,
  onApproveReservation,
  onChangeReservationVehicle,
  onUpdateReservationSchedule,
  onRejectReservation,
  onDeleteReservationHistory,
  onRestoreReservationHistory,
  onRequestAccess,
}: AdminPanelProps) {
  const [selectedVehicleId, setSelectedVehicleId] = useState(vehicles[0]?.id ?? "");
  const [vehicleFilter, setVehicleFilter] = useState("Todos");
  const [userFilter, setUserFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<ReservationStatus | "Todos">("Todos");
  const [statusGroupFilter, setStatusGroupFilter] = useState<
    | "Todos"
    | "Pendentes de aprovação"
    | "Reservadas"
    | "Recusadas"
    | "Em andamento"
    | "Solicitações de cancelamento"
    | "Finalizadas"
    | "Canceladas"
  >("Todos");
  const [periodFilter, setPeriodFilter] = useState("");
  const [passwordUser, setPasswordUser] = useState<AdminUser | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [renameTarget, setRenameTarget] = useState<AdminUser | null>(null);
  const [newName, setNewName] = useState("");
  const [auditReservation, setAuditReservation] = useState<Reservation | null>(null);
  const [rejectionReservation, setRejectionReservation] = useState<Reservation | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [cancelReservation, setCancelReservation] = useState<Reservation | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");
  const [vehicleChangeReservation, setVehicleChangeReservation] = useState<Reservation | null>(
    null,
  );
  const [replacementVehicleId, setReplacementVehicleId] = useState("");
  const [transferReservation, setTransferReservation] = useState<Reservation | null>(null);
  const [transferUserId, setTransferUserId] = useState("");
  const [transferCandidates, setTransferCandidates] = useState<TransferCandidate[]>([]);
  const [scheduleReservation, setScheduleReservation] = useState<Reservation | null>(null);
  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [returnTime, setReturnTime] = useState("");

  const scheduleBusyPeriods = useMemo<BusyPeriod[]>(() => {
    if (!scheduleReservation) return [];

    return reservations
      .filter(
        (reservation) =>
          reservation.id !== scheduleReservation.id &&
          reservation.requestedVehicleId === scheduleReservation.requestedVehicleId &&
          ["Pendente", "Reservado", "Em uso"].includes(reservation.status),
      )
      .map((reservation) => ({
        startDate: `${reservation.pickupDate}T${reservation.pickupTime}:00`,
        endDate: `${reservation.returnDate}T${reservation.returnTime}:00`,
      }));
  }, [reservations, scheduleReservation]);
  const scheduleConflict = findPeriodConflict(
    {
      startDate: pickupDate,
      startTime: pickupTime,
      endDate: returnDate,
      endTime: returnTime,
    },
    scheduleBusyPeriods,
  );
  const fullyReservedScheduleDates = useMemo(
    () => getFullyReservedDates(scheduleBusyPeriods),
    [scheduleBusyPeriods],
  );
  const partiallyReservedScheduleDates = useMemo(
    () => getPartiallyReservedDates(scheduleBusyPeriods),
    [scheduleBusyPeriods],
  );
  const scheduleAvailabilityNotes = Array.from(new Set([pickupDate, returnDate])).flatMap((date) =>
    date && partiallyReservedScheduleDates.has(date)
      ? [describeFreeIntervals(date, scheduleBusyPeriods)]
      : [],
  );

  const summary = adminService.getSummary(vehicles, reservations);
  const selectedVehicle =
    vehicles.find((vehicle) => vehicle.id === selectedVehicleId) ?? vehicles[0];
  const vehicleHistory = selectedVehicle
    ? vehicleService.getVehicleHistory(selectedVehicle, reservations)
    : [];

  useEffect(() => {
    if (!selectedVehicleId && vehicles[0]) {
      setSelectedVehicleId(vehicles[0].id);
    }
  }, [selectedVehicleId, vehicles]);

  const departments = useMemo(
    () =>
      Array.from(
        new Set(reservations.map((reservation) => reservation.department).filter(Boolean)),
      ),
    [reservations],
  );

  const filteredReservations = reservations.filter((reservation) => {
    const matchesVehicle =
      vehicleFilter === "Todos" ||
      String(reservation.requestedVehicleId) === vehicleFilter ||
      String(reservation.usedVehicleId) === vehicleFilter;
    const matchesUser =
      !userFilter ||
      reservation.requesterName.toLowerCase().includes(userFilter.toLowerCase()) ||
      reservation.requesterEmail?.toLowerCase().includes(userFilter.toLowerCase());
    const matchesDepartment = !departmentFilter || reservation.department === departmentFilter;
    const matchesStatus = statusFilter === "Todos" || reservation.status === statusFilter;
    const matchesGroup =
      statusGroupFilter === "Todos" ||
      (statusGroupFilter === "Pendentes de aprovação" && reservation.status === "Pendente") ||
      (statusGroupFilter === "Reservadas" && reservation.status === "Reservado") ||
      (statusGroupFilter === "Recusadas" && reservation.status === "Recusada") ||
      (statusGroupFilter === "Em andamento" &&
        ["Pendente", "Reservado", "Em uso"].includes(reservation.status)) ||
      (statusGroupFilter === "Solicitações de cancelamento" &&
        Boolean(reservation.cancellationRequestedAt) &&
        !["Cancelada", "Finalizada"].includes(reservation.status)) ||
      (statusGroupFilter === "Finalizadas" && reservation.status === "Finalizada") ||
      (statusGroupFilter === "Canceladas" && reservation.status === "Cancelada");
    const matchesPeriod = !periodFilter || reservation.pickupDate === periodFilter;
    return (
      matchesVehicle &&
      matchesUser &&
      matchesDepartment &&
      matchesStatus &&
      matchesGroup &&
      matchesPeriod
    );
  });

  const handleRejectReservation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!rejectionReservation || !rejectionReason.trim()) return;

    const success = await onRejectReservation(rejectionReservation.id, rejectionReason.trim());
    if (success !== false) {
      setRejectionReservation(null);
      setRejectionReason("");
    }
  };

  const handleCancelReservation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!cancelReservation) return;

    const success = await onCancelReservation(
      cancelReservation.id,
      cancellationReason.trim() || undefined,
    );
    if (success !== false) {
      setCancelReservation(null);
      setCancellationReason("");
    }
  };

  const handleChangeReservationVehicle = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!vehicleChangeReservation || !replacementVehicleId) return;

    const success = await onChangeReservationVehicle(
      vehicleChangeReservation.id,
      replacementVehicleId,
    );
    if (success !== false) {
      setVehicleChangeReservation(null);
      setReplacementVehicleId("");
    }
  };

  const handleTransferReservation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!transferReservation || !transferUserId) return;

    const success = await onTransferReservation(transferReservation.id, transferUserId);
    if (success !== false) {
      setTransferReservation(null);
      setTransferUserId("");
    }
  };

  const handleUpdateReservationSchedule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!scheduleReservation || !pickupDate || !pickupTime || !returnDate || !returnTime) return;
    if (scheduleConflict) {
      toast.error(`Este veículo já está reservado ${formatBusyPeriod(scheduleConflict)}.`);
      return;
    }
    if (new Date(`${pickupDate}T${pickupTime}`) >= new Date(`${returnDate}T${returnTime}`)) {
      toast.error("A devolução deve ser posterior à retirada.");
      return;
    }

    const success = await onUpdateReservationSchedule(scheduleReservation.id, {
      pickupDate,
      pickupTime,
      returnDate,
      returnTime,
    });
    if (success !== false) {
      setScheduleReservation(null);
      setPickupDate("");
      setPickupTime("");
      setReturnDate("");
      setReturnTime("");
    }
  };

  function notifyPartialScheduleAvailability(date: string) {
    toast.info(describeFreeIntervals(date, scheduleBusyPeriods));
  }

  useEffect(() => {
    if (!transferReservation) return;

    void reservationService
      .listTransferCandidates()
      .then(setTransferCandidates)
      .catch(() => setTransferCandidates([]));
  }, [transferReservation]);

  if (!isAdmin) {
    return (
      <section
        id="administracao"
        className="scroll-mt-24 rounded-lg border border-border bg-card p-8 text-center shadow-sm"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-primary-subtle text-primary">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-bold text-foreground">Área Administrativa</h2>
        <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
          O painel administrativo fica protegido por senha e mostra motivos, histórico completo e
          gestão manual da frota.
        </p>
        <Button type="button" onClick={onRequestAccess} className="mt-5">
          Acessar Administração
        </Button>
      </section>
    );
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!passwordUser || newPassword.length < 8) return;

    const success = await onResetUserPassword(passwordUser.id, newPassword);
    if (success !== false) {
      setPasswordUser(null);
      setNewPassword("");
    }
  }

  async function handleRenameUser(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = newName.trim();
    if (!renameTarget || name.length < 2) return;

    const success = await onRenameUser(renameTarget.id, name);
    if (success !== false) {
      setRenameTarget(null);
      setNewName("");
    }
  }

  return (
    <>
      <section id="administracao" className="scroll-mt-24 space-y-8">
        {activeSection === "dashboard" ? (
          <div
            id="admin-dashboard"
            className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
          >
            <div className="mb-6">
              <h2 className="flex items-center gap-2 text-xl font-bold text-foreground">
                <BarChart3 className="h-5 w-5 text-primary" />
                Dashboard Administrativo
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Indicadores operacionais da frota MKR.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <AdminCard label="Total de veículos" value={summary.totalVehicles} />
              <AdminCard label="Disponíveis" value={summary.available} />
              <AdminCard label="Reservados" value={summary.reserved} />
              <AdminCard label="Em uso" value={summary.inUse} />
              <AdminCard label="Em manutenção" value={summary.maintenance} />
              <AdminCard label="Indisponíveis" value={summary.unavailable} />
              <AdminCard label="Reservas do dia" value={summary.todayReservations} />
              <AdminCard label="Reservas ativas" value={summary.activeReservations} />
              <AdminCard label="Finalizadas" value={summary.finishedReservations} />
            </div>
          </div>
        ) : null}

        {activeSection === "usuarios" && canReviewCnh ? (
          <div
            id="admin-usuarios"
            className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="flex items-center gap-2 text-lg font-bold text-foreground">
                  <Users className="h-5 w-5 text-primary" />
                  Usuários cadastrados
                </h3>
              </div>
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground">
                {users.length} {users.length === 1 ? "usuário" : "usuários"}
              </span>
            </div>
            <AdminUsersTable
              users={users}
              roles={roles}
              currentUserId={currentUserId}
              isLoading={isLoadingUsers}
              canManageUsers={canManageUsers}
              canRenameUsers={canRenameUsers}
              onChangeUserRole={onChangeUserRole}
              onChangeCnhStatus={onChangeCnhStatus}
              onDeleteUser={onDeleteUser}
              onOpenRename={(user) => {
                setRenameTarget(user);
                setNewName(user.name);
              }}
              onOpenPasswordReset={(user) => {
                setPasswordUser(user);
                setNewPassword("");
              }}
            />
          </div>
        ) : null}

        {activeSection === "veiculos" ? (
          <div
            id="admin-veiculos"
            className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
          >
            <h3 className="mb-5 flex items-center gap-2 text-lg font-bold text-foreground">
              <Car className="h-5 w-5 text-primary" />
              Gestão de veículos
            </h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Placa</TableHead>
                  <TableHead>Cor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Acesso</TableHead>
                  <TableHead>Checklist</TableHead>
                  <TableHead>KM atual</TableHead>
                  <TableHead>Último usuário</TableHead>
                  <TableHead>Última utilização</TableHead>
                  <TableHead>Última devolução</TableHead>
                  <TableHead>Alterar status</TableHead>
                  {canUseOwnerTools ? <TableHead>Ferramentas</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {vehicles.map((vehicle) => {
                  const statusLabel = getVehicleStatusLabel(vehicle.status);
                  const statusStyle = getVehicleStatusStyle(vehicle.status);

                  return (
                    <TableRow key={vehicle.id}>
                      <TableCell className="font-medium">{vehicle.name}</TableCell>
                      <TableCell className="font-mono text-xs">{vehicle.plate}</TableCell>
                      <TableCell>{vehicle.color}</TableCell>
                      <TableCell>
                        <span
                          className={`inline-flex min-w-24 items-center justify-center rounded-full px-3 py-1 text-center text-xs font-medium leading-none ${statusStyle}`}
                          title={statusLabel}
                        >
                          <span className="truncate">{statusLabel}</span>
                        </span>
                      </TableCell>
                      <TableCell>
                        <label className="flex items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={Boolean(vehicle.supportOnly)}
                            onChange={(event) =>
                              onChangeVehicleSupportOnly(vehicle.id, event.target.checked)
                            }
                            className="h-4 w-4 rounded border-border-strong"
                          />
                          Exclusivo do suporte
                        </label>
                      </TableCell>
                      <TableCell>
                        <label className="flex items-center gap-2 text-xs text-foreground">
                          <input
                            type="checkbox"
                            checked={Boolean(vehicle.simplifiedChecklist)}
                            onChange={(event) =>
                              onChangeVehicleSimplifiedChecklist(vehicle.id, event.target.checked)
                            }
                            className="h-4 w-4 rounded border-border-strong"
                          />
                          <span title="Sem esta marca, a retirada exige fotos da frente, da traseira e das duas laterais.">
                            Só foto do KM
                          </span>
                        </label>
                      </TableCell>
                      <TableCell>
                        <MileageEditor
                          vehicle={vehicle}
                          onSave={(mileage) => onUpdateVehicleMileage(vehicle.id, mileage)}
                        />
                      </TableCell>
                      <TableCell>{vehicle.lastUser ?? "-"}</TableCell>
                      <TableCell>{vehicle.lastPickup ?? vehicle.lastReservation ?? "-"}</TableCell>
                      <TableCell>{vehicle.lastReturn ?? "-"}</TableCell>
                      <TableCell>
                        <NativeSelect
                          value={vehicle.status}
                          onChange={(event) =>
                            onChangeVehicleStatus(vehicle.id, event.target.value as VehicleStatus)
                          }
                          className="min-w-36"
                        >
                          <option value={"Dispon\u00edvel"}>Disponível</option>
                          <option value="Reservado">Reservado</option>
                          <option value="Em uso">Em uso</option>
                          <option value={"Em manuten\u00e7\u00e3o"}>Em manutenção</option>
                          <option value={"Indispon\u00edvel"}>Indisponível</option>
                        </NativeSelect>
                      </TableCell>
                      {canUseOwnerTools ? (
                        <TableCell>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Zerar o KM do veículo ${vehicle.plate}? Esta ação deve ser usada apenas em testes.`,
                                )
                              ) {
                                void onResetVehicleMileage(vehicle.id);
                              }
                            }}
                            className="text-primary hover:bg-primary-subtle"
                          >
                            <RotateCcw className="h-4 w-4" />
                            Zerar KM
                          </Button>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}

        {activeSection === "historicoVeiculos" ? (
          <div
            id="admin-historico-veiculos"
            className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
          >
            <h3 className="mb-5 flex items-center gap-2 text-lg font-bold text-foreground">
              <ClipboardList className="h-5 w-5 text-primary" />
              Histórico dos veículos
            </h3>
            <div className="mb-4 max-w-sm">
              <NativeSelect
                value={selectedVehicleId}
                onChange={(event) => setSelectedVehicleId(event.target.value)}
                className="w-full"
              >
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} - {vehicle.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <AdminHistoryTable
              reservations={vehicleHistory}
              vehicles={vehicles}
              canUseOwnerTools={canUseOwnerTools}
              canEditReservationSchedule={canEditReservationSchedule}
              onRequestCancelReservation={(reservation) => {
                setCancelReservation(reservation);
                setCancellationReason("");
              }}
              onRequestTransferReservation={setTransferReservation}
              onApproveReservation={onApproveReservation}
              onRequestAuditReservation={(reservation) => setAuditReservation(reservation)}
              onRequestRejectReservation={(reservation) => {
                setRejectionReservation(reservation);
                setRejectionReason("");
              }}
              onRequestVehicleChange={(reservation) => {
                setVehicleChangeReservation(reservation);
                setReplacementVehicleId("");
              }}
              onRequestScheduleEdit={(reservation) => {
                setScheduleReservation(reservation);
                setPickupDate(reservation.pickupDate);
                setPickupTime(reservation.pickupTime);
                setReturnDate(reservation.returnDate);
                setReturnTime(reservation.returnTime);
              }}
              onDeleteReservationHistory={onDeleteReservationHistory}
            />
          </div>
        ) : null}

        {activeSection === "historicoGeral" ? (
          <div
            id="admin-historico-geral"
            className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
          >
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-foreground">Histórico geral</h3>
              <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground">
                {filteredReservations.length} registros
              </span>
            </div>
            <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
              <Input
                value={userFilter}
                onChange={(event) => setUserFilter(event.target.value)}
                placeholder="Filtrar por usuário"
                className="h-10"
              />
              <NativeSelect
                value={vehicleFilter}
                onChange={(event) => setVehicleFilter(event.target.value)}
              >
                <option>Todos</option>
                {vehicles.map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} - {vehicle.name}
                  </option>
                ))}
              </NativeSelect>
              <NativeSelect
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
              >
                <option value="">Todos os departamentos</option>
                {departments.map((department) => (
                  <option key={department}>{department}</option>
                ))}
              </NativeSelect>
              <NativeSelect
                value={statusGroupFilter}
                onChange={(event) =>
                  setStatusGroupFilter(event.target.value as typeof statusGroupFilter)
                }
              >
                {reservationGroups.map((statusGroup) => (
                  <option key={statusGroup}>{statusGroup}</option>
                ))}
              </NativeSelect>
              <input
                type="date"
                value={periodFilter}
                onChange={(event) => setPeriodFilter(event.target.value)}
              />
              <NativeSelect
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as ReservationStatus | "Todos")
                }
              >
                {reservationStatuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </NativeSelect>
            </div>
            <div className="overflow-x-auto">
              <AdminHistoryTable
                reservations={filteredReservations}
                vehicles={vehicles}
                canUseOwnerTools={canUseOwnerTools}
                canEditReservationSchedule={canEditReservationSchedule}
                onRequestCancelReservation={(reservation) => {
                  setCancelReservation(reservation);
                  setCancellationReason("");
                }}
                onRequestTransferReservation={setTransferReservation}
                onApproveReservation={onApproveReservation}
                onRequestAuditReservation={(reservation) => setAuditReservation(reservation)}
                onRequestRejectReservation={(reservation) => {
                  setRejectionReservation(reservation);
                  setRejectionReason("");
                }}
                onRequestVehicleChange={(reservation) => {
                  setVehicleChangeReservation(reservation);
                  setReplacementVehicleId("");
                }}
                onRequestScheduleEdit={(reservation) => {
                  setScheduleReservation(reservation);
                  setPickupDate(reservation.pickupDate);
                  setPickupTime(reservation.pickupTime);
                  setReturnDate(reservation.returnDate);
                  setReturnTime(reservation.returnTime);
                }}
                onDeleteReservationHistory={onDeleteReservationHistory}
              />
            </div>
          </div>
        ) : null}

        {activeSection === "historicoExcluidas" && canUseOwnerTools ? (
          <DeletedReservationsPanel
            reservations={deletedReservations}
            onRestore={onRestoreReservationHistory}
          />
        ) : null}

        {activeSection === "auditoria" && canViewAudit ? <AuditLogPanel /> : null}

        {/* WhatsApp do bot: mesmo criterio da Auditoria (so o Imperador Supremo). */}
        {activeSection === "whatsapp" && canViewAudit ? <WhatsappPanel /> : null}
      </section>
      <Dialog
        open={Boolean(scheduleReservation)}
        onOpenChange={(open) => {
          if (!open) {
            setScheduleReservation(null);
            setPickupDate("");
            setPickupTime("");
            setReturnDate("");
            setReturnTime("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar horários da reserva</DialogTitle>
            <DialogDescription>
              Atualize os horários previstos de retirada e devolução de {scheduleReservation?.requesterName}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleUpdateReservationSchedule} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-2 text-sm font-medium text-foreground">
                Data da retirada
                <ReservationDatePicker
                  id="schedulePickupDate"
                  value={pickupDate}
                  onChange={setPickupDate}
                  reservedDates={partiallyReservedScheduleDates}
                  disabledDates={fullyReservedScheduleDates}
                  onReservedDateSelect={notifyPartialScheduleAvailability}
                  placeholder="Selecionar retirada"
                  caption="Disponibilidade do veículo"
                  required
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-foreground">
                Hora da retirada
                <Input
                  type="time"
                  value={pickupTime}
                  onChange={(event) => setPickupTime(event.target.value)}
                  required
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-foreground">
                Data da devolução
                <ReservationDatePicker
                  id="scheduleReturnDate"
                  value={returnDate}
                  onChange={setReturnDate}
                  reservedDates={partiallyReservedScheduleDates}
                  disabledDates={fullyReservedScheduleDates}
                  onReservedDateSelect={notifyPartialScheduleAvailability}
                  placeholder="Selecionar devolução"
                  caption="Disponibilidade do veículo"
                  required
                />
              </label>
              <label className="space-y-2 text-sm font-medium text-foreground">
                Hora da devolução
                <Input
                  type="time"
                  value={returnTime}
                  onChange={(event) => setReturnTime(event.target.value)}
                  required
                />
              </label>
            </div>
            {scheduleConflict ? (
              <p className="rounded-md border border-danger/25 bg-danger-subtle p-3 text-xs text-danger-subtle-foreground">
                Conflito: este veículo já está reservado {formatBusyPeriod(scheduleConflict)}.
              </p>
            ) : (
              <div className="space-y-2 text-xs text-muted-foreground">
                <p>
                  Dias em vermelho têm algum horário ocupado; dias indisponíveis ficam bloqueados.
                  A devolução deve ser posterior à retirada.
                </p>
                {scheduleAvailabilityNotes.map((note) => (
                  <p key={note} className="rounded-md border border-primary/20 bg-primary-subtle p-3 text-primary-subtle-foreground">
                    {note}
                  </p>
                ))}
              </div>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setScheduleReservation(null);
                  setPickupDate("");
                  setPickupTime("");
                  setReturnDate("");
                  setReturnTime("");
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={Boolean(scheduleConflict)}>
                <Pencil className="h-4 w-4" />
                Salvar horários
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRenameTarget(null);
            setNewName("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar nome</DialogTitle>
            <DialogDescription>
              Novo nome para {renameTarget?.name} - {renameTarget?.email}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRenameUser} className="space-y-4">
            <Input
              minLength={2}
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Nome completo"
              autoComplete="off"
              required
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRenameTarget(null);
                  setNewName("");
                }}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={newName.trim().length < 2 || newName.trim() === renameTarget?.name}
              >
                <Pencil className="h-4 w-4" />
                Salvar nome
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(passwordUser)}
        onOpenChange={(open) => {
          if (!open) {
            setPasswordUser(null);
            setNewPassword("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Redefinir senha</DialogTitle>
            <DialogDescription>
              Defina uma senha temporária para {passwordUser?.name} - {passwordUser?.email}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResetPassword} className="space-y-4">
            <Input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              placeholder="Senha temporária"
              required
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPasswordUser(null);
                  setNewPassword("");
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                <KeyRound className="h-4 w-4" />
                Salvar senha temporária
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(vehicleChangeReservation)}
        onOpenChange={(open) => {
          if (!open) {
            setVehicleChangeReservation(null);
            setReplacementVehicleId("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Trocar veículo da reserva</DialogTitle>
            <DialogDescription>
              A reserva de {vehicleChangeReservation?.requesterName} mantera as mesmas datas e o
              mesmo motivo. O sistema validara conflitos antes de salvar.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleChangeReservationVehicle} className="space-y-4">
            <div className="rounded-md border border-border bg-muted p-3 text-sm text-foreground">
              Atual: <span className="font-medium">{vehicleChangeReservation?.plate}</span>
            </div>
            <NativeSelect
              value={replacementVehicleId}
              onChange={(event) => setReplacementVehicleId(event.target.value)}
              className="w-full"
              required
            >
              <option value="">Selecione o veículo substituto</option>
              {vehicles
                .filter(
                  (vehicle) =>
                    vehicle.id !== vehicleChangeReservation?.requestedVehicleId &&
                    !["Em manuten\u00e7\u00e3o", "Indispon\u00edvel"].includes(vehicle.status),
                )
                .map((vehicle) => (
                  <option key={vehicle.id} value={vehicle.id}>
                    {vehicle.plate} - {vehicle.name} ({vehicle.status})
                  </option>
                ))}
            </NativeSelect>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setVehicleChangeReservation(null);
                  setReplacementVehicleId("");
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                <ArrowRightLeft className="h-4 w-4" />
                Confirmar troca
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(transferReservation)}
        onOpenChange={(open) => {
          if (!open) {
            setTransferReservation(null);
            setTransferUserId("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Transferir titularidade</DialogTitle>
            <DialogDescription>
              Transfira a reserva do veículo {transferReservation?.plate} para outra pessoa com CNH
              aprovada e válida. Essa ação só está disponível antes da retirada.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransferReservation} className="space-y-4">
            <div className="rounded-md border border-border bg-muted p-3 text-sm text-foreground">
              Titular atual:{" "}
              <span className="font-medium">{transferReservation?.requesterName}</span>
            </div>
            <NativeSelect
              value={transferUserId}
              onChange={(event) => setTransferUserId(event.target.value)}
              className="w-full"
              required
            >
              <option value="">Selecione a nova titular</option>
              {transferCandidates
                .filter((candidate) => candidate.id !== transferReservation?.requesterId)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.name} - {candidate.department.name}
                  </option>
                ))}
            </NativeSelect>
            <p className="text-xs text-muted-foreground">
              São exibidas apenas pessoas ativas com CNH aprovada e dentro da validade.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setTransferReservation(null);
                  setTransferUserId("");
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                <ArrowRightLeft className="h-4 w-4" />
                Transferir reserva
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(rejectionReservation)}
        onOpenChange={(open) => {
          if (!open) {
            setRejectionReservation(null);
            setRejectionReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Recusar reserva</DialogTitle>
            <DialogDescription>
              Informe o motivo para {rejectionReservation?.requesterName} -{" "}
              {rejectionReservation?.plate}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRejectReservation} className="space-y-4">
            <textarea
              value={rejectionReason}
              onChange={(event) => setRejectionReason(event.target.value)}
              placeholder="Motivo da recusa"
              minLength={3}
              required
              className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRejectionReservation(null);
                  setRejectionReason("");
                }}
              >
                Cancelar
              </Button>
              <Button type="submit">
                <XCircle className="h-4 w-4" />
                Recusar reserva
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={Boolean(cancelReservation)}
        onOpenChange={(open) => {
          if (!open) {
            setCancelReservation(null);
            setCancellationReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancelar reserva</DialogTitle>
            <DialogDescription>
              Reserva de {cancelReservation?.requesterName} - {cancelReservation?.plate}. A
              observação é opcional e ficará registrada no histórico.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCancelReservation} className="space-y-4">
            {cancelReservation?.cancellationRequestReason ? (
              <div className="rounded-md border border-warning/25 bg-warning-subtle p-3 text-sm text-warning-subtle-foreground">
                <p className="font-medium">Motivo informado pelo solicitante</p>
                <p>{cancelReservation.cancellationRequestReason}</p>
              </div>
            ) : null}
            <textarea
              value={cancellationReason}
              onChange={(event) => setCancellationReason(event.target.value)}
              placeholder="Observação sobre o cancelamento (opcional)"
              maxLength={1000}
              className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none ring-offset-background placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCancelReservation(null);
                  setCancellationReason("");
                }}
              >
                Voltar
              </Button>
              <Button type="submit">
                <Ban className="h-4 w-4" />
                Confirmar cancelamento
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ReservationAuditDialog
        reservation={auditReservation}
        onOpenChange={(open) => {
          if (!open) setAuditReservation(null);
        }}
      />
    </>
  );
}

function MileageEditor({
  vehicle,
  onSave,
}: {
  vehicle: Vehicle;
  onSave: (mileage: number) => Promise<boolean> | boolean | void;
}) {
  const [mileage, setMileage] = useState(String(vehicle.km));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setMileage(String(vehicle.km));
  }, [vehicle.km]);

  const parsedMileage = Number(mileage);
  const hasValidMileage = Number.isInteger(parsedMileage) && parsedMileage >= vehicle.km;
  const hasChanged = parsedMileage !== vehicle.km;

  async function saveMileage() {
    if (!hasValidMileage || !hasChanged) return;
    setIsSaving(true);
    try {
      await onSave(parsedMileage);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="flex min-w-40 items-center gap-2">
      <Input
        type="number"
        min={vehicle.km}
        step={1}
        value={mileage}
        onChange={(event) => setMileage(event.target.value)}
        aria-label={`KM atual do veículo ${vehicle.plate}`}
        className="h-9 w-28"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={!hasValidMileage || !hasChanged || isSaving}
        onClick={() => void saveMileage()}
      >
        {isSaving ? "Salvando" : "Salvar"}
      </Button>
    </div>
  );
}

function AdminUsersTable({
  users,
  roles,
  currentUserId,
  isLoading,
  canManageUsers,
  canRenameUsers,
  onChangeUserRole,
  onChangeCnhStatus,
  onDeleteUser,
  onOpenRename,
  onOpenPasswordReset,
}: {
  users: AdminUser[];
  roles: AdminRole[];
  currentUserId: string;
  isLoading: boolean;
  canManageUsers: boolean;
  canRenameUsers: boolean;
  onChangeUserRole: (userId: string, roleId: string) => void;
  onChangeCnhStatus: (userId: string, status: "PENDING" | "APPROVED" | "REJECTED") => void;
  onDeleteUser: (userId: string) => void;
  onOpenRename: (user: AdminUser) => void;
  onOpenPasswordReset: (user: AdminUser) => void;
}) {
  // Declarado antes dos early returns: a ordem dos hooks precisa ser estavel.
  const [cnhPreview, setCnhPreview] = useState<CnhPreviewTarget | null>(null);

  if (isLoading) {
    return <TableSkeleton rows={5} columns={5} />;
  }

  if (users.length === 0) {
    return (
      <EmptyState
        icon={<Users />}
        title="Nenhum usuário cadastrado"
        description="As contas criadas no sistema aparecerão aqui."
      />
    );
  }

  const manageableRoles = roles.filter((role) =>
    ["Administrador", "Administrador de Equipamentos", "CEO", "Colaborador"].includes(role.name),
  );

  return (
    <>
      <CnhPreviewDialog
        target={cnhPreview}
        canReview={canManageUsers}
        onOpenChange={(open) => {
          if (!open) setCnhPreview(null);
        }}
        onChangeStatus={onChangeCnhStatus}
      />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Nome</TableHead>
            <TableHead>E-mail</TableHead>
            <TableHead>Departamento</TableHead>
            <TableHead>Perfil</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>CNH</TableHead>
            <TableHead>Criado em</TableHead>
            <TableHead>Ações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TableCell className="font-medium">{user.name}</TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>{user.department.name}</TableCell>
              <TableCell>
                {isSupremeOwnerRole(user.role.name) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-subtle px-2.5 py-1 text-xs font-semibold text-warning-subtle-foreground ring-1 ring-warning/20">
                    <Crown className="h-3.5 w-3.5" />
                    {user.role.name}
                  </span>
                ) : !canManageUsers ? (
                  // Os outros administradores so leem o perfil. A conta do dono
                  // ja chega do backend como Colaborador e aparece como "Usuário".
                  <span className="inline-flex rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                    {roleLabel(user.role.name)}
                  </span>
                ) : (
                  <NativeSelect
                    value={user.role.id}
                    onChange={(event) => onChangeUserRole(user.id, event.target.value)}
                    className="min-w-40"
                  >
                    {manageableRoles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {roleLabel(role.name)}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </TableCell>
              <TableCell>
                <span
                  className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                    user.active
                      ? "bg-success-subtle text-success-subtle-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  {user.active ? "Ativo" : "Inativo"}
                </span>
              </TableCell>
              <TableCell>
                <div className="flex min-w-48 flex-col items-start gap-1.5">
                  {user.cnhNumber ? (
                    <span className="font-mono text-xs text-muted-foreground">
                      {user.cnhNumber}
                    </span>
                  ) : null}

                  {user.cnhPhotoUrl ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setCnhPreview({
                          userId: user.id,
                          name: user.name,
                          cnhNumber: user.cnhNumber,
                          cnhExpiresAt: user.cnhExpiresAt,
                          cnhStatus: user.cnhStatus,
                          photoUrl: user.cnhPhotoUrl as string,
                        })
                      }
                    >
                      <IdCard className="h-3.5 w-3.5" />
                      Ver CNH
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-neutral-subtle px-2.5 py-1 text-xs font-medium text-neutral-subtle-foreground ring-1 ring-border-strong">
                      Não enviada
                    </span>
                  )}

                  {user.cnhNumber ? (
                    <NativeSelect
                      value={user.cnhStatus ?? "PENDING"}
                      aria-label={`Situação da CNH de ${user.name}`}
                      onChange={(event) =>
                        onChangeCnhStatus(
                          user.id,
                          event.target.value as "PENDING" | "APPROVED" | "REJECTED",
                        )
                      }
                      sizeVariant="sm"
                      className="w-full"
                    >
                      <option value="PENDING">Em análise</option>
                      <option value="APPROVED">Aprovada</option>
                      <option value="REJECTED">Recusada</option>
                    </NativeSelect>
                  ) : (
                    <span className="text-xs text-muted-foreground">{cnhStatusLabel(null)}</span>
                  )}
                </div>
              </TableCell>
              <TableCell>{formatDate(user.createdAt)}</TableCell>
              <TableCell>
                {canManageUsers ? (
                  <div className="flex flex-wrap gap-2">
                    {canRenameUsers ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => onOpenRename(user)}
                        title="Editar nome"
                      >
                        <Pencil className="h-4 w-4" />
                        Nome
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenPasswordReset(user)}
                      title="Redefinir senha"
                    >
                      <KeyRound className="h-4 w-4" />
                      Senha
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onDeleteUser(user.id)}
                      disabled={user.id === currentUserId || isSupremeOwnerRole(user.role.name)}
                      className="text-danger-subtle-foreground hover:text-danger-subtle-foreground"
                      title={
                        user.id === currentUserId
                          ? "Sua conta principal não pode ser excluída"
                          : "Excluir usuário"
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                      Excluir
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">-</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function AdminCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4 transition-colors duration-150 hover:border-border-strong">
      <p className="truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="tabular mt-2 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
    </div>
  );
}

function AdminHistoryTable({
  reservations,
  vehicles,
  canUseOwnerTools,
  canEditReservationSchedule,
  onRequestCancelReservation,
  onRequestTransferReservation,
  onApproveReservation,
  onRequestAuditReservation,
  onRequestRejectReservation,
  onRequestVehicleChange,
  onRequestScheduleEdit,
  onDeleteReservationHistory,
}: {
  reservations: Reservation[];
  vehicles: Vehicle[];
  canUseOwnerTools: boolean;
  canEditReservationSchedule: boolean;
  onRequestCancelReservation: (reservation: Reservation) => void;
  onRequestTransferReservation: (reservation: Reservation) => void;
  onApproveReservation: (reservationId: string) => Promise<boolean> | boolean | void;
  onRequestAuditReservation: (reservation: Reservation) => void;
  onRequestRejectReservation: (reservation: Reservation) => void;
  onRequestVehicleChange: (reservation: Reservation) => void;
  onRequestScheduleEdit: (reservation: Reservation) => void;
  onDeleteReservationHistory: (reservationId: string) => Promise<boolean> | boolean | void;
}) {
  const [checklistPreview, setChecklistPreview] = useState<ChecklistPreview | null>(null);

  if (reservations.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border-strong bg-muted p-6 text-center text-sm text-muted-foreground">
        Nenhum registro encontrado.
      </div>
    );
  }

  const actionHandlers = {
    canUseOwnerTools,
    canEditReservationSchedule,
    onRequestCancelReservation,
    onRequestTransferReservation,
    onApproveReservation,
    onRequestAuditReservation,
    onRequestRejectReservation,
    onRequestVehicleChange,
    onRequestScheduleEdit,
    onDeleteReservationHistory,
  };

  return (
    <>
      {/*
        Abaixo de xl o menu lateral divide a largura com a tabela e as seis
        colunas viravam palavras quebradas letra por letra, com os botoes
        cortados na borda. Ali cada reserva vira um cartao com os mesmos blocos.
      */}
      <div className="space-y-3 xl:hidden">
        {reservations.map((reservation) => {
          const hasChecklist = Boolean(reservation.pickup || reservation.return);
          return (
            <article
              key={reservation.id}
              className="rounded-lg border border-border bg-card p-4 shadow-xs"
            >
              <div className="flex items-start justify-between gap-3">
                <HistoryVehicle reservation={reservation} vehicles={vehicles} />
                <HistoryStatusBadge reservation={reservation} />
              </div>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <HistoryReservation reservation={reservation} />
                <HistoryRequester reservation={reservation} />
              </div>
              <HistoryReview reservation={reservation} className="mt-4" />
              {hasChecklist ? (
                <div className="mt-4 border-t border-border pt-4">
                  <HistoryChecklist
                    reservation={reservation}
                    onOpenChecklist={setChecklistPreview}
                    className="grid gap-4 sm:grid-cols-2"
                  />
                </div>
              ) : null}
              <HistoryActions
                reservation={reservation}
                {...actionHandlers}
                className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4"
                buttonClassName="h-10"
              />
            </article>
          );
        })}
      </div>

      <div className="hidden xl:block">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead>Solicitante</TableHead>
              <TableHead>Veículo</TableHead>
              <TableHead>Reserva</TableHead>
              <TableHead>Situação</TableHead>
              <TableHead>Checklist</TableHead>
              <TableHead>Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {reservations.map((reservation) => (
              <TableRow key={reservation.id}>
                <TableCell className="break-words">
                  <HistoryRequester reservation={reservation} />
                </TableCell>
                <TableCell className="break-words">
                  <HistoryVehicle reservation={reservation} vehicles={vehicles} />
                </TableCell>
                <TableCell className="break-words">
                  <HistoryReservation reservation={reservation} />
                </TableCell>
                <TableCell className="break-words">
                  <div className="space-y-1">
                    <HistoryStatusBadge reservation={reservation} />
                    <HistoryReview reservation={reservation} />
                  </div>
                </TableCell>
                <TableCell className="break-words">
                  <HistoryChecklist
                    reservation={reservation}
                    onOpenChecklist={setChecklistPreview}
                    className="space-y-2"
                  />
                </TableCell>
                <TableCell>
                  <HistoryActions
                    reservation={reservation}
                    {...actionHandlers}
                    className="flex min-w-[9.5rem] flex-wrap items-start gap-1.5"
                    emptyFallback={<span className="text-xs text-muted-foreground">-</span>}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ChecklistPreviewDialog
        preview={checklistPreview}
        onOpenChange={(open) => {
          if (!open) setChecklistPreview(null);
        }}
      />
    </>
  );
}

function HistoryRequester({ reservation }: { reservation: Reservation }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="font-medium text-foreground">{reservation.requesterName}</p>
      <p className="break-words text-xs text-muted-foreground">
        {reservation.requesterEmail ?? "-"}
      </p>
      <p className="text-xs text-muted-foreground">{reservation.department}</p>
      <p className="font-mono text-xs text-muted-foreground">
        CNH: {reservation.requesterCnhNumber ?? "-"}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">
          {cnhStatusLabel(reservation.requesterCnhStatus)}
        </span>
        <PhotoLink href={reservation.requesterCnhPhotoUrl ?? undefined} label="Ver CNH" />
      </div>
    </div>
  );
}

function HistoryVehicle({
  reservation,
  vehicles,
}: {
  reservation: Reservation;
  vehicles: Vehicle[];
}) {
  const usedVehicle = vehicles.find((vehicle) => vehicle.id === reservation.usedVehicleId);
  const usedPlate = usedVehicle?.plate ?? reservation.usedVehicleId;

  return (
    <div className="min-w-0 space-y-1">
      <p className="font-medium text-foreground">{reservation.vehicleName}</p>
      <p className="font-mono text-xs text-muted-foreground">{reservation.plate}</p>
      {/* So vale a linha quando outro carro saiu no lugar do reservado. */}
      {usedPlate && usedPlate !== reservation.plate ? (
        <p className="text-xs text-warning-subtle-foreground">Retirado: {usedPlate}</p>
      ) : null}
    </div>
  );
}

function HistoryReservation({ reservation }: { reservation: Reservation }) {
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm text-foreground">{reservation.reason}</p>
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">Retirada:</span>{" "}
          {formatDateTime(reservation.pickupDate, reservation.pickupTime)}
        </p>
        <p>
          <span className="font-medium text-foreground">Devolução:</span>{" "}
          {formatDateTime(reservation.returnDate, reservation.returnTime)}
        </p>
      </div>
    </div>
  );
}

function HistoryStatusBadge({ reservation }: { reservation: Reservation }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${reservationStatusStyles[reservation.status]}`}
    >
      {reservation.status}
    </span>
  );
}

function HistoryReview({
  reservation,
  className = "",
}: {
  reservation: Reservation;
  className?: string;
}) {
  const hasReview = Boolean(reservation.reviewedByName || reservation.reviewedAt);
  const hasContent =
    hasReview ||
    reservation.rejectionReason ||
    reservation.cancellationRequestedAt ||
    reservation.cancellationReason;
  if (!hasContent) return null;

  return (
    <div className={`space-y-1 text-xs text-muted-foreground ${className}`}>
      {hasReview ? (
        <>
          <p>
            <span className="font-medium text-foreground">Responsável:</span>{" "}
            {reservation.reviewedByName ?? "-"}
          </p>
          <p>
            <span className="font-medium text-foreground">Revisado em:</span>{" "}
            {reservation.reviewedAt ? formatDate(reservation.reviewedAt) : "-"}
          </p>
        </>
      ) : null}
      {reservation.rejectionReason ? (
        <p className="text-danger-subtle-foreground">
          <span className="font-medium">Motivo da recusa:</span> {reservation.rejectionReason}
        </p>
      ) : null}
      {reservation.cancellationRequestedAt ? (
        <div className="rounded-md border border-warning/25 bg-warning-subtle p-2 text-warning-subtle-foreground">
          <p className="font-medium">Cancelamento solicitado</p>
          <p>{reservation.cancellationRequestReason ?? "Sem motivo informado."}</p>
        </div>
      ) : null}
      {reservation.cancellationReason ? (
        <div className="rounded-md border border-danger/25 bg-danger-subtle p-2 text-danger-subtle-foreground">
          <p className="font-medium">Observação do cancelamento</p>
          <p>{reservation.cancellationReason}</p>
        </div>
      ) : null}
    </div>
  );
}

function HistoryChecklist({
  reservation,
  onOpenChecklist,
  className,
}: {
  reservation: Reservation;
  onOpenChecklist: (preview: ChecklistPreview) => void;
  className: string;
}) {
  return (
    <div className={`text-xs text-muted-foreground ${className}`}>
      <div className="space-y-2">
        <div>
          <p className="font-medium text-foreground">Retirada</p>
          <p>KM: {reservation.pickup?.kmStart ?? "-"}</p>
          <p>Combustível: {reservation.pickup?.fuelLevel || "-"}</p>
          <PhotoLink href={reservation.pickup?.photoUrl} label="Foto" />
        </div>
        <ChecklistButton
          disabled={!reservation.pickup?.notes}
          label="Checklist retirada"
          onClick={() =>
            onOpenChecklist({
              title: "Checklist de retirada",
              reservation,
              notes: reservation.pickup?.notes,
              photoUrl: reservation.pickup?.photoUrl,
              performedBy: reservation.pickup?.createdBy
                ? {
                    name: reservation.pickup.createdBy.name,
                    email: reservation.pickup.createdBy.email,
                  }
                : undefined,
              kmLabel: "KM inicial",
              kmValue: reservation.pickup?.kmStart,
              dateLabel: "Retirada",
              dateValue: formatDateTime(
                reservation.pickup?.date ?? "",
                reservation.pickup?.time ?? "",
              ),
            })
          }
        />
      </div>
      <div className="space-y-2">
        <div>
          <p className="font-medium text-foreground">Devolução</p>
          <p>KM: {reservation.return?.kmEnd ?? "-"}</p>
          <p>Combustível: {reservation.return?.fuelLevel || "-"}</p>
          <PhotoLink href={reservation.return?.photoUrl} label="Foto" />
        </div>
        <ChecklistButton
          disabled={!reservation.return?.notes}
          label="Checklist devolução"
          onClick={() =>
            onOpenChecklist({
              title: "Checklist de devolução",
              reservation,
              notes: reservation.return?.notes,
              photoUrl: reservation.return?.photoUrl,
              performedBy: reservation.return?.createdBy
                ? {
                    name: reservation.return.createdBy.name,
                    email: reservation.return.createdBy.email,
                  }
                : undefined,
              kmLabel: "KM final",
              kmValue: reservation.return?.kmEnd,
              dateLabel: "Devolução",
              dateValue: formatDateTime(
                reservation.return?.date ?? "",
                reservation.return?.time ?? "",
              ),
            })
          }
        />
      </div>
    </div>
  );
}

function HistoryActions({
  reservation,
  canUseOwnerTools,
  canEditReservationSchedule,
  onRequestCancelReservation,
  onRequestTransferReservation,
  onApproveReservation,
  onRequestAuditReservation,
  onRequestRejectReservation,
  onRequestVehicleChange,
  onRequestScheduleEdit,
  onDeleteReservationHistory,
  className,
  buttonClassName = "",
  emptyFallback = null,
}: {
  reservation: Reservation;
  canUseOwnerTools: boolean;
  canEditReservationSchedule: boolean;
  onRequestCancelReservation: (reservation: Reservation) => void;
  onRequestTransferReservation: (reservation: Reservation) => void;
  onApproveReservation: (reservationId: string) => Promise<boolean> | boolean | void;
  onRequestAuditReservation: (reservation: Reservation) => void;
  onRequestRejectReservation: (reservation: Reservation) => void;
  onRequestVehicleChange: (reservation: Reservation) => void;
  onRequestScheduleEdit: (reservation: Reservation) => void;
  onDeleteReservationHistory: (reservationId: string) => Promise<boolean> | boolean | void;
  className: string;
  buttonClassName?: string;
  emptyFallback?: ReactNode;
}) {
  const canCancel = ["Pendente", "Reservado", "Em uso"].includes(reservation.status);
  const canApprove = reservation.status === "Pendente";
  const canReject = reservation.status === "Pendente";
  const canChangeVehicle = ["Pendente", "Reservado"].includes(reservation.status);
  const canTransfer = reservation.status === "Reservado";
  const canEditSchedule =
    canEditReservationSchedule && ["Pendente", "Reservado"].includes(reservation.status);

  if (!canCancel && !canUseOwnerTools && !canEditSchedule) return <>{emptyFallback}</>;

  return (
    <div className={className}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onRequestAuditReservation(reservation)}
        className={`text-primary hover:text-primary-subtle-foreground ${buttonClassName}`}
      >
        <ClipboardList className="h-4 w-4" />
        Auditoria
      </Button>
      {canApprove ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void onApproveReservation(reservation.id)}
          className={`text-success-subtle-foreground hover:text-success-subtle-foreground ${buttonClassName}`}
        >
          <CheckCircle2 className="h-4 w-4" />
          Aprovar
        </Button>
      ) : null}
      {canReject ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onRequestRejectReservation(reservation)}
          className={`text-danger-subtle-foreground hover:text-danger-subtle-foreground ${buttonClassName}`}
        >
          <XCircle className="h-4 w-4" />
          Recusar
        </Button>
      ) : null}
      {canChangeVehicle ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onRequestVehicleChange(reservation)}
          className={`text-primary hover:text-primary-subtle-foreground ${buttonClassName}`}
        >
          <ArrowRightLeft className="h-4 w-4" />
          Trocar veículo
        </Button>
      ) : null}
      {canEditSchedule ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onRequestScheduleEdit(reservation)}
          className={`text-primary hover:text-primary-subtle-foreground ${buttonClassName}`}
        >
          <Pencil className="h-4 w-4" />
          Editar horários
        </Button>
      ) : null}
      {canTransfer ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onRequestTransferReservation(reservation)}
          className={`text-primary-subtle-foreground hover:text-primary-subtle-foreground ${buttonClassName}`}
        >
          <ArrowRightLeft className="h-4 w-4" />
          Transferir titular
        </Button>
      ) : null}
      {canCancel ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onRequestCancelReservation(reservation)}
          className={`text-danger-subtle-foreground hover:text-danger-subtle-foreground ${buttonClassName}`}
        >
          <Ban className="h-4 w-4" />
          Cancelar
        </Button>
      ) : null}
      {canUseOwnerTools ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            if (
              window.confirm(
                `Mover o histórico de ${reservation.plate} para a lixeira? Você poderá restaurá-lo em “Excluídas”.`,
              )
            ) {
              void onDeleteReservationHistory(reservation.id);
            }
          }}
          className={`text-danger-subtle-foreground hover:text-danger-subtle-foreground ${buttonClassName}`}
        >
          <Trash2 className="h-4 w-4" />
          Excluir
        </Button>
      ) : null}
    </div>
  );
}

function DeletedReservationsPanel({
  reservations,
  onRestore,
}: {
  reservations: Reservation[];
  onRestore: (reservationId: string) => Promise<boolean> | boolean | void;
}) {
  return (
    <div
      id="admin-historico-excluidas"
      className="scroll-mt-24 rounded-lg border border-border bg-card p-6 shadow-sm sm:p-8"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-lg font-bold text-foreground">
            <Trash2 className="h-5 w-5 text-danger-subtle-foreground" />
            Reservas excluídas
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Apenas o Imperador Supremo pode ver e restaurar estes históricos.
          </p>
        </div>
        <span className="rounded-full bg-muted px-3 py-1 text-sm font-medium text-foreground">
          {reservations.length} registros
        </span>
      </div>

      {reservations.length === 0 ? (
        <EmptyState
          title="Nenhuma reserva na lixeira"
          description="As reservas movidas para a lixeira aparecerão aqui."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Solicitante</TableHead>
                <TableHead>Veículo</TableHead>
                <TableHead>Período</TableHead>
                <TableHead>Excluída por</TableHead>
                <TableHead>Data da exclusão</TableHead>
                <TableHead className="text-right">Ação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {reservations.map((reservation) => (
                <TableRow key={reservation.id}>
                  <TableCell>
                    <p className="font-medium text-foreground">{reservation.requesterName}</p>
                    <p className="text-xs text-muted-foreground">{reservation.department}</p>
                  </TableCell>
                  <TableCell>
                    <p className="font-medium text-foreground">{reservation.vehicleName}</p>
                    <p className="text-xs text-muted-foreground">{reservation.plate}</p>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatDateTime(reservation.pickupDate, reservation.pickupTime)}
                  </TableCell>
                  <TableCell>{reservation.deletedByName ?? "-"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    {reservation.deletedAt
                      ? new Date(reservation.deletedAt).toLocaleString("pt-BR")
                      : "-"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (window.confirm(`Restaurar a reserva de ${reservation.plate}?`)) {
                          void onRestore(reservation.id);
                        }
                      }}
                      className="text-primary hover:bg-primary-subtle"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Restaurar
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function formatDateTime(date: string, time: string) {
  if (!date || !time) return "-";
  const [year, month, day] = date.split("-");
  return `${day}/${month}/${year} ${time}`;
}

function ChecklistButton({
  disabled,
  label,
  onClick,
}: {
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  if (disabled) return <span className="text-xs text-muted-foreground">-</span>;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={onClick}
      className="h-8 whitespace-nowrap px-2 text-xs text-primary hover:bg-primary-subtle"
    >
      <ClipboardCheck className="h-3.5 w-3.5" />
      {label}
    </Button>
  );
}

function ChecklistPreviewDialog({
  preview,
  onOpenChange,
}: {
  preview: ChecklistPreview | null;
  onOpenChange: (open: boolean) => void;
}) {
  const parsed = parseChecklistNotes(preview?.notes);

  return (
    <Dialog open={Boolean(preview)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{preview?.title ?? "Checklist"}</DialogTitle>
          <DialogDescription>
            {preview ? `${preview.reservation.requesterName} - ${preview.reservation.plate}` : ""}
          </DialogDescription>
        </DialogHeader>

        {preview ? (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-lg border border-border bg-muted p-4 text-sm sm:grid-cols-2">
              <InfoItem label="Solicitante" value={preview.reservation.requesterName} />
              <InfoItem label="Departamento" value={preview.reservation.department} />
              <InfoItem label={preview.dateLabel} value={preview.dateValue} />
              <InfoItem
                label={preview.kmLabel}
                value={
                  preview.kmValue !== undefined
                    ? `${preview.kmValue.toLocaleString("pt-BR")} km`
                    : "-"
                }
              />
              <InfoItem
                label="Responsável"
                value={preview.performedBy ? preview.performedBy.name : "-"}
              />
              <InfoItem
                label="E-mail"
                value={preview.performedBy ? preview.performedBy.email : "-"}
              />
            </div>

            {parsed.items.length > 0 ? (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-foreground">Itens conferidos</h4>
                <div className="divide-y divide-border rounded-lg border border-border">
                  {parsed.items.map((item) => (
                    <div
                      key={`${item.label}-${item.value}`}
                      className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[1fr_auto]"
                    >
                      <span className="text-foreground">{item.label}</span>
                      <span className="font-medium text-foreground">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-foreground">Observações</h4>
              <div className="min-h-16 whitespace-pre-wrap rounded-lg border border-border bg-card p-3 text-sm text-foreground">
                {parsed.observations || "Sem observações."}
              </div>
            </div>

            {preview.photoUrl ? (
              <div className="flex justify-end">
                <PhotoLink href={preview.photoUrl} label="Abrir foto do checklist" />
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ReservationAuditDialog({
  reservation,
  onOpenChange,
}: {
  reservation: Reservation | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={Boolean(reservation)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Auditoria da reserva</DialogTitle>
          <DialogDescription>
            {reservation ? `${reservation.requesterName} - ${reservation.plate}` : ""}
          </DialogDescription>
        </DialogHeader>

        {reservation ? (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-lg border border-border bg-muted p-4 text-sm sm:grid-cols-2">
              <InfoItem label="Solicitante" value={reservation.requesterName} />
              <InfoItem label="E-mail" value={reservation.requesterEmail ?? "-"} />
              <InfoItem
                label="Veículo"
                value={`${reservation.vehicleName} - ${reservation.plate}`}
              />
              <InfoItem label="Status" value={reservation.status} />
              <InfoItem label="Revisado por" value={reservation.reviewedByName ?? "-"} />
              <InfoItem
                label="Revisado em"
                value={reservation.reviewedAt ? formatDate(reservation.reviewedAt) : "-"}
              />
            </div>

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-foreground">Solicitação original</h4>
              <div className="grid gap-3 rounded-lg border border-border p-4 text-sm sm:grid-cols-2">
                <InfoItem label="Departamento" value={reservation.department} />
                <InfoItem label="Motivo" value={reservation.reason} />
                <InfoItem
                  label="Retirada prevista"
                  value={formatDateTime(reservation.pickupDate, reservation.pickupTime)}
                />
                <InfoItem
                  label="Devolução prevista"
                  value={formatDateTime(reservation.returnDate, reservation.returnTime)}
                />
                <InfoItem label="CNH" value={reservation.requesterCnhNumber ?? "-"} />
                <InfoItem
                  label="Situação da CNH"
                  value={cnhStatusLabel(reservation.requesterCnhStatus)}
                />
              </div>
            </div>

            {reservation.rejectionReason ? (
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-foreground">Recusa</h4>
                <div className="rounded-lg border border-danger/25 bg-danger-subtle p-4 text-sm text-danger-subtle-foreground">
                  {reservation.rejectionReason}
                </div>
              </div>
            ) : null}

            <div className="space-y-2">
              <h4 className="text-sm font-semibold text-foreground">Checklist e ações</h4>
              <div className="divide-y divide-border rounded-lg border border-border">
                {(reservation.logs ?? []).length > 0 ? (
                  reservation.logs!.map((log) => (
                    <div
                      key={log.id}
                      className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[1fr_auto]"
                    >
                      <div>
                        <p className="font-medium text-foreground">{log.action}</p>
                        <p className="text-xs text-muted-foreground">
                          {log.user.name} - {log.user.email}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground">{formatDate(log.createdAt)}</p>
                    </div>
                  ))
                ) : (
                  <div className="px-4 py-3 text-sm text-muted-foreground">
                    Sem eventos de auditoria.
                  </div>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-foreground">Retirada</h4>
                <div className="rounded-lg border border-border p-4 text-sm">
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">Data:</span>{" "}
                    {formatDateTime(reservation.pickup?.date ?? "", reservation.pickup?.time ?? "")}
                  </p>
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">KM:</span>{" "}
                    {reservation.pickup?.kmStart ?? "-"}
                  </p>
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">Responsável:</span>{" "}
                    {reservation.pickup?.createdBy?.name ?? "-"}
                  </p>
                  <PhotoLink href={reservation.pickup?.photoUrl} label="Foto retirada" />
                </div>
              </div>
              <div className="space-y-2">
                <h4 className="text-sm font-semibold text-foreground">Devolução</h4>
                <div className="rounded-lg border border-border p-4 text-sm">
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">Data:</span>{" "}
                    {formatDateTime(reservation.return?.date ?? "", reservation.return?.time ?? "")}
                  </p>
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">KM:</span>{" "}
                    {reservation.return?.kmEnd ?? "-"}
                  </p>
                  <p className="text-foreground">
                    <span className="font-medium text-foreground">Responsável:</span>{" "}
                    {reservation.return?.createdBy?.name ?? "-"}
                  </p>
                  <PhotoLink href={reservation.return?.photoUrl} label="Foto devolução" />
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-medium text-foreground">{value}</p>
    </div>
  );
}

function parseChecklistNotes(notes?: string) {
  if (!notes?.trim()) return { items: [], observations: "" };

  const lines = notes.split(/\r?\n/);
  const items: Array<{ label: string; value: string }> = [];
  const observationIndex = lines.findIndex((line) =>
    line.trim().toLowerCase().startsWith("observa"),
  );
  const checklistLines = observationIndex >= 0 ? lines.slice(0, observationIndex) : lines;
  const observationLines = observationIndex >= 0 ? lines.slice(observationIndex + 1) : [];

  for (const line of checklistLines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("- ")) continue;
    const content = trimmed.slice(2);
    const separatorIndex = content.indexOf(":");
    if (separatorIndex === -1) continue;
    items.push({
      label: content.slice(0, separatorIndex).trim(),
      value: content.slice(separatorIndex + 1).trim() || "-",
    });
  }

  const observations = observationLines.join("\n").trim();
  return {
    items,
    observations: observations || (items.length === 0 ? notes.trim() : ""),
  };
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function PhotoLink({ href, label }: { href?: string | null; label: string }) {
  if (!href) return <span className="text-xs text-muted-foreground">-</span>;

  return (
    <button
      type="button"
      onClick={() => {
        void openProtectedMedia(href).catch((error) => {
          window.alert(error instanceof Error ? error.message : "Não foi possível abrir a foto.");
        });
      }}
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs font-medium text-primary hover:bg-primary-subtle"
    >
      <ExternalLink className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}
