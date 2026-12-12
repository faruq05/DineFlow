import { useEffect, useState, type ReactNode } from "react";
import { contrastRatio, defaultTheme, fontStacks, isHex, mergeTheme, presets, useTheme, type Theme } from "@dineflow/theme";
import { Button } from "./Button";
import { Chip } from "./Chip";
import { cx } from "./cx";
import { Icon } from "./Icon";
import { Tabs } from "./Tabs";
import { useToast } from "./Toast";

type ColorKey = keyof Theme["colors"];
const colorKeys: Array<[ColorKey, string]> = [
  ["primary", "Primary"], ["secondary", "Secondary"], ["accent", "Highlight"], ["background", "Background"],
  ["surface", "Surface"], ["foreground", "Text"], ["muted", "Muted text"], ["border", "Border"],
];
const fonts: Array<[string, string]> = [
  [fontStacks.modern, "Modern"], [fontStacks.editorial, "Editorial"], [fontStacks.rounded, "Rounded"],
  [fontStacks.system, "System"], [fontStacks.mono, "Mono"],
];

/** Every control that changes how the app looks. Writes theme tokens only. */
export function AppearanceControls() {
  const { theme, setTheme, patchTheme } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState("theme");
  const [json, setJson] = useState("");
  const ratio = contrastRatio(theme.colors.foreground, theme.colors.background);

  function applyJson() {
    try {
      setTheme(mergeTheme(theme, JSON.parse(json)));
      setJson("");
      toast("Theme applied");
    } catch {
      toast("That JSON isn't valid");
    }
  }

  return (
    <div className="grid gap-4">
      <Tabs label="Appearance sections" value={tab} onChange={setTab} className="flex-wrap"
        items={[{ id: "theme", label: "Themes" }, { id: "colors", label: "Colors" }, { id: "type", label: "Type" }, { id: "shape", label: "Shape" }, { id: "json", label: "JSON" }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="grid gap-3">
        {tab === "theme" && (
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Theme presets">
            {presets.map((p) => (
              <button key={p.id} aria-pressed={theme.id === p.id} onClick={() => setTheme(p)}
                className={cx("grid gap-2 rounded-md border p-3 text-left text-sm font-semibold transition cursor-pointer", theme.id === p.id ? "border-primary ring-2 ring-primary/40" : "border-line hover:border-primary")}
                style={{ background: p.colors.background, color: p.colors.foreground }}>
                <span className="flex gap-1">
                  {[p.colors.primary, p.colors.secondary, p.colors.accent, p.colors.surface].map((c, i) => (
                    <span key={i} className="size-5 rounded-full border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                {p.name}
              </button>
            ))}
          </div>
        )}
        {tab === "colors" && (
          <>
            {colorKeys.map(([k, label]) => <ColorRow key={k} label={label} value={theme.colors[k] ?? "#000000"} onChange={(v) => patchTheme({ colors: { [k]: v } })} />)}
            <p role="status" className={cx("text-xs", ratio >= 4.5 ? "text-success" : "text-danger")}>
              Text contrast {ratio.toFixed(1)}:1 {ratio >= 4.5 ? "(passes WCAG AA)" : "(too low; aim for 4.5:1)"}
            </p>
          </>
        )}
        {tab === "type" && (
          <>
            <Group label="Heading font">
              {fonts.map(([stack, name]) => <Chip key={name} pressed={theme.typography.fontDisplay === stack} onClick={() => patchTheme({ typography: { fontDisplay: stack } })}>{name}</Chip>)}
            </Group>
            <Group label="Body font">
              {fonts.map(([stack, name]) => <Chip key={name} pressed={theme.typography.fontSans === stack} onClick={() => patchTheme({ typography: { fontSans: stack } })}>{name}</Chip>)}
            </Group>
            <Range label="Base text size" value={theme.typography.baseSize} min={14} max={20} unit="px" onChange={(v) => patchTheme({ typography: { baseSize: v } })} />
            <Range label="Heading weight" value={theme.typography.headingWeight} min={400} max={800} step={50} onChange={(v) => patchTheme({ typography: { headingWeight: v } })} />
          </>
        )}
        {tab === "shape" && (
          <>
            <Range label="Corner radius" value={theme.radius} min={0} max={28} unit="px" onChange={(v) => patchTheme({ radius: v })} />
            <Range label="Spacing" value={theme.density} min={0.85} max={1.2} step={0.05} unit="×" onChange={(v) => patchTheme({ density: v })} />
            <Range label="Border width" value={theme.borderWidth} min={0} max={3} unit="px" onChange={(v) => patchTheme({ borderWidth: v })} />
            <Range label="Glass blur" value={theme.glass.blur} min={0} max={40} unit="px" onChange={(v) => patchTheme({ glass: { blur: v } })} />
            <Range label="Glass opacity" value={Math.round(theme.glass.opacity * 100)} min={30} max={100} step={5} unit="%" onChange={(v) => patchTheme({ glass: { opacity: v / 100 } })} />
            <Group label="Shadows">
              {(["flat", "soft", "lifted"] as const).map((e) => <Chip key={e} pressed={theme.elevation === e} onClick={() => patchTheme({ elevation: e })}>{e}</Chip>)}
            </Group>
          </>
        )}
        {tab === "json" && (
          <>
            <textarea aria-label="Theme JSON" className="h-56 rounded-md border border-line bg-bg p-3 font-mono text-xs"
              value={json || JSON.stringify(theme, null, 2)} onChange={(e) => setJson(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(JSON.stringify(theme, null, 2)); toast("Theme JSON copied"); }}>Copy</Button>
              <Button size="sm" disabled={!json} onClick={applyJson}>Apply pasted JSON</Button>
            </div>
          </>
        )}
      </div>
      <Button size="sm" variant="ghost" onClick={() => setTheme(defaultTheme)}>Reset to default</Button>
    </div>
  );
}

/** Non-modal drawer, so changes stay visible behind it. */
export function AppearancePanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <aside aria-label="Appearance" className="df-glass df-drawer-in fixed inset-x-2 bottom-2 z-50 flex max-h-[62dvh] flex-col rounded-lg sm:inset-x-auto sm:right-3 sm:top-3 sm:bottom-3 sm:max-h-none sm:w-80">
      <header className="flex items-center justify-between px-4 pt-4">
        <h2 className="text-lg">Appearance</h2>
        <button onClick={onClose} aria-label="Close appearance panel" className="grid size-8 place-items-center rounded-full hover:bg-line/60 cursor-pointer"><Icon name="close" size={16} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-4"><AppearanceControls /></div>
    </aside>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="flex items-center gap-3 text-sm">
      <input type="color" aria-label={`${label} picker`} value={value} onChange={(e) => onChange(e.target.value)}
        className="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-1" />
      <span className="flex-1 font-medium">{label}</span>
      <input aria-label={`${label} hex`} value={text} spellCheck={false}
        onChange={(e) => { setText(e.target.value); if (isHex(e.target.value) && e.target.value.length === 7) onChange(e.target.value); }}
        onBlur={() => setText(value)}
        className="h-9 w-24 rounded-md border border-line bg-surface px-2 font-mono text-xs" />
    </div>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-2" role="group" aria-label={label}>
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Range({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      <span className="flex justify-between">{label}<span className="text-muted">{value}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-primary" />
    </label>
  );
}
