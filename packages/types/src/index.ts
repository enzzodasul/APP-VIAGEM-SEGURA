/**
 * VIAGEM SEGURA — Tipos de Domínio Compartilhados
 */

export enum MembershipRole {
  OWNER = "OWNER",
  ADMIN = "ADMIN",
  DISPATCHER = "DISPATCHER",
  DRIVER = "DRIVER",
  CUSTOMER = "CUSTOMER",
}

export enum MembershipStatus {
  INVITED = "INVITED",
  ACTIVE = "ACTIVE",
  SUSPENDED = "SUSPENDED",
}

export enum DeliveryStatus {
  CREATED = "CREATED",
  READY = "READY",
  DISPATCHED = "DISPATCHED",
  IN_TRANSIT = "IN_TRANSIT",
  DELIVERED = "DELIVERED",
  CANCELLED = "CANCELLED",
  DELIVERY_FAILED = "DELIVERY_FAILED",
}

export enum VehicleType {
  MOTORCYCLE = "MOTORCYCLE",
  SEDAN = "SEDAN",
  H100 = "H100",
  SINGLE_CAB = "SINGLE_CAB",
}

export enum DriverAvailabilityStatus {
  ONLINE = "ONLINE",
  OFFLINE = "OFFLINE",
  BUSY = "BUSY",
}

export interface ILocationCoordinate {
  latitude: number;
  longitude: number;
}

export interface ILocationSamplePayload extends ILocationCoordinate {
  deliveryId: string;
  driverId: string;
  accuracy?: number | null;
  heading?: number | null;
  speedMps?: number | null;
  capturedAt: string; // ISO 8601 UTC
}

export interface IDeliverySummary {
  id: string;
  trackingCode: string;
  organizationId: string;
  customerUserId: string;
  driverUserId?: string | null;
  status: DeliveryStatus;
  pickupAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffAddress: string;
  dropoffLatitude: number;
  dropoffLongitude: number;
  securityPin: string; // PIN de 4 dígitos para confirmação de entrega segura
  estimatedDurationMin?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface IAuthUserContext {
  userId: string;
  email: string;
  activeOrganizationId: string;
  role: MembershipRole;
  permissions: string[];
}
