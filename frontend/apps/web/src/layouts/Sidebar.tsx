import { NavLink } from "react-router-dom";
import { APP_ROUTES, type NavSection } from "../routes/routes";
import { useAuth } from "../contexts/AuthContext";

const SECTIONS: NavSection[] = ["VISÃO GERAL", "OPERAÇÃO", "GESTÃO", "SISTEMA"];

export function Sidebar() {
  const { hasRole } = useAuth();
  const navItems = APP_ROUTES.filter((r) => r.path !== "/login" && hasRole(r.allowedRoles));

  return (
    <aside className="vs-sidebar" aria-label="Navegação principal">
      <div
        style={{
          padding: "8px 12px 16px",
          marginBottom: 8,
          borderBottom: "1px solid var(--vs-color-border)",
          display: "flex",
          alignItems: "center",
          gap: 10,
        }}
      >
        <span
          style={{
            width: 10,
            height: 10,
            borderRadius: "50%",
            background: "#0284c7",
            boxShadow: "0 0 8px rgba(2, 132, 199, 0.5)",
          }}
        />
        <span style={{ fontWeight: 700, fontSize: 15, letterSpacing: "0.03em", color: "#0f172a" }}>
          VIAGEM RASTREADA
        </span>
      </div>

      {SECTIONS.map((section) => {
        const items = navItems.filter((item) => item.section === section);
        if (items.length === 0) return null;

        return (
          <div key={section} style={{ marginBottom: 12 }}>
            <div
              style={{
                padding: "4px 12px",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.06em",
                color: "var(--vs-color-muted)",
              }}
            >
              {section}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              {items.map((item) => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `vs-nav-link ${isActive ? "active" : ""}`}
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
