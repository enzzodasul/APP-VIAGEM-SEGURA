import { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface InviteItem {
    id: string
    inviteCode: string
    expiresAt: string
    revokedAt?: string | null
    maxUses?: number | null
    usedCount: number
    status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'EXHAUSTED'
}

export function DriverInvitesPanel({ getToken }: { getToken: () => string | null }) {
    const [invites, setInvites] = useState<InviteItem[]>([])
    const [expiresInHours, setExpiresInHours] = useState(168)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [feedback, setFeedback] = useState<string | null>(null)
    const [latestShareUrl, setLatestShareUrl] = useState<string | null>(null)
    const [latestCode, setLatestCode] = useState<string | null>(null)
    const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)

    const authHeaders = useCallback(() => {
        const token = getToken()
        return {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
    }, [getToken])

    const loadInvites = useCallback(async () => {
        setLoading(true)
        setError(null)
        try {
            const res = await fetch('/driver-invites/me', { headers: authHeaders() })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao carregar convites.')
            setInvites(data.invites ?? [])
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar convites.')
        } finally {
            setLoading(false)
        }
    }, [authHeaders])

    useEffect(() => {
        void loadInvites()
    }, [loadInvites])

    async function handleCreate() {
        setLoading(true)
        setError(null)
        setFeedback(null)
        try {
            const res = await fetch('/driver-invites', {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify({ expiresInHours })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Falha ao gerar convite.')

            setLatestShareUrl(data.shareUrl)
            setLatestCode(data.invite?.inviteCode ?? null)
            const qr = await QRCode.toDataURL(data.shareUrl, { width: 220, margin: 2 })
            setQrDataUrl(qr)
            setFeedback('Convite gerado com sucesso.')
            await loadInvites()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Falha ao gerar convite.')
        } finally {
            setLoading(false)
        }
    }

    async function handleCopy(text: string) {
        try {
            await navigator.clipboard.writeText(text)
            setFeedback('Link copiado para a área de transferência.')
        } catch {
            setError('Não foi possível copiar o link.')
        }
    }

    async function handleShare(url: string) {
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Convite Viagem Rastreada', url })
                setFeedback('Link compartilhado.')
                return
            } catch {
                // Fallback para copiar
            }
        }
        await handleCopy(url)
    }

    async function handleRevoke(id: string) {
        if (
            !window.confirm(
                'Deseja realmente revogar este convite? Ele deixará de funcionar imediatamente.'
            )
        )
            return
        setLoading(true)
        setError(null)
        try {
            const res = await fetch(`/driver-invites/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: authHeaders()
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Falha ao revogar convite.')
            setFeedback('Convite revogado.')
            await loadInvites()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Falha ao revogar convite.')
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
                <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>Convites & QR Code</h2>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: '#64748b' }}>
                    Gere um link ou QR Code para clientes visualizarem seu perfil público e
                    solicitarem conexão.
                </p>

                <div
                    style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        marginBottom: 12
                    }}
                >
                    <select
                        value={expiresInHours}
                        onChange={(e) => setExpiresInHours(Number(e.target.value))}
                        aria-label="Validade do convite"
                        style={{ padding: 8, borderRadius: 6, border: '1px solid #cbd5e1' }}
                    >
                        <option value={24}>Válido por 24 horas</option>
                        <option value={168}>Válido por 7 dias</option>
                        <option value={720}>Válido por 30 dias</option>
                    </select>
                    <button
                        type="button"
                        disabled={loading}
                        onClick={() => void handleCreate()}
                        style={{
                            padding: '8px 14px',
                            borderRadius: 6,
                            background: '#0284c7',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600
                        }}
                    >
                        {loading ? 'Gerando...' : 'Gerar Novo Convite'}
                    </button>
                </div>

                {error && (
                    <div style={{ color: '#b91c1c', fontSize: 13, marginBottom: 8 }}>{error}</div>
                )}
                {feedback && (
                    <div style={{ color: '#15803d', fontSize: 13, marginBottom: 8 }}>
                        {feedback}
                    </div>
                )}

                {qrDataUrl && latestShareUrl && (
                    <div
                        style={{
                            padding: 12,
                            background: '#f8fafc',
                            borderRadius: 8,
                            border: '1px solid #e2e8f0',
                            textAlign: 'center'
                        }}
                    >
                        <img
                            src={qrDataUrl}
                            alt="QR Code do convite"
                            style={{ width: 200, height: 200 }}
                        />
                        {latestCode && (
                            <p style={{ margin: '8px 0 4px', fontSize: 14 }}>
                                Código manual: <strong>{latestCode}</strong>
                            </p>
                        )}
                        <div
                            style={{
                                display: 'flex',
                                gap: 8,
                                justifyContent: 'center',
                                marginTop: 8
                            }}
                        >
                            <button
                                type="button"
                                onClick={() => void handleCopy(latestShareUrl)}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    background: '#fff'
                                }}
                            >
                                Copiar Link
                            </button>
                            <button
                                type="button"
                                onClick={() => void handleShare(latestShareUrl)}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: 6,
                                    background: '#087F70',
                                    color: '#fff',
                                    border: 'none'
                                }}
                            >
                                Compartilhar
                            </button>
                        </div>
                    </div>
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
                <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Meus Convites</h3>
                {invites.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                        Nenhum convite gerado ainda.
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
                                    border: '1px solid #e2e8f0',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    gap: 8
                                }}
                            >
                                <div>
                                    <strong style={{ fontSize: 13 }}>{inv.inviteCode}</strong>{' '}
                                    <span
                                        style={{
                                            fontSize: 11,
                                            fontWeight: 700,
                                            color: inv.status === 'ACTIVE' ? '#15803d' : '#b91c1c'
                                        }}
                                    >
                                        [{inv.status}]
                                    </span>
                                    <div style={{ fontSize: 11, color: '#64748b' }}>
                                        Expira em: {new Date(inv.expiresAt).toLocaleString('pt-BR')}{' '}
                                        • Usos: {inv.usedCount}
                                    </div>
                                </div>
                                {inv.status === 'ACTIVE' && (
                                    <button
                                        type="button"
                                        disabled={loading}
                                        onClick={() => void handleRevoke(inv.id)}
                                        style={{
                                            padding: '4px 10px',
                                            borderRadius: 6,
                                            background: '#fee2e2',
                                            color: '#b91c1c',
                                            border: 'none',
                                            fontSize: 12,
                                            fontWeight: 600
                                        }}
                                    >
                                        Revogar
                                    </button>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}
