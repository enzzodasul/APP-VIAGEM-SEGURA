import React from "react";
import "../theme.css";

type Variant = "info" | "success" | "warning" | "danger";

export const Badge: React.FC<{ variant?: Variant }> = ({
  children,
  variant = "info",
}) => (
  <span className={`vs-badge vs-badge-${variant}`}>{children}</span>
);
