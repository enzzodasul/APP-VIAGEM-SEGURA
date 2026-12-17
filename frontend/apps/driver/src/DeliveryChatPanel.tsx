import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { io, type Socket } from 'socket.io-client'

export interface ChatMessageItem {
    id: string
    deliveryId: string
    senderUserId: string
    senderRole: string
    content: string
    createdAt: string
}

export function DeliveryChatPanel({
    deliveryId,
    getToken,
    selfRole
}: {
    deliveryId: string | undefined
    getToken: () => string | null
    selfRole: 'DRIVER' | 'CUSTOMER'
}) {
    const [messages, setMessages] = useState<ChatMessageItem[]>([])
    const [isTerminal, setIsTerminal] = useState(false)
    const [content, setContent] = useState('')
    const [loading, setLoading] = useState(false)
    const [sending, setSending] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const loadHistory = useCallback(async () => {
        const token = getToken()
        if (!deliveryId || !token) return
        setLoading(true)
        setError(null)
        try {
            const res = await fetch(`/deliveries/${encodeURIComponent(deliveryId)}/messages`, {
                headers: { Authorization: `Bearer ${token}` }
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Erro ao carregar mensagens.')
            setMessages(Array.isArray(data.messages) ? data.messages : [])
            setIsTerminal(Boolean(data.isTerminal))
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar mensagens.')
        } finally {
            setLoading(false)
        }
    }, [deliveryId, getToken])

    useEffect(() => {
        void loadHistory()
    }, [loadHistory])

    useEffect(() => {
        const token = getToken()
        if (!deliveryId || !token) return

        const socketUrl = import.meta.env.VITE_API_URL || 'http://localhost:4000'
        const socket: Socket = io(socketUrl, {
            auth: { token },
            transports: ['websocket', 'polling']
        })

        const subscribe = () => {
            socket.emit('chat:subscribe', { deliveryId })
        }

        socket.on('connect', subscribe)
        socket.on('chat:message', (msg: ChatMessageItem) => {
            if (msg.deliveryId !== deliveryId) return
            setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
        })

        return () => {
            socket.emit('chat:unsubscribe', { deliveryId })
            socket.off('connect', subscribe)
            socket.off('chat:message')
            socket.disconnect()
        }
    }, [deliveryId, getToken])

    async function handleSend(e: FormEvent) {
        e.preventDefault()
        const token = getToken()
        const trimmed = content.trim()
        if (!deliveryId || !token || !trimmed) return

        setSending(true)
        setError(null)
        try {
            const idempotencyKey = `${selfRole}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
            const res = await fetch(`/deliveries/${encodeURIComponent(deliveryId)}/messages`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`
                },
                body: JSON.stringify({ content: trimmed, idempotencyKey })
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.message ?? 'Não foi possível enviar a mensagem.')
            const saved = data.message as ChatMessageItem
            setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]))
            setContent('')
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Erro ao enviar mensagem.')
        } finally {
            setSending(false)
        }
    }

    if (!deliveryId) {
        return (
            <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>
                Selecione uma entrega para abrir o chat.
            </p>
        )
    }

    return (
        <div style={{ display: 'grid', gap: 10 }}>
            {loading && (
                <div style={{ fontSize: 12, color: '#64748b' }}>Carregando histórico...</div>
            )}
            {error && <div style={{ fontSize: 12, color: '#b91c1c' }}>{error}</div>}
            <div
                style={{
                    maxHeight: 220,
                    overflowY: 'auto',
                    display: 'grid',
                    gap: 8,
                    padding: 8,
                    background: '#f8fafc',
                    borderRadius: 8,
                    border: '1px solid #e2e8f0'
                }}
            >
                {messages.length === 0 ? (
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                        Nenhuma mensagem nesta entrega ainda.
                    </div>
                ) : (
                    messages.map((m) => {
                        const isMine = m.senderRole === selfRole
                        return (
                            <div
                                key={m.id}
                                style={{
                                    justifySelf: isMine ? 'end' : 'start',
                                    maxWidth: '85%',
                                    padding: '8px 10px',
                                    borderRadius: 8,
                                    background: isMine ? '#0284c7' : '#ffffff',
                                    color: isMine ? '#ffffff' : '#0f172a',
                                    border: isMine ? 'none' : '1px solid #e2e8f0',
                                    fontSize: 13
                                }}
                            >
                                <div>{m.content}</div>
                                <div style={{ fontSize: 10, opacity: 0.75, marginTop: 4 }}>
                                    {m.senderRole} ·{' '}
                                    {new Date(m.createdAt).toLocaleTimeString('pt-BR')}
                                </div>
                            </div>
                        )
                    })
                )}
            </div>

            {isTerminal ? (
                <div style={{ fontSize: 12, color: '#64748b' }}>
                    Entrega encerrada. O histórico permanece disponível para consulta.
                </div>
            ) : (
                <form
                    onSubmit={handleSend}
                    style={{ display: 'flex', gap: 8 }}
                >
                    <input
                        type="text"
                        value={content}
                        onChange={(e) => setContent(e.target.value)}
                        placeholder="Digite sua mensagem..."
                        maxLength={1000}
                        disabled={sending}
                        style={{
                            flex: 1,
                            padding: 8,
                            borderRadius: 6,
                            border: '1px solid #cbd5e1',
                            fontSize: 13
                        }}
                    />
                    <button
                        type="submit"
                        disabled={sending || !content.trim()}
                        style={{
                            padding: '8px 14px',
                            borderRadius: 6,
                            background: '#0284c7',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600,
                            fontSize: 13
                        }}
                    >
                        {sending ? '...' : 'Enviar'}
                    </button>
                </form>
            )}
        </div>
    )
}
