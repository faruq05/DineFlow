import { tr } from "@dineflow/i18n";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider, defaultTheme, mergeTheme } from "@dineflow/theme";
import { Button, LangSwitch, StateScreen, ToastProvider } from "@dineflow/ui";
import { ApiError } from "./api";
import { App } from "./App";
import { CartProvider } from "./cart";
import { loadMenu, MenuProvider, tokenFromPath, type MenuData } from "./data";
import "./index.css";

const token = tokenFromPath(window.location.pathname);

/** Ordering starts at a table, so without a table's QR link there is no menu to show. */
function ScanFirst() {
  return (
    <StateScreen icon="qr" title={tr("Scan your table’s QR code to order")} action={<LangSwitch />}>
      {tr("Point your phone camera at the code on your table. Ask a member of staff if you cannot find it.")}
    </StateScreen>
  );
}

function Root({ token }: { token: string }) {
  const [data, setData] = useState<MenuData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => { loadMenu(token).then(setData, setError); }, [token]);

  if (!data) {
    if (!error) return <StateScreen busy icon="table" title={tr("Setting your table")}>{tr("Loading the menu…")}</StateScreen>;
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
    // A diner sees the restaurant's saved look.
    <ThemeProvider persist={false} initial={data.theme ? mergeTheme(defaultTheme, data.theme) : defaultTheme}>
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

createRoot(document.getElementById("root")!).render(<StrictMode>{token ? <Root token={token} /> : <ScanFirst />}</StrictMode>);
