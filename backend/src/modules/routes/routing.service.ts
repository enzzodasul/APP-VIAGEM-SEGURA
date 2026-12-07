export interface RouteCandidate {
  distanceMeters: number;
  durationSeconds?: number;
}

export type PricingMode = "PER_KM" | "NEGOTIABLE";

export function selectMaxRouteDistanceKm(routes: RouteCandidate[]): number {
  const valid = routes.filter((r) => Number.isFinite(r.distanceMeters) && r.distanceMeters > 0);
  if (valid.length === 0) {
    throw new Error("Nenhuma rota válida encontrada.");
  }
  const maxMeters = Math.max(...valid.map((r) => r.distanceMeters));
  return Math.round((maxMeters / 1000) * 100) / 100;
}

export function calculateDeliveryPriceCents(params: {
  distanceKm: number;
  pricingMode: string;
  pricePerKmCents: number;
  minimumFeeCents: number;
}): number | null {
  if (params.pricingMode === "NEGOTIABLE") {
    return null;
  }
  const rawCents = Math.round(params.distanceKm * params.pricePerKmCents);
  return Math.max(rawCents, params.minimumFeeCents);
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function pickBestGeocodeCandidate(
  query: string,
  candidates: Array<{
    lat?: string;
    lon?: string;
    display_name?: string;
    address?: { city?: string; town?: string; municipality?: string; road?: string };
  }>,
): { lat: number; lng: number; displayName?: string } | null {
  const normQuery = normalizeText(query);
  let best: { lat: number; lng: number; displayName?: string; score: number } | null = null;

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    if (!c?.lat || !c?.lon) continue;
    const lat = Number(c.lat);
    const lng = Number(c.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

    let score = candidates.length - i;
    const cityName = normalizeText(c.address?.city ?? c.address?.town ?? c.address?.municipality ?? "");
    if (cityName && normQuery.includes(cityName)) {
      score += 50;
    }
    const roadName = normalizeText(c.address?.road ?? "");
    if (roadName && normQuery.includes(roadName)) {
      score += 20;
    }

    if (!best || score > best.score) {
      best = { lat, lng, displayName: c.display_name, score };
    }
  }

  return best ? { lat: best.lat, lng: best.lng, displayName: best.displayName } : null;
}

async function geocodeAddress(address: string): Promise<{ lat: number; lng: number; displayName?: string } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=5&q=${encodeURIComponent(address)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "ViagemRastreada/1.5.0" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as Array<{
    lat?: string;
    lon?: string;
    display_name?: string;
    address?: { city?: string; town?: string; municipality?: string; road?: string };
  }>;
  return pickBestGeocodeCandidate(address, data);
}

export async function fetchOsrmRoutes(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): Promise<RouteCandidate[]> {
  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${destination.lng},${destination.lat}?alternatives=true&overview=false`;
  const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) {
    throw new Error("Serviço de roteamento indisponível.");
  }
  const data = (await res.json()) as {
    code?: string;
    routes?: Array<{ distance?: number; duration?: number }>;
  };
  if (data.code !== "Ok" || !Array.isArray(data.routes) || data.routes.length === 0) {
    throw new Error("Não foi possível calcular uma rota válida entre os endereços.");
  }
  return data.routes
    .filter((r) => typeof r.distance === "number" && r.distance > 0)
    .map((r) => ({ distanceMeters: r.distance as number, durationSeconds: r.duration }));
}

export async function quoteRouteAndPrice(params: {
  pickupAddress: string;
  dropoffAddress: string;
  pickupCoords?: { lat: number; lng: number };
  dropoffCoords?: { lat: number; lng: number };
  pricingMode: string;
  pricePerKmCents: number;
  minimumFeeCents: number;
}) {
  const origin =
    params.pickupCoords && (params.pickupCoords.lat !== 0 || params.pickupCoords.lng !== 0)
      ? params.pickupCoords
      : await geocodeAddress(params.pickupAddress);
  const destination =
    params.dropoffCoords && (params.dropoffCoords.lat !== 0 || params.dropoffCoords.lng !== 0)
      ? params.dropoffCoords
      : await geocodeAddress(params.dropoffAddress);

  if (!origin || !destination) {
    throw new Error("Não foi possível localizar os endereços informados.");
  }

  const routes = await fetchOsrmRoutes(origin, destination);
  const distanceKm = selectMaxRouteDistanceKm(routes);
  const estimatedPriceCents = calculateDeliveryPriceCents({
    distanceKm,
    pricingMode: params.pricingMode,
    pricePerKmCents: params.pricePerKmCents,
    minimumFeeCents: params.minimumFeeCents,
  });

  return {
    distanceKm,
    routesCount: routes.length,
    provider: "OSRM",
    pricingMode: params.pricingMode,
    pricePerKmCents: params.pricePerKmCents,
    minimumFeeCents: params.minimumFeeCents,
    estimatedPriceCents,
  };
}
