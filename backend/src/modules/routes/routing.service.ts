export interface RouteCandidate {
  distanceMeters: number;
  durationSeconds?: number;
  geometryPoints?: [number, number][];
}

export function decodeValhallaPolyline(encoded: string, precision = 6): [number, number][] {
  const factor = Math.pow(10, precision);
  const points: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push([lat / factor, lng / factor]);
  }
  return points;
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
  if (process.env.PHOTON_URL) {
    const suggestions = await searchAddressSuggestions(address);
    const first = suggestions[0];
    return first ? { lat: first.lat, lng: first.lng, displayName: first.formattedAddress } : null;
  }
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

export async function fetchValhallaRoutes(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
): Promise<RouteCandidate[]> {
  const valhallaUrl = process.env.VALHALLA_URL?.replace(/\/$/, "");
  if (!valhallaUrl) {
    throw new Error("VALHALLA_URL não configurado.");
  }
  const costing = process.env.VALHALLA_COSTING || "motor_scooter";
  const res = await fetch(`${valhallaUrl}/route`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      locations: [
        { lat: origin.lat, lon: origin.lng },
        { lat: destination.lat, lon: destination.lng },
      ],
      costing,
      units: "kilometers",
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    throw new Error("Serviço de roteamento Valhalla indisponível.");
  }
  const data = (await res.json()) as {
    trip?: { summary?: { length?: number; time?: number }; legs?: Array<{ shape?: string }> };
  };
  const lengthKm = data.trip?.summary?.length;
  if (typeof lengthKm !== "number" || !Number.isFinite(lengthKm) || lengthKm <= 0) {
    throw new Error("Não foi possível calcular uma rota válida no Valhalla.");
  }
  const shape = data.trip?.legs?.[0]?.shape;
  return [
    {
      distanceMeters: Math.round(lengthKm * 1000),
      durationSeconds: data.trip?.summary?.time,
      geometryPoints: shape ? decodeValhallaPolyline(shape, 6) : undefined,
    },
  ];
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

  const useValhalla = Boolean(process.env.VALHALLA_URL);
  const routes = useValhalla
    ? await fetchValhallaRoutes(origin, destination)
    : await fetchOsrmRoutes(origin, destination);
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
    provider: useValhalla ? "VALHALLA" : "OSRM",
    pricingMode: params.pricingMode,
    pricePerKmCents: params.pricePerKmCents,
    minimumFeeCents: params.minimumFeeCents,
    estimatedPriceCents,
  };
}

export type AddressPrecisionLevel = "EXACT_ADDRESS" | "APPROXIMATE_STREET" | "CITY_ONLY";

export interface AddressSuggestion {
  provider: "PHOTON" | "NOMINATIM";
  formattedAddress: string;
  lat: number;
  lng: number;
  precisionLevel: AddressPrecisionLevel;
  components: {
    road?: string;
    houseNumber?: string;
    suburb?: string;
    city?: string;
    state?: string;
    postcode?: string;
  };
}

export async function searchAddressSuggestions(query: string): Promise<AddressSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const photonUrl = process.env.PHOTON_URL?.replace(/\/$/, "");
  if (photonUrl) {
    const res = await fetch(`${photonUrl}/api?q=${encodeURIComponent(trimmed)}&limit=5`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error("Serviço Photon indisponível.");
    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          name?: string;
          street?: string;
          housenumber?: string;
          district?: string;
          city?: string;
          state?: string;
          postcode?: string;
          countrycode?: string;
        };
      }>;
    };
    return (data.features ?? [])
      .filter((f) => {
        const coords = f.geometry?.coordinates;
        return Array.isArray(coords) && Number.isFinite(coords[0]) && Number.isFinite(coords[1]);
      })
      .map((f) => {
        const [lng, lat] = f.geometry!.coordinates!;
        const p = f.properties ?? {};
        const road = p.street ?? p.name;
        const precisionLevel: AddressPrecisionLevel = p.housenumber
          ? "EXACT_ADDRESS"
          : road
            ? "APPROXIMATE_STREET"
            : "CITY_ONLY";
        const parts = [
          [road, p.housenumber].filter(Boolean).join(", "),
          p.district,
          [p.city, p.state].filter(Boolean).join(" - "),
          p.postcode,
        ].filter(Boolean);
        return {
          provider: "PHOTON" as const,
          formattedAddress: parts.join(", ") || trimmed,
          lat,
          lng,
          precisionLevel,
          components: {
            road,
            houseNumber: p.housenumber,
            suburb: p.district,
            city: p.city,
            state: p.state,
            postcode: p.postcode,
          },
        };
      });
  }

  const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=br&limit=5&q=${encodeURIComponent(trimmed)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "ViagemRastreada/1.6.1.1" },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error("Serviço Nominatim indisponível.");
  const data = (await res.json()) as Array<{
    lat?: string;
    lon?: string;
    display_name?: string;
    address?: {
      road?: string;
      house_number?: string;
      suburb?: string;
      neighbourhood?: string;
      city?: string;
      town?: string;
      municipality?: string;
      state?: string;
      postcode?: string;
    };
  }>;

  return data
    .filter((item) => Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon)))
    .map((item) => {
      const a = item.address ?? {};
      const city = a.city ?? a.town ?? a.municipality;
      const suburb = a.suburb ?? a.neighbourhood;
      const precisionLevel: AddressPrecisionLevel = a.house_number
        ? "EXACT_ADDRESS"
        : a.road
          ? "APPROXIMATE_STREET"
          : "CITY_ONLY";
      return {
        provider: "NOMINATIM" as const,
        formattedAddress: item.display_name ?? trimmed,
        lat: Number(item.lat),
        lng: Number(item.lon),
        precisionLevel,
        components: {
          road: a.road,
          houseNumber: a.house_number,
          suburb,
          city,
          state: a.state,
          postcode: a.postcode,
        },
      };
    });
}
