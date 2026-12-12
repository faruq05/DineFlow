import { useState } from "react";
import { contrastRatio, FONT_OPTIONS, fontIdOf, font, isHex, mergeTheme, presets, setMode, useTheme, type Theme } from "@dineflow/theme";
import { Button } from "./Button";
import { ColorField, Range, Segmented, Select } from "./Controls";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { Tabs } from "./Tabs";
import { useToast } from "./Toast";
import { cx } from "./cx";

const BRAND_SWATCHES = ["#6d28d9", "#6a47e0", "#2e2f78", "#0d9488", "#fb923c", "#e5484d", "#bef264", "#15150d", "#d6409f", "#2563eb"];

/**
 * Customization panel: edits the live theme. Every change is written to CSS variables,
 * so the whole app restyles immediately. Output is the theme JSON a restaurant stores.
 */
export function ThemePanel({ className }: { className?: string }) {
  const { theme, setTheme, patchTheme, reset } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState("look");
  const [json, setJson] = useState<string | null>(null);
  const c = theme.colors;

  const textRatio = contrastRatio(c.foreground, c.background);
  const btnRatio = contrastRatio(theme.colors.primaryForeground ?? (contrastRatio(c.primary, "#fff") >= contrastRatio(c.primary, "#111") ? "#ffffff" : "#111111"), c.primary);

  return (
    <div className={cx("grid gap-4", className)}>
      <Tabs wrap label="Customization sections" value={tab} onChange={setTab}
        items={[{ id: "look", label: "Look" }, { id: "colors", label: "Colors" }, { id: "type", label: "Type" }, { id: "shape", label: "Shape" }, { id: "json", label: "JSON" }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="grid gap-4">
        {tab === "look" && (
          <>
            <div>
              <p className="mb-2 text-sm font-medium">Presets</p>
              <div className="grid grid-cols-2 gap-2">
                {presets.map((p) => (
                  <button key={p.id} type="button" onClick={() => setTheme(p)} aria-pressed={theme.id === p.id}
                    className={cx("rounded-md border p-2 text-left transition cursor-pointer", theme.id === p.id ? "border-primary ring-2 ring-primary/30" : "border-line hover:border-muted")}>
                    <span className="flex h-9 overflow-hidden rounded-sm border border-line" aria-hidden>
                      {[p.colors.background, p.colors.primary, p.colors.secondary, p.colors.accent].map((col, i) => <span key={i} className="flex-1" style={{ background: col }} />)}
                    </span>
                    <span className="mt-1.5 flex items-center justify-between text-sm font-medium">{p.name}<span className="text-xs font-normal text-muted">{p.mode}</span></span>
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Mode</p>
              <Segmented label="Color mode" value={theme.mode} onChange={(m) => setTheme(setMode(theme, m))}
                options={[{ value: "light", label: "☀ Light" }, { value: "dark", label: "☾ Dark" }]} />
            </div>
          </>
        )}

        {tab === "colors" && (
          <>
            <ColorField label="Primary color" value={c.primary} swatches={BRAND_SWATCHES} onChange={(v) => patchTheme({ colors: { primary: v } })} />
            <ColorField label="Secondary color" value={c.secondary} swatches={BRAND_SWATCHES} onChange={(v) => patchTheme({ colors: { secondary: v } })} />
            <ColorField label="Accent color" value={c.accent} onChange={(v) => patchTheme({ colors: { accent: v } })} />
            <details className="rounded-md border border-line p-3">
              <summary className="cursor-pointer text-sm font-medium">Surfaces and text</summary>
              <div className="mt-3 grid gap-3">
                <ColorField label="Background" value={c.background} onChange={(v) => patchTheme({ colors: { background: v } })} />
                <ColorField label="Surface (cards)" value={c.surface} onChange={(v) => patchTheme({ colors: { surface: v } })} />
                <ColorField label="Text" value={c.foreground} onChange={(v) => patchTheme({ colors: { foreground: v } })} />
                <ColorField label="Muted text" value={c.muted} onChange={(v) => patchTheme({ colors: { muted: v } })} />
                <ColorField label="Borders" value={c.border} onChange={(v) => patchTheme({ colors: { border: v } })} />
              </div>
            </details>
            <ul className="grid gap-1 text-xs" aria-label="Contrast checks">
              <li className={textRatio >= 4.5 ? "text-success" : "text-danger"} role="status">Text on background {textRatio.toFixed(1)}:1 {textRatio >= 4.5 ? "passes AA" : "is too low (aim for 4.5:1)"}</li>
              <li className={btnRatio >= 4.5 ? "text-success" : "text-danger"}>Button text on primary {btnRatio.toFixed(1)}:1 {btnRatio >= 4.5 ? "passes AA" : "is too low"}</li>
            </ul>
          </>
        )}

        {tab === "type" && (
          <>
            <Select label="Heading font" value={fontIdOf(theme.typography.fontDisplay)} options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.name }))}
              onChange={(id) => patchTheme({ typography: { fontDisplay: font(id) } })} />
            <Select label="Body font" value={fontIdOf(theme.typography.fontSans)} options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.name }))}
              onChange={(id) => patchTheme({ typography: { fontSans: font(id) } })} />
            <Range label="Base text size" value={theme.typography.baseSize} min={14} max={20} unit="px" onChange={(v) => patchTheme({ typography: { baseSize: v } })} />
            <Range label="Heading weight" value={theme.typography.headingWeight} min={400} max={800} step={50} onChange={(v) => patchTheme({ typography: { headingWeight: v } })} />
            <p className="rounded-md border border-line p-3">
              <span className="block text-xl" style={{ fontFamily: "var(--df-font-display)", fontWeight: "var(--df-heading-weight)" }}>Fresh, made to order</span>
              <span className="text-sm text-muted">The quick brown fox orders the daily special.</span>
            </p>
          </>
        )}

        {tab === "shape" && (
          <>
            <Range label="Corner radius" value={theme.radius} min={0} max={28} unit="px" onChange={(v) => patchTheme({ radius: v })} />
            <Range label="Spacing density" value={theme.density} min={0.85} max={1.2} step={0.05} unit="×" onChange={(v) => patchTheme({ density: v })} />
            <Range label="Border width" value={theme.borderWidth} min={0} max={3} step={0.5} unit="px" onChange={(v) => patchTheme({ borderWidth: v })} />
            <Range label="Glass blur" value={theme.glass.blur} min={0} max={40} unit="px" onChange={(v) => patchTheme({ glass: { blur: v } })} />
            <Range label="Glass transparency" value={Math.round((1 - theme.glass.opacity) * 100)} min={0} max={70} step={5} unit="%" onChange={(v) => patchTheme({ glass: { opacity: 1 - v / 100 } })} />
            <div className="grid gap-1.5">
              <p className="text-sm font-medium">Shadows</p>
              <Segmented<Theme["elevation"]> label="Shadow style" value={theme.elevation} onChange={(v) => patchTheme({ elevation: v })}
                options={[{ value: "flat", label: "Flat" }, { value: "soft", label: "Soft" }, { value: "lifted", label: "Lifted" }]} />
            </div>
          </>
        )}

        {tab === "json" && (
          <>
            <textarea aria-label="Theme JSON" spellCheck={false}
              className="h-60 rounded-md border border-line bg-bg p-3 font-mono text-xs"
              value={json ?? JSON.stringify(theme, null, 2)} onChange={(e) => setJson(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(JSON.stringify(theme, null, 2)); toast("Theme JSON copied"); }}>Copy</Button>
              <Button size="sm" onClick={() => {
                try {
                  const parsed = JSON.parse(json ?? "");
                  if (parsed.colors && Object.values(parsed.colors).some((v) => typeof v === "string" && v.startsWith("#") && !isHex(v))) throw new Error("bad color");
                  setTheme(mergeTheme(theme, parsed)); setJson(null); toast("Theme applied");
                } catch { toast("That JSON isn't valid"); }
              }}>Apply pasted JSON</Button>
            </div>
          </>
        )}
      </div>
      <Button variant="ghost" size="sm" onClick={() => { reset(); setJson(null); toast("Theme reset"); }}>Reset to restaurant default</Button>
    </div>
  );
}

/** Floating palette button that opens the customization panel from anywhere in the app. */
export function ThemeDrawer({ className, showLabel }: { className?: string; showLabel?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="glass" size={showLabel ? "md" : "icon"} aria-label="Customize appearance" aria-haspopup="dialog" onClick={() => setOpen(true)} className={className}>
        <Icon name="palette" size={20} />{showLabel && "Customize"}
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Customize appearance" side="right">
        <p className="mb-4 text-sm text-muted">Changes apply instantly across the whole app and are saved on this device. In production the restaurant's saved theme is the default.</p>
        <ThemePanel />
      </Sheet>
    </>
  );
}
