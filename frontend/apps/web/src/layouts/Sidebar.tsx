import { NavLink } from "react-router-dom";
import { APP_ROUTES } from "../routes/routes";
import { useAuth } from "../contexts/AuthContext";

export function Sidebar() {
  const { hasRole } = useAuth();
  const navItems = APP_ROUTES.filter((r) => r.path !== "/login" && hasRole(r.allowedRoles));

  return (
    <aside className="vs-sidebar" aria-label="Navegação principal">
      <div style={{ padding: "4px 10px 14px", fontWeight: 700, fontSize: 16, color: "var(--vs-color-primary)" }}>
        Viagem Segura
      </div>
      {navItems.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) => `vs-nav-link ${isActive ? "active" : ""}`}
        >
          {item.label}
        </NavLink>
      ))}
    </aside>
  );
}
