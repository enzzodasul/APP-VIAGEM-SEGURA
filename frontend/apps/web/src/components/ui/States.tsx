import { Button } from "./Button";

export function Loading({ label = "Carregando..." }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" style={{ padding: 24, color: "var(--vs-color-muted)" }}>
      {label}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div style={{ padding: 24, textAlign: "center", color: "var(--vs-color-muted)" }}>
      <p style={{ margin: 0, fontWeight: 600, color: "var(--vs-color-text)" }}>{title}</p>
      {description && <p style={{ margin: "6px 0 0", fontSize: 14 }}>{description}</p>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" style={{ padding: 16, borderRadius: 8, background: "#fee2e2", color: "var(--vs-color-danger)" }}>
      <p style={{ margin: 0, fontWeight: 600 }}>{message}</p>
      {onRetry && (
        <div style={{ marginTop: 10 }}>
          <Button variant="secondary" type="button" onClick={onRetry}>
            Tentar novamente
          </Button>
        </div>
      )}
    </div>
  );
}
