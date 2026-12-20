import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { z } from "zod";
import {
  AssignmentStatus,
  CommercialMemberStatus,
  ConnectionStatus,
  DeliveryStatus,
  MembershipRole,
  ServiceRequestOrigin,
  ServiceRequestStatus,
  VehicleType,
} from "@prisma/client";
import {
  assertDriverCanRespondServiceRequest,
  assertRequesterCanCancelServiceRequest,
  generateServiceSecurityPin,
  generateServiceTrackingCode,
  ServiceRequestDomainError,
} from "./service-requests.service.js";
import { quoteRouteAndPrice, searchAddressSuggestions } from "../routes/routing.service.js";

const createServiceRequestSchema = z.object({
  driverProfileId: z.string().uuid(),
  origin: z.nativeEnum(ServiceRequestOrigin),
  pickupAddress: z.string().trim().min(3).max(255),
  pickupLatitude: z.number().min(-90).max(90),
  pickupLongitude: z.number().min(-180).max(180),
  dropoffAddress: z.string().trim().min(3).max(255),
  dropoffLatitude: z.number().min(-90).max(90),
  dropoffLongitude: z.number().min(-180).max(180),
  notes: z.string().trim().max(500).optional(),
  vehicleType: z.nativeEnum(VehicleType).default(VehicleType.MOTORCYCLE),
  expiresInMinutes: z.coerce.number().int().min(1).max(1440).default(30),
});

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof ServiceRequestDomainError) {
    return reply.code(err.statusCode).send({ error: err.code, message: err.message });
  }
  throw err;
}

export const serviceRequestsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get<{ Querystring: { q?: string } }>(
    "/address-suggestions",
    async (request, reply) => {
      if (!request.user || !request.org) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
      }
      const q = request.query?.q?.trim() ?? "";
      if (q.length < 3) {
        return reply.code(200).send({ suggestions: [] });
      }
      try {
        const suggestions = await searchAddressSuggestions(q);
        return reply.code(200).send({ suggestions });
      } catch (err) {
        return reply.code(502).send({
          error: "GEOCODING_UNAVAILABLE",
          message: err instanceof Error ? err.message : "Serviço de geocodificação indisponível.",
        });
      }
    },
  );
  // POST /service-requests/quote
  fastify.post("/quote", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }
    const schema = z.object({
      driverProfileId: z.string().uuid(),
      pickupAddress: z.string().min(3).max(300),
      dropoffAddress: z.string().min(3).max(300),
    });
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Informe origem e destino válidos para cotação." });
    }
    const driver = await fastify.prisma.driverProfile.findUnique({
      where: { id: parsed.data.driverProfileId },
      select: { pricingMode: true, pricePerKmCents: true, minimumFeeCents: true },
    });
    if (!driver) {
      return reply.code(404).send({ error: "DRIVER_NOT_FOUND", message: "Motorista não encontrado." });
    }
    try {
      const quote = await quoteRouteAndPrice({
        pickupAddress: parsed.data.pickupAddress,
        dropoffAddress: parsed.data.dropoffAddress,
        pricingMode: driver.pricingMode,
        pricePerKmCents: driver.pricePerKmCents,
        minimumFeeCents: driver.minimumFeeCents,
      });
      return reply.code(200).send({ quote });
    } catch (err) {
      return reply.code(422).send({
        error: "ROUTING_ERROR",
        message: err instanceof Error ? err.message : "Não foi possível calcular a rota.",
      });
    }
  });
  // POST /service-requests — Criar solicitação (PERSONAL_NETWORK ou COMMERCIAL_NETWORK)
  fastify.post("/", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });
    }

    const parsed = createServiceRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "BAD_REQUEST", message: "Dados da solicitação inválidos." });
    }

    try {
      const driverProfile = await fastify.prisma.driverProfile.findUnique({
        where: { id: parsed.data.driverProfileId },
      });
      if (!driverProfile) {
        return reply.code(404).send({ error: "DRIVER_NOT_FOUND", message: "Motorista não encontrado." });
      }

      if (parsed.data.origin === ServiceRequestOrigin.PERSONAL_NETWORK) {
        if (org.role !== MembershipRole.CUSTOMER) {
          return reply.code(403).send({ error: "FORBIDDEN", message: "Apenas clientes podem solicitar pela rede pessoal." });
        }
        const actorUserId = (org as { userId?: string }).userId ?? user.sub;
        const conn = await fastify.prisma.driverConnection.findUnique({
          where: {
            customerUserId_driverProfileId: {
              customerUserId: actorUserId,
              driverProfileId: driverProfile.id,
            },
          },
          select: { status: true },
        });
        if (!conn || conn.status !== ConnectionStatus.ACCEPTED) {
          return reply.code(403).send({ error: "CONNECTION_REQUIRED", message: "Conexão pessoal aceita é obrigatória." });
        }
      } else {
        if (
          org.role !== MembershipRole.OWNER &&
          org.role !== MembershipRole.ADMIN &&
          org.role !== MembershipRole.DISPATCHER
        ) {
          return reply.code(403).send({ error: "FORBIDDEN", message: "Sem permissão para solicitar pela rede comercial." });
        }
        const member = await fastify.prisma.commercialNetworkMember.findUnique({
          where: {
            organizationId_driverProfileId: {
              organizationId: org.id,
              driverProfileId: driverProfile.id,
            },
          },
          select: { status: true },
        });
        if (!member || member.status !== CommercialMemberStatus.ACTIVE) {
          return reply.code(403).send({ error: "COMMERCIAL_MEMBERSHIP_REQUIRED", message: "Motorista não participa ativamente da rede comercial." });
        }
      }

      const expiresAt = new Date(Date.now() + parsed.data.expiresInMinutes * 60 * 1000);

      let snapshot: {
        distanceKm?: number;
        routeProvider?: string;
        pricingMode: string;
        pricePerKmCents: number;
        minimumFeeCents: number;
        estimatedPriceCents: number | null;
      } = {
        pricingMode: driverProfile.pricingMode ?? "PER_KM",
        pricePerKmCents: driverProfile.pricePerKmCents ?? 250,
        minimumFeeCents: driverProfile.minimumFeeCents ?? 0,
        estimatedPriceCents: null,
      };
      try {
        const q = await quoteRouteAndPrice({
          pickupAddress: parsed.data.pickupAddress,
          dropoffAddress: parsed.data.dropoffAddress,
          pickupCoords: { lat: parsed.data.pickupLatitude, lng: parsed.data.pickupLongitude },
          dropoffCoords: { lat: parsed.data.dropoffLatitude, lng: parsed.data.dropoffLongitude },
          pricingMode: snapshot.pricingMode,
          pricePerKmCents: snapshot.pricePerKmCents,
          minimumFeeCents: snapshot.minimumFeeCents,
        });
        snapshot = {
          distanceKm: q.distanceKm,
          routeProvider: q.provider,
          pricingMode: q.pricingMode,
          pricePerKmCents: q.pricePerKmCents,
          minimumFeeCents: q.minimumFeeCents,
          estimatedPriceCents: q.estimatedPriceCents,
        };
      } catch {
        // Keep driver's pricing snapshot even if external routing provider is temporarily unavailable
      }

      const created = await fastify.prisma.$transaction(async (tx) => {
        const sr = await tx.serviceRequest.create({
          data: {
            organizationId: org.id,
            requesterUserId: (org as { userId?: string }).userId ?? user.sub,
            driverProfileId: driverProfile.id,
            origin: parsed.data.origin,
            status: ServiceRequestStatus.PENDING,
            pickupAddress: parsed.data.pickupAddress,
            pickupLatitude: parsed.data.pickupLatitude,
            pickupLongitude: parsed.data.pickupLongitude,
            dropoffAddress: parsed.data.dropoffAddress,
            dropoffLatitude: parsed.data.dropoffLatitude,
            dropoffLongitude: parsed.data.dropoffLongitude,
            notes: parsed.data.notes ?? null,
            vehicleType: parsed.data.vehicleType,
            distanceKm: snapshot.distanceKm ?? null,
            routeProvider: snapshot.routeProvider ?? null,
            pricingMode: snapshot.pricingMode,
            pricePerKmCents: snapshot.pricePerKmCents,
            minimumFeeCents: snapshot.minimumFeeCents,
            estimatedPriceCents: snapshot.estimatedPriceCents,
            expiresAt,
          },
        });
        await tx.serviceRequestEvent.create({
          data: {
            serviceRequestId: sr.id,
            actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
            fromStatus: null,
            toStatus: ServiceRequestStatus.PENDING,
          },
        });
        return sr;
      });

      return reply.code(201).send({ serviceRequest: created });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /service-requests/sent
  fastify.get("/sent", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    const requests = await fastify.prisma.serviceRequest.findMany({
      where: { requesterUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return reply.code(200).send({ serviceRequests: requests });
  });

  // POST /service-requests/:id/cancel
  fastify.post<{ Params: { id: string } }>("/:id/cancel", async (request, reply) => {
    const user = request.user;
    const org = request.org;
    if (!user || !org) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const sr = await fastify.prisma.serviceRequest.findUnique({ where: { id: request.params.id } });
      if (!sr) return reply.code(404).send({ error: "NOT_FOUND", message: "Solicitação não encontrada." });

      assertRequesterCanCancelServiceRequest({
        status: sr.status,
        requesterUserId: sr.requesterUserId,
        actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
        actorRole: org.role,
        requestOrgId: sr.organizationId,
        actorOrgId: org.id,
      });

      const updated = await fastify.prisma.$transaction(async (tx) => {
        const res = await tx.serviceRequest.update({
          where: { id: sr.id },
          data: { status: ServiceRequestStatus.CANCELLED, cancelledAt: new Date() },
        });
        await tx.serviceRequestEvent.create({
          data: {
            serviceRequestId: sr.id,
            actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
            fromStatus: ServiceRequestStatus.PENDING,
            toStatus: ServiceRequestStatus.CANCELLED,
          },
        });
        return res;
      });

      return reply.code(200).send({ serviceRequest: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // GET /service-requests/driver/received
  fastify.get("/driver/received", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    const profiles = await fastify.prisma.driverProfile.findMany({
      where: { userId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub },
      select: { id: true },
    });
    const profileIds = profiles.map((p) => p.id);
    if (profileIds.length === 0) return reply.code(200).send({ serviceRequests: [] });

    const requests = await fastify.prisma.serviceRequest.findMany({
      where: { driverProfileId: { in: profileIds }, status: ServiceRequestStatus.PENDING },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return reply.code(200).send({ serviceRequests: requests });
  });

  // POST /service-requests/:id/accept — Transação atômica com lock de linha em DriverProfile
  fastify.post<{ Params: { id: string } }>("/:id/accept", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const sr = await fastify.prisma.serviceRequest.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { id: true, userId: true } } },
      });
      if (!sr) return reply.code(404).send({ error: "NOT_FOUND", message: "Solicitação não encontrada." });

      assertDriverCanRespondServiceRequest({
        status: sr.status,
        expiresAt: sr.expiresAt,
        actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
        driverUserId: sr.driverProfile.userId,
      });

      const result = await fastify.prisma.$transaction(async (tx) => {
        // 1. Lock pessimista na linha do motorista para serializar aceites concorrentes
        await tx.$queryRaw`SELECT id FROM "DriverProfile" WHERE id = ${sr.driverProfileId}::uuid FOR UPDATE`;

        // 2. Verificar se o motorista já está ocupado com entrega ativa
        const activeAssignment = await tx.deliveryAssignment.findFirst({
          where: {
            driverId: sr.driverProfileId,
            status: AssignmentStatus.ACCEPTED,
            delivery: {
              status: {
                in: [DeliveryStatus.CREATED, DeliveryStatus.READY, DeliveryStatus.DISPATCHED, DeliveryStatus.IN_TRANSIT],
              },
            },
          },
          select: { id: true },
        });
        if (activeAssignment) {
          throw new ServiceRequestDomainError(409, "DRIVER_BUSY", "Motorista já possui uma entrega ativa em andamento.");
        }

        // 3. Garantir CustomerProfile para o solicitante na organização
        let customerProfile = await tx.customerProfile.findUnique({
          where: {
            userId_organizationId: { userId: sr.requesterUserId, organizationId: sr.organizationId },
          },
          select: { id: true },
        });
        if (!customerProfile) {
          customerProfile = await tx.customerProfile.create({
            data: { userId: sr.requesterUserId, organizationId: sr.organizationId },
            select: { id: true },
          });
        }

        // 4. Atualizar solicitação condicionalmente
        const now = new Date();
        const upd = await tx.serviceRequest.updateMany({
          where: { id: sr.id, status: ServiceRequestStatus.PENDING, expiresAt: { gt: now } },
          data: { status: ServiceRequestStatus.ACCEPTED, respondedAt: now },
        });
        if (upd.count === 0) {
          throw new ServiceRequestDomainError(409, "REQUEST_ALREADY_RESPONDED", "Solicitação já respondida ou expirada.");
        }

        // 5. Criar Delivery + DeliveryAssignment + DeliveryEvent + ServiceRequestEvent
        const delivery = await tx.delivery.create({
          data: {
            organizationId: sr.organizationId,
            customerId: customerProfile.id,
            trackingCode: generateServiceTrackingCode(),
            securityPin: generateServiceSecurityPin(),
            status: DeliveryStatus.DISPATCHED,
            dispatchedAt: now,
            vehicleType: sr.vehicleType,
            pickupAddress: sr.pickupAddress,
            pickupLatitude: sr.pickupLatitude,
            pickupLongitude: sr.pickupLongitude,
            dropoffAddress: sr.dropoffAddress,
            dropoffLatitude: sr.dropoffLatitude,
            dropoffLongitude: sr.dropoffLongitude,
            packageDetails: sr.notes,
          },
        });

        await tx.deliveryAssignment.create({
          data: {
            deliveryId: delivery.id,
            driverId: sr.driverProfileId,
            status: AssignmentStatus.ACCEPTED,
            respondedAt: now,
          },
        });

        await tx.deliveryEvent.create({
          data: {
            deliveryId: delivery.id,
            actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
            actorRole: MembershipRole.DRIVER,
            fromStatus: null,
            toStatus: DeliveryStatus.DISPATCHED,
            reason: "Criada a partir de solicitação de serviço aceita",
          },
        });

        const updatedRequest = await tx.serviceRequest.update({
          where: { id: sr.id },
          data: { deliveryId: delivery.id },
        });

        await tx.serviceRequestEvent.create({
          data: {
            serviceRequestId: sr.id,
            actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
            fromStatus: ServiceRequestStatus.PENDING,
            toStatus: ServiceRequestStatus.ACCEPTED,
          },
        });

        return { serviceRequest: updatedRequest, delivery };
      });

      return reply.code(200).send(result);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  // POST /service-requests/:id/reject
  fastify.post<{ Params: { id: string } }>("/:id/reject", async (request, reply) => {
    const user = request.user;
    if (!user) return reply.code(401).send({ error: "UNAUTHORIZED", message: "Autenticação necessária." });

    try {
      const sr = await fastify.prisma.serviceRequest.findUnique({
        where: { id: request.params.id },
        include: { driverProfile: { select: { userId: true } } },
      });
      if (!sr) return reply.code(404).send({ error: "NOT_FOUND", message: "Solicitação não encontrada." });

      assertDriverCanRespondServiceRequest({
        status: sr.status,
        expiresAt: sr.expiresAt,
        actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
        driverUserId: sr.driverProfile.userId,
      });

      const updated = await fastify.prisma.$transaction(async (tx) => {
        const res = await tx.serviceRequest.update({
          where: { id: sr.id },
          data: { status: ServiceRequestStatus.REJECTED, respondedAt: new Date() },
        });
        await tx.serviceRequestEvent.create({
          data: {
            serviceRequestId: sr.id,
            actorUserId: (request.org as { userId?: string } | undefined)?.userId ?? user.sub,
            fromStatus: ServiceRequestStatus.PENDING,
            toStatus: ServiceRequestStatus.REJECTED,
          },
        });
        return res;
      });

      return reply.code(200).send({ serviceRequest: updated });
    } catch (err) {
      return handleError(err, reply);
    }
  });
};
