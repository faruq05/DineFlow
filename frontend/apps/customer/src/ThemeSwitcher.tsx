import { useState } from "react";
import { presets, useTheme } from "@dineflow/theme";
import { Sheet, Chip } from "@dineflow/ui";

/** Demo-only: previews how a restaurant's theme JSON restyles everything. */
export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Preview themes" className="fixed bottom-24 right-4 z-30 grid size-11 place-items-center rounded-full bg-surface text-lg shadow-pop border border-line cursor-pointer">🎨</button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Preview a restaurant theme">
        <p className="mb-3 text-sm text-muted">Demo only. In production the theme comes from the restaurant's branding settings.</p>
        <div className="flex flex-wrap gap-2">
          {presets.map((p) => (
            <Chip key={p.id} pressed={theme.id === p.id} onClick={() => setTheme(p)}>{p.name}</Chip>
          ))}
        </div>
      </Sheet>
    </>
  );
}
