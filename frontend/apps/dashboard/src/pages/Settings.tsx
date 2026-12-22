import type { Charge } from "@dineflow/mocks";
import { tr } from "@dineflow/i18n";
/** Restaurant profile, charges, the customization studio and staff accounts. */
import { useState, type FormEvent } from "react";
import { addCharges, formatMoney } from "@dineflow/mocks";
import { font, FONT_OPTIONS, fontIdOf, presets, useTheme, type Theme } from "@dineflow/theme";
import { Badge, Button, Card, Field, Icon, Photo, Segmented, Select, Switch, Tabs, ThemePanel, cx, scene, useToast } from "@dineflow/ui";
import { api } from "../api";
import { PaymentAccount } from "./PaymentAccount";
import { Devices, PinControl } from "./StaffPin";
import { PageHeader, useAction, useLoad } from "../kit";

export interface RestaurantSettings {
  name: string; currency: string; locale: string; timezone: string; charges: Charge[]; theme: object | null;
  allergens: { id: string; name: string; enabled: boolean }[];
  
  branch: string | null; address: string | null; hours: string | null; tagline: string | null; tagline_bn?: string | null;
}

export function SettingsPage({ settings, onSaved }: { settings: RestaurantSettings; onSaved: (s: RestaurantSettings) => void }) {
  const [tab, setTab] = useState("restaurant");
  const toast = useToast();
  const { run, busy } = useAction();
  const save = (body: object, done: string) => run(async () => {
    const r = await api<{ data: RestaurantSettings }>("/dashboard/settings", { method: "PATCH", body });
    onSaved(r.data);
    toast(done);
  });
  return (
    <section>
      <PageHeader title={tr("Settings")} subtitle={tr("Branch profile, charges, look and staff")} />
      <Tabs wrap label={tr("Settings sections")} value={tab} onChange={setTab}
        items={[{ id: "restaurant", label: tr("Restaurant") }, { id: "look", label: tr("Customization studio") }, { id: "payments", label: tr("Payments") }, { id: "staff", label: tr("Staff") }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="mt-4">
        {tab === "restaurant" && <Profile settings={settings} busy={busy} save={save} />}
        {tab === "look" && <Studio busy={busy} save={save} name={settings.name} />}
        {tab === "payments" && <PaymentAccount />}
        {tab === "staff" && <Staff />}
      </div>
    </section>
  );
}

type Save = (body: object, done: string) => Promise<boolean>;

/** VAT has its own field. It is stored as one of the charge lines, so the bill math is shared. */
const isVat = (name: string) => ["vat", "ভ্যাট"].includes(name.trim().toLowerCase());
const asText = (c: Charge) => ({ name: c.name, rate: String(c.rate_bps / 100), on: c.on });

function Profile({ settings, save, busy }: { settings: RestaurantSettings; save: Save; busy: boolean }) {
  const [f, setF] = useState({
    name: settings.name, branch: settings.branch ?? "", address: settings.address ?? "", hours: settings.hours ?? "", tagline: settings.tagline ?? "", taglineBn: settings.tagline_bn ?? "",
  });
  // Kept as text while typing, so "7." and an empty box are not rewritten.
  const vatAt = settings.charges.findIndex((c) => isVat(c.name));
  const savedVat = settings.charges[vatAt];
  const [vat, setVat] = useState(() => (savedVat ? asText(savedVat) : { name: "VAT", rate: "0", on: "running" as Charge["on"] }));
  // The bill applies lines in order, so "VAT applies to this charge" means the line sits above VAT.
  const [charges, setCharges] = useState(() => settings.charges
    .map((c, i) => ({ ...asText(c), vatted: vatAt < 0 || i < vatAt }))
    .filter((_, i) => i !== vatAt));
  const lines = () => (Number(vat.rate) > 0 ? [...charges.filter((c) => c.vatted), vat, ...charges.filter((c) => !c.vatted)] : charges);
  const priced = () => lines().map((c) => ({ name: c.name.trim(), rate_bps: Math.round((Number(c.rate) || 0) * 100), on: c.on }));
  const sample = addCharges(100_000, priced());
  const setCharge = (i: number, patch: Partial<(typeof charges)[number]>) => setCharges((all) => all.map((c, k) => (k === i ? { ...c, ...patch } : c)));
  const [allergens, setAllergens] = useState(settings.allergens);
  const setAllergen = (id: string, patch: { name?: string; enabled?: boolean }) => setAllergens((all) => all.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value })) });
  function submit(e: FormEvent) {
    e.preventDefault();
    void save({
      name: f.name.trim(), branch: f.branch.trim() || null, address: f.address.trim() || null, hours: f.hours.trim() || null, tagline: f.tagline.trim() || null, tagline_bn: f.taglineBn.trim() || null,
      charges: priced(),
      allergens: allergens.filter((a) => a.name.trim()).map((a) => ({ ...a, name: a.name.trim() })),
    }, "Settings saved");
  }
  return (
    <form onSubmit={submit} className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
      <div className="grid gap-4">
      <Card className="grid gap-3 p-5 sm:grid-cols-2">
        <h2 className="text-lg sm:col-span-2">{tr("Branch profile")}{" "}<span className="font-sans text-sm font-normal text-muted">{tr("shown on the QR welcome screen")}</span></h2>
        <Field label={tr("Restaurant name")} required maxLength={120} {...bind("name")} />
        <Field label={tr("Branch")} maxLength={80} placeholder={tr("Gulshan")} {...bind("branch")} />
        <Field label={tr("Address")} maxLength={160} {...bind("address")} />
        <Field label={tr("Opening hours")} maxLength={80} placeholder={tr("11 AM – 11 PM")} {...bind("hours")} />
        <Field className="sm:col-span-2" label={tr("Tagline")} maxLength={120} {...bind("tagline")} />
        <Field className="sm:col-span-2" label={tr("Tagline in Bangla")} maxLength={120} {...bind("taglineBn")} />
      </Card>
      <Card className="grid gap-3 p-5">
        <h2 className="text-lg">{tr("Taxes and charges")}</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={tr("VAT (%)")} type="number" min={0} max={50} step="0.01" required value={vat.rate} onChange={(e) => setVat((v) => ({ ...v, rate: e.target.value }))} />
          <Select label={tr("VAT is worked out on")} value={vat.on} onChange={(on) => setVat((v) => ({ ...v, on: on as Charge["on"] }))}
            options={[{ value: "running", label: tr("Food and the charges you pick") }, { value: "food", label: tr("Food price only") }]} />
        </div>
        <p className="text-xs text-muted">{tr("Enter 0 if you do not charge VAT. Add any other lines your bill needs below, such as a service charge. Check the rules with your accountant.")}</p>
        {charges.map((c, i) => (
          <div key={i} className="grid items-end gap-2 rounded-md bg-low p-3 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)_auto]">
            <Field label={tr("Name on the bill")} required maxLength={40} value={c.name} onChange={(e) => setCharge(i, { name: e.target.value })} />
            <Field label={tr("Rate (%)")} type="number" min={0} max={50} step="0.01" required value={c.rate} onChange={(e) => setCharge(i, { rate: e.target.value })} />
            <Select label={tr("Worked out on")} value={c.on} onChange={(on) => setCharge(i, { on: on as Charge["on"] })}
              options={[{ value: "food", label: tr("Food price") }, { value: "running", label: tr("Food and the charges above") }]} />
            <Button type="button" variant="outline" onClick={() => setCharges((all) => all.filter((_, k) => k !== i))} aria-label={tr("Remove {0}", c.name)}>{tr("Remove")}</Button>
            {vat.on === "running" && Number(vat.rate) > 0 && (
              <label className="flex items-center gap-2 text-sm sm:col-span-4">
                <Switch label={tr("VAT applies to {0}", c.name)} checked={c.vatted} onChange={(vatted) => setCharges((all) => all.map((x, k) => (k === i ? { ...x, vatted } : x)))} />
                {tr("Add VAT on this charge too")}
              </label>
            )}
          </div>
        ))}
                {charges.length < 5 && <Button type="button" variant="soft" className="justify-self-start" onClick={() => setCharges((all) => [...all, { name: "", rate: "", on: "food", vatted: true }])}>{tr("+ Add charge")}</Button>}
        <section aria-label={tr("Example bill")} className="grid gap-1 rounded-md border border-line p-3 text-sm">
          <h3 className="font-semibold">{tr("Example: {0} of food", formatMoney(sample.subtotal))}</h3>
          {sample.charges.map((c, i) => <p key={i} className="flex justify-between text-muted"><span>{tr(c.name)} ({c.rate_bps / 100}%)</span><span className="df-price">{formatMoney(c.amount)}</span></p>)}
          <p className="flex justify-between border-t border-line pt-1 font-bold"><span>{tr("Total")}</span><span className="df-price">{formatMoney(sample.total)}</span></p>
          <p className="text-xs text-muted">{tr("Changes apply to new orders only. Saved bills keep their amounts.")}</p>
        </section>
      </Card>
      <Card className="grid gap-3 p-5">
        <h2 className="text-lg">{tr("Allergens")}</h2>
        <p className="text-xs text-muted">{tr("The list you can mark dishes with. Switch one off to hide it from guests everywhere.")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {allergens.map((a) => (
            <div key={a.id} className="flex items-center gap-2 rounded-md bg-low p-2">
              <input aria-label={tr("Allergen name")} maxLength={40} value={a.name} onChange={(e) => setAllergen(a.id, { name: e.target.value })} className="h-9 min-w-0 flex-1 rounded-md border border-line bg-surface px-3 text-sm" />
              <Switch label={tr("Show {0}", a.name)} checked={a.enabled} onChange={(enabled) => setAllergen(a.id, { enabled })} />
              <Button type="button" size="icon" variant="ghost" aria-label={tr("Remove {0}", a.name)} onClick={() => setAllergens((all) => all.filter((x) => x.id !== a.id))}><Icon name="trash" size={16} /></Button>
            </div>
          ))}
        </div>
        {allergens.length < 30 && <Button type="button" variant="soft" className="justify-self-start" onClick={() => setAllergens((all) => [...all, { id: Math.random().toString(36).slice(2, 10), name: "", enabled: true }])}>{tr("+ Add allergen")}</Button>}
      </Card>
      <Button type="submit" size="lg" loading={busy} className="justify-self-start">{tr("Save changes")}</Button>
      </div>
      <aside className="df-card overflow-hidden xl:sticky xl:top-20" aria-label={tr("Welcome screen preview")}>
        <div className="relative isolate flex h-48 flex-col justify-end p-4 text-white">
          <Photo src={scene("dining-room")} className="absolute inset-0 -z-20 size-full" />
          <div aria-hidden className="df-scrim absolute inset-0 -z-10" />
          <p className="font-display text-2xl font-bold leading-tight">{f.name || tr("Your restaurant")}</p>
          <p className="text-sm opacity-85">{f.tagline}</p>
        </div>
        <dl className="grid gap-3 p-4 text-sm">
          {([["Branch", f.branch], ["Address", f.address], ["Hours", f.hours], ...lines().map((c) => [c.name, `${c.rate || 0}%`] as const)] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4"><dt className="text-muted">{tr(k)}</dt><dd className="text-right font-medium">{v || "–"}</dd></div>
          ))}
        </dl>
        <p className="border-t border-line px-4 py-3 text-xs text-muted">{tr("What guests see on the welcome screen, updated as you type.")}</p>
      </aside>
    </form>
  );
}

const SHAPES = [{ value: "24", label: tr("Pill") }, { value: "12", label: tr("Soft") }, { value: "4", label: tr("Crisp") }];
const COVERS = [{ value: "bistro", label: tr("Warm bistro") }, { value: "garden", label: tr("Garden") }, { value: "night", label: tr("Evening") }] as const;

function Studio({ save, busy, name }: { save: Save; busy: boolean; name: string }) {
  const { theme, setTheme, patchTheme } = useTheme();
  const shape = theme.radius >= 18 ? "24" : theme.radius >= 8 ? "12" : "4";
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_22rem] xl:items-start">
      <div className="grid gap-4">
        <Card className="p-5">
          <h2 className="mb-3 text-lg">{tr("Theme presets")}</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {presets.map((p) => (
              <button key={p.id} type="button" aria-pressed={theme.id === p.id}
                // Keep the layout choices below when switching palettes.
                onClick={() => setTheme({ ...p, hero: theme.hero, menuStyle: theme.menuStyle, assistantStyle: theme.assistantStyle })}
                className={cx("cursor-pointer rounded-md border p-2 text-left", theme.id === p.id ? "border-primary ring-2 ring-primary/30" : "border-line")}>
                <span className="flex h-12 overflow-hidden rounded-sm border border-line" aria-hidden>
                  {[p.colors.background, p.colors.primary, p.colors.secondary, p.colors.accent].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}
                </span>
                <span className="mt-2 block text-sm font-medium">{p.name}</span>
              </button>
            ))}
          </div>
        </Card>
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <Select label={tr("Display and UI font")} value={fontIdOf(theme.typography.fontDisplay)} options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.name }))}
            onChange={(id) => patchTheme({ typography: { fontDisplay: font(id) } })} />
          <Choice label={tr("Button and card corners")} value={shape} options={SHAPES} onChange={(v) => patchTheme({ radius: Number(v) })} />
          <Choice label={tr("Menu presentation")} value={theme.menuStyle} options={[{ value: "editorial", label: tr("Editorial cards") }, { value: "compact", label: tr("Compact list") }]} onChange={(menuStyle) => patchTheme({ menuStyle: menuStyle as Theme["menuStyle"] })} />
          <Choice label={tr("Chef AI assistant")} value={theme.assistantStyle} options={[{ value: "inline", label: tr("Inline card") }, { value: "floating", label: tr("Floating button") }]} onChange={(assistantStyle) => patchTheme({ assistantStyle: assistantStyle as Theme["assistantStyle"] })} />
          <div className="sm:col-span-2"><Choice label={tr("Cover art on the welcome screen")} value={theme.hero} options={[...COVERS]} onChange={(hero) => patchTheme({ hero: hero as Theme["hero"] })} /></div>
        </Card>
        <details className="df-card p-5">
          <summary className="cursor-pointer font-medium">{tr("Fine-tune colors, type and shape")}</summary>
          <ThemePanel className="mt-4" />
        </details>
      </div>

      <Card className="grid gap-3 p-4 xl:sticky xl:top-6">
        <h2 className="text-sm font-medium text-muted">{tr("Guest preview")}</h2>
        <div className="overflow-hidden rounded-lg border border-line bg-bg">
          <div className="p-4 text-white" style={{ background: `linear-gradient(150deg, color-mix(in srgb, var(${theme.hero === "garden" ? "--df-secondary" : theme.hero === "night" ? "--df-fg" : "--df-primary"}) 75%, black), color-mix(in srgb, var(--df-primary) 30%, black))` }}>
            <p className="pt-8 font-display text-2xl font-bold">{name}</p>
          </div>
          <div className="grid gap-3 p-3">
            <div className="df-card flex items-center gap-3 p-3">
              <span className="grid size-12 place-items-center rounded-full bg-low text-2xl">🍛</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{tr("Chicken Biryani")}</span><span className="df-price text-sm text-primary">{formatMoney(28000)}</span></span>
              <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-fg"><Icon name="plus" size={16} /></span>
            </div>
            <div className="flex gap-2"><Badge tone="primary">{tr("Primary")}</Badge><Badge tone="secondary">{tr("Secondary")}</Badge><Badge tone="accent">{tr("Accent")}</Badge></div>
            <Button block>{tr("Start ordering")}</Button>
          </div>
        </div>
        <Button size="lg" loading={busy} onClick={() => void save({ theme }, "Theme published to guests")}>{tr("Publish theme")}</Button>
        <p className="text-xs text-muted">{tr("Guests see it the next time they open the menu.")}</p>
      </Card>
    </div>
  );
}

function Choice({ label, value, options, onChange }: { label: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }) {
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <Segmented label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}

interface Person { id: number; name: string; email: string; role: string; has_pin?: boolean }

function Staff() {
  const [people, reload] = useLoad<Person[]>("/dashboard/staff");
  const { run, busy } = useAction();
  const [f, setF] = useState({ name: "", email: "", password: "", role: "waiter" });
  async function add(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api("/dashboard/staff", { method: "POST", body: f }), "Account created");
    if (ok) { setF({ name: "", email: "", password: "", role: "waiter" }); await reload(); }
  }
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
      <Card className="p-2">
        <ul className="divide-y divide-line">
          {people?.map((p) => (
            <li key={p.id} className="flex items-center gap-3 p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/12 font-display font-bold text-primary">{p.name.charAt(0)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{p.name}</span><span className="block truncate text-xs text-muted">{p.email}</span></span>
              <Badge tone={p.role === "owner" ? "primary" : "neutral"} className="capitalize">{tr(p.role)}</Badge>
              {p.role !== "owner" && <PinControl id={p.id} hasPin={!!p.has_pin} onChanged={() => void reload()} />}
            </li>
          ))}
        </ul>
      </Card>
      <Card className="p-5">
        <form onSubmit={(e) => void add(e)} className="grid gap-3">
          <h2 className="text-lg">{tr("Add a staff account")}</h2>
          <Field label={tr("Name")} required maxLength={120} autoComplete="off" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Field label={tr("Email")} type="email" required autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Field label={tr("Password")} type="password" required minLength={10} autoComplete="new-password" hint={tr("At least 10 characters. Hand it to them in person.")} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <Select label={tr("Role")} value={f.role} onChange={(role) => setF({ ...f, role })} options={[{ value: "waiter", label: tr("Waiter: floor, orders, cashier") }, { value: "kitchen", label: tr("Kitchen: tickets and orders") }]} />
          <Button type="submit" loading={busy}>{tr("Create account")}</Button>
        </form>
      </Card>
      <Devices />
    </div>
  );
}
