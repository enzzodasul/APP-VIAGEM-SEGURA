import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import {
    buildPkceAuthorizeUrl,
    exchangePkceCodeForTokens,
    savePkceTransaction,
    verifyIdTokenWithJwks
} from '@viagem-segura/auth'
import { Button, ErrorState, Input } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'

export function LoginPage() {
    const { session, loginWithToken, loginWithOidcTokens, loading, error } = useAuth()
    const [mode, setMode] = useState<'credentials' | 'token'>('credentials')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [token, setToken] = useState('')
    const [oidcLoading, setOidcLoading] = useState(false)
    const [oidcError, setOidcError] = useState<string | null>(null)
    const navigate = useNavigate()

    useEffect(() => {
        if (typeof window === 'undefined') return
        const params = new URLSearchParams(window.location.search)
        const oauthError = params.get('error')
        if (oauthError) {
            window.history.replaceState({}, document.title, window.location.pathname)
            setOidcError(params.get('error_description') || 'Autenticação OIDC cancelada ou recusada.')
            return
        }
        const code = params.get('code')
        const returnedState = params.get('state')
        if (!code || !returnedState) return

        const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
        const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
        if (!tokenEndpoint || !clientId) {
            setOidcError('Configuração OIDC incompleta para concluir o login.')
            return
        }

        setOidcLoading(true)
        exchangePkceCodeForTokens({
            tokenEndpoint,
            clientId,
            redirectUri: `${window.location.origin}/login`,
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
                return loginWithOidcTokens(tokens.access_token, tokens.refresh_token, tokens.expires_in, tokens.id_token)
            })
            .then((ok) => {
                if (ok) navigate('/dashboard', { replace: true })
            })
            .catch((err) => {
                setOidcError(err instanceof Error ? err.message : 'Falha no callback PKCE.')
            })
            .finally(() => setOidcLoading(false))
    }, [loginWithOidcTokens, navigate])

    async function handlePkceLogin() {
        setOidcError(null)
        const tokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '').trim()
        const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
        if (!tokenEndpoint || !clientId) {
            setOidcError('Configuração OIDC obrigatória ausente para login SSO.')
            return
        }
        const authorizeEndpoint = tokenEndpoint.replace(/\/token\/?$/, '/auth')
        const tx = await buildPkceAuthorizeUrl({
            authorizeEndpoint,
            clientId,
            redirectUri: `${window.location.origin}/login`
        })
        savePkceTransaction({
            state: tx.state,
            nonce: tx.nonce,
            codeVerifier: tx.codeVerifier,
            redirectUri: tx.redirectUri,
            createdAt: tx.createdAt,
            expiresAt: tx.expiresAt
        })
        window.location.assign(tx.url)
    }

    if (session) {
        return (
            <Navigate
                to="/dashboard"
                replace
            />
        )
    }

    async function handleCredentialsSubmit(e: FormEvent) {
        e.preventDefault()
        setOidcLoading(true)
        setOidcError(null)
        try {
            const authMode = (import.meta.env.VITE_AUTH_MODE ?? 'own').trim().toLowerCase()
            if (authMode !== 'oidc') {
                const apiBase = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')
                const res = await fetch(`${apiBase}/auth/login`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email: email.trim(),
                        password
                    })
                })
                const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
                if (!res.ok || typeof data.accessToken !== 'string') {
                    throw new Error(String(data.message ?? 'E-mail ou senha incorretos.'))
                }
                const ok = await loginWithOidcTokens(
                    data.accessToken,
                    typeof data.refreshToken === 'string' ? data.refreshToken : undefined,
                    typeof data.expiresIn === 'number' ? data.expiresIn : undefined
                )
                if (ok) {
                    navigate('/dashboard', { replace: true })
                }
                return
            }

            const clientId = (import.meta.env.VITE_OIDC_CLIENT_ID ?? '').trim()
            if (!clientId) {
                throw new Error('Client ID de autenticação não configurado.')
            }
            const rawTokenEndpoint = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
            if (!rawTokenEndpoint) {
                throw new Error('Serviço de autenticação não configurado.')
            }
            if (/^https?:\/\//i.test(rawTokenEndpoint)) {
                try {
                    new URL(rawTokenEndpoint)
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

            const res = await fetch(rawTokenEndpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: body.toString()
            })

            const rawText = await res.text()
            let data: Record<string, unknown> = {}
            try {
                data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {}
            } catch {
                throw new Error('Serviço de autenticação indisponível no momento.')
            }

            if (!res.ok || typeof data.access_token !== 'string') {
                const desc = String(data.error_description ?? '')
                if (desc.toLowerCase().includes('invalid user credentials') || data.error === 'invalid_grant') {
                    throw new Error('E-mail ou senha incorretos.')
                }
                throw new Error(desc || 'Não foi possível entrar. Tente novamente.')
            }

            const ok = await loginWithOidcTokens(
                data.access_token,
                typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
                typeof data.expires_in === 'number' ? data.expires_in : undefined
            )
            if (ok) {
                navigate('/dashboard', { replace: true })
            }
        } catch (err) {
            const rawUrl = (import.meta.env.VITE_OIDC_TOKEN_URL ?? '/oidc/token').trim()
            let safeEndpoint = 'invalid_url'
            if (rawUrl.startsWith('/')) {
                safeEndpoint = rawUrl.split('?')[0].split('#')[0]
            } else {
                try {
                    const parsed = new URL(rawUrl)
                    safeEndpoint = `${parsed.protocol}//${parsed.host}${parsed.pathname}`
                } catch {
                    safeEndpoint = 'invalid_url'
                }
            }
            const sanitizeText = (text?: string) =>
                text
                    ? text
                          .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
                          .replace(/(password|token|secret)=[^&\s]+/gi, '$1=[REDACTED]')
                          .replace(/https?:\/\/[^/\s:@]+:[^/\s@]+@/gi, 'https://[REDACTED]@')
                    : undefined

            console.error('[AuthDiagnostic]', {
                operation: 'oidc_password_login',
                tokenEndpoint: safeEndpoint,
                errorName: err instanceof Error ? err.name : 'UnknownError',
                message: sanitizeText(err instanceof Error ? err.message : String(err)),
                stack: sanitizeText(err instanceof Error ? err.stack : undefined)
            })
            setOidcError(
                err instanceof Error ? err.message : 'Falha ao autenticar no provedor OIDC.'
            )
        } finally {
            setOidcLoading(false)
        }
    }

    async function handleTokenSubmit(e: FormEvent) {
        e.preventDefault()
        setOidcError(null)
        const ok = await loginWithToken(token)
        if (ok) {
            navigate('/dashboard', { replace: true })
        }
    }

    return (
        <div
            style={{
                minHeight: '100vh',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
                background: '#0b1120'
            }}
        >
            {/* Painel de Identidade SaaS */}
            <div
                style={{
                    padding: '48px 40px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    background: 'linear-gradient(145deg, #0f172a 0%, #0b1120 60%, #082f49 100%)',
                    color: '#f8fafc'
                }}
            >
                <div>
                    <div
                        style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 10,
                            marginBottom: 32
                        }}
                    >
                        <span
                            style={{
                                width: 12,
                                height: 12,
                                borderRadius: '50%',
                                background: '#06b6d4',
                                boxShadow: '0 0 12px #06b6d4'
                            }}
                        />
                        <span
                            style={{
                                fontWeight: 700,
                                letterSpacing: '0.06em',
                                fontSize: 15,
                                color: '#38bdf8'
                            }}
                        >
                            VIAGEM RASTREADA
                        </span>
                    </div>

                    <h1
                        style={{
                            fontSize: 32,
                            lineHeight: 1.2,
                            margin: '0 0 16px',
                            fontWeight: 700
                        }}
                    >
                        Gestão e Rastreamento de Entregas em Tempo Real
                    </h1>
                    <p
                        style={{
                            margin: 0,
                            fontSize: 15,
                            lineHeight: 1.6,
                            color: '#94a3b8',
                            maxWidth: 460
                        }}
                    >
                        Plataforma operacional multiempresa com controle de acesso por organização,
                        ciclo de vida auditável e telemetria GPS.
                    </p>
                </div>

                <div style={{ marginTop: 32, fontSize: 13, color: '#64748b' }}>
                    Sessão validada diretamente no servidor via <code>GET /me</code> e mantida
                    exclusivamente em memória.
                </div>
            </div>

            {/* Painel de Autenticação */}
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '32px 24px',
                    background: '#f8fafc'
                }}
            >
                <div
                    style={{
                        width: '100%',
                        maxWidth: 420,
                        background: '#ffffff',
                        borderRadius: 12,
                        padding: 32,
                        border: '1px solid #e2e8f0',
                        boxShadow: '0 10px 25px rgba(15, 23, 42, 0.06)'
                    }}
                >
                    <h2 style={{ margin: '0 0 6px', fontSize: 22, color: '#0f172a' }}>
                        Acessar Painel
                    </h2>
                    <p style={{ margin: '0 0 18px', fontSize: 14, color: '#64748b' }}>
                        Acesse com sua conta corporativa do Viagem Rastreada.
                    </p>

                    {!import.meta.env.PROD && (
                        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                            <button
                                type="button"
                                onClick={() => setMode('credentials')}
                                style={{
                                    flex: 1,
                                    padding: '8px 12px',
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    background: mode === 'credentials' ? '#0284c7' : '#f8fafc',
                                    color: mode === 'credentials' ? '#ffffff' : '#475569',
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                }}
                            >
                                E-mail e Senha
                            </button>
                            <button
                                type="button"
                                onClick={() => setMode('token')}
                                style={{
                                    flex: 1,
                                    padding: '8px 12px',
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    background: mode === 'token' ? '#0284c7' : '#f8fafc',
                                    color: mode === 'token' ? '#ffffff' : '#475569',
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                }}
                            >
                                Token JWT
                            </button>
                        </div>
                    )}

                    {mode === 'credentials' ? (
                        <form onSubmit={handleCredentialsSubmit}>
                            <Input
                                label="E-mail"
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="dev.admin@viagemrastreada.local"
                                required
                            />
                            <Input
                                label="Senha"
                                type="password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Sua senha OIDC"
                                required
                            />

                            {(oidcError || error) && (
                                <div style={{ marginBottom: 16 }}>
                                    <ErrorState message={oidcError ?? error ?? ''} />
                                </div>
                            )}

                            <Button
                                type="submit"
                                disabled={oidcLoading || loading}
                                style={{
                                    width: '100%',
                                    background: '#0284c7',
                                    borderColor: '#0284c7',
                                    padding: '11px 16px',
                                    fontSize: 15
                                }}
                            >
                                {oidcLoading || loading ? 'Autenticando...' : 'Entrar com OIDC'}
                            </Button>
                            <Button
                                type="button"
                                onClick={handlePkceLogin}
                                disabled={oidcLoading || loading}
                                style={{
                                    width: '100%',
                                    marginTop: 10,
                                    background: '#0f172a',
                                    borderColor: '#0f172a',
                                    padding: '11px 16px',
                                    fontSize: 15
                                }}
                            >
                                Entrar com SSO (PKCE)
                            </Button>
                        </form>
                    ) : (
                        <form onSubmit={handleTokenSubmit}>
                            <Input
                                label="Token OIDC (Bearer JWT)"
                                type="password"
                                value={token}
                                onChange={(e) => setToken(e.target.value)}
                                placeholder="Cole o JWT emitido pelo provedor OIDC"
                                autoComplete="off"
                                required
                            />

                            {error && (
                                <div style={{ marginBottom: 16 }}>
                                    <ErrorState message={error} />
                                </div>
                            )}

                            <Button
                                type="submit"
                                disabled={loading}
                                style={{
                                    width: '100%',
                                    background: '#0284c7',
                                    borderColor: '#0284c7',
                                    padding: '11px 16px',
                                    fontSize: 15
                                }}
                            >
                                {loading ? 'Validando sessão...' : 'Entrar com Token'}
                            </Button>
                        </form>
                    )}
                </div>
            </div>
        </div>
    )
}
