import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, defaultTheme, mergeTheme } from "@dineflow/theme";
import { Button, StateScreen, ToastProvider } from "@dineflow/ui";
import { ApiError } from "./api";
import { App } from "./App";
import { CartProvider } from "./cart";
import { demoData, loadMenu, MenuProvider, tokenFromPath, type MenuData } from "./data";
import "./index.css";

const token = tokenFromPath(window.location.pathname);

function Root() {
  const [data, setData] = useState<MenuData | null>(token ? null : demoData);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    if (token) loadMenu(token).then(setData, setError);
  }, []);

  if (!data) {
    if (!error) return <StateScreen busy icon="table" title="Setting your table">Loading the menu…</StateScreen>;
    if (error instanceof ApiError && error.status === 404) {
      return <StateScreen icon="qr" title="This QR code isn’t active">Please ask a member of staff for the code on your table.</StateScreen>;
    }
    return (
      <StateScreen icon="bell" title="We couldn’t load the menu" action={<Button onClick={() => window.location.reload()}>Try again</Button>}>
        {error.message}
      </StateScreen>
    );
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
