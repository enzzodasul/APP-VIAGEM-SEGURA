import { useCallback, useEffect, useState } from 'react'

interface CommercialInviteItem {
    id: string
    organizationId: string
    status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'REVOKED' | 'EXPIRED'
    expiresAt: string
    createdAt: string
}

interface CommercialNetworkItem {
    id: string
    organizationId: string
    status: string
    joinedAt: string
}

export function DriverCommercialNetworksPanel({ getToken }: { getToken: () => string | null }) {
    const [invites, setInvites] = useState<CommercialInviteItem[]>([])
    const [networks, setNetworks] = useState<CommercialNetworkItem[]>([])
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<string | null>(null)

    const authHeaders = useCallback(() => {
        const token = getToken()
        return {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
    }, [getToken])

    const load = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const [invRes, netRes] = await Promise.all([
                fetch('/commercial-network/driver/invites', { headers: authHeaders() }),
                fetch('/commercial-network/driver/networks', { headers: authHeaders() })
            ])
            const invData = await invRes.json()
            const netData = await netRes.json()
            if (!invRes.ok)
                throw new Error(invData.message ?? 'Erro ao carregar convites comerciais.')
            if (!netRes.ok) throw new Error(netData.message ?? 'Erro ao carregar redes comerciais.')
            setInvites(invData.invites ?? [])
            setNetworks(netData.networks ?? [])
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Falha ao carregar redes comerciais.')
        } finally {
            setLoading(false)
        }
    }, [authHeaders])

    useEffect(() => {
        void load()
    }, [load])

    async function handleRespond(id: string, action: 'accept' | 'reject') {
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch(
                `/commercial-network/driver/invites/${encodeURIComponent(id)}/${action}`,
                {
                    method: 'POST',
                    headers: authHeaders()
                }
            )
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Não foi possível responder ao convite.')
            setFeedback(
                action === 'accept'
                    ? 'Convite aceito! Você agora participa desta rede comercial.'
                    : 'Convite recusado.'
            )
            await load()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao responder convite.')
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
                    border: '1px solid #e2e8f0'
                }}
            >
                <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Convites de Empresas</h2>
                {error && (
                    <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{error}</div>
                )}
                {feedback && (
                    <div style={{ color: '#15803d', fontSize: 13, marginBottom: 8 }}>
                        {feedback}
                    </div>
                )}

                {invites.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                        Nenhum convite comercial recebido.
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
                        {invites.map((inv) => (
                            <li
                                key={inv.id}
                                style={{
                                    padding: 10,
                                    borderRadius: 8,
                                    border: '1px solid #e2e8f0'
                                }}
                            >
                                <div style={{ fontSize: 13 }}>
                                    <strong>Organização:</strong> {inv.organizationId}{' '}
                                    <span
                                        style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            color: inv.status === 'PENDING' ? '#0284c7' : '#64748b'
                                        }}
                                    >
                                        [{inv.status}]
                                    </span>
                                </div>
                                <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                                    Expira em: {new Date(inv.expiresAt).toLocaleString('pt-BR')}
                                </div>
                                {inv.status === 'PENDING' && (
                                    <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                                        <button
                                            type="button"
                                            disabled={loading}
                                            onClick={() => void handleRespond(inv.id, 'accept')}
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
                                            onClick={() => void handleRespond(inv.id, 'reject')}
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
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div
                style={{
                    background: '#fff',
                    padding: 16,
                    borderRadius: 10,
                    border: '1px solid #e2e8f0'
                }}
            >
                <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>
                    Minhas Redes Comerciais ({networks.length})
                </h3>
                {networks.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                        Você ainda não participa de nenhuma rede comercial.
                    </p>
                ) : (
                    <ul
                        style={{
                            margin: 0,
                            padding: 0,
                            listStyle: 'none',
                            display: 'grid',
                            gap: 6
                        }}
                    >
                        {networks.map((n) => (
                            <li
                                key={n.id}
                                style={{
                                    padding: 8,
                                    borderRadius: 6,
                                    border: '1px solid #e2e8f0',
                                    fontSize: 13
                                }}
                            >
                                <strong>Org:</strong> {n.organizationId} •{' '}
                                <span style={{ color: '#15803d', fontWeight: 600 }}>
                                    {n.status}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
