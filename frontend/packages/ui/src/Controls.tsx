import { useEffect, useId, useState, type ReactNode } from "react";
import { cx } from "./cx";

/** Segmented single-choice control (radio group semantics). */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex w-full rounded-full border border-line bg-bg/60 p-1">
      {options.map((o) => (
        <button
          key={o.value} type="button" role="radio" aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx("h-8 flex-1 rounded-full px-3 text-sm transition cursor-pointer",
            o.value === value ? "bg-primary text-primary-fg shadow-card" : "text-muted hover:text-fg")}
        >{o.label}</button>
      ))}
    </div>
  );
}

export function Select({ label, value, options, onChange }: {
  label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}
        className="h-10 rounded-md border border-line bg-surface px-3 text-sm cursor-pointer hover:border-muted focus:border-primary">
        {value === "custom" && <option value="custom">Custom</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

export function Range({ label, value, min, max, step = 1, unit = "", onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      <span className="flex justify-between">{label}<span className="font-normal text-muted tabular-nums">{value}{unit}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="accent-[var(--df-primary)] cursor-pointer" />
    </label>
  );
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const full = (h: string) => (h.length === 4 ? "#" + h.slice(1).split("").map((c) => c + c).join("") : h);

/** Color picker + hex field. Typing is free-form; only valid hex values are committed. */
export function ColorField({ label, value, onChange, swatches }: {
  label: string; value: string; onChange: (hex: string) => void; swatches?: string[];
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const invalid = !HEX.test(draft);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-2">
        <input type="color" aria-label={`${label} picker`} value={full(HEX.test(value) ? value : "#000000")}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-1" />
        <input id={id} value={draft} spellCheck={false} aria-invalid={invalid || undefined}
          onChange={(e) => { setDraft(e.target.value); if (HEX.test(e.target.value)) onChange(full(e.target.value)); }}
          className={cx("h-10 min-w-0 flex-1 rounded-md border bg-surface px-3 font-mono text-sm", invalid ? "border-danger" : "border-line focus:border-primary")} />
      </div>
      {swatches && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} suggestions`}>
          {swatches.map((s) => (
            <button key={s} type="button" onClick={() => onChange(s)} aria-label={`Use ${s}`}
              style={{ background: s }}
              className={cx("size-6 rounded-full border border-line transition hover:scale-110 cursor-pointer", s.toLowerCase() === value.toLowerCase() && "ring-2 ring-offset-2 ring-primary ring-offset-surface")} />
          ))}
        </div>
      )}
      {invalid && <p className="text-xs text-danger" role="alert">Use a hex color like #6d28d9</p>}
    </div>
  );
}
