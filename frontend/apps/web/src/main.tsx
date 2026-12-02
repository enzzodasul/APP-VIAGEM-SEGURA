import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Import design system variables from UI package
import "../../../../frontend/packages/ui/src/theme.css";
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
