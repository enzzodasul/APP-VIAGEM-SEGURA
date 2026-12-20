import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
    buildPkceAuthorizeUrl,
    buildSsoLogoutUrl,
    exchangePkceCodeForTokens,
    resolveAllowedPostLogoutRedirectUri,
    revokeRefreshToken,
    savePkceTransaction,
    verifyIdTokenWithJwks
} from '@viagem-segura/auth'
import { PublicRegisterForm } from './PublicRegisterForm'
import { io, type Socket } from 'socket.io-client'
import { createApiClient, type DeliveryRecord } from '@viagem-segura/api-client'
import { DeliveryStatus } from '@viagem-segura/types'
import {
    DRIVER_PANEL_TABS,
    nextDriverPanel,
    prevDriverPanel,
    type DriverPanelTab
} from './DriverPanels'
import { DriverInvitesPanel } from './DriverInvitesPanel'
import { DriverCommercialNetworksPanel } from './DriverCommercialNetworksPanel'
import { DriverServiceRequestsPanel } from './DriverServiceRequestsPanel'
import { DeliveryChatPanel } from './DeliveryChatPanel'
import { LiveDeliveryMap } from './LiveDeliveryMap'
import { DriverCentralPanel } from './DriverCentralPanel'

const DRIVER_TOKEN_KEY = 'vr_driver_token'
let driverToken: string | null =
    typeof window !== 'undefined' ? sessionStorage.getItem(DRIVER_TOKEN_KEY) : null
function setDriverToken(token: string | null) {
    driverToken = token
    if (typeof window !== 'undefined') {
        if (token) sessionStorage.setItem(DRIVER_TOKEN_KEY, token)
        else sessionStorage.removeItem(DRIVER_TOKEN_KEY)
    }
}
const api = createApiClient({
    baseUrl: import.meta.env.VITE_API_URL ?? '',
    getToken: () => driverToken,
    onUnauthorized: () => {
        driverToken = null
        if (typeof window !== 'undefined') sessionStorage.removeItem(DRIVER_TOKEN_KEY)
    }
})

export function DriverApp() {
    const [mode, setMode] = useState<'credentials' | 'token'>('credentials')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [tokenInput, setTokenInput] = useState('')
    const [authenticated, setAuthenticated] = useState(false)
    const [activeTab, setActiveTab] = useState<DriverPanelTab>('ENTREGA')
    const [section, setSection] = useState<
        'panels' | 'invites' | 'networks' | 'requests' | 'central'
    >('panels')
    const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([])
    const [selected, setSelected] = useState<DeliveryRecord | null>(null)
    const [loading, setLoading] = useState(false)
    const [me, setMe] = useState<{ user: { name?: string | null; email?: string | null; sub: string }; org: { id: string; role: string } } | null>(null)

    useEffect(() => {
        if (typeof window === 'undefined') return
        const params = new URLSearchParams(window.location.search)
        const code = params.get('code')
        const returnedState = params.get('state')
        if (!code || !returnedState) return

        const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
        const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
        if (!tokenEndpoint || !clientId) {
            setError('Configuração OIDC incompleta para concluir o login.')
            return
        }
        setLoading(true)
        exchangePkceCodeForTokens({
            tokenEndpoint,
            clientId,
            redirectUri: `${window.location.origin}/`,
            code,
            returnedState
        })
            .then(async (tokens) => {
                window.history.replaceState({}, document.title, window.location.pathname)
                const issuer = (import.meta.env.VITE_OIDC_ISSUER_URL ?? '').trim()
                const jwksUri = (
                    import.meta.env.VITE_OIDC_JWKS_URI ??
                    (issuer ? `${issuer.replace(/\/$/, '')}/protocol/openid-connect/certs` : '')
                ).trim()
                if (!tokens.id_token || !tokens.expectedNonce || !jwksUri || !issuer) {
                    throw new Error('Configuração OIDC, nonce ou ID Token ausente para validação.')
                }
                await verifyIdTokenWithJwks({
                    idToken: tokens.id_token,
                    jwksUri,
                    issuer,
                    audience: clientId,
                    expectedNonce: tokens.expectedNonce
                })
                await completeLogin(tokens.access_token, tokens.refresh_token, tokens.expires_in, tokens.id_token)
            })
            .catch((err) => {
                setError(err instanceof Error ? err.message : 'Falha no callback PKCE.')
            })
            .finally(() => setLoading(false))
    }, [])
    const [error, setError] = useState<string | null>(null)
    const [gpsStatus, setGpsStatus] = useState<string>('Aguardando envio manual')
    const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number; at: string } | null>(null)
    const [routePoints, setRoutePoints] = useState<[number, number][] | null>(null)
    const [socketConnected, setSocketConnected] = useState(false)
    const [trackingSessionId, setTrackingSessionId] = useState<string | null>(null)
    const watchIdRef = useRef<number | null>(null)
    const inFlightLocationRef = useRef(false)
    const refreshTokenRef = useRef<string | null>(null)
    const idTokenRef = useRef<string | null>(null)
    const refreshTimerRef = useRef<number | null>(null)

    function clearRefreshTimer() {
        if (refreshTimerRef.current !== null) {
            window.clearTimeout(refreshTimerRef.current)
            refreshTimerRef.current = null
        }
    }

    function scheduleRefresh(refreshToken: string, expiresInSeconds: number) {
        clearRefreshTimer()
        refreshTokenRef.current = refreshToken
        const delayMs = Math.max(10_000, (expiresInSeconds - 30) * 1000)
        refreshTimerRef.current = window.setTimeout(async () => {
            const currentRefresh = refreshTokenRef.current
            if (!currentRefresh) return
            try {
                const authMode = (import.meta.env.VITE_AUTH_MODE ?? 'own').trim().toLowerCase()
                if (authMode !== 'oidc') {
                    const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
                    const res = await fetch(`${apiBase}/auth/refresh`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ refreshToken: currentRefresh })
                    })
                    const data = (await res.json().catch(() => ({}))) as {
                        accessToken?: string
                        refreshToken?: string
                        expiresIn?: number
                    }
                    if (!res.ok || typeof data.accessToken !== 'string') {
                        throw new Error('Falha ao renovar sessão.')
                    }
                    setDriverToken(data.accessToken)
                    scheduleRefresh(data.refreshToken ?? currentRefresh, data.expiresIn ?? 900)
                    return
                }
                const tokenEndpoint = import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token'
                const body = new URLSearchParams({
                    grant_type: 'refresh_token',
                    client_id: import.meta.env.VITE_OIDC_CLIENT_ID ?? 'viagem-rastreada-web',
                    refresh_token: currentRefresh
                })
                const res = await fetch(tokenEndpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: body.toString()
                })
                const data = (await res.json()) as {
                    access_token?: string
                    refresh_token?: string
                    expires_in?: number
                }
                if (!res.ok || typeof data.access_token !== 'string') {
                    throw new Error('Falha ao renovar token OIDC.')
                }
                setDriverToken(data.access_token)
                scheduleRefresh(data.refresh_token ?? currentRefresh, data.expires_in ?? 300)
            } catch {
                clearRefreshTimer()
                refreshTokenRef.current = null
                driverToken = null
                setAuthenticated(false)
                setError('Sessão expirada. Faça login novamente.')
            }
        }, delayMs)
    }

    function stopGpsWatch(notifyBackend = true) {
        if (watchIdRef.current !== null && navigator.geolocation) {
            navigator.geolocation.clearWatch(watchIdRef.current)
            watchIdRef.current = null
        }
        const activeSessionId = trackingSessionId
        setTrackingSessionId(null)
        if (notifyBackend && activeSessionId && driverToken) {
            void fetch(`/tracking/sessions/${encodeURIComponent(activeSessionId)}/stop`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${driverToken}`,
                    'Content-Type': 'application/json'
                },
                body: '{}'
            })
        }
    }

    useEffect(
        () => () => {
            clearRefreshTimer()
            if (watchIdRef.current !== null && navigator.geolocation) {
                navigator.geolocation.clearWatch(watchIdRef.current)
                watchIdRef.current = null
            }
        },
        []
    )

    async function loadActiveDelivery() {
        try {
            const res = await fetch('/delivery/driver/active', {
                headers: driverToken ? { Authorization: `Bearer ${driverToken}` } : {}
            })
            if (!res.ok) return null
            const data = (await res.json()) as { delivery?: DeliveryRecord | null }
            if (data.delivery) {
                setSelected(data.delivery)
                setDeliveries((prev) =>
                    prev.some((d) => d.id === data.delivery!.id)
                        ? prev.map((d) => (d.id === data.delivery!.id ? data.delivery! : d))
                        : [data.delivery!, ...prev]
                )
                return data.delivery
            }
        } catch {
            // ignore transient network errors
        }
        return null
    }

    useEffect(() => {
        if (authenticated) {
            void loadActiveDelivery()
        }
    }, [authenticated])

    useEffect(() => {
        if (!authenticated || !selected?.id || !driverToken) {
            setSocketConnected(false)
            return
        }
        const socketUrl = import.meta.env.VITE_API_URL ?? ''
        const socket: Socket = io(socketUrl, {
            auth: { token: driverToken },
            transports: ['websocket', 'polling']
        })
        socket.on('connect', () => {
            setSocketConnected(true)
            socket.emit('tracking:subscribe', { deliveryId: selected.id })
        })
        socket.on('disconnect', () => setSocketConnected(false))
        socket.on('connect_error', () => setSocketConnected(false))
        return () => {
            socket.disconnect()
        }
    }, [authenticated, selected?.id])

    useEffect(() => {
        if (!authenticated || !selected?.id) {
            setRoutePoints(null)
            return
        }
        let cancelled = false
        fetch(`/delivery/${encodeURIComponent(selected.id)}/route`, {
            headers: driverToken ? { Authorization: `Bearer ${driverToken}` } : {}
        })
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => {
                if (!cancelled && Array.isArray(d?.routePoints)) {
                    setRoutePoints(d.routePoints)
                }
            })
            .catch(() => {
                if (!cancelled) setRoutePoints(null)
            })
        return () => {
            cancelled = true
        }
    }, [authenticated, selected?.id])

    async function completeLogin(accessToken: string, refreshToken?: string, expiresIn?: number, idToken?: string) {
        setDriverToken(accessToken.trim())
        if (idToken) {
            idTokenRef.current = idToken
        }
        try {
            const meData = await api.getMe()
            setMe(meData)
            const [res, active] = await Promise.all([
                api.listDeliveries({ limit: 20 }),
                loadActiveDelivery()
            ])
            setDeliveries(res.deliveries)
            setSelected(active ?? res.deliveries[0] ?? null)
            if (refreshToken) {
                scheduleRefresh(refreshToken, expiresIn ?? 300)
            }
            setAuthenticated(true)
        } catch (err) {
            setDriverToken(null)
            idTokenRef.current = null
            setMe(null)
            setDeliveries([])
            setSelected(null)
            setAuthenticated(false)
            throw err
        }
    }

    async function handleLogin(e: FormEvent) {
        e.preventDefault()
        setLoading(true)
        setError(null)
        try {
            if (mode === 'credentials') {
                const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
                const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
                const authMode = (import.meta.env.VITE_AUTH_MODE ?? 'own').trim().toLowerCase()
                if (authMode !== 'oidc') {
                    const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
                    const res = await fetch(`${apiBase}/auth/login`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ email: email.trim(), password })
                    })
                    const data = (await res.json().catch(() => ({}))) as {
                        accessToken?: string
                        refreshToken?: string
                        expiresIn?: number
                        message?: string
                    }
                    if (!res.ok || typeof data.accessToken !== 'string') {
                        throw new Error(data.message ?? 'E-mail ou senha incorretos.')
                    }
                    await completeLogin(data.accessToken, data.refreshToken, data.expiresIn)
                    return
                }
                if (!clientId) {
                    throw new Error('Client ID de autenticação não configurado.')
                }
                if (!tokenEndpoint) {
                    throw new Error('Serviço de autenticação não configurado.')
                }
                if (/^https?:\/\//i.test(tokenEndpoint)) {
                    try {
                        new URL(tokenEndpoint)
                    } catch {
                        throw new Error('Configuração de autenticação inválida.')
                    }
                }
                const body = new URLSearchParams({
                    grant_type: 'password',
                    client_id: clientId,
                    username: email.trim(),
                    password
                })
                const res = await fetch(tokenEndpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: body.toString()
                })
                const rawText = await res.text()
                let data: {
                    access_token?: string
                    refresh_token?: string
                    expires_in?: number
                    error?: string
                    error_description?: string
                } = {}
                try {
                    data = rawText ? JSON.parse(rawText) : {}
                } catch {
                    throw new Error('Serviço de autenticação indisponível no momento.')
                }
                if (!res.ok || typeof data.access_token !== 'string') {
                    const desc = data.error_description ?? ''
                    if (desc.toLowerCase().includes('invalid user credentials') || data.error === 'invalid_grant') {
                        throw new Error('E-mail ou senha incorretos.')
                    }
                    throw new Error(desc || 'Não foi possível entrar. Tente novamente.')
                }
                await completeLogin(data.access_token, data.refresh_token, data.expires_in)
            } else {
                await completeLogin(tokenInput)
            }
        } catch (err) {
            clearRefreshTimer()
            refreshTokenRef.current = null
            setDriverToken(null)
            setMe(null)
            setAuthenticated(false)
            setError(err instanceof Error ? err.message : 'Falha na autenticação.')
        } finally {
            setLoading(false)
        }
    }

    async function handleTransition(targetStatus: DeliveryStatus) {
        if (!selected) return
        let reason: string | undefined
        if (targetStatus === DeliveryStatus.DELIVERY_FAILED) {
            const input = window.prompt(
                'Informe o motivo da falha na entrega (mínimo 3 caracteres):'
            )
            if (input === null) return
            const trimmed = input.trim()
            if (trimmed.length < 3) {
                setError('Informe um motivo válido (mínimo 3 caracteres) para registrar a falha.')
                return
            }
            if (!window.confirm(`Confirmar encerramento por falha? Motivo: "${trimmed}"`)) {
                return
            }
            reason = trimmed
        }
        setLoading(true)
        setError(null)
        try {
            const res = await api.transitionDelivery(selected.id, {
                targetStatus,
                ...(reason ? { reason } : {})
            })
            setSelected(res.delivery)
            setDeliveries((prev) => prev.map((d) => (d.id === res.delivery.id ? res.delivery : d)))
            if (res.delivery.status !== DeliveryStatus.IN_TRANSIT && trackingSessionId) {
                stopGpsWatch(false)
                setGpsStatus('Rastreamento encerrado.')
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Falha ao atualizar status.')
        } finally {
            setLoading(false)
        }
    }

    async function handleSendGps() {
        if (trackingSessionId) {
            stopGpsWatch(true)
            setGpsStatus('Rastreamento encerrado.')
            return
        }
        if (!selected || selected.status !== DeliveryStatus.IN_TRANSIT) {
            setGpsStatus('Selecione uma entrega em IN_TRANSIT para iniciar o rastreamento.')
            return
        }
        if (!navigator.geolocation) {
            setGpsStatus('Geolocalização não suportada neste dispositivo.')
            return
        }
        if (
            typeof window !== 'undefined' &&
            !window.isSecureContext &&
            window.location.hostname !== 'localhost' &&
            window.location.hostname !== '127.0.0.1'
        ) {
            setGpsStatus('GPS bloqueado: acesse via HTTPS no celular (contexto seguro obrigatório).')
            setError('No iPhone/Android, o GPS exige HTTPS. Em HTTP na rede local o navegador bloqueia a localização.')
            return
        }
        setGpsStatus('Iniciando rastreamento...')
        try {
            const startRes = await fetch(
                `/tracking/deliveries/${encodeURIComponent(selected.id)}/start`,
                {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(driverToken ? { Authorization: `Bearer ${driverToken}` } : {})
                    },
                    body: '{}'
                }
            )
            const startData = await startRes.json()
            let sessionId: string | undefined
            if (startRes.status === 409) {
                const existingRes = await fetch(
                    `/tracking/deliveries/${encodeURIComponent(selected.id)}`,
                    {
                        headers: driverToken ? { Authorization: `Bearer ${driverToken}` } : {}
                    }
                )
                const existingData = await existingRes.json()
                if (!existingRes.ok || !existingData.sessionId) {
                    throw new Error(
                        startData.message ??
                            'Sessão de rastreamento já ativa, mas não foi possível recuperá-la.'
                    )
                }
                sessionId = existingData.sessionId as string
            } else {
                if (!startRes.ok || !startData.session?.id) {
                    throw new Error(
                        startData.message ?? 'Não foi possível iniciar a sessão de rastreamento.'
                    )
                }
                sessionId = startData.session.id as string
            }
            setTrackingSessionId(sessionId)
            setGpsStatus('Rastreamento ativo — aguardando permissão/posição...')

            watchIdRef.current = navigator.geolocation.watchPosition(
                async (pos) => {
                    if (inFlightLocationRef.current) return
                    inFlightLocationRef.current = true
                    setGpsStatus('Enviando posição...')
                    setLastCoords({
                        lat: pos.coords.latitude,
                        lng: pos.coords.longitude,
                        at: new Date().toISOString()
                    })
                    try {
                        const locRes = await fetch(
                            `/tracking/sessions/${encodeURIComponent(sessionId)}/locations`,
                            {
                                method: 'POST',
                                headers: {
                                    'Content-Type': 'application/json',
                                    ...(driverToken
                                        ? { Authorization: `Bearer ${driverToken}` }
                                        : {})
                                },
                                body: JSON.stringify({
                                    latitude: pos.coords.latitude,
                                    longitude: pos.coords.longitude,
                                    accuracyM: pos.coords.accuracy,
                                    capturedAt: new Date(pos.timestamp).toISOString()
                                })
                            }
                        )
                        if (!locRes.ok) {
                            const errData = await locRes.json().catch(() => ({}))
                            throw new Error(errData.message ?? 'Falha ao enviar posição.')
                        }
                        setGpsStatus(
                            `Rastreamento ativo: ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)} (precisão ${Math.round(pos.coords.accuracy)}m)`
                        )
                    } catch (err) {
                        setGpsStatus(
                            err instanceof Error
                                ? `Erro ao enviar posição: ${err.message}`
                                : 'Conexão perdida ao enviar posição.'
                        )
                    } finally {
                        inFlightLocationRef.current = false
                    }
                },
                (err) => {
                    setGpsStatus(`Erro de localização: ${err.message}`)
                },
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
            )
        } catch (err) {
            setGpsStatus(err instanceof Error ? err.message : 'Erro ao iniciar rastreamento.')
        }
    }

    if (!authenticated) {
        return (
            <div
                style={{
                    maxWidth: 420,
                    margin: '40px auto',
                    padding: 24,
                    background: '#fff',
                    borderRadius: 12,
                    border: '1px solid #e2e8f0'
                }}
            >
                <h1 style={{ margin: '0 0 8px', fontSize: 20, color: '#0f172a' }}>
                    Viagem Rastreada Entregador
                </h1>
                <p style={{ margin: '0 0 12px', fontSize: 13, color: '#64748b' }}>
                    Acesse sua conta de motorista do Viagem Rastreada.
                </p>
                {!import.meta.env.PROD && (
                    <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                        <button
                            type="button"
                            onClick={() => setMode('credentials')}
                            style={{
                                flex: 1,
                                padding: 8,
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: mode === 'credentials' ? '#0284c7' : '#f8fafc',
                                color: mode === 'credentials' ? '#fff' : '#475569',
                                fontWeight: 600
                            }}
                        >
                            E-mail e Senha
                        </button>
                        <button
                            type="button"
                            onClick={() => setMode('token')}
                            style={{
                                flex: 1,
                                padding: 8,
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: mode === 'token' ? '#0284c7' : '#f8fafc',
                                color: mode === 'token' ? '#fff' : '#475569',
                                fontWeight: 600
                            }}
                        >
                            Token JWT
                        </button>
                    </div>
                )}
                <form
                    onSubmit={handleLogin}
                    style={{ display: 'grid', gap: 12 }}
                >
                    {mode === 'credentials' ? (
                        <>
                            <input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="E-mail OIDC"
                                required
                                style={{
                                    padding: 10,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1'
                                }}
                            />
                            <input
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Senha"
                                required
                                style={{
                                    padding: 10,
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1'
                                }}
                            />
                        </>
                    ) : (
                        <input
                            type="password"
                            value={tokenInput}
                            onChange={(e) => setTokenInput(e.target.value)}
                            placeholder="Token OIDC Bearer"
                            required
                            style={{ padding: 10, borderRadius: 6, border: '1px solid #cbd5e1' }}
                        />
                    )}
                    {error && <div style={{ color: '#b91c1c', fontSize: 13 }}>{error}</div>}
                    <button
                        type="submit"
                        disabled={loading}
                        style={{
                            padding: 10,
                            borderRadius: 6,
                            background: '#0284c7',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600
                        }}
                    >
                        {loading ? 'Validando...' : 'Entrar'}
                    </button>
                    <button
                        type="button"
                        onClick={async () => {
                            const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
                            const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
                            if (!tokenEndpoint || !clientId) {
                                setError('Configuração OIDC obrigatória ausente para login SSO.')
                                return
                            }
                            const tx = await buildPkceAuthorizeUrl({
                                authorizeEndpoint: tokenEndpoint.replace(/\/token\/?$/, '/auth'),
                                clientId,
                                redirectUri: `${window.location.origin}/`
                            })
                            savePkceTransaction(tx)
                            window.location.assign(tx.url)
                        }}
                        style={{
                            padding: 10,
                            borderRadius: 6,
                            background: '#0f172a',
                            color: '#fff',
                            border: 'none',
                            fontWeight: 600,
                            cursor: 'pointer'
                        }}
                    >
                        Entrar com SSO (PKCE)
                    </button>
                </form>
                <div style={{ marginTop: 14, borderTop: '1px solid #e2e8f0', paddingTop: 12 }}>
                    <details>
                        <summary style={{ cursor: 'pointer', color: '#0284c7', fontSize: 13, fontWeight: 600 }}>
                            Não tem conta? Cadastre-se como Motorista
                        </summary>
                        <div style={{ marginTop: 10 }}>
                            <PublicRegisterForm onSuccess={() => {}} />
                        </div>
                    </details>
                </div>
            </div>
        )
    }

    return (
        <div
            style={{
                maxWidth: 480,
                margin: '0 auto',
                minHeight: '100vh',
                display: 'flex',
                flexDirection: 'column',
                background: '#f8fafc'
            }}
        >
            <header
                style={{
                    padding: '14px 16px',
                    background: '#0f172a',
                    color: '#fff',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                }}
            >
                <div>
                    <strong style={{ fontSize: 15, display: 'block' }}>Viagem Rastreada Entregador</strong>
                    {me && (
                        <span style={{ fontSize: 11, color: '#94a3b8' }}>
                            {me.user.name ?? me.user.email ?? me.user.sub} · {me.org.role}
                        </span>
                    )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                    <button
                        type="button"
                        onClick={() => setSection((s) => (s === 'invites' ? 'panels' : 'invites'))}
                        style={{
                            background: section === 'invites' ? '#0284c7' : 'transparent',
                            color: '#fff',
                            border: '1px solid #334155',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer'
                        }}
                    >
                        {section === 'invites' ? 'Painéis' : 'Convites'}
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            setSection((s) => (s === 'networks' ? 'panels' : 'networks'))
                        }
                        style={{
                            background: section === 'networks' ? '#0284c7' : 'transparent',
                            color: '#fff',
                            border: '1px solid #334155',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer'
                        }}
                    >
                        {section === 'networks' ? 'Painéis' : 'Redes'}
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            setSection((s) => (s === 'requests' ? 'panels' : 'requests'))
                        }
                        style={{
                            background: section === 'requests' ? '#0284c7' : 'transparent',
                            color: '#fff',
                            border: '1px solid #334155',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer'
                        }}
                    >
                        {section === 'requests' ? 'Painéis' : 'Solicitações'}
                    </button>
                    <button
                        type="button"
                        onClick={() => setSection((s) => (s === 'central' ? 'panels' : 'central'))}
                        style={{
                            background: section === 'central' ? '#059669' : 'transparent',
                            color: '#fff',
                            border: '1px solid #334155',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer'
                        }}
                    >
                        Central
                    </button>
                    <button
                        type="button"
                        onClick={async () => {
                            const rt = refreshTokenRef.current
                            const idToken = idTokenRef.current
                            clearRefreshTimer()
                            refreshTokenRef.current = null
                            idTokenRef.current = null
                            setDriverToken(null)
                            if (typeof window !== 'undefined') {
                                sessionStorage.removeItem('vg_token')
                                localStorage.removeItem('vg_token')
                                sessionStorage.removeItem('driver_token')
                                localStorage.removeItem('driver_token')
                            }
                            setMe(null)
                            setAuthenticated(false)

                            let remoteFailed = false
                            const rawTokenUrl = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
                            const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
                            if (rt && rawTokenUrl && clientId) {
                                const revoked = await revokeRefreshToken({
                                    revocationEndpoint: rawTokenUrl.replace(/\/token\/?$/, '/revoke'),
                                    clientId,
                                    refreshToken: rt
                                })
                                if (!revoked) remoteFailed = true
                            }

                            const endSessionEndpoint = (import.meta.env.VITE_OIDC_END_SESSION_URL ?? '').trim()
                            if (endSessionEndpoint && typeof window !== 'undefined') {
                                try {
                                    const postLogoutRedirectUri = resolveAllowedPostLogoutRedirectUri(
                                        import.meta.env.VITE_OIDC_POST_LOGOUT_REDIRECT_URI,
                                        window.location.origin
                                    )
                                    const ssoUrl = buildSsoLogoutUrl({
                                        endSessionEndpoint,
                                        postLogoutRedirectUri,
                                        idTokenHint: idToken ?? undefined
                                    })
                                    window.location.assign(ssoUrl)
                                } catch {
                                    remoteFailed = true
                                }
                            }

                            setError(
                                remoteFailed
                                    ? 'Sessão local encerrada. Não foi possível confirmar o encerramento remoto.'
                                    : 'Sessão encerrada com sucesso.'
                            )
                        }}
                        style={{
                            background: 'transparent',
                            color: '#94a3b8',
                            border: '1px solid #334155',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer'
                        }}
                    >
                        Sair
                    </button>
                </div>
            </header>

            <nav
                style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    background: '#fff',
                    borderBottom: '1px solid #e2e8f0'
                }}
            >
                {DRIVER_PANEL_TABS.map((tab) => (
                    <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        style={{
                            padding: '12px 8px',
                            border: 'none',
                            borderBottom:
                                activeTab === tab.id
                                    ? '3px solid #0284c7'
                                    : '3px solid transparent',
                            background: 'transparent',
                            fontWeight: activeTab === tab.id ? 700 : 500,
                            color: activeTab === tab.id ? '#0284c7' : '#64748b',
                            cursor: 'pointer'
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </nav>

            <main style={{ flex: 1, padding: 16 }}>
                <div
                    style={{
                        padding: '8px 12px',
                        marginBottom: 12,
                        borderRadius: 8,
                        background: '#fef3c7',
                        color: '#92400e',
                        fontSize: 12
                    }}
                >
                    Segurança: realize ações operacionais somente com o veículo parado em local
                    seguro.
                </div>

                {error && (
                    <div
                        style={{
                            padding: 10,
                            marginBottom: 12,
                            borderRadius: 6,
                            background: '#fee2e2',
                            color: '#b91c1c',
                            fontSize: 13
                        }}
                    >
                        {error}
                    </div>
                )}

                {section === 'central' ? (
                    <DriverCentralPanel getToken={() => driverToken} />
                ) : section === 'invites' ? (
                    <DriverInvitesPanel getToken={() => driverToken} />
                ) : section === 'networks' ? (
                    <DriverCommercialNetworksPanel getToken={() => driverToken} />
                ) : section === 'requests' ? (
                    <>
                        {selected &&
                            selected.status !== DeliveryStatus.DELIVERED &&
                            selected.status !== DeliveryStatus.CANCELLED &&
                            selected.status !== DeliveryStatus.DELIVERY_FAILED && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setSection('panels')
                                        setActiveTab('ENTREGA')
                                    }}
                                    style={{
                                        width: '100%',
                                        textAlign: 'left',
                                        marginBottom: 12,
                                        padding: 14,
                                        borderRadius: 10,
                                        border: '2px solid #087F70',
                                        background: '#ecfdf5',
                                        cursor: 'pointer'
                                    }}
                                >
                                    <div style={{ fontSize: 12, fontWeight: 700, color: '#087F70' }}>
                                        ENTREGA ATIVA · {selected.trackingCode} ({selected.status})
                                    </div>
                                    <div style={{ fontSize: 13, color: '#0f172a', marginTop: 4 }}>
                                        Coleta: {selected.pickupAddress} → Destino: {selected.dropoffAddress}
                                    </div>
                                    <div style={{ fontSize: 12, color: '#047857', marginTop: 4, fontWeight: 600 }}>
                                        Toque para abrir operação e mapa GPS →
                                    </div>
                                </button>
                            )}
                        <DriverServiceRequestsPanel
                            getToken={() => driverToken}
                            onAccepted={() => {
                                void api.listDeliveries({ limit: 20 }).then((res) => {
                                    setDeliveries(res.deliveries)
                                    const active =
                                        res.deliveries.find(
                                            (d) =>
                                                d.status === DeliveryStatus.IN_TRANSIT ||
                                                d.status === DeliveryStatus.DISPATCHED ||
                                                d.status === DeliveryStatus.READY ||
                                                d.status === DeliveryStatus.CREATED
                                        ) ?? res.deliveries[0] ?? null
                                    setSelected(active)
                                    setSection('panels')
                                    setActiveTab('ENTREGA')
                                }).catch(() => undefined)
                            }}
                        />
                    </>
                ) : (
                    <>
                        {activeTab === 'MAPA' && (
                            <div
                                style={{
                                    background: '#fff',
                                    padding: 16,
                                    borderRadius: 10,
                                    border: '1px solid #e2e8f0'
                                }}
                            >
                                <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>
                                    Painel Mapa & GPS
                                </h2>
                                <p style={{ fontSize: 13, color: '#64748b' }}>{gpsStatus}</p>
                                <div style={{ marginBottom: 12 }}>
                                    <LiveDeliveryMap
                                        driverLat={lastCoords?.lat}
                                        driverLng={lastCoords?.lng}
                                        destinationLabel={selected?.dropoffAddress}
                                        gpsStatus={
                                            gpsStatus.includes('negada')
                                                ? 'denied'
                                                : gpsStatus.includes('suportada')
                                                  ? 'unavailable'
                                                  : gpsStatus.includes('Erro')
                                                    ? 'error'
                                                    : trackingSessionId
                                                      ? 'watching'
                                                      : 'idle'
                                        }
                                        socketConnected={Boolean(trackingSessionId)}
                                        lastUpdatedAt={lastCoords?.at}
                                    />
                                </div>
                                <button
                                    type="button"
                                    onClick={handleSendGps}
                                    style={{
                                        padding: '10px 14px',
                                        borderRadius: 6,
                                        background: '#087F70',
                                        color: '#fff',
                                        border: 'none',
                                        fontWeight: 600
                                    }}
                                >
                                    Capturar Posição GPS Real
                                </button>
                            </div>
                        )}

                        {activeTab === 'ENTREGA' && (
                            <div style={{ display: 'grid', gap: 12 }}>
                                {selected ? (
                                    <div
                                        style={{
                                            background: '#fff',
                                            padding: 16,
                                            borderRadius: 10,
                                            border: '1px solid #e2e8f0'
                                        }}
                                    >
                                        <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>
                                            Entrega {selected.trackingCode}
                                        </h2>
                                        <p style={{ margin: '0 0 6px', fontSize: 14 }}>
                                            <strong>Status:</strong> {selected.status}
                                        </p>
                                        <p style={{ margin: '0 0 6px', fontSize: 14 }}>
                                            <strong>Coleta:</strong> {selected.pickupAddress}
                                        </p>
                                        <p style={{ margin: '0 0 12px', fontSize: 14 }}>
                                            <strong>Destino:</strong> {selected.dropoffAddress}
                                        </p>
                                        <div style={{ marginBottom: 12 }}>
                                            <LiveDeliveryMap
                                                driverLat={lastCoords?.lat}
                                                driverLng={lastCoords?.lng}
                                                pickupLat={selected.pickupLatitude ? Number(selected.pickupLatitude) : null}
                                                pickupLng={selected.pickupLongitude ? Number(selected.pickupLongitude) : null}
                                                destinationLat={selected.dropoffLatitude ? Number(selected.dropoffLatitude) : null}
                                                destinationLng={selected.dropoffLongitude ? Number(selected.dropoffLongitude) : null}
                                                destinationLabel={selected.dropoffAddress}
                                                routePoints={routePoints}
                                                gpsStatus={
                                                    gpsStatus.includes('negada')
                                                        ? 'denied'
                                                        : gpsStatus.includes('suportada')
                                                          ? 'unavailable'
                                                          : gpsStatus.includes('Erro')
                                                            ? 'error'
                                                            : trackingSessionId
                                                              ? 'watching'
                                                              : 'idle'
                                                }
                                                socketConnected={socketConnected}
                                                lastUpdatedAt={lastCoords?.at}
                                            />
                                        </div>
                                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                            {selected.status !== DeliveryStatus.IN_TRANSIT &&
                                                selected.status !== DeliveryStatus.DELIVERED &&
                                                selected.status !== DeliveryStatus.CANCELLED &&
                                                selected.status !== DeliveryStatus.DELIVERY_FAILED && (
                                                    <button
                                                        type="button"
                                                        disabled={loading}
                                                        onClick={() =>
                                                            void handleTransition(
                                                                DeliveryStatus.IN_TRANSIT
                                                            )
                                                        }
                                                        style={{
                                                            padding: '10px 14px',
                                                            borderRadius: 6,
                                                            background: '#0284c7',
                                                            color: '#fff',
                                                            border: 'none',
                                                            fontWeight: 600
                                                        }}
                                                    >
                                                        Iniciar Trânsito
                                                    </button>
                                                )}
                                            {selected.status === DeliveryStatus.IN_TRANSIT && (
                                                <>
                                                    <button
                                                        type="button"
                                                        disabled={loading}
                                                        onClick={() => void handleSendGps()}
                                                        style={{
                                                            padding: '10px 14px',
                                                            borderRadius: 6,
                                                            background: trackingSessionId ? '#0f766e' : '#0284c7',
                                                            color: '#fff',
                                                            border: 'none',
                                                            fontWeight: 600
                                                        }}
                                                    >
                                                        {trackingSessionId
                                                            ? 'Rastreamento ativo (Encerrar)'
                                                            : 'Iniciar rastreamento'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={loading}
                                                        onClick={() =>
                                                            void handleTransition(
                                                                DeliveryStatus.DELIVERED
                                                            )
                                                        }
                                                        style={{
                                                            padding: '10px 14px',
                                                            borderRadius: 6,
                                                            background: '#15803d',
                                                            color: '#fff',
                                                            border: 'none',
                                                            fontWeight: 600
                                                        }}
                                                    >
                                                        Finalizar Entrega
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={loading}
                                                        onClick={() =>
                                                            void handleTransition(
                                                                DeliveryStatus.DELIVERY_FAILED
                                                            )
                                                        }
                                                        style={{
                                                            padding: '10px 14px',
                                                            borderRadius: 6,
                                                            background: '#b91c1c',
                                                            color: '#fff',
                                                            border: 'none',
                                                            fontWeight: 600
                                                        }}
                                                    >
                                                        Registrar Falha / Encerrar
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                ) : (
                                    <div
                                        style={{
                                            background: '#fff',
                                            padding: 16,
                                            borderRadius: 10,
                                            border: '1px solid #e2e8f0',
                                            color: '#64748b'
                                        }}
                                    >
                                        Nenhuma entrega atribuída encontrada ({deliveries.length}{' '}
                                        carregadas).
                                    </div>
                                )}
                            </div>
                        )}

                        {activeTab === 'CHAT' && (
                            <div
                                style={{
                                    background: '#fff',
                                    padding: 16,
                                    borderRadius: 10,
                                    border: '1px solid #e2e8f0'
                                }}
                            >
                                <h2 style={{ margin: '0 0 8px', fontSize: 17 }}>
                                    Chat Operacional
                                </h2>
                                <DeliveryChatPanel
                                    deliveryId={selected?.id}
                                    getToken={() => driverToken}
                                    selfRole="DRIVER"
                                />
                            </div>
                        )}
                    </>
                )}
            </main>

            <footer
                style={{
                    padding: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    background: '#fff',
                    borderTop: '1px solid #e2e8f0'
                }}
            >
                <button
                    type="button"
                    onClick={() => setActiveTab(prevDriverPanel(activeTab))}
                    style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        background: '#fff'
                    }}
                >
                    ← Anterior
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab(nextDriverPanel(activeTab))}
                    style={{
                        padding: '6px 12px',
                        borderRadius: 6,
                        border: '1px solid #cbd5e1',
                        background: '#fff'
                    }}
                >
                    Próximo →
                </button>
            </footer>
        </div>
    )
}
