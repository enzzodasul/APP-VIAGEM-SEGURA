import type { ReactNode } from "react";
import { Button } from "./Button";

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="vs-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="vs-modal">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h3 style={{ margin: 0 }}>{title}</h3>
          <Button variant="secondary" type="button" onClick={onClose} aria-label="Fechar modal">
            Fechar
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
