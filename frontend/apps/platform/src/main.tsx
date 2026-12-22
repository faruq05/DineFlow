import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, platformPine } from "@dineflow/theme";
import { ToastProvider } from "@dineflow/ui";
import { App } from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* The design-system default; the owner can change it in Settings > Appearance. */}
    <ThemeProvider persist initial={platformPine}>
      <ToastProvider>
        <App />
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
