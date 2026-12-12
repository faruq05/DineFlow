import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { applyTheme, mergeTheme } from "./apply";
import { defaultTheme } from "./presets";
import type { Theme, ThemePatch } from "./types";

interface ThemeCtx {
  theme: Theme;
  /** What the API served (the tenant's saved theme); `reset` returns to it. */
  initial: Theme;
  setTheme: (t: Theme) => void;
  patchTheme: (p: ThemePatch) => void;
  reset: () => void;
}

const Ctx = createContext<ThemeCtx | null>(null);
const KEY = "dineflow.theme.v2";

function load(initial: Theme, persist: boolean): Theme {
  if (!persist) return initial;
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? mergeTheme(initial, JSON.parse(raw)) : initial;
  } catch {
    return initial;
  }
}

/**
 * `initial` is what the API serves for the tenant (or the platform default).
 * `persist` keeps local customizations in localStorage (the customization panel uses it).
 */
export function ThemeProvider({ initial = defaultTheme, persist = false, children }: { initial?: Theme; persist?: boolean; children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => load(initial, persist));

  useEffect(() => {
    applyTheme(theme);
    if (persist) localStorage.setItem(KEY, JSON.stringify(theme));
  }, [theme, persist]);

  const value = useMemo<ThemeCtx>(() => ({
    theme, initial, setTheme,
    patchTheme: (p) => setTheme((t) => mergeTheme(t, p)),
    reset: () => { setTheme(initial); if (persist) localStorage.removeItem(KEY); },
  }), [theme, initial, persist]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside <ThemeProvider>");
  return v;
}
