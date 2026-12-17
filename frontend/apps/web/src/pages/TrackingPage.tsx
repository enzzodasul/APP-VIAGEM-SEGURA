import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { io, type Socket } from 'socket.io-client'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { DeliveryRecord, DeliveryTrackingResponse } from '@viagem-segura/api-client'
import { Badge, Card, EmptyState, ErrorState, Loading } from '../components/ui'
import { apiClient, getApiToken } from '../services/api'

function toFiniteCoord(val: unknown): number | null {
    if (val === null || val === undefined || val === '') return null
    const num = typeof val === 'number' ? val : Number(val)
    return Number.isFinite(num) ? num : null
}

export function TrackingPage() {
    const { id } = useParams<{ id: string }>()
    const [delivery, setDelivery] = useState<DeliveryRecord | null>(null)
    const [tracking, setTracking] = useState<DeliveryTrackingResponse | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [pollWarning, setPollWarning] = useState<string | null>(null)
    const [socketConnected, setSocketConnected] = useState(false)

    const mapContainerRef = useRef<HTMLDivElement | null>(null)
    const mapRef = useRef<L.Map | null>(null)
    const driverMarkerRef = useRef<L.CircleMarker | null>(null)
    const pickupMarkerRef = useRef<L.CircleMarker | null>(null)
    const dropoffMarkerRef = useRef<L.CircleMarker | null>(null)

    const loadInitial = useCallback(
        async (isMounted: () => boolean) => {
            if (!id) return
            setLoading(true)
            setError(null)
            try {
                const [del, trk] = await Promise.all([
                    apiClient.getDelivery(id),
                    apiClient.getDeliveryTracking(id)
                ])
                if (!isMounted()) return
                setDelivery(del)
                setTracking(trk)
            } catch (err) {
                if (!isMounted()) return
                setError(
                    err instanceof Error ? err.message : 'Erro ao carregar dados de rastreamento.'
                )
            } finally {
                if (isMounted()) setLoading(false)
            }
        },
        [id]
    )

    useEffect(() => {
        let mounted = true
        const isMounted = () => mounted
        void loadInitial(isMounted)

        const token = getApiToken()
        const socketUrl = import.meta.env.VITE_API_URL ?? ''
        let socket: Socket | null = null
        let connected = false

        if (id && token) {
            socket = io(socketUrl, {
                auth: { token },
                transports: ['websocket', 'polling']
            })

            socket.on('connect', () => {
                if (!mounted) return
                connected = true
                setSocketConnected(true)
                setPollWarning(null)
                socket?.emit(
                    'tracking:subscribe',
                    { deliveryId: id },
                    (ack: { ok: boolean; error?: string }) => {
                        if (!mounted) return
                        if (!ack?.ok && ack?.error) {
                            setPollWarning(`Inscrição em tempo real: ${ack.error}`)
                        }
                    }
                )
            })

            socket.on('disconnect', () => {
                if (!mounted) return
                connected = false
                setSocketConnected(false)
            })

            socket.on(
                'tracking:update',
                (payload: {
                    deliveryId: string
                    latitude: number
                    longitude: number
                    accuracyM?: number | null
                    heading?: number | null
                    speedMps?: number | null
                    capturedAt: string
                    receivedAt: string
                }) => {
                    if (!mounted || payload.deliveryId !== id) return
                    setTracking((prev) => ({
                        trackingStatus: 'ACTIVE',
                        deliveryStatus:
                            prev?.deliveryStatus ??
                            delivery?.status ??
                            ('IN_TRANSIT' as DeliveryTrackingResponse['deliveryStatus']),
                        sessionId: prev?.sessionId,
                        lastLocation: {
                            latitude: payload.latitude,
                            longitude: payload.longitude,
                            accuracyM: payload.accuracyM ?? null,
                            heading: payload.heading ?? null,
                            speedMps: payload.speedMps ?? null,
                            capturedAt: payload.capturedAt,
                            receivedAt: payload.receivedAt
                        },
                        lastUpdatedAt: payload.receivedAt,
                        isStale: false
                    }))
                }
            )

            socket.on('tracking:closed', (payload: { deliveryId: string; reason: string }) => {
                if (!mounted || payload.deliveryId !== id) return
                setTracking((prev) =>
                    prev
                        ? {
                              ...prev,
                              trackingStatus: 'CLOSED',
                              closeReason: payload.reason
                          }
                        : prev
                )
            })
        }

        // Fallback polling apenas quando Socket.IO não estiver conectado
        const interval = setInterval(async () => {
            if (!id || !mounted || connected) return
            try {
                const trk = await apiClient.getDeliveryTracking(id)
                if (!mounted) return
                setTracking(trk)
                setPollWarning(null)
            } catch (err) {
                if (!mounted) return
                setPollWarning(
                    err instanceof Error
                        ? err.message
                        : 'Falha temporária ao atualizar localização.'
                )
            }
        }, 5000)

        return () => {
            mounted = false
            clearInterval(interval)
            if (socket) {
                socket.removeAllListeners()
                socket.disconnect()
            }
        }
    }, [id, loadInitial])

    useEffect(() => {
        const container = mapContainerRef.current
        if (!container) return

        const driverLat = toFiniteCoord(tracking?.lastLocation?.latitude)
        const driverLng = toFiniteCoord(tracking?.lastLocation?.longitude)
        const pickupLat = toFiniteCoord(delivery?.pickupLatitude)
        const pickupLng = toFiniteCoord(delivery?.pickupLongitude)
        const dropoffLat = toFiniteCoord(delivery?.dropoffLatitude)
        const dropoffLng = toFiniteCoord(delivery?.dropoffLongitude)

        const points: L.LatLngTuple[] = []
        if (driverLat !== null && driverLng !== null) points.push([driverLat, driverLng])
        if (pickupLat !== null && pickupLng !== null) points.push([pickupLat, pickupLng])
        if (dropoffLat !== null && dropoffLng !== null) points.push([dropoffLat, dropoffLng])

        if (points.length === 0) return

        if (!mapRef.current) {
            mapRef.current = L.map(container).setView(points[0], 13)
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                attribution: '&copy; OpenStreetMap contributors'
            }).addTo(mapRef.current)
        }

        const map = mapRef.current

        if (driverLat !== null && driverLng !== null) {
            if (!driverMarkerRef.current) {
                driverMarkerRef.current = L.circleMarker([driverLat, driverLng], {
                    radius: 9,
                    color: '#073B35',
                    fillColor: '#12A88A',
                    fillOpacity: 0.95,
                    weight: 2
                })
                    .bindPopup('Entregador (posição atual)')
                    .addTo(map)
            } else {
                driverMarkerRef.current.setLatLng([driverLat, driverLng])
            }
        } else if (driverMarkerRef.current) {
            map.removeLayer(driverMarkerRef.current)
            driverMarkerRef.current = null
        }

        if (pickupLat !== null && pickupLng !== null) {
            if (!pickupMarkerRef.current) {
                pickupMarkerRef.current = L.circleMarker([pickupLat, pickupLng], {
                    radius: 7,
                    color: '#087F70',
                    fillColor: '#ffffff',
                    fillOpacity: 1,
                    weight: 3
                })
                    .bindPopup('Origem (Coleta)')
                    .addTo(map)
            } else {
                pickupMarkerRef.current.setLatLng([pickupLat, pickupLng])
            }
        }

        if (dropoffLat !== null && dropoffLng !== null) {
            if (!dropoffMarkerRef.current) {
                dropoffMarkerRef.current = L.circleMarker([dropoffLat, dropoffLng], {
                    radius: 7,
                    color: '#E9A23B',
                    fillColor: '#ffffff',
                    fillOpacity: 1,
                    weight: 3
                })
                    .bindPopup('Destino (Entrega)')
                    .addTo(map)
            } else {
                dropoffMarkerRef.current.setLatLng([dropoffLat, dropoffLng])
            }
        }

        if (points.length === 1) {
            map.setView(points[0], 14)
        } else {
            map.fitBounds(L.latLngBounds(points), { padding: [40, 40] })
        }
    }, [delivery, tracking])

    useEffect(() => {
        return () => {
            if (mapRef.current) {
                mapRef.current.remove()
                mapRef.current = null
            }
        }
    }, [])

    if (loading) return <Loading label="Carregando rastreamento em tempo real..." />
    if (error)
        return (
            <ErrorState
                message={error}
                onRetry={() => void loadInitial(() => true)}
            />
        )
    if (!delivery) return <EmptyState title="Entrega não encontrada" />

    const driverLat = toFiniteCoord(tracking?.lastLocation?.latitude)
    const driverLng = toFiniteCoord(tracking?.lastLocation?.longitude)
    const pickupLat = toFiniteCoord(delivery.pickupLatitude)
    const pickupLng = toFiniteCoord(delivery.pickupLongitude)
    const dropoffLat = toFiniteCoord(delivery.dropoffLatitude)
    const dropoffLng = toFiniteCoord(delivery.dropoffLongitude)

    const hasAnyMapPoint =
        (driverLat !== null && driverLng !== null) ||
        (pickupLat !== null && pickupLng !== null) ||
        (dropoffLat !== null && dropoffLng !== null)

    return (
        <div style={{ display: 'grid', gap: 16 }}>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12
                }}
            >
                <div>
                    <Link
                        to={`/deliveries/${delivery.id}`}
                        style={{ fontSize: 13 }}
                    >
                        ← Voltar para detalhes da entrega
                    </Link>
                    <h1 style={{ margin: '4px 0 0', fontSize: 22 }}>
                        Rastreamento — {delivery.trackingCode}
                    </h1>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Badge tone={socketConnected ? 'success' : 'warning'}>
                        {socketConnected ? 'Tempo Real (Socket)' : 'Polling'}
                    </Badge>
                    <Badge tone="info">{delivery.status}</Badge>
                    <Badge tone={tracking?.trackingStatus === 'ACTIVE' ? 'success' : 'neutral'}>
                        GPS: {tracking?.trackingStatus ?? 'NONE'}
                    </Badge>
                </div>
            </div>

            {pollWarning && (
                <div
                    role="status"
                    style={{
                        padding: '8px 12px',
                        borderRadius: 6,
                        background: '#fef3c7',
                        color: '#b45309',
                        fontSize: 13
                    }}
                >
                    {pollWarning} (exibindo última posição conhecida)
                </div>
            )}

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(280px, 360px) 1fr',
                    gap: 16,
                    alignItems: 'start'
                }}
            >
                <div style={{ display: 'grid', gap: 16 }}>
                    <Card title="Informações da Entrega">
                        <p style={{ margin: '0 0 8px' }}>
                            <strong>Código:</strong> {delivery.trackingCode}
                        </p>
                        <p style={{ margin: '0 0 8px' }}>
                            <strong>Coleta:</strong> {delivery.pickupAddress}
                        </p>
                        <p style={{ margin: '0 0 8px' }}>
                            <strong>Destino:</strong> {delivery.dropoffAddress}
                        </p>
                        <p style={{ margin: 0 }}>
                            <strong>Veículo:</strong> {delivery.vehicleType}
                        </p>
                    </Card>

                    <Card title="Telemetria GPS">
                        <p style={{ margin: '0 0 8px' }}>
                            <strong>Sessão:</strong> {tracking?.trackingStatus ?? 'NONE'}
                        </p>
                        {driverLat !== null && driverLng !== null ? (
                            <>
                                <p style={{ margin: '0 0 8px' }}>
                                    <strong>Posição atual:</strong> {driverLat.toFixed(5)},{' '}
                                    {driverLng.toFixed(5)}
                                </p>
                                <p style={{ margin: '0 0 8px' }}>
                                    <strong>Atualização:</strong>{' '}
                                    {tracking?.lastUpdatedAt
                                        ? new Date(tracking.lastUpdatedAt).toLocaleString('pt-BR')
                                        : '—'}
                                </p>
                                <p style={{ margin: 0 }}>
                                    <strong>Sinal desatualizado:</strong>{' '}
                                    <Badge tone={tracking?.isStale ? 'warning' : 'success'}>
                                        {tracking?.isStale ? 'Sim' : 'Não'}
                                    </Badge>
                                </p>
                            </>
                        ) : (
                            <p style={{ margin: 0, color: 'var(--vs-color-muted)', fontSize: 14 }}>
                                Nenhuma coordenada GPS recebida para esta entrega até o momento.
                            </p>
                        )}
                    </Card>
                </div>

                <Card title="Mapa em Tempo Real">
                    {hasAnyMapPoint ? (
                        <div
                            ref={mapContainerRef}
                            style={{
                                height: 'calc(100vh - 240px)',
                                minHeight: 460,
                                width: '100%',
                                borderRadius: 8
                            }}
                        />
                    ) : (
                        <EmptyState
                            title="Sem localização disponível"
                            description="Não há coordenadas de origem, destino ou GPS do entregador para exibir no mapa."
                        />
                    )}
                </Card>
            </div>
        </div>
    )
}
