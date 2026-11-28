import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "info" | "success" | "warning" | "danger";

export function Badge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  const cls = tone === "neutral" ? "vs-badge" : `vs-badge vs-badge-${tone}`;
  return <span className={cls}>{children}</span>;
}
