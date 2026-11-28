import type { ReactNode } from "react";

export function Card({ title, actions, children }: { title?: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="vs-card">
      {(title || actions) && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 12 }}>
          {title && <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}
