import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "@dineflow/theme";
import { ToastProvider } from "@dineflow/ui";
import { App } from "./App";
import { ResetPassword } from "./Login";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider persist>
      <ToastProvider>
        {window.location.pathname === "/reset-password" ? <ResetPassword /> : <App />}
      </ToastProvider>
    </ThemeProvider>
  </StrictMode>,
);
