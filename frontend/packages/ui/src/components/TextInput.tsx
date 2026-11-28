import React from "react";
import "../theme.css";

export const TextInput: React.FC<React.InputHTMLAttributes<HTMLInputElement>> = (props) => (
  <input className="vs-input" {...props} />
);
