import "dotenv/config";
import { io, type Socket } from "socket.io-client";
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
  return { status: res.status, json };
}

async function login(email: string): Promise<string> {
  const r = await req("/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASS }),
  });
  if (r.status !== 200 || !r.json?.accessToken) {
    throw new Error(`Login failed for ${email}: ${r.status}`);
  }
  return r.json.accessToken;
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Socket connect timeout")), 5000);
    const s = io(BASE, {
      auth: { token },
      transports: ["websocket"],
    });
    s.once("connect", () => { clearTimeout(t); resolve(s); });
    s.once("connect_error", (err) => { clearTimeout(t); reject(err); });
  });
}

function subscribeDelivery(s: Socket, deliveryId: string): Promise<{ ok?: boolean; error?: string }> {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: "subscribe_timeout" }), 5000);
    s.emit("tracking:subscribe", { deliveryId }, (ack: any) => { clearTimeout(t); resolve(ack ?? {}); });
  });
}

async function main() {
  const tokOwnerA = await login("owner.a@viagem.local");
  const tokDriverA = await login("driver.a@viagem.local");
  const tokCustomerA = await login("customer.a@viagem.local");
  const tokCustomerB = await login("customer.b@viagem.local");

  const custAProfile = await prisma.customerProfile.findFirst({
    where: { user: { email: "customer.a@viagem.local" } },
  });
  const drvAProfile = await prisma.driverProfile.findFirst({
    where: { user: { email: "driver.a@viagem.local" } },
  });

  // Create delivery, assign, transition to IN_TRANSIT, start GPS
  const createDel = await req("/delivery", {
    method: "POST",
    headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      customerId: custAProfile?.id,
      pickupAddress: "Av. Paulista, 1000, São Paulo - SP",
      dropoffAddress: "Rua Augusta, 500, São Paulo - SP",
      pickupLatitude: -23.5649,
      pickupLongitude: -46.6519,
      dropoffLatitude: -23.5535,
      dropoffLongitude: -46.654,
      notes: "Teste Socket.IO + Conclusão",
    }),
  });
  const delId = createDel.json?.delivery?.id ?? createDel.json?.id;

  await req(`/delivery/${delId}/assign`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ driverUserId: drvAProfile?.userId }),
  });
  await req(`/delivery/${delId}/transition`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetStatus: "READY" }),
  });
  await req(`/delivery/${delId}/transition`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokOwnerA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetStatus: "DISPATCHED" }),
  });
  await req(`/delivery/${delId}/transition`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetStatus: "IN_TRANSIT" }),
  });

  const startGps = await req(`/tracking/deliveries/${delId}/start`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
    body: "{}",
  });
  const sessionId = startGps.json?.session?.id;

  // Connect sockets
  const sockWeb = await connectSocket(tokOwnerA);
  const sockCustA = await connectSocket(tokCustomerA);
  const sockCustB = await connectSocket(tokCustomerB);

  const subWeb = await subscribeDelivery(sockWeb, delId);
  const subCustA = await subscribeDelivery(sockCustA, delId);
  const subCustB = await subscribeDelivery(sockCustB, delId);

  let webReceived: any = null;
  let custAReceived: any = null;
  let custBReceived: any = null;

  sockWeb.on("tracking:update", (p) => {
    webReceived = p;
  });
  sockCustA.on("tracking:update", (p) => {
    custAReceived = p;
  });
  sockCustB.on("tracking:update", (p) => {
    custBReceived = p;
  });

  // Driver sends simulated GPS location
  const sendLoc = await req(`/tracking/sessions/${sessionId}/locations`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      latitude: -23.559,
      longitude: -46.655,
      accuracyM: 10,
      capturedAt: new Date().toISOString(),
    }),
  });

  await new Promise((r) => setTimeout(r, 400));

  // Complete delivery (IN_TRANSIT -> DELIVERED)
  const deliverRes = await req(`/delivery/${delId}/transition`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetStatus: "DELIVERED" }),
  });

  // Invalid transition after DELIVERED
  const invalidAfterDelivered = await req(`/delivery/${delId}/transition`, {
    method: "POST",
    headers: { Authorization: `Bearer ${tokDriverA}`, "Content-Type": "application/json" },
    body: JSON.stringify({ targetStatus: "IN_TRANSIT" }),
  });

  // History check
  const historyRes = await req(`/delivery/${delId}`, {
    headers: { Authorization: `Bearer ${tokOwnerA}` },
  });

  sockWeb.disconnect();
  sockCustA.disconnect();
  sockCustB.disconnect();
  await prisma.$disconnect();

  console.log(
    JSON.stringify(
      {
        delId,
        subWeb,
        subCustA,
        subCustB,
        sendLocStatus: sendLoc.status,
        webReceived: Boolean(webReceived && webReceived.deliveryId === delId),
        custAReceived: Boolean(custAReceived && custAReceived.deliveryId === delId),
        custBReceived: Boolean(custBReceived),
        deliverStatus: deliverRes.status,
        invalidAfterDeliveredStatus: invalidAfterDelivered.status,
        finalStatusInDb: historyRes.json?.delivery?.status ?? historyRes.json?.status,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
