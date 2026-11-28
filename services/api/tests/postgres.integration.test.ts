// Isolated PostgreSQL integration tests (real DB persistence, transactions, concurrency & constraints)
// Run with:
//   docker compose -f infra/docker-compose.test.yml up -d
//   TEST_DATABASE_URL=postgresql://app_test:test_only_password@localhost:5433/viagem_segura_test npx prisma db push --schema=services/api/prisma/schema.prisma
//   RUN_PG_INTEGRATION=true TEST_DATABASE_URL=... npm test

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DeliveryStatus, MembershipRole, PrismaClient } from "@prisma/client";
import { seedTestDatabase } from "../prisma/seed.test.js";
import { assignDriverToDelivery, transitionDeliveryStatus } from "../src/modules/delivery/delivery.lifecycle.js";
import { recordLocationSample, startTrackingSession } from "../src/modules/tracking/tracking.service.js";

const runPg = process.env.RUN_PG_INTEGRATION === "true" && Boolean(process.env.TEST_DATABASE_URL);

describe("PostgreSQL Real Integration Tests", { skip: !runPg }, () => {
  test("Persists delivery lifecycle, driver assignment, tracking session, GPS sample, and handles concurrent transitions", async () => {
    const prisma = new PrismaClient({
      datasources: { db: { url: process.env.TEST_DATABASE_URL } },
    });

    try {
      const { org, adminUser, driverUser, customerProfile } = await seedTestDatabase(prisma);

      const delivery = await prisma.delivery.create({
        data: {
          organizationId: org.id,
          customerId: customerProfile.id,
          trackingCode: `PG-${Date.now()}`,
          securityPin: "123456",
          pickupAddress: "Rua Teste 1",
          pickupLatitude: -23.55,
          pickupLongitude: -46.63,
          dropoffAddress: "Rua Teste 2",
          dropoffLatitude: -23.56,
          dropoffLongitude: -46.65,
        },
      });

      await transitionDeliveryStatus(prisma, {
        deliveryId: delivery.id,
        organizationId: org.id,
        actorUserId: adminUser.id,
        actorRole: MembershipRole.ADMIN,
        targetStatus: DeliveryStatus.READY,
      });

      await assignDriverToDelivery(prisma, {
        deliveryId: delivery.id,
        organizationId: org.id,
        actorUserId: adminUser.id,
        actorRole: MembershipRole.ADMIN,
        driverUserId: driverUser.id,
      });

      // Concurrent transition check on real PostgreSQL
      const results = await Promise.allSettled([
        transitionDeliveryStatus(prisma, {
          deliveryId: delivery.id,
          organizationId: org.id,
          actorUserId: adminUser.id,
          actorRole: MembershipRole.ADMIN,
          targetStatus: DeliveryStatus.DISPATCHED,
        }),
        transitionDeliveryStatus(prisma, {
          deliveryId: delivery.id,
          organizationId: org.id,
          actorUserId: adminUser.id,
          actorRole: MembershipRole.ADMIN,
          targetStatus: DeliveryStatus.DISPATCHED,
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);

      await transitionDeliveryStatus(prisma, {
        deliveryId: delivery.id,
        organizationId: org.id,
        actorUserId: driverUser.id,
        actorRole: MembershipRole.DRIVER,
        targetStatus: DeliveryStatus.IN_TRANSIT,
      });

      const session = await startTrackingSession(prisma, {
        deliveryId: delivery.id,
        organizationId: org.id,
        actorUserId: driverUser.id,
        actorRole: MembershipRole.DRIVER,
      });

      const { sample } = await recordLocationSample(prisma, {
        sessionId: session.id,
        organizationId: org.id,
        actorUserId: driverUser.id,
        actorRole: MembershipRole.DRIVER,
        latitude: -23.551,
        longitude: -46.634,
        capturedAt: new Date(),
      });
      assert.ok(sample.id);

      // Completing delivery closes tracking session atomically
      await transitionDeliveryStatus(prisma, {
        deliveryId: delivery.id,
        organizationId: org.id,
        actorUserId: driverUser.id,
        actorRole: MembershipRole.DRIVER,
        targetStatus: DeliveryStatus.DELIVERED,
      });

      const closedSession = await prisma.trackingSession.findUnique({ where: { id: session.id } });
      assert.equal(closedSession?.status, "CLOSED");

      await prisma.delivery.delete({ where: { id: delivery.id } });
    } finally {
      await prisma.$disconnect();
    }
  });
});
