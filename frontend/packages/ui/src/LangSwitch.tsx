import { chooseLang, getLang } from "@dineflow/i18n";
import { cx } from "./cx";

/** English / বাংলা. Uses the current text colour, so it sits on light and dark headers alike. */
export function LangSwitch({ className }: { className?: string }) {
  const lang = getLang();
  const other = lang === "bn" ? "en" : "bn";
  return (
    <button type="button" lang={other} onClick={() => chooseLang(other)} aria-label={other === "bn" ? "বাংলায় দেখুন" : "Switch to English"}
      className={cx("h-9 shrink-0 cursor-pointer rounded-full border border-current/25 px-3 text-xs font-semibold hover:border-current/60", className)}>
      {other === "bn" ? "বাংলা" : "English"}
    </button>
  );
}
