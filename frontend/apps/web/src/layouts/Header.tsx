import { Link } from 'react-router-dom'
import { MembershipRole } from '@viagem-segura/types'
import { Badge, Button } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'

export function Header() {
    const { session, logout, hasRole } = useAuth()
    const canAccessSettings = hasRole([MembershipRole.OWNER, MembershipRole.ADMIN])

    return (
        <header className="vs-header">
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 13,
                    color: 'var(--vs-color-muted)'
                }}
            >
                <strong style={{ color: '#0f172a', fontSize: 14 }}>Gestão de Entregas</strong>
                <span>•</span>
                {session ? (
                    <span>
                        Org:{' '}
                        <strong style={{ color: 'var(--vs-color-text)' }}>
                            {(session.org as { name?: string | null; id: string }).name ?? session.org.id}
                        </strong>
                    </span>
                ) : (
                    <span>Não autenticado</span>
                )}
            </div>

            {session && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <Badge tone="info">{session.org.role}</Badge>
                    <span style={{ fontSize: 13, color: 'var(--vs-color-text)' }}>
                        {(session.user as { name?: string | null }).name
                            ? `${(session.user as { name?: string | null }).name} (${session.user.email ?? session.user.sub})`
                            : (session.user.email ?? session.user.sub)}
                    </span>
                    {canAccessSettings && (
                        <Link
                            to="/settings"
                            style={{
                                fontSize: 13,
                                color: '#0284c7',
                                textDecoration: 'none',
                                fontWeight: 500
                            }}
                        >
                            Configurações
                        </Link>
                    )}
                    <Button
                        variant="secondary"
                        type="button"
                        onClick={logout}
                    >
                        Sair
                    </Button>
                </div>
            )}
        </header>
    )
}
