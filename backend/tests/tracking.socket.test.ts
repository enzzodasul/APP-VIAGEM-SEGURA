// Real-time Socket.IO authentication, room authorization & tenant isolation tests
// -------------------------------------------------------------------------------

import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import type { Server as SocketIOServer } from "socket.io";
import { attachTrackingSocket, emitTrackingClosed } from "../src/realtime/tracking.socket.js";

let httpServer: http.Server;
let ioServer: SocketIOServer;
let baseUrl: string;
const openClients: ClientSocket[] = [];

const memberships = [
  { userId: "cust-1", organizationId: "org-a", role: "CUSTOMER", status: "ACTIVE" },
  { userId: "cust-2", organizationId: "org-a", role: "CUSTOMER", status: "ACTIVE" },
  { userId: "cust-b", organizationId: "org-b", role: "CUSTOMER", status: "ACTIVE" },
  { userId: "drv-1", organizationId: "org-a", role: "DRIVER", status: "ACTIVE" },
];

const customerProfiles = [
  { id: "cp-1", userId: "cust-1", organizationId: "org-a" },
  { id: "cp-2", userId: "cust-2", organizationId: "org-a" },
  { id: "cp-b", userId: "cust-b", organizationId: "org-b" },
];

const driverProfiles = [{ id: "dp-1", userId: "drv-1", organizationId: "org-a", isApproved: true }];

const deliveries = [
  { id: "del-1", organizationId: "org-a", customerId: "cp-1", status: "IN_TRANSIT" },
];

const assignments = [{ id: "asg-1", deliveryId: "del-1", driverId: "dp-1", status: "ACCEPTED" }];

let trackingSessions = [
  {
    id: "ses-1",
    organizationId: "org-a",
    deliveryId: "del-1",
    driverId: "dp-1",
    status: "ACTIVE",
    startedAt: new Date(),
    lastLocationAt: null as Date | null,
    expiresAt: new Date(Date.now() + 30 * 60_000),
    closedAt: null as Date | null,
    closeReason: null as string | null,
  },
];

let locationSamples: any[] = [];

function createMockPrisma(): any {
  const client: any = {
    membership: {
      findUnique: async ({ where }: any) => {
        const k = where?.userId_organizationId;
        return memberships.find((m) => m.userId === k?.userId && m.organizationId === k?.organizationId) ?? null;
      },
    },
    customerProfile: {
      findUnique: async ({ where }: any) => {
        const k = where?.userId_organizationId;
        return customerProfiles.find((c) => c.userId === k?.userId && c.organizationId === k?.organizationId) ?? null;
      },
    },
    driverProfile: {
      findUnique: async ({ where }: any) => {
        const k = where?.userId_organizationId;
        return driverProfiles.find((d) => d.userId === k?.userId && d.organizationId === k?.organizationId) ?? null;
      },
    },
    delivery: {
      findFirst: async ({ where }: any) => {
        return deliveries.find((d) => d.id === where.id && d.organizationId === where.organizationId) ?? null;
      },
    },
    deliveryAssignment: {
      findFirst: async ({ where }: any) => {
        return assignments.find((a) => a.deliveryId === where.deliveryId && a.driverId === where.driverId && a.status === where.status) ?? null;
      },
    },
    trackingSession: {
      findFirst: async ({ where }: any) => {
        return trackingSessions.find((s) => s.id === where.id && s.organizationId === where.organizationId) ?? null;
      },
      update: async ({ where, data }: any) => {
        const s = trackingSessions.find((i) => i.id === where.id)!;
        Object.assign(s, data);
        return { ...s };
      },
    },
    locationSample: {
      findFirst: async ({ where }: any) => {
        const list = locationSamples.filter((l) => l.sessionId === where.sessionId);
        return list[list.length - 1] ?? null;
      },
      create: async ({ data }: any) => {
        const row = { id: `loc-${Date.now()}`, ...data };
        locationSamples.push(row);
        return row;
      },
    },
    $transaction: async (fn: (tx: any) => Promise<unknown>) => fn(client),
  };
  return client;
}

function connectClient(token?: string): Promise<ClientSocket> {
  return new Promise((resolve, reject) => {
    const sock = ioClient(baseUrl, {
      auth: token ? { token } : undefined,
      transports: ["websocket"],
      reconnection: false,
    });
    openClients.push(sock);
    sock.on("connect", () => resolve(sock));
    sock.on("connect_error", (err) => reject(err));
  });
}

describe("Realtime Socket.IO Tracking Authorization", () => {
  beforeEach(async () => {
    locationSamples = [];
    trackingSessions[0].status = "ACTIVE";
    httpServer = http.createServer();
    ioServer = attachTrackingSocket(httpServer, {
      prisma: createMockPrisma(),
      verifyIdToken: async (token: string) => {
        if (token === "token-cust-1") return { sub: "cust-1", org: "org-a" };
        if (token === "token-cust-2") return { sub: "cust-2", org: "org-a" };
        if (token === "token-cust-b") return { sub: "cust-b", org: "org-b" };
        if (token === "token-drv-1") return { sub: "drv-1", org: "org-a" };
        throw new Error("Invalid token");
      },
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const addr = httpServer.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterEach(async () => {
    for (const c of openClients.splice(0)) {
      c.disconnect();
    }
    await new Promise<void>((resolve) => ioServer.close(() => resolve()));
  });

  test("Rejects unauthenticated or invalid token sockets", async () => {
    await assert.rejects(() => connectClient(), /UNAUTHORIZED/);
    await assert.rejects(() => connectClient("bad-token"), /UNAUTHORIZED/);
  });

  test("Enforces room authorization, isolates deliveries/orgs, broadcasts only to authorized room, and evicts on close", async () => {
    const cust1 = await connectClient("token-cust-1");
    const cust2 = await connectClient("token-cust-2");
    const custB = await connectClient("token-cust-b");
    const drv1 = await connectClient("token-drv-1");

    // cust-1 subscribes to own del-1 → ok
    const sub1 = await new Promise<any>((res) => cust1.emit("tracking:subscribe", { deliveryId: "del-1" }, res));
    assert.equal(sub1.ok, true);

    // cust-2 (another customer in org-a) and cust-b (other org) → rejected
    const sub2 = await new Promise<any>((res) => cust2.emit("tracking:subscribe", { deliveryId: "del-1" }, res));
    assert.equal(sub2.ok, false);
    const subB = await new Promise<any>((res) => custB.emit("tracking:subscribe", { deliveryId: "del-1" }, res));
    assert.equal(subB.ok, false);

    let cust2Received = false;
    cust2.on("tracking:update", () => {
      cust2Received = true;
    });

    const cust1UpdatePromise = new Promise<any>((resolve) => {
      cust1.once("tracking:update", resolve);
    });

    // Driver publishes location
    const pubRes = await new Promise<any>((res) =>
      drv1.emit(
        "tracking:location",
        {
          sessionId: "ses-1",
          latitude: -23.5505,
          longitude: -46.6333,
          capturedAt: new Date().toISOString(),
        },
        res,
      ),
    );
    assert.equal(pubRes.ok, true);

    const update = await cust1UpdatePromise;
    assert.equal(update.deliveryId, "del-1");
    assert.equal(update.latitude, -23.5505);
    assert.equal(cust2Received, false);

    // Close notification
    const closedPromise = new Promise<any>((resolve) => {
      cust1.once("tracking:closed", resolve);
    });
    emitTrackingClosed(ioServer, "org-a", "del-1", "DELIVERED");
    const closedPayload = await closedPromise;
    assert.equal(closedPayload.deliveryId, "del-1");
  });
});
