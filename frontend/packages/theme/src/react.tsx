import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { applyTheme, mergeTheme } from "./apply";
import { defaultTheme } from "./presets";
import type { Theme, ThemePatch } from "./types";

interface ThemeCtx {
  theme: Theme;
  /** What the server saved for the restaurant. `reset` returns to it. */
  initial: Theme;
  setTheme: (t: Theme) => void;
  patchTheme: (p: ThemePatch) => void;
  reset: () => void;
}

const Ctx = createContext<ThemeCtx | null>(null);
const KEY = "dineflow.theme.v3";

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
 * `initial` is the restaurant's saved theme (or the platform default).
 * `persist` keeps unpublished local edits in localStorage (the staff studio uses it).
 */
export function ThemeProvider({ initial = defaultTheme, persist = false, children }: { initial?: Theme; persist?: boolean; children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => load(initial, persist));
  const [base, setBase] = useState<Theme>(initial);

  // When the server theme arrives or changes, adopt it (unless there are local edits being persisted).
  useEffect(() => {
    setBase(initial);
    if (!persist) setTheme(initial);
  }, [initial, persist]);

  useEffect(() => {
    applyTheme(theme);
    if (persist) localStorage.setItem(KEY, JSON.stringify(theme));
  }, [theme, persist]);

  const value = useMemo<ThemeCtx>(() => ({
    theme, initial: base, setTheme,
    patchTheme: (p) => setTheme((t) => mergeTheme(t, p)),
    reset: () => { setTheme(base); if (persist) localStorage.removeItem(KEY); },
  }), [theme, base, persist]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useTheme must be used inside <ThemeProvider>");
  return v;
}
