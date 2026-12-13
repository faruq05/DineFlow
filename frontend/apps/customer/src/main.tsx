import { tr } from "@dineflow/i18n";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, defaultTheme, mergeTheme } from "@dineflow/theme";
import { Button, StateScreen, ToastProvider } from "@dineflow/ui";
import { ApiError } from "./api";
import { App } from "./App";
import { CartProvider } from "./cart";
import { demoData, loadMenu, loadPublicPage, MenuProvider, slugFromPath, tokenFromPath, type MenuData } from "./data";
import { PublicPage } from "./screens/PublicPage";
import "./index.css";

const token = tokenFromPath(window.location.pathname);
const slug = slugFromPath(window.location.pathname);

function Root() {
  const [data, setData] = useState<MenuData | null>(token || slug ? null : demoData);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    if (token) loadMenu(token).then(setData, setError);
    else if (slug) loadPublicPage(slug).then(setData, setError);
  }, []);

  if (!data) {
    if (!error) return <StateScreen busy icon="table" title={slug ? tr("Opening the menu") : tr("Setting your table")}>{tr("Loading the menu…")}</StateScreen>;
    if (slug && error instanceof ApiError && error.status === 404) {
      return <StateScreen icon="table" title={tr("Page not found")}>{tr("There is no restaurant page at this address.")}</StateScreen>;
    }
    if (error instanceof ApiError && error.status === 404) {
      return <StateScreen icon="qr" title={tr("This QR code isn’t active")}>{tr("Please ask a member of staff for the code on your table.")}</StateScreen>;
    }
    return (
      <StateScreen icon="bell" title={tr("We couldn’t load the menu")} action={<Button onClick={() => window.location.reload()}>{tr("Try again")}</Button>}>
        {error.message}
      </StateScreen>
    );
  }
  return (
    // A diner sees the restaurant's saved look; only the demo preview keeps local theme edits.
    <ThemeProvider persist={!token && !slug} initial={data.theme ? mergeTheme(defaultTheme, data.theme) : defaultTheme}>
      <ToastProvider>
        <MenuProvider value={data}>
          {slug ? <PublicPage /> : (
            <CartProvider>
              <App />
            </CartProvider>
          )}
        </MenuProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Root /></StrictMode>);
