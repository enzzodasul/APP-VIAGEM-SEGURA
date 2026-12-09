import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface CustomerLiveMapProps {
  driverLat?: number | null;
  driverLng?: number | null;
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationLabel?: string;
  socketConnected: boolean;
  lastUpdatedAt?: string | null;
}

export function CustomerLiveMap({
  driverLat,
  driverLng,
  destinationLat,
  destinationLng,
  destinationLabel,
  socketConnected,
  lastUpdatedAt,
}: CustomerLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const driverMarkerRef = useRef<L.CircleMarker | null>(null);
  const destMarkerRef = useRef<L.CircleMarker | null>(null);
  const routeLineRef = useRef<L.Polyline | null>(null);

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
    mapRef.current = map;

    return () => {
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
          .bindPopup("Motorista em deslocamento")
          .addTo(map);
      } else {
        driverMarkerRef.current.setLatLng(pos);
      }
      map.panTo(pos, { animate: true });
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
          .bindPopup(destinationLabel ?? "Destino")
          .addTo(map);
      } else {
        destMarkerRef.current.setLatLng(destPos);
      }
    }

    if (driverLat != null && driverLng != null && destinationLat != null && destinationLng != null) {
      const pts: [number, number][] = [
        [driverLat, driverLng],
        [destinationLat, destinationLng],
      ];
      if (!routeLineRef.current) {
        routeLineRef.current = L.polyline(pts, {
          color: "#0284c7",
          weight: 3,
          dashArray: "6 6",
        }).addTo(map);
      } else {
        routeLineRef.current.setLatLngs(pts);
      }
    }
  }, [driverLat, driverLng, destinationLat, destinationLng, destinationLabel]);

  const isStale =
    lastUpdatedAt != null && Date.now() - new Date(lastUpdatedAt).getTime() > 30_000;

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
          Tempo real: <strong>{socketConnected ? "Conectado" : "Reconectando..."}</strong>
        </span>
        <span>
          {lastUpdatedAt
            ? `Última posição: ${new Date(lastUpdatedAt).toLocaleTimeString()}${isStale ? " (desatualizada)" : ""}`
            : "Aguardando posição do motorista"}
        </span>
      </div>
      <div ref={containerRef} style={{ width: "100%", height: 300 }} />
    </div>
  );
}
