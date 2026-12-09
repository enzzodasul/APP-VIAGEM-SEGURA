import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface LiveDeliveryMapProps {
  driverLat?: number | null;
  driverLng?: number | null;
  pickupLat?: number | null;
  pickupLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationLabel?: string;
  routePoints?: [number, number][] | null;
  gpsStatus: "idle" | "watching" | "denied" | "unavailable" | "error";
  socketConnected: boolean;
  lastUpdatedAt?: string | null;
}

export function LiveDeliveryMap({
  driverLat,
  driverLng,
  pickupLat,
  pickupLng,
  destinationLat,
  destinationLng,
  destinationLabel,
  routePoints,
  gpsStatus,
  socketConnected,
  lastUpdatedAt,
}: LiveDeliveryMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.CircleMarker | null>(null);
  const pickupMarkerRef = useRef<L.CircleMarker | null>(null);
  const destMarkerRef = useRef<L.CircleMarker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);
  const [followDriver, setFollowDriver] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const initialCenter: [number, number] =
      driverLat != null && driverLng != null
        ? [driverLat, driverLng]
        : destinationLat != null && destinationLng != null
          ? [destinationLat, destinationLng]
          : [-23.5505, -46.6333];

    const map = L.map(containerRef.current, { zoomControl: true }).setView(initialCenter, 14);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    map.on("dragstart", () => setFollowDriver(false));
    mapRef.current = map;
    const timer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(timer);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (driverLat != null && driverLng != null) {
      const pos: [number, number] = [driverLat, driverLng];
      if (!driverMarkerRef.current) {
        driverMarkerRef.current = L.circleMarker(pos, {
          radius: 9,
          color: "#0f766e",
          fillColor: "#14b8a6",
          fillOpacity: 0.95,
          weight: 3,
        })
          .bindPopup("Sua posição atual (GPS)")
          .addTo(map);
      } else {
        driverMarkerRef.current.setLatLng(pos);
      }
      if (followDriver) {
        map.panTo(pos, { animate: true });
      }
    }

    if (destinationLat != null && destinationLng != null) {
      const destPos: [number, number] = [destinationLat, destinationLng];
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.circleMarker(destPos, {
          radius: 8,
          color: "#b91c1c",
          fillColor: "#ef4444",
          fillOpacity: 0.9,
          weight: 2,
        })
          .bindPopup(destinationLabel ?? "Destino da entrega")
          .addTo(map);
      } else {
        destMarkerRef.current.setLatLng(destPos);
      }
    }

    if (pickupLat != null && pickupLng != null) {
      const pPos: [number, number] = [pickupLat, pickupLng];
      if (!pickupMarkerRef.current) {
        pickupMarkerRef.current = L.circleMarker(pPos, {
          radius: 8,
          color: "#0369a1",
          fillColor: "#0ea5e9",
          fillOpacity: 0.9,
          weight: 2,
        })
          .bindPopup("Coleta (Origem)")
          .addTo(map);
      } else {
        pickupMarkerRef.current.setLatLng(pPos);
      }
    }

    if (routePoints && routePoints.length > 1) {
      if (!routeLineRef.current) {
        routeLineRef.current = L.polyline(routePoints, {
          color: "#0284c7",
          weight: 4,
        }).addTo(map);
      } else {
        routeLineRef.current.setLatLngs(routePoints);
      }
    }
  }, [driverLat, driverLng, pickupLat, pickupLng, destinationLat, destinationLng, destinationLabel, routePoints, followDriver]);

  const handleCenterOnMe = () => {
    setFollowDriver(true);
    if (mapRef.current && driverLat != null && driverLng != null) {
      mapRef.current.setView([driverLat, driverLng], 15, { animate: true });
    }
  };

  return (
    <div style={{ position: "relative", width: "100%", borderRadius: 12, overflow: "hidden", border: "1px solid #cbd5e1" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "8px 12px",
          background: "#0f172a",
          color: "#f8fafc",
          fontSize: 12,
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span>
          GPS:{" "}
          <strong>
            {gpsStatus === "watching"
              ? "Ativo"
              : gpsStatus === "denied"
                ? "Permissão negada"
                : gpsStatus === "unavailable"
                  ? "Indisponível"
                  : gpsStatus === "error"
                    ? "Erro de sinal"
                    : "Inativo"}
          </strong>
        </span>
        <span>
          Servidor: <strong>{socketConnected ? "Conectado" : "Reconectando..."}</strong>
        </span>
        {lastUpdatedAt && <span>Última: {new Date(lastUpdatedAt).toLocaleTimeString()}</span>}
        <button
          type="button"
          onClick={handleCenterOnMe}
          style={{
            background: "#0ea5e9",
            color: "#fff",
            border: "none",
            borderRadius: 6,
            padding: "4px 10px",
            cursor: "pointer",
            fontWeight: 600,
          }}
        >
          Centralizar em mim
        </button>
      </div>
      <div ref={containerRef} style={{ width: "100%", height: 320 }} />
    </div>
  );
}
