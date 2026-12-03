import { ReservationOdometerType, ReservationStatus, VehicleStatus } from "@prisma/client";

import { prisma } from "../database/prisma.js";
import { vehiclesRepository } from "../repositories/vehicles.repository.js";
import { HttpError } from "../utils/http-error.js";
import { isSupremeOwner } from "../utils/permissions.js";
import type { AccessTokenPayload } from "../utils/tokens.js";
import { recordAudit } from "./audit-logs.service.js";
import { publishFleetUpdate } from "./realtime.service.js";

const vehicleStatusLabels: Record<VehicleStatus, string> = {
  AVAILABLE: "Disponível",
  IN_USE: "Em uso",
  RESERVED: "Reservado",
  MAINTENANCE: "Manutenção",
  UNAVAILABLE: "Indisponível",
};

function yesNo(value: boolean) {
  return value ? "sim" : "não";
}

export const vehiclesService = {
  list() {
    return vehiclesRepository.list();
  },

  async get(id: string) {
    const vehicle = await vehiclesRepository.findById(id);
    if (!vehicle) throw new HttpError(404, "Veículo não encontrado.");
    return vehicle;
  },

  async create(data: {
    name: string;
    plate: string;
    color: string;
    status?: VehicleStatus;
    mileage: number;
    fuel_type: string;
    transmission: string;
    capacity: number;
    image_url?: string | null;
    support_only?: boolean;
    simplified_checklist?: boolean;
    active?: boolean;
  }, actor: AccessTokenPayload) {
    const vehicle = await prisma.$transaction(async (tx) => {
      const created = await tx.vehicle.create({
        data: {
          name: data.name,
          plate: data.plate,
          color: data.color,
          status: data.status ?? "AVAILABLE",
          mileage: data.mileage,
          fuelType: data.fuel_type,
          transmission: data.transmission,
          capacity: data.capacity,
          imageUrl: data.image_url,
          supportOnly: data.support_only ?? false,
          simplifiedChecklist: data.simplified_checklist ?? false,
          active: data.active ?? true,
        },
      });
      await recordAudit(tx, {
        userId: actor.id,
        action: "CREATE_VEHICLE",
        entity: "Vehicle",
        entityId: created.id,
        detail: `KM inicial: ${created.mileage}`,
      });
      return created;
    });
    publishFleetUpdate({ entity: "vehicle", id: vehicle.id });
    return vehicle;
  },

  async update(
    id: string,
    data: Partial<{
      name: string;
      plate: string;
      color: string;
      status: VehicleStatus;
      mileage: number;
      fuel_type: string;
      transmission: string;
      capacity: number;
      image_url: string | null;
      support_only: boolean;
      simplified_checklist: boolean;
      active: boolean;
    }>,
    actor: AccessTokenPayload,
  ) {
    const currentVehicle = await vehiclesService.get(id);
    if (
      data.mileage !== undefined &&
      data.mileage < currentVehicle.mileage
    ) {
      throw new HttpError(
        400,
        `KM informado (${data.mileage}) não pode ser menor que o KM atual do veículo (${currentVehicle.mileage}).`,
      );
    }

    const vehicle = await prisma.$transaction(async (tx) => {
      const updated = await tx.vehicle.update({
        where: { id },
        data: {
          name: data.name,
          plate: data.plate,
          color: data.color,
          status: data.status,
          mileage: data.mileage,
          fuelType: data.fuel_type,
          transmission: data.transmission,
          capacity: data.capacity,
          imageUrl: data.image_url,
          supportOnly: data.support_only,
          simplifiedChecklist: data.simplified_checklist,
          active: data.active,
        },
      });

      const changes: string[] = [];
      const before = currentVehicle;
      if (updated.status !== before.status) {
        changes.push(
          `Status: ${vehicleStatusLabels[before.status]} → ${vehicleStatusLabels[updated.status]}`,
        );
      }
      if (updated.mileage !== before.mileage) {
        changes.push(`KM: ${before.mileage} → ${updated.mileage}`);
      }
      if (updated.name !== before.name) changes.push(`Nome: ${before.name} → ${updated.name}`);
      if (updated.plate !== before.plate) changes.push(`Placa: ${before.plate} → ${updated.plate}`);
      if (updated.color !== before.color) changes.push(`Cor: ${before.color} → ${updated.color}`);
      if (updated.fuelType !== before.fuelType) {
        changes.push(`Combustível: ${before.fuelType} → ${updated.fuelType}`);
      }
      if (updated.transmission !== before.transmission) {
        changes.push(`Câmbio: ${before.transmission} → ${updated.transmission}`);
      }
      if (updated.capacity !== before.capacity) {
        changes.push(`Lugares: ${before.capacity} → ${updated.capacity}`);
      }
      if (updated.imageUrl !== before.imageUrl) changes.push("Foto alterada");
      if (updated.supportOnly !== before.supportOnly) {
        changes.push(`Exclusivo do suporte: ${yesNo(updated.supportOnly)}`);
      }
      if (updated.simplifiedChecklist !== before.simplifiedChecklist) {
        changes.push(`Retirada só com foto do painel: ${yesNo(updated.simplifiedChecklist)}`);
      }
      if (updated.active !== before.active) {
        changes.push(updated.active ? "Veículo reativado" : "Veículo desativado");
      }

      if (changes.length > 0) {
        await recordAudit(tx, {
          userId: actor.id,
          action:
            updated.status !== before.status
              ? "CHANGE_VEHICLE_STATUS"
              : updated.mileage !== before.mileage && changes.length === 1
                ? "UPDATE_MILEAGE"
                : "UPDATE_VEHICLE",
          entity: "Vehicle",
          entityId: id,
          detail: changes.join(" · "),
        });
      }
      return updated;
    });
    publishFleetUpdate({ entity: "vehicle", id });
    return vehicle;
  },

  async delete(id: string, actor: AccessTokenPayload) {
    const currentVehicle = await vehiclesService.get(id);
    const vehicle = await prisma.$transaction(async (tx) => {
      const updated = await tx.vehicle.update({
        where: { id },
        data: { active: false },
      });
      if (currentVehicle.active) {
        await recordAudit(tx, {
          userId: actor.id,
          action: "DEACTIVATE_VEHICLE",
          entity: "Vehicle",
          entityId: id,
          detail: "Veículo removido da frota",
        });
      }
      return updated;
    });
    publishFleetUpdate({ entity: "vehicle", id });
    return vehicle;
  },

  async resetMileage(id: string, user: AccessTokenPayload) {
    if (!isSupremeOwner(user)) {
      throw new HttpError(403, "Apenas o dono pode zerar KM dos veículos.");
    }

    const currentVehicle = await vehiclesService.get(id);
    const vehicle = await prisma.$transaction(async (tx) => {
      const updatedVehicle = await tx.vehicle.update({
        where: { id },
        data: { mileage: 0 },
      });
      await tx.reservationOdometerRecord.updateMany({
        where: {
          vehicleId: id,
          type: ReservationOdometerType.PICKUP,
          reservation: { status: ReservationStatus.ACTIVE },
        },
        data: { mileage: 0 },
      });
      await recordAudit(tx, {
        userId: user.id,
        action: "RESET_MILEAGE",
        entity: "Vehicle",
        entityId: id,
        detail: `KM: ${currentVehicle.mileage} → 0`,
      });
      return updatedVehicle;
    });
    publishFleetUpdate({ entity: "vehicle", id });
    return vehicle;
  },
};
