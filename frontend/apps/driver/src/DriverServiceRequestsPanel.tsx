import { useCallback, useEffect, useState } from 'react'

interface DriverServiceRequest {
    id: string
    origin: 'PERSONAL_NETWORK' | 'COMMERCIAL_NETWORK'
    status: string
    pickupAddress: string
    dropoffAddress: string
    notes?: string | null
    expiresAt: string
}

export function DriverServiceRequestsPanel({
    getToken,
    onAccepted
}: {
    getToken: () => string | null
    onAccepted?: () => void
}) {
    const [requests, setRequests] = useState<DriverServiceRequest[]>([])
    const [isOnline, setIsOnline] = useState<boolean>(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<string | null>(null)

    const authHeaders = useCallback(
        (hasBody = false) => {
            const token = getToken()
            return {
                ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
                ...(token ? { Authorization: `Bearer ${token}` } : {})
            }
        },
        [getToken]
    )

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const [reqRes, profileRes] = await Promise.all([
                fetch('/service-requests/driver/received', { headers: authHeaders() }),
                fetch('/driver-profile/me', { headers: authHeaders() })
            ])
            const data = await reqRes.json()
            if (!reqRes.ok) throw new Error(data.message ?? 'Erro ao carregar solicitações.')
            setRequests(data.serviceRequests ?? [])

            if (profileRes.ok) {
                const profileData = await profileRes.json()
                setIsOnline(Boolean(profileData.profile?.isOnline))
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar solicitações.')
        } finally {
            setLoading(false)
        }
    }, [authHeaders])

    useEffect(() => {
        void load()
    }, [load])

    async function handleToggleOnline() {
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const next = !isOnline
            const res = await fetch('/driver-profile/me/availability', {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ isOnline: next })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Falha ao atualizar disponibilidade.')
            setIsOnline(Boolean(data.availability?.isOnline))
            setFeedback(next ? 'Você está Online.' : 'Você está Offline.')
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao atualizar disponibilidade.')
        } finally {
            setLoading(false)
        }
    }

    async function handleRespond(id: string, action: 'accept' | 'reject') {
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch(`/service-requests/${encodeURIComponent(id)}/${action}`, {
                method: 'POST',
                headers: authHeaders()
            })
            const data = await res.json()
            if (!res.ok) {
                if (data.error === 'DRIVER_BUSY') {
                    throw new Error('Você já possui uma entrega ativa em andamento (DRIVER_BUSY).')
                }
                throw new Error(data.message ?? 'Não foi possível responder à solicitação.')
            }
            setFeedback(
                action === 'accept'
                    ? `Solicitação aceita! Entrega criada (${data.delivery?.trackingCode ?? data.delivery?.id ?? 'ok'}).`
                    : 'Solicitação recusada.'
            )
            await load()
            if (action === 'accept' && onAccepted) {
                onAccepted()
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao responder solicitação.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <div style={{ display: 'grid', gap: 12 }}>
            <div
                style={{
                    background: '#fff',
                    padding: 16,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                }}
            >
                <div>
                    <strong style={{ fontSize: 15 }}>Presença no App</strong>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                        Estado atual: {isOnline ? 'Online' : 'Offline'}
                    </div>
                </div>
                <button
                    type="button"
                    disabled={loading}
                    onClick={() => void handleToggleOnline()}
                    style={{
                        padding: '8px 14px',
                        borderRadius: 6,
                        background: isOnline ? '#15803d' : '#475569',
                        color: '#fff',
                        border: 'none',
                        fontWeight: 600
                    }}
                >
                    {isOnline ? 'Ficar Offline' : 'Ficar Online'}
                </button>
            </div>

            <div
                style={{
                    background: '#fff',
                    padding: 16,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0'
                }}
            >
                <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>
                    Solicitações de Serviço ({requests.length})
                </h2>
                {error && (
                    <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{error}</div>
                )}
                {feedback && (
                    <div style={{ color: '#15803d', fontSize: 13, marginBottom: 8 }}>
                        {feedback}
                    </div>
                )}

                {requests.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                        Nenhuma solicitação pendente no momento.
                    </p>
                ) : (
                    <ul
                        style={{
                            margin: 0,
                            padding: 0,
                            listStyle: 'none',
                            display: 'grid',
                            gap: 8
                        }}
                    >
                        {requests.map((sr) => (
                            <li
                                key={sr.id}
                                style={{
                                    padding: 10,
                                    borderRadius: 8,
                                    border: '1px solid #e2e8f0'
                                }}
                            >
                                <div style={{ fontSize: 12, fontWeight: 700, color: '#0284c7' }}>
                                    {sr.origin === 'PERSONAL_NETWORK'
                                        ? 'Rede Pessoal'
                                        : 'Rede Comercial'}
                                </div>
                                <div style={{ fontSize: 13, marginTop: 4 }}>
                                    <strong>Coleta:</strong> {sr.pickupAddress}
                                </div>
                                <div style={{ fontSize: 13 }}>
                                    <strong>Destino:</strong> {sr.dropoffAddress}
                                </div>
                                {sr.notes && (
                                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>
                                        Obs: {sr.notes}
                                    </div>
                                )}
                                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                    {new Date(sr.expiresAt).getTime() <= Date.now() ? (
                                        <span style={{ fontSize: 12, fontWeight: 600, color: '#94a3b8' }}>
                                            Expirada
                                        </span>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                disabled={loading}
                                                onClick={() => void handleRespond(sr.id, 'accept')}
                                                style={{
                                                    padding: '6px 12px',
                                                    borderRadius: 6,
                                                    background: '#15803d',
                                                    color: '#fff',
                                                    border: 'none',
                                                    fontSize: 12,
                                                    fontWeight: 600
                                                }}
                                            >
                                                Aceitar
                                            </button>
                                            <button
                                                type="button"
                                                disabled={loading}
                                                onClick={() => void handleRespond(sr.id, 'reject')}
                                                style={{
                                                    padding: '6px 12px',
                                                    borderRadius: 6,
                                                    background: '#fee2e2',
                                                    color: '#b91c1c',
                                                    border: 'none',
                                                    fontSize: 12,
                                                    fontWeight: 600
                                                }}
                                            >
                                                Recusar
                                            </button>
                                        </>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
