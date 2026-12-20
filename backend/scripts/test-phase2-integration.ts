import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BASE = "http://127.0.0.1:4000";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";

async function req(path: string, opts: RequestInit = {}) {
  const res = await fetch(BASE + path, opts);
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // ignore
  }
  return { status: res.status, json, text };
}

async function login(email: string): Promise<string> {
  const r = await req("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASS }),
  });
  if (r.status !== 200 || !r.json?.accessToken) {
    throw new Error(`Login failed for ${email}: ${r.status} ${r.text}`);
  }
  return r.json.accessToken;
}

async function main() {
  const tokOwnerA = await login("owner.a@viagem.local");
  const tokDriverA = await login("driver.a@viagem.local");
  const tokCustomerA = await login("customer.a@viagem.local");
  const tokCustomerB = await login("customer.b@viagem.local");

  const meOwnerA = await req("/me", { headers: { Authorization: `Bearer ${tokOwnerA}` } });
  const meDriverA = await req("/me", { headers: { Authorization: `Bearer ${tokDriverA}` } });
  const meCustomerA = await req("/me", { headers: { Authorization: `Bearer ${tokCustomerA}` } });
  const meCustomerB = await req("/me", { headers: { Authorization: `Bearer ${tokCustomerB}` } });

  const custAProfile = await prisma.customerProfile.findFirst({
    where: { user: { email: "customer.a@viagem.local" } },
  });
  const drvAProfile = await prisma.driverProfile.findFirst({
    where: { user: { email: "driver.a@viagem.local" } },
  });

  // RBAC: Customer A cannot list /users
  const rbacCustUsers = await req("/users", { headers: { Authorization: `Bearer ${tokCustomerA}` } });

  // Owner A creates delivery for Customer A
  const createDel = await req("/delivery", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${tokOwnerA}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      customerId: custAProfile?.id,
      pickupAddress: "Av. Paulista, 1000, São Paulo - SP",
      dropoffAddress: "Rua Augusta, 500, São Paulo - SP",
      pickupLatitude: -23.5649,
      pickupLongitude: -46.6519,
      dropoffLatitude: -23.5535,
      dropoffLongitude: -46.654,
      notes: "Teste integrado Fase 2",
    }),
  });
  const delId = createDel.json?.delivery?.id ?? createDel.json?.id;

  // Cross-org isolation: Customer B tries to read Org A's delivery
  const crossOrgRead = delId
    ? await req(`/delivery/${delId}`, { headers: { Authorization: `Bearer ${tokCustomerB}` } })
    : { status: 0, json: null };

  // Assign Driver A
  const assignRes = delId
    ? await req(`/delivery/${delId}/assign`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokOwnerA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ driverUserId: drvAProfile?.userId }),
      })
    : { status: 0, json: null };

  // Transition delivery: CREATED -> READY -> DISPATCHED -> IN_TRANSIT
  const tReady = delId
    ? await req(`/delivery/${delId}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "READY" }),
      })
    : { status: 0, json: null };

  const tDisp = delId
    ? await req(`/delivery/${delId}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "DISPATCHED" }),
      })
    : { status: 0, json: null };

  const tTransit = delId
    ? await req(`/delivery/${delId}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "IN_TRANSIT" }),
      })
    : { status: 0 };

  // Driver A starts GPS session
  const startGps = delId
    ? await req(`/tracking/deliveries/${delId}/start`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokDriverA}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      })
    : { status: 0, json: null };

  const sessionId = startGps.json?.session?.id ?? startGps.json?.id;

  // Driver A sends GPS location
  const sendLoc = sessionId
    ? await req(`/tracking/sessions/${sessionId}/locations`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${tokDriverA}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          latitude: -23.5615,
          longitude: -46.656,
          accuracyM: 12,
          capturedAt: new Date().toISOString(),
        }),
      })
    : { status: 0, json: null };

  // Customer A queries tracking
  const custTrack = delId
    ? await req(`/tracking/deliveries/${delId}`, {
        headers: { Authorization: `Bearer ${tokCustomerA}` },
      })
    : { status: 0, json: null };

  console.log(
    JSON.stringify(
      {
        meOwnerA: { status: meOwnerA.status, role: meOwnerA.json?.org?.role },
        meDriverA: { status: meDriverA.status, role: meDriverA.json?.org?.role },
        meCustomerA: { status: meCustomerA.status, role: meCustomerA.json?.org?.role },
        meCustomerB: { status: meCustomerB.status, role: meCustomerB.json?.org?.role },
        rbacCustUsers: rbacCustUsers.status,
        createDelStatus: createDel.status,
        createDelErr: createDel.status >= 400 ? createDel.json : undefined,
        delId,
        crossOrgReadStatus: crossOrgRead.status,
        assignStatus: assignRes.status,
        assignErr: assignRes.status >= 400 ? assignRes.json : undefined,
        tDispStatus: tDisp.status,
        tDispErr: tDisp.status >= 400 ? tDisp.json : undefined,
        tTransitStatus: tTransit.status,
        tTransitErr: tTransit.status >= 400 ? tTransit.json : undefined,
        startGpsStatus: startGps.status,
        startGpsErr: startGps.status >= 400 ? startGps.json : undefined,
        sessionId,
        sendLocStatus: sendLoc.status,
        custTrackStatus: custTrack.status,
        custTrackErr: custTrack.status >= 400 ? custTrack.json : undefined,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
