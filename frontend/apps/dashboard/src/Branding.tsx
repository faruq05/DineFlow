import { AppearanceControls, Badge, Button, Card, Chip, DishArt } from "@dineflow/ui";
import { formatMoney, menu } from "@dineflow/mocks";

/** Restaurant branding editor. Output is the tenant theme JSON the backend will store. */
export function Branding() {
  return (
    <section aria-labelledby="brand-h" className="grid gap-6 xl:grid-cols-[22rem_1fr]">
      <div className="grid content-start gap-4">
        <div>
          <h1 id="brand-h" className="text-3xl">Branding</h1>
          <p className="text-sm text-muted">Changes apply instantly in this app and are remembered on this device.</p>
        </div>
        <Card className="p-4"><AppearanceControls /></Card>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Live preview</h2>
        <Card className="mx-auto max-w-sm overflow-hidden">
          <div className="df-orb p-5 text-primary-fg">
            <p className="text-xs opacity-80">Table T4</p>
            <p className="text-xl font-display" style={{ fontFamily: "var(--df-font-display)" }}>The Urban Plate</p>
          </div>
          <div className="grid gap-3 p-4">
            <div className="flex gap-2"><Chip pressed onClick={() => {}}>Mains</Chip><Chip pressed={false} onClick={() => {}}>Drinks</Chip></div>
            {menu.slice(2, 5).map((m) => (
              <div key={m.id} className="flex items-center gap-3 rounded-md border border-line p-2">
                <DishArt glyph={m.emoji} size="sm" />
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
