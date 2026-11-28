import { z } from "zod";
import { DeliveryStatus, DriverAvailabilityStatus, VehicleType } from "@viagem-segura/types";

export const locationSampleSchema = z.object({
  deliveryId: z.string().uuid("ID de entrega inválido"),
  latitude: z.number().min(-90).max(90, "Latitude fora dos limites válidos"),
  longitude: z.number().min(-180).max(180, "Longitude fora dos limites válidos"),
  accuracy: z.number().min(0).max(500).nullable().optional(),
  heading: z.number().min(0).max(360).nullable().optional(),
  speedMps: z.number().min(0).max(100).nullable().optional(), // Até 360 km/h
  capturedAt: z.string().datetime({ message: "capturedAt deve ser data ISO 8601 válida" }),
});

export const deliveryCreateSchema = z.object({
  pickupAddress: z.string().min(5, "Endereço de coleta deve ter pelo menos 5 caracteres").max(255),
  pickupLatitude: z.number().min(-90).max(90),
  pickupLongitude: z.number().min(-180).max(180),
  dropoffAddress: z.string().min(5, "Endereço de entrega deve ter pelo menos 5 caracteres").max(255),
  dropoffLatitude: z.number().min(-90).max(90),
  dropoffLongitude: z.number().min(-180).max(180),
  vehicleType: z.nativeEnum(VehicleType).default(VehicleType.MOTORCYCLE),
  packageDescription: z.string().max(500).optional(),
});

export const deliveryStatusTransitionSchema = z.object({
  targetStatus: z.nativeEnum(DeliveryStatus),
  reason: z.string().max(255).optional(),
  securityPin: z.string().regex(/^\d{4}$/, "PIN deve possuir exatamente 4 dígitos numéricos").optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const driverAvailabilitySchema = z.object({
  status: z.nativeEnum(DriverAvailabilityStatus),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});
