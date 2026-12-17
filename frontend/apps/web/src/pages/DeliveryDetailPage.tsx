import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import type {
    DeliveryAssignmentRecord,
    DeliveryEventRecord,
    DeliveryRecord,
    DeliveryTrackingResponse
} from '@viagem-segura/api-client'
import { DeliveryStatus, MembershipRole } from '@viagem-segura/types'
import {
    Badge,
    Button,
    Card,
    EmptyState,
    ErrorState,
    Input,
    Loading,
    Select
} from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { apiClient } from '../services/api'

export function DeliveryDetailPage() {
    const { id } = useParams<{ id: string }>()
    const { hasRole } = useAuth()
    const canAssign = hasRole([
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER
    ])
    const canTransition = hasRole([
        MembershipRole.OWNER,
        MembershipRole.ADMIN,
        MembershipRole.DISPATCHER
    ])

    const [delivery, setDelivery] = useState<DeliveryRecord | null>(null)
    const [events, setEvents] = useState<DeliveryEventRecord[]>([])
    const [assignment, setAssignment] = useState<DeliveryAssignmentRecord | null>(null)
    const [tracking, setTracking] = useState<DeliveryTrackingResponse | null>(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)

    const [targetStatus, setTargetStatus] = useState<DeliveryStatus>(DeliveryStatus.READY)
    const [reason, setReason] = useState('')
    const [driverUserId, setDriverUserId] = useState('')
    const [actionError, setActionError] = useState<string | null>(null)
    const [submitting, setSubmitting] = useState(false)

    const load = useCallback(async () => {
        if (!id) return
        setLoading(true)
        setError(null)
        try {
            const [del, evts, asg, trk] = await Promise.all([
                apiClient.getDelivery(id),
                apiClient.getDeliveryEvents(id),
                apiClient.getDeliveryAssignment(id),
                apiClient.getDeliveryTracking(id)
            ])
            setDelivery(del)
            setEvents(evts.events)
            setAssignment(asg.assignment)
            setTracking(trk)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar detalhes da entrega.')
        } finally {
            setLoading(false)
        }
    }, [id])

    useEffect(() => {
        void load()
    }, [load])

    async function handleTransition(e: FormEvent) {
        e.preventDefault()
        if (!id) return
        setSubmitting(true)
        setActionError(null)
        try {
            await apiClient.transitionDelivery(id, {
                targetStatus,
                reason: reason.trim() || undefined
            })
            setReason('')
            await load()
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Falha na transição de status.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleAssign(e: FormEvent) {
        e.preventDefault()
        if (!id || !driverUserId.trim()) return
        setSubmitting(true)
        setActionError(null)
        try {
            await apiClient.assignDriver(id, driverUserId.trim())
            setDriverUserId('')
            await load()
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Falha ao atribuir motorista.')
        } finally {
            setSubmitting(false)
        }
    }

    async function handleUnassign() {
        if (!id) return
        setSubmitting(true)
        setActionError(null)
        try {
            await apiClient.unassignDriver(id)
            await load()
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Falha ao remover motorista.')
        } finally {
            setSubmitting(false)
        }
    }

    if (loading) return <Loading />
    if (error)
        return (
            <ErrorState
                message={error}
                onRetry={load}
            />
        )
    if (!delivery) return <EmptyState title="Entrega não encontrada" />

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
                        to="/deliveries"
                        style={{ fontSize: 13 }}
                    >
                        ← Voltar para entregas
                    </Link>
                    <h1 style={{ margin: '4px 0 0', fontSize: 22 }}>
                        Entrega {delivery.trackingCode}
                    </h1>
                </div>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <Link
                        to={`/tracking/${delivery.id}`}
                        className="vs-btn vs-btn-primary"
                        style={{ textDecoration: 'none' }}
                    >
                        Abrir Mapa de Rastreamento
                    </Link>
                    <Badge tone="info">{delivery.status}</Badge>
                </div>
            </div>

            {actionError && <ErrorState message={actionError} />}

            <div
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                    gap: 16
                }}
            >
                <Card title="Dados da Entrega">
                    <p>
                        <strong>Coleta:</strong> {delivery.pickupAddress}
                    </p>
                    <p>
                        <strong>Destino:</strong> {delivery.dropoffAddress}
                    </p>
                    <p>
                        <strong>Veículo:</strong> {delivery.vehicleType}
                    </p>
                    <p style={{ fontSize: 12, color: 'var(--vs-color-muted)' }}>
                        Nota: <code>securityPin</code> nunca é exposto pela API nas consultas do
                        painel.
                    </p>
                </Card>

                <Card title="Rastreamento GPS">
                    <p>
                        <strong>Status da sessão:</strong>{' '}
                        <Badge>{tracking?.trackingStatus ?? 'NONE'}</Badge>
                    </p>
                    {tracking?.lastLocation ? (
                        <>
                            <p>
                                <strong>Última posição:</strong> {tracking.lastLocation.latitude},{' '}
                                {tracking.lastLocation.longitude}
                            </p>
                            <p>
                                <strong>Desatualizada:</strong> {tracking.isStale ? 'Sim' : 'Não'}
                            </p>
                        </>
                    ) : (
                        <p style={{ color: 'var(--vs-color-muted)', fontSize: 14 }}>
                            Sem posição ativa disponível.
                        </p>
                    )}
                </Card>

                <Card title="Atribuição de Motorista">
                    {assignment ? (
                        <div style={{ display: 'grid', gap: 8 }}>
                            <p style={{ margin: 0 }}>
                                <strong>DriverProfile ID:</strong> {assignment.driverId}
                            </p>
                            <p style={{ margin: 0 }}>
                                <strong>Status:</strong>{' '}
                                <Badge tone="success">{assignment.status}</Badge>
                            </p>
                            {canAssign && (
                                <Button
                                    variant="danger"
                                    type="button"
                                    disabled={submitting}
                                    onClick={handleUnassign}
                                >
                                    Remover Motorista
                                </Button>
                            )}
                        </div>
                    ) : (
                        <p style={{ color: 'var(--vs-color-muted)', fontSize: 14 }}>
                            Nenhum motorista atribuído.
                        </p>
                    )}

                    {canAssign && (
                        <form
                            onSubmit={handleAssign}
                            style={{ marginTop: 14 }}
                        >
                            <Input
                                label="User ID do Motorista"
                                value={driverUserId}
                                onChange={(e) => setDriverUserId(e.target.value)}
                                required
                            />
                            <Button
                                type="submit"
                                disabled={submitting}
                            >
                                Atribuir Motorista
                            </Button>
                        </form>
                    )}
                </Card>
            </div>

            {canTransition && (
                <Card title="Alterar Estado Operacional">
                    <form
                        onSubmit={handleTransition}
                        style={{
                            display: 'flex',
                            gap: 12,
                            flexWrap: 'wrap',
                            alignItems: 'flex-end'
                        }}
                    >
                        <Select
                            label="Novo Status"
                            value={targetStatus}
                            onChange={(e) => setTargetStatus(e.target.value as DeliveryStatus)}
                            options={Object.values(DeliveryStatus).map((s) => ({
                                value: s,
                                label: s
                            }))}
                        />
                        <Input
                            label="Motivo (opcional)"
                            value={reason}
                            onChange={(e) => setReason(e.target.value)}
                        />
                        <Button
                            type="submit"
                            disabled={submitting}
                            style={{ marginBottom: 14 }}
                        >
                            Executar Transição
                        </Button>
                    </form>
                </Card>
            )}

            <Card title="Histórico de Eventos">
                {events.length === 0 ? (
                    <EmptyState title="Nenhum evento registrado" />
                ) : (
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                        {events.map((ev) => (
                            <li
                                key={ev.id}
                                style={{ marginBottom: 6 }}
                            >
                                <code>
                                    {ev.fromStatus ?? '—'} → {ev.toStatus}
                                </code>{' '}
                                ({ev.actorRole}){ev.reason ? ` — ${ev.reason}` : ''}
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </div>
    )
}
