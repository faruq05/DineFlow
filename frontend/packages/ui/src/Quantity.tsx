export function Quantity({ value, onChange, min = 0, max = 99, label }: {
  value: number; onChange: (n: number) => void; min?: number; max?: number; label: string;
}) {
  const btn = "grid size-8 place-items-center rounded-full border border-line bg-surface text-lg leading-none transition hover:border-primary hover:text-primary disabled:opacity-40 cursor-pointer active:scale-90";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center gap-3">
      <button type="button" className={btn} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Decrease ${label}`}>−</button>
      <output aria-live="polite" className="w-5 text-center text-sm font-semibold tabular-nums">{value}</output>
      <button type="button" className={btn} onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`Increase ${label}`}>+</button>
    </div>
  );
}
