import "dotenv/config";

const BASE = "http://127.0.0.1:4000";
const PASS = process.env.DEV_SEED_PASSWORD ?? "ViagemLocal#2026";

async function login(email: string): Promise<string> {
  const r = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASS }),
  });
  const j = (await r.json()) as { accessToken: string };
  return j.accessToken;
}

async function main() {
  const tokOwner = await login("owner.a@viagem.local");
  const tokDriver = await login("driver.a@viagem.local");

  const res = await fetch(`${BASE}/delivery?limit=50`, {
    headers: { Authorization: `Bearer ${tokOwner}` },
  });
  const data = (await res.json()) as { deliveries: Array<{ id: string; status: string }> };

  const closed: Array<{ id: string; from: string; to: string; status: number }> = [];
  for (const d of data.deliveries) {
    if (d.status === "IN_TRANSIT") {
      const r = await fetch(`${BASE}/delivery/${d.id}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokDriver}`, "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "DELIVERED" }),
      });
      closed.push({ id: d.id, from: d.status, to: "DELIVERED", status: r.status });
    } else if (d.status === "CREATED" || d.status === "READY" || d.status === "DISPATCHED") {
      const r = await fetch(`${BASE}/delivery/${d.id}/transition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${tokOwner}`, "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus: "CANCELLED", reason: "Encerramento de entregas de teste anteriores" }),
      });
      closed.push({ id: d.id, from: d.status, to: "CANCELLED", status: r.status });
    }
  }
  console.log(JSON.stringify({ closedCount: closed.length, closed }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
