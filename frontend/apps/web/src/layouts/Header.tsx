import { Badge, Button } from "../components/ui";
import { useAuth } from "../contexts/AuthContext";

export function Header() {
  const { session, logout } = useAuth();

  return (
    <header className="vs-header">
      <div style={{ fontSize: 13, color: "var(--vs-color-muted)" }}>
        {session ? (
          <>
            Org: <strong style={{ color: "var(--vs-color-text)" }}>{session.org.id}</strong>
          </>
        ) : (
          "Não autenticado"
        )}
      </div>
      {session && (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Badge tone="info">{session.org.role}</Badge>
          <span style={{ fontSize: 13 }}>{session.user.email ?? session.user.sub}</span>
          <Button variant="secondary" type="button" onClick={logout}>
            Sair
          </Button>
        </div>
      )}
    </header>
  );
}
