import { useState, type FormEvent } from "react";
import { Badge, Button, Card, Chip, Field, ThemePanel, useToast } from "@dineflow/ui";
import { useTheme } from "@dineflow/theme";
import { api } from "./api";
import { formatMoney, menu } from "@dineflow/mocks";

/** Restaurant branding editor: the shared customization panel plus a live preview of a diner screen. */
export interface Settings { name: string; currency: string; locale: string; service_charge_bps: number; tax_bps: number; theme: object | null }

export function Branding({ settings, onSaved }: { settings: Settings; onSaved: (s: Settings) => void }) {
  const toast = useToast();
  const { theme } = useTheme();
  const [name, setName] = useState(settings.name);
  const [service, setService] = useState(String(settings.service_charge_bps / 100));
  const [tax, setTax] = useState(String(settings.tax_bps / 100));
  const save = (body: object, done: string) =>
    api<{ data: Settings }>("/dashboard/settings", { method: "PATCH", body })
      .then((r) => { onSaved(r.data); toast(done); }, (e: Error) => toast(e.message));

  function saveDetails(e: FormEvent) {
    e.preventDefault();
    void save({ name: name.trim(), service_charge_bps: Math.round(Number(service) * 100), tax_bps: Math.round(Number(tax) * 100) }, "Restaurant settings saved");
  }

  return (
    <section aria-labelledby="brand-h" className="grid gap-6 xl:grid-cols-[24rem_1fr]">
      <div className="grid content-start gap-4">
        <div>
          <h1 id="brand-h" className="text-2xl">Branding</h1>
          <p className="text-sm text-muted">Preview changes here, then save them so diners see the same look.</p>
        </div>
        <Card glass className="p-4">
          <form onSubmit={saveDetails} className="grid gap-3">
            <h2 className="text-base">Restaurant</h2>
            <Field label="Name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            <Field label="Service charge (%)" type="number" min={0} max={50} step="0.01" required value={service} onChange={(e) => setService(e.target.value)} />
            <Field label="Tax (%)" type="number" min={0} max={50} step="0.01" required value={tax} onChange={(e) => setTax(e.target.value)} />
            <Button type="submit">Save details</Button>
          </form>
        </Card>
        <Card glass className="p-4"><ThemePanel /></Card>
        <Button onClick={() => void save({ theme }, "Look saved for diners")}>Save this look for diners</Button>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Live preview (diner app)</h2>
        <Card className="mx-auto max-w-sm overflow-hidden">
          <div className="grid gap-3 p-4" style={{ background: "linear-gradient(160deg, color-mix(in srgb, var(--df-primary) 14%, var(--df-bg)), var(--df-bg))" }}>
            <div>
              <p className="text-xs text-muted">{settings.name} · Table T4</p>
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
