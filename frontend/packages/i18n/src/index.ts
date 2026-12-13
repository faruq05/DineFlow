/**
 * English and Bangla. The English text is the key, so a missing translation shows English.
 * `tr("Table {0}", "T1")` fills numbered slots after translating.
 */
import { bn } from "./bn";

export type Lang = "en" | "bn";
const KEY = "dineflow.lang";
const DEFAULT_KEY = "dineflow.lang.default";

const saved = (key = KEY): Lang | null => {
  try { const v = localStorage.getItem(key); return v === "en" || v === "bn" ? v : null; } catch { return null; }
};
let lang: Lang = saved() ?? saved(DEFAULT_KEY) ?? "en";

export const getLang = () => lang;
export const localeFor = () => (lang === "bn" ? "bn-BD" : "en-BD");

/**
 * The restaurant's language, used until the person picks one. Some labels are built when the
 * app loads, so a change here reloads once, the same as picking a language.
 */
export function setDefaultLang(value: string | null | undefined) {
  if (saved()) return;
  const next: Lang = value === "bn" ? "bn" : "en";
  if (next === lang) return;
  lang = next;
  try {
    localStorage.setItem(DEFAULT_KEY, next);
    if (localStorage.getItem(DEFAULT_KEY) === next) window.location.reload();
  } catch { /* storage blocked: switch without reloading */ }
}

/** Saves the choice and reloads, so every screen, date and price switches together. */
export function chooseLang(value: Lang) {
  lang = value;
  try { localStorage.setItem(KEY, value); } catch { /* lasts for this page only */ }
  window.location.reload();
}

export function tr(text: string, ...args: unknown[]): string {
  const out = (lang === "bn" && Object.prototype.hasOwnProperty.call(bn, text) ? bn[text]! : text);
  return args.length ? out.replace(/\{(\d+)\}/g, (slot, i) => (Number(i) < args.length ? String(args[Number(i)]) : slot)) : out;
}

if (typeof document !== "undefined") document.documentElement.lang = lang;
