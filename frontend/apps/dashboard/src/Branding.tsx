import { Badge, Button, Card, Chip, ThemePanel } from "@dineflow/ui";
import { formatMoney, menu } from "@dineflow/mocks";

/** Restaurant branding editor: the shared customization panel plus a live preview of a diner screen. */
export function Branding() {
  return (
    <section aria-labelledby="brand-h" className="grid gap-6 xl:grid-cols-[24rem_1fr]">
      <div className="grid content-start gap-4">
        <div>
          <h1 id="brand-h" className="text-2xl">Branding</h1>
          <p className="text-sm text-muted">Changes apply instantly to the whole app. The result is the theme JSON saved for this restaurant.</p>
        </div>
        <Card glass className="p-4"><ThemePanel /></Card>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Live preview (diner app)</h2>
        <Card className="mx-auto max-w-sm overflow-hidden">
          <div className="grid gap-3 p-4" style={{ background: "linear-gradient(160deg, color-mix(in srgb, var(--df-primary) 14%, var(--df-bg)), var(--df-bg))" }}>
            <div>
              <p className="text-xs text-muted">The Urban Plate · Table T4</p>
              <p className="text-xl font-display leading-tight">What would you like <span className="text-primary">today?</span></p>
            </div>
            <div className="flex gap-2"><Chip pressed onClick={() => {}}>🍔 Mains</Chip><Chip pressed={false} onClick={() => {}}>🍋 Drinks</Chip></div>
            <div className="grid grid-cols-2 gap-2">
              {menu.slice(2, 4).map((m) => (
                <div key={m.id} className="rounded-md border border-line bg-surface p-2 shadow-card">
                  <div className="grid h-16 place-items-center rounded-sm bg-primary/12 text-3xl">{m.emoji}</div>
                  <p className="mt-2 line-clamp-1 text-sm font-medium">{m.name}</p>
                  <div className="mt-1 flex items-center justify-between"><span className="text-sm font-semibold">{formatMoney(m.price)}</span><span className="grid size-7 place-items-center rounded-full bg-primary text-primary-fg">+</span></div>
                </div>
              ))}
            </div>
            <div className="df-glass rounded-lg p-3">
              <p className="text-sm font-medium">✦ Plate assistant</p>
              <p className="mt-1 text-xs text-muted">Glass surfaces follow the glass strength you set.</p>
              <div className="mt-2 flex flex-wrap gap-1.5"><Badge tone="primary">Primary</Badge><Badge tone="secondary">Secondary</Badge><Badge tone="accent">Accent</Badge></div>
            </div>
            <div className="grid grid-cols-2 gap-2"><Button>Place order</Button><Button variant="secondary">Secondary</Button></div>
          </div>
        </Card>
      </div>
    </section>
  );
}
