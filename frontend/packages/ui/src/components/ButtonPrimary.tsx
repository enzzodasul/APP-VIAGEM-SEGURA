import React from "react";
import "../theme.css";

export const ButtonPrimary: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement>> = ({
  children,
  ...props
}) => (
  <button className="vs-btn vs-btn-primary" {...props}>
    {children}
  </button>
);
