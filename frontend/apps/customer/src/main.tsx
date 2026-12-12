import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, defaultTheme, mergeTheme } from "@dineflow/theme";
import { ToastProvider } from "@dineflow/ui";
import { App } from "./App";
import { CartProvider } from "./cart";
import { demoData, loadMenu, MenuProvider, tokenFromPath, type MenuData } from "./data";
import "./index.css";

const token = tokenFromPath(window.location.pathname);

function Root() {
  const [data, setData] = useState<MenuData | null>(token ? null : demoData);
  const [error, setError] = useState("");
  useEffect(() => {
    if (token) loadMenu(token).then(setData, (e: Error) => setError(e.message));
  }, []);

  if (!data) {
    return <p role={error ? "alert" : "status"} className="grid min-h-dvh place-items-center p-6 text-center text-muted">{error || "Loading the menu…"}</p>;
  }
  return (
    // A diner sees the restaurant's saved look; only the demo preview keeps local theme edits.
    <ThemeProvider persist={!token} initial={data.theme ? mergeTheme(defaultTheme, data.theme) : defaultTheme}>
      <ToastProvider>
        <MenuProvider value={data}>
          <CartProvider>
            <App />
          </CartProvider>
        </MenuProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
