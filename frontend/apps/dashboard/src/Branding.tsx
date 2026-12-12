import { useState } from "react";
import { contrastRatio, isHex, presets, useTheme, type Theme } from "@dineflow/theme";
import { Badge, Button, Card, Chip, Field, Tabs, useToast } from "@dineflow/ui";
import { formatMoney, menu } from "@dineflow/mocks";

const colorKeys: Array<[keyof Theme["colors"], string]> = [
  ["primary", "Primary"], ["accent", "Accent"], ["background", "Background"], ["surface", "Surface"], ["foreground", "Text"], ["muted", "Muted text"], ["border", "Border"],
];
const fonts: Array<[string, string]> = [
  ["Inter, ui-sans-serif, system-ui, sans-serif", "Inter"],
  ["'Iowan Old Style', 'Palatino Linotype', Georgia, serif", "Serif"],
  ["ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif", "Rounded"],
  ["ui-monospace, 'SF Mono', Menlo, monospace", "Mono"],
];

/** Restaurant branding editor. Output is the tenant theme JSON the backend will store. */
export function Branding() {
  const { theme, setTheme, patchTheme } = useTheme();
  const toast = useToast();
  const [tab, setTab] = useState("colors");
  const [json, setJson] = useState("");

  const ratio = contrastRatio(theme.colors.foreground, theme.colors.background);

  return (
    <section aria-labelledby="brand-h" className="grid gap-6 xl:grid-cols-[22rem_1fr]">
      <div className="grid content-start gap-4">
        <div>
          <h1 id="brand-h" className="text-2xl">Branding</h1>
          <p className="text-sm text-muted">Changes apply instantly. No code changes per restaurant.</p>
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Start from a preset">
          {presets.map((p) => <Chip key={p.id} pressed={theme.id === p.id} onClick={() => setTheme(p)}>{p.name}</Chip>)}
        </div>
        <Tabs label="Branding sections" value={tab} onChange={setTab}
          items={[{ id: "colors", label: "Colors" }, { id: "type", label: "Type" }, { id: "shape", label: "Shape" }, { id: "export", label: "JSON" }]} />

        <Card className="grid gap-3 p-4" role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "colors" && (
            <>
              {colorKeys.map(([k, label]) => (
                <div key={k} className="flex items-end gap-2">
                  <input type="color" aria-label={`${label} picker`} value={theme.colors[k] ?? "#000000"}
                    onChange={(e) => patchTheme({ colors: { [k]: e.target.value } })} className="h-10 w-12 cursor-pointer rounded-md border border-line bg-transparent p-1" />
                  <Field className="flex-1" label={label} value={theme.colors[k] ?? ""}
                    error={isHex(theme.colors[k] ?? "") ? undefined : "Use a hex color like #7c3aed"}
                    onChange={(e) => isHex(e.target.value) ? patchTheme({ colors: { [k]: e.target.value } }) : undefined} />
                </div>
              ))}
              <p className={ratio >= 4.5 ? "text-xs text-success" : "text-xs text-danger"} role="status">
                Text contrast {ratio.toFixed(1)}:1 {ratio >= 4.5 ? "(passes WCAG AA)" : "(too low; aim for 4.5:1)"}
              </p>
            </>
          )}
          {tab === "type" && (
            <>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Font style">
                {fonts.map(([stack, name]) => (
                  <Chip key={name} pressed={theme.typography.fontDisplay === stack} onClick={() => patchTheme({ typography: { fontDisplay: stack, fontSans: name === "Serif" ? fonts[0]![0] : stack } })}>{name}</Chip>
                ))}
              </div>
              <Range label="Base text size" value={theme.typography.baseSize} min={14} max={20} unit="px" onChange={(v) => patchTheme({ typography: { baseSize: v } })} />
              <Range label="Heading weight" value={theme.typography.headingWeight} min={400} max={800} step={50} onChange={(v) => patchTheme({ typography: { headingWeight: v } })} />
            </>
          )}
          {tab === "shape" && (
            <>
              <Range label="Corner radius" value={theme.radius} min={0} max={28} unit="px" onChange={(v) => patchTheme({ radius: v })} />
              <Range label="Density" value={theme.density} min={0.85} max={1.2} step={0.05} onChange={(v) => patchTheme({ density: v })} />
              <div className="flex gap-2" role="group" aria-label="Elevation">
                {(["flat", "soft", "lifted"] as const).map((e) => <Chip key={e} pressed={theme.elevation === e} onClick={() => patchTheme({ elevation: e })}>{e}</Chip>)}
              </div>
            </>
          )}
          {tab === "export" && (
            <>
              <textarea aria-label="Theme JSON" className="h-56 rounded-md border border-line bg-bg p-3 font-mono text-xs"
                value={json || JSON.stringify(theme, null, 2)} onChange={(e) => setJson(e.target.value)} />
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard?.writeText(JSON.stringify(theme, null, 2)); toast("Theme JSON copied"); }}>Copy</Button>
                <Button size="sm" onClick={() => { try { setTheme({ ...theme, ...JSON.parse(json) }); setJson(""); toast("Theme applied"); } catch { toast("That JSON isn't valid"); } }}>Apply pasted JSON</Button>
              </div>
            </>
          )}
        </Card>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Live preview</h2>
        <Card className="mx-auto max-w-sm overflow-hidden">
          <div className="bg-primary p-5 text-primary-fg">
            <p className="text-xs opacity-80">Table T4</p>
            <p className="text-xl font-display" style={{ fontFamily: "var(--df-font-display)" }}>The Urban Plate</p>
          </div>
          <div className="grid gap-3 p-4">
            <div className="flex gap-2"><Chip pressed onClick={() => {}}>Mains</Chip><Chip pressed={false} onClick={() => {}}>Drinks</Chip></div>
            {menu.slice(2, 5).map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-md border border-line p-2">
                <span className="grid size-12 place-items-center rounded-sm bg-primary/10 text-2xl">{m.emoji}</span>
                <div className="flex-1"><p className="text-sm font-medium">{m.name}</p><p className="text-xs text-muted">{formatMoney(m.price)}</p></div>
                <Badge tone="accent">New</Badge>
              </div>
            ))}
            <Button block>Place order</Button>
            <Button block variant="secondary">View bill</Button>
          </div>
        </Card>
      </div>
    </section>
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
