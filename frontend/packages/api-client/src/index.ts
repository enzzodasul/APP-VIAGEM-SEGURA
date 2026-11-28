import { DeliveryStatus, MembershipRole, VehicleType } from "@viagem-segura/types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ApiClientConfig {
  baseUrl?: string;
  getToken: () => string | null | Promise<string | null>;
  onUnauthorized?: () => void;
  fetchImpl?: typeof fetch;
}

export interface AuthMeResponse {
  user: {
    sub: string;
    email: string | null;
    emailVerified: boolean;
  };
  org: {
    id: string;
    role: MembershipRole;
  };
}

export interface DeliveryRecord {
  id: string;
  organizationId: string;
  customerId: string;
  trackingCode: string;
  status: DeliveryStatus;
  vehicleType: VehicleType;
  pickupAddress: string;
  pickupLatitude: number | string;
  pickupLongitude: number | string;
  dropoffAddress: string;
  dropoffLatitude: number | string;
  dropoffLongitude: number | string;
  packageDetails?: string | null;
  estimatedMinutes?: number | null;
  createdAt: string;
  readyAt?: string | null;
  dispatchedAt?: string | null;
  inTransitAt?: string | null;
  deliveredAt?: string | null;
  cancelledAt?: string | null;
  updatedAt: string;
}

export interface DeliveryEventRecord {
  id: string;
  deliveryId: string;
  actorUserId: string;
  actorRole: string;
  fromStatus: DeliveryStatus | null;
  toStatus: DeliveryStatus;
  reason: string | null;
  createdAt: string;
}

export interface DeliveryAssignmentRecord {
  id: string;
  deliveryId: string;
  driverId: string;
  status: string;
  assignedAt: string;
  respondedAt: string | null;
}

export interface DeliveryTrackingResponse {
  trackingStatus: "NONE" | "ACTIVE" | "CLOSED" | "EXPIRED";
  deliveryStatus: DeliveryStatus;
  sessionId?: string;
  lastLocation: {
    latitude: number;
    longitude: number;
    accuracyM?: number | null;
    heading?: number | null;
    speedMps?: number | null;
    capturedAt: string;
    receivedAt: string;
  } | null;
  lastUpdatedAt: string | null;
  closedAt?: string | null;
  closeReason?: string | null;
  isStale: boolean;
}

export interface CreateDeliveryPayload {
  customerId: string;
  pickupAddress: string;
  pickupLatitude: number;
  pickupLongitude: number;
  dropoffAddress: string;
  dropoffLatitude: number;
  dropoffLongitude: number;
  vehicleType?: VehicleType;
  packageDetails?: string;
  estimatedMinutes?: number;
}

export function createApiClient(config: ApiClientConfig) {
  const baseUrl = (config.baseUrl ?? "").replace(/\/+$/, "");
  const fetchFn = config.fetchImpl ?? fetch;

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await config.getToken();
    const headers = new Headers(init.headers);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const res = await fetchFn(`${baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (res.status === 204) {
      return undefined as T;
    }

    let parsed: unknown = null;
    const text = await res.text();
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new ApiError(res.status, "INVALID_RESPONSE", "Resposta inválida do servidor");
      }
    }

    if (!res.ok) {
      if (res.status === 401) {
        config.onUnauthorized?.();
      }
      const errObj = (parsed && typeof parsed === "object" ? parsed : {}) as Record<string, unknown>;
      throw new ApiError(
        res.status,
        typeof errObj.error === "string" ? errObj.error : `HTTP_${res.status}`,
        typeof errObj.message === "string" ? errObj.message : `Erro na requisição (${res.status})`,
      );
    }

    return parsed as T;
  }

  return {
    getHealth: () => request<{ status: string; service: string; timestamp: string }>("/health"),
    getMe: () => request<AuthMeResponse>("/me"),

    listDeliveries: (params?: { status?: DeliveryStatus; limit?: number; offset?: number }) => {
      const qs = new URLSearchParams();
      if (params?.status) qs.set("status", params.status);
      if (params?.limit) qs.set("limit", String(params.limit));
      if (params?.offset) qs.set("offset", String(params.offset));
      const query = qs.toString();
      return request<{ deliveries: DeliveryRecord[]; total: number }>(`/delivery${query ? `?${query}` : ""}`);
    },

    getDelivery: (id: string) => request<DeliveryRecord>(`/delivery/${encodeURIComponent(id)}`),

    createDelivery: (payload: CreateDeliveryPayload) =>
      request<DeliveryRecord>("/delivery", { method: "POST", body: JSON.stringify(payload) }),

    transitionDelivery: (
      id: string,
      payload: { targetStatus: DeliveryStatus; reason?: string; securityPin?: string },
    ) =>
      request<{ delivery: DeliveryRecord; event: DeliveryEventRecord }>(
        `/delivery/${encodeURIComponent(id)}/transition`,
        { method: "POST", body: JSON.stringify(payload) },
      ),

    getDeliveryEvents: (id: string) =>
      request<{ events: DeliveryEventRecord[] }>(`/delivery/${encodeURIComponent(id)}/events`),

    getDeliveryAssignment: (id: string) =>
      request<{ assignment: DeliveryAssignmentRecord | null }>(`/delivery/${encodeURIComponent(id)}/assignment`),

    assignDriver: (id: string, driverUserId: string) =>
      request<{ assignment: DeliveryAssignmentRecord; event: DeliveryEventRecord }>(
        `/delivery/${encodeURIComponent(id)}/assign`,
        { method: "POST", body: JSON.stringify({ driverUserId }) },
      ),

    unassignDriver: (id: string) =>
      request<{ unassigned: boolean; event: DeliveryEventRecord }>(
        `/delivery/${encodeURIComponent(id)}/assignment`,
        { method: "DELETE" },
      ),

    getDeliveryTracking: (deliveryId: string) =>
      request<DeliveryTrackingResponse>(`/tracking/deliveries/${encodeURIComponent(deliveryId)}`),
  };
}
