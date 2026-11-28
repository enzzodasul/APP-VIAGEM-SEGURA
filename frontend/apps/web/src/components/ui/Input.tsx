import type { InputHTMLAttributes } from "react";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export function Input({ label, id, error, ...props }: InputProps) {
  const inputId = id ?? label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div className="vs-field">
      <label className="vs-label" htmlFor={inputId}>
        {label}
      </label>
      <input id={inputId} className="vs-input" {...props} />
      {error && <span style={{ color: "var(--vs-color-danger)", fontSize: 12 }}>{error}</span>}
    </div>
  );
}
