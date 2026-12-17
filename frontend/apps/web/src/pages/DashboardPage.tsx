import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { DeliveryRecord } from '@viagem-segura/api-client'
import { DeliveryStatus } from '@viagem-segura/types'
import { Badge, Card, EmptyState, ErrorState, Loading } from '../components/ui'
import { apiClient } from '../services/api'

export function DashboardPage() {
    const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([])
    const [healthStatus, setHealthStatus] = useState<string>('...')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const [health, list] = await Promise.all([
                apiClient.getHealth(),
                apiClient.listDeliveries({ limit: 100 })
            ])
            setHealthStatus(health.status)
            setDeliveries(list.deliveries)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar dados do dashboard.')
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        void load()
    }, [load])

    if (loading) return <Loading label="Carregando métricas reais da organização..." />
    if (error)
        return (
            <ErrorState
                message={error}
                onRetry={load}
            />
        )

    const countBy = (status: DeliveryStatus) => deliveries.filter((d) => d.status === status).length

    return (
        <div style={{ display: 'grid', gap: 20 }}>
            <div
                style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12
                }}
            >
                <h1 style={{ margin: 0, fontSize: 22 }}>Dashboard Operacional</h1>
                <Badge tone={healthStatus === 'ok' ? 'success' : 'warning'}>
                    API: {healthStatus}
                </Badge>
            </div>

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: 14
                }}
            >
                <Card title="Total Carregado">
                    <strong style={{ fontSize: 28 }}>{deliveries.length}</strong>
                </Card>
                <Card title="Em Trânsito">
                    <strong style={{ fontSize: 28 }}>{countBy(DeliveryStatus.IN_TRANSIT)}</strong>
                </Card>
                <Card title="Prontas / Despachadas">
                    <strong style={{ fontSize: 28 }}>
                        {countBy(DeliveryStatus.READY) + countBy(DeliveryStatus.DISPATCHED)}
                    </strong>
                </Card>
                <Card title="Entregues">
                    <strong style={{ fontSize: 28 }}>{countBy(DeliveryStatus.DELIVERED)}</strong>
                </Card>
                <Card title="Com Problemas">
                    <strong style={{ fontSize: 28 }}>
                        {countBy(DeliveryStatus.CANCELLED) +
                            countBy(DeliveryStatus.DELIVERY_FAILED)}
                    </strong>
                </Card>
            </div>

            <Card
                title="Entregas Recentes"
                actions={
                    <Link
                        to="/deliveries"
                        className="vs-btn vs-btn-primary"
                        style={{ textDecoration: 'none' }}
                    >
                        Gerenciar Entregas
                    </Link>
                }
            >
                {deliveries.length === 0 ? (
                    <EmptyState
                        title="Nenhuma entrega encontrada"
                        description="Crie uma entrega na seção Entregas para iniciar a operação."
                    />
                ) : (
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {deliveries.slice(0, 8).map((d) => (
                            <li
                                key={d.id}
                                style={{ marginBottom: 8 }}
                            >
                                <Link to={`/deliveries/${d.id}`}>{d.trackingCode}</Link> —{' '}
                                {d.pickupAddress} → {d.dropoffAddress}{' '}
                                <Badge tone="info">{d.status}</Badge>{' '}
                                <Link
                                    to={`/tracking/${d.id}`}
                                    style={{ fontSize: 12, marginLeft: 6 }}
                                >
                                    [Mapa]
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </div>
    )
}
