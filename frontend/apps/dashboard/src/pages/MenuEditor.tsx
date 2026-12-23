import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { formatMoney } from "@dineflow/mocks";
import { Badge, Button, Card, Chip, Field, Icon, Select, Sheet, Switch, cx } from "@dineflow/ui";
import { api, type Category, type Dish, type Option } from "../api";
import type { RestaurantSettings } from "./Settings";
import { DishThumb, Empty, PageHeader, Pills, Stat, Stats, useAction, useLoad } from "../kit";

export function MenuEditor({ owner }: { owner: boolean }) {
  const [menu, reload] = useLoad<Category[]>("/dashboard/menu");
  const [cat, setCat] = useState(0);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Dish | "new" | null>(null);
  const { run } = useAction();
  const categories = menu ?? [];
  const all = categories.flatMap((c) => c.items);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const missing = all.filter((d) => d.allergens_missing).length;
  const shown = all.filter((d) => (!cat || d.menu_category_id === cat) && d.name_en.toLowerCase().includes(query.toLowerCase()) && (!onlyMissing || !missing || d.allergens_missing));

  async function addCategory() {
    const name = window.prompt(tr("Name of the new category"))?.trim();
    if (!name) return;
    const bangla = window.prompt(tr("Bangla name of this category (optional)"))?.trim();
    await run(() => api("/dashboard/menu/categories", { method: "POST", body: { name_en: name.slice(0, 80), name_bn: bangla?.slice(0, 80) || null } }), "Category added");
    await reload();
  }
  const current = categories.find((c) => c.id === cat);
  async function changeCategory(body: object, done: string) {
    await run(() => api(`/dashboard/menu/categories/${cat}`, { method: "PATCH", body }), done);
    await reload();
  }
  async function renameCategory() {
    const name = window.prompt(tr("New name for this category"), current?.name_en)?.trim();
    if (!name) return;
    const bangla = window.prompt(tr("Bangla name of this category (optional)"), current?.name_bn ?? "");
    await changeCategory({ name_en: name.slice(0, 80), ...(bangla !== null && { name_bn: bangla.trim().slice(0, 80) || null }) }, "Category renamed");
  }
  async function deleteCategory() {
    if (!window.confirm(tr("Delete the empty category “{0}”?", current?.name_en))) return;
    const ok = await run(() => api(`/dashboard/menu/categories/${cat}`, { method: "DELETE" }), "Category deleted");
    if (ok) { setCat(0); await reload(); }
  }
  async function toggle(d: Dish) {
    await run(() => api(`/dashboard/menu/items/${d.id}`, { method: "POST", body: { is_available: !d.is_available } }), d.is_available ? tr("{0} marked sold out", d.name_en) : tr("{0} is back", d.name_en));
    await reload();
  }

  return (
    <section>
      <PageHeader title={tr("Menu editor")} subtitle={tr("{0} dishes · changes reach the QR menu at once", all.length)}
        action={owner && (
          <>
            <Button variant="outline" onClick={() => void addCategory()}>{tr("+ Category")}</Button>
            <Button disabled={categories.length === 0} onClick={() => setEditing("new")}>{tr("+ Add dish")}</Button>
          </>
        )} />
      <Stats>
        <Stat icon="book" label={tr("Dishes")} value={String(all.length)} hint={tr("{0} categories", categories.length)} />
        <Stat icon="check" tone="success" label={tr("On sale")} value={String(all.filter((d) => d.is_available).length)} />
        <Stat icon="close" tone="danger" label={tr("Sold out")} value={String(all.filter((d) => !d.is_available).length)} />
        <Stat icon="coin" tone="accent" label={tr("Average price")} value={formatMoney(all.length ? Math.round(all.reduce((n, d) => n + d.price_minor, 0) / all.length / 100) * 100 : 0)} />
      </Stats>
      <div className="mb-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem]">
        <Pills label={tr("Categories")} value={cat} onChange={setCat}
          items={[{ value: 0, label: tr("All"), count: all.length }, ...categories.map((c) => ({ value: c.id, label: c.name_en, count: c.items.length }))]} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={tr("Filter dishes")} aria-label={tr("Filter dishes")}
          className="h-10 rounded-full border border-line bg-surface px-4 text-sm focus:border-primary" />
      </div>
      {missing > 0 && (
        <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <span>{tr("{0} dishes have no allergen information. Guests are told to ask staff. Mark the allergens, or tick “checked” if there are none.", missing)}</span>
          <Button size="sm" variant="outline" onClick={() => setOnlyMissing((v) => !v)}>{onlyMissing ? tr("Show all dishes") : tr("Show these dishes")}</Button>
        </div>
      )}
      {owner && current && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {!current.is_active && <Badge tone="warning">{tr("Hidden from guests")}</Badge>}
          <Button size="sm" variant="outline" onClick={() => void renameCategory()}><Icon name="edit" size={14} />{tr("Rename")}</Button>
          <Button size="sm" variant="outline" onClick={() => void changeCategory({ is_active: !current.is_active }, current.is_active ? "Category hidden" : "Category shown")}>
            {current.is_active ? tr("Hide from guests") : tr("Show to guests")}
          </Button>
          {current.items.length === 0 && <Button size="sm" variant="ghost" onClick={() => void deleteCategory()}><Icon name="trash" size={14} />{tr("Delete category")}</Button>}
        </div>
      )}
      {menu && shown.length === 0 && <Empty icon="book">{categories.length === 0 ? tr("Start by adding a category, then dishes.") : tr("No dishes match.")}</Empty>}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {shown.map((d) => (
          <Card key={d.id} className="flex flex-col overflow-hidden">
            <div className="relative">
              <DishThumb dish={d} className={cx("aspect-[4/3] w-full rounded-none text-5xl", !d.is_available && "grayscale")} />
              <Badge tone={d.is_available ? "success" : "danger"} className="absolute left-2 top-2 bg-surface">{d.is_available ? tr("On sale") : tr("Sold out")}</Badge>
            </div>
            <div className="flex-1 p-3">
              <h2 className="truncate text-sm sm:text-base">{d.name_en}</h2>
              <p className="truncate text-xs text-muted">{categories.find((c) => c.id === d.menu_category_id)?.name_en}{d.options.length > 0 && tr(" · {0} options", d.options.length)}</p>
              <p className="df-price mt-1 text-base text-primary">{formatMoney(d.price_minor)}</p>
              {d.allergens_missing && <Badge tone="warning">{tr("No allergen info")}</Badge>}
              {d.combo_items.length > 0 && <Badge>{tr("Combo")}</Badge>}
            </div>
            {owner && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-3 py-2">
                <Switch label={tr("On sale")} checked={d.is_available} onChange={() => void toggle(d)} />
                <Button size="sm" variant="soft" onClick={() => setEditing(d)}><Icon name="edit" size={14} />{tr("Edit")}</Button>
              </div>
            )}
          </Card>
        ))}
      </div>
      {editing && <DishForm dishes={all} dish={editing === "new" ? null : editing} categories={categories} defaultCategory={cat} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await reload(); }} />}
    </section>
  );
}

interface DraftGroup {
  id: string; label: string; enabled: boolean; priceMode: "add" | "base"; min: string; max: string;
  choices: { id: string; label: string; price: string; enabled: boolean }[];
}
// Ids are kept for the life of a choice, so carts that hold it stay valid.
const newId = () => Math.random().toString(36).slice(2, 10);
const newChoice = () => ({ id: newId(), label: "", price: "", enabled: true });
const toDraft = (o: Option[]): DraftGroup[] => o.map((g) => ({
  id: g.id, label: g.label, enabled: g.enabled, priceMode: g.price_mode, min: String(g.min), max: g.max === null ? "" : String(g.max),
  choices: g.choices.map((c) => ({ id: c.id, label: c.label, enabled: c.enabled, price: c.price_minor || g.price_mode === "base" ? String(c.price_minor / 100) : "" })),
}));
/** Groups and choices left without a name are dropped. A size group always means "pick exactly one". */
const toOptions = (groups: DraftGroup[]): Option[] => groups.filter((g) => g.label.trim() && g.choices.some((c) => c.label.trim())).map((g) => ({
  id: g.id, label: g.label.trim(), enabled: g.enabled, price_mode: g.priceMode,
  min: g.priceMode === "base" ? 1 : Number(g.min || 0),
  max: g.priceMode === "base" ? 1 : g.max === "" ? null : Number(g.max),
  choices: g.choices.filter((c) => c.label.trim()).map((c) => ({ id: c.id, label: c.label.trim(), enabled: c.enabled, price_minor: Math.max(0, Math.round(Number(c.price || 0) * 100)) })),
}));

function OptionGroupEditor({ group, dishPrice, onChange, onRemove }: { group: DraftGroup; dishPrice: string; onChange: (g: DraftGroup) => void; onRemove: () => void }) {
  const set = (patch: Partial<DraftGroup>) => onChange({ ...group, ...patch });
  const setChoice = (j: number, patch: Partial<DraftGroup["choices"][number]>) => set({ choices: group.choices.map((c, k) => (k === j ? { ...c, ...patch } : c)) });
  const sizes = group.priceMode === "base";
  // Switching between "added" and "is the price" keeps what a guest would pay.
  function setMode(priceMode: DraftGroup["priceMode"]) {
    const shift = priceMode === "base" ? Number(dishPrice || 0) : -Number(dishPrice || 0);
    set({ priceMode, choices: group.choices.map((c) => (c.label.trim() ? { ...c, price: String(Math.max(0, Number(c.price || 0) + shift)) } : c)) });
  }
  return (
    <div className={cx("grid gap-2 rounded-md border border-line p-3", !group.enabled && "bg-low")}>
      <div className="flex items-end gap-2">
        <Field className="flex-1" label={tr("Group name")} placeholder={tr("Portion size")} maxLength={60} value={group.label} onChange={(e) => set({ label: e.target.value })} />
        <Button type="button" size="icon" variant="ghost" aria-label={tr("Remove group")} onClick={onRemove}><Icon name="trash" size={16} /></Button>
      </div>
      <label className="flex items-center justify-between gap-2 text-sm">{tr("Offered to guests")}<Switch label={tr("Offered to guests")} checked={group.enabled} onChange={(enabled) => set({ enabled })} /></label>
      <Select label={tr("Price of a choice")} value={group.priceMode} onChange={(v) => setMode(v as DraftGroup["priceMode"])}
        options={[{ value: "add", label: tr("Added to the dish price") }, { value: "base", label: tr("Is the dish price (sizes)") }]} />
      {sizes ? <p className="text-xs text-muted">{tr("Guests pick exactly one. The dish price above is used only while this group is off.")}</p> : (
        <div className="grid grid-cols-2 gap-2">
          <Field label={tr("Pick at least")} type="number" min={0} max={20} value={group.min} onChange={(e) => set({ min: e.target.value })} />
          <Field label={tr("Pick at most")} type="number" min={1} max={20} placeholder={tr("No limit")} value={group.max} onChange={(e) => set({ max: e.target.value })} />
        </div>
      )}
      {group.choices.map((c, j) => (
        <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-2">
          <input aria-label={tr("Choice name")} placeholder={tr("Choice")} maxLength={60} value={c.label} onChange={(e) => setChoice(j, { label: e.target.value })} className="h-9 min-w-0 rounded-md border border-line bg-surface px-3 text-sm" />
          <input aria-label={sizes ? tr("Price") : tr("Extra price")} placeholder={sizes ? tr("Price") : tr("+ price")} type="number" min={0} step="0.01" required={sizes && !!c.label.trim()} value={c.price} onChange={(e) => setChoice(j, { price: e.target.value })} className="h-9 min-w-0 rounded-md border border-line bg-surface px-3 text-sm" />
          <Switch label={tr("Offer {0}", c.label || tr("Choice"))} checked={c.enabled} onChange={(enabled) => setChoice(j, { enabled })} />
        </div>
      ))}
      <Button type="button" size="sm" variant="ghost" onClick={() => set({ choices: [...group.choices, newChoice()] })}>{tr("+ Choice")}</Button>
    </div>
  );
}

const DIETS = [
  { value: "vegetarian", label: "Vegetarian" }, { value: "vegan", label: "Vegan" }, { value: "halal", label: "Halal" },
  { value: "gluten-free", label: "Gluten-free" }, { value: "dairy-free", label: "Dairy-free" }, { value: "nut-free", label: "Nut-free" },
];

function DishForm({ dish, dishes, categories, defaultCategory, onClose, onSaved }: { dish: Dish | null; dishes: Dish[]; categories: Category[]; defaultCategory: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    name: dish?.name_en ?? "", nameBn: dish?.name_bn ?? "", descriptionBn: dish?.description_bn ?? "", price: dish ? String(dish.price_minor / 100) : "", category: String(dish?.menu_category_id ?? (defaultCategory || categories[0]?.id)),
    description: dish?.description_en ?? "", emoji: dish?.emoji ?? "", tags: dish?.tags.join(", ") ?? "",
    calories: dish?.calories?.toString() ?? "", prep: dish?.prep_minutes?.toString() ?? "",
    ingredients: dish?.ingredients?.join(", ") ?? "", spice: dish?.spice_level ?? "", selling: dish?.selling_point ?? "", popularity: dish?.popularity ?? "",
  });
  const [recommended, setRecommended] = useState(dish?.is_recommended ?? false);
  const [checked, setChecked] = useState(dish?.allergens_checked ?? false);
  const [dietary, setDietary] = useState<string[]>(dish?.dietary ?? []);
  const [combo, setCombo] = useState(dish?.combo_items ?? []);
  // Single dishes only: a combo cannot hold a combo, or itself.
  const singles = dishes.filter((d) => d.id !== dish?.id && d.combo_items.length === 0);
  const [groups, setGroups] = useState<DraftGroup[]>(() => toDraft(dish?.options ?? []));
  const [image, setImage] = useState<File | null>(null);
  const [settings] = useLoad<RestaurantSettings>("/dashboard/settings");
  const [allergens, setAllergens] = useState<string[]>(dish?.allergens ?? []);
  const known = settings?.allergens ?? [];
  const { run, busy } = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setGroup = (i: number, g: DraftGroup) => setGroups((list) => list.map((x, k) => (k === i ? g : x)));

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = {
      menu_category_id: Number(f.category), name_en: f.name.trim(), price_minor: Math.round(Number(f.price) * 100),
      name_bn: f.nameBn.trim() || null, description_en: f.description.trim() || null, description_bn: f.descriptionBn.trim() || null, emoji: f.emoji.trim() || null,
      tags: f.tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10),
      options: toOptions(groups),
      // Allergens removed from the restaurant's list are dropped from the dish.
      ...(settings && { allergens: allergens.filter((id) => known.some((a) => a.id === id)) }),
      calories: f.calories ? Number(f.calories) : null, prep_minutes: f.prep ? Number(f.prep) : null,
      ingredients: f.ingredients.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 30),
      spice_level: f.spice || null, dietary, selling_point: f.selling.trim() || null, popularity: f.popularity || null,
      is_recommended: recommended, allergens_checked: checked, combo_items: combo,
    };
    const ok = await run(async () => {
      const saved = await api<{ data: Dish }>(dish ? `/dashboard/menu/items/${dish.id}` : "/dashboard/menu/items", { method: "POST", body });
      if (image) {
        const form = new FormData();
        form.append("image", image);
        await api(`/dashboard/menu/items/${saved.data.id}`, { method: "POST", body: form });
      }
    }, "Dish saved");
    if (ok) onSaved();
  }

  async function remove() {
    if (!dish || !window.confirm(tr("Delete {0} from the menu? Past orders keep their record.", dish.name_en))) return;
    if (await run(() => api(`/dashboard/menu/items/${dish.id}`, { method: "DELETE" }), "Dish deleted")) onSaved();
  }

  return (
    <Sheet open onClose={onClose} title={dish ? tr("Edit dish") : tr("New dish")} side="right">
      <form onSubmit={(e) => void save(e)} className="grid gap-3">
        <Field label={tr("Name")} required maxLength={120} value={f.name} onChange={set("name")} />
        <Field label={tr("Name in Bangla")} hint={tr("Guests who choose Bangla see this. Leave empty to show the English.")} maxLength={120} value={f.nameBn} onChange={set("nameBn")} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr("Price")} type="number" min={0} step="0.01" required value={f.price} onChange={set("price")} />
          <Field label={tr("Emoji")} maxLength={8} placeholder="🍛" value={f.emoji} onChange={set("emoji")} />
        </div>
        <Select label={tr("Category")} value={f.category} onChange={(v) => setF((s) => ({ ...s, category: v }))} options={categories.map((c) => ({ value: String(c.id), label: c.name_en }))} />
        <label className="grid gap-1 text-sm font-medium">{tr("Description")}
          <textarea rows={3} maxLength={1000} value={f.description} onChange={set("description")} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <label className="grid gap-1 text-sm font-medium">{tr("Description in Bangla")}
          <textarea rows={3} maxLength={1000} value={f.descriptionBn} onChange={set("descriptionBn")} className="rounded-md border border-line bg-surface p-3 font-normal focus:border-primary" />
        </label>
        <Field label={tr("Tags")} hint={tr("Comma separated: halal, spicy, vegetarian, gluten-free")} value={f.tags} onChange={set("tags")} />
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr("Calories")} type="number" min={0} value={f.calories} onChange={set("calories")} />
          <Field label={tr("Minutes to cook")} type="number" min={1} max={240} value={f.prep} onChange={set("prep")} />
        </div>
        <label className="grid gap-1 text-sm font-medium">{tr("Photo (JPG, PNG or WebP, up to 2 MB)")}
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] ?? null)} className="text-sm font-normal" />
        </label>

        <div className="grid gap-2 border-t border-line pt-3">
          <p className="text-sm font-medium">{tr("Allergens in this dish")}</p>
          <div className="flex flex-wrap gap-2">
            {known.filter((x) => x.enabled).map((x) => (
              <Chip key={x.id} pressed={allergens.includes(x.id)} onClick={() => setAllergens((l) => (l.includes(x.id) ? l.filter((id) => id !== x.id) : [...l, x.id]))}>{tr(x.name)}</Chip>
            ))}
          </div>
          <p className="text-xs text-muted">{tr("Edit this list in Settings. Guests see only what you mark, so check with your kitchen.")}</p>
        </div>

        <label className="flex items-center justify-between gap-2 text-sm">{tr("Allergens checked with the kitchen")}<Switch label={tr("Allergens checked with the kitchen")} checked={checked} onChange={setChecked} /></label>

        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-medium">{tr("For guests and the AI waiter")}</summary>
          <div className="mt-3 grid gap-3">
            <Field label={tr("Ingredients")} hint={tr("Comma separated")} value={f.ingredients} onChange={set("ingredients")} />
            <Select label={tr("Spice level")} value={f.spice} onChange={(v) => setF((s) => ({ ...s, spice: v }))}
              options={[{ value: "", label: tr("Not set") }, { value: "none", label: tr("Not spicy") }, { value: "mild", label: tr("Mild") }, { value: "medium", label: tr("Medium") }, { value: "hot", label: tr("Hot") }]} />
            <p className="text-sm font-medium">{tr("Suitable for")}</p>
            <div className="flex flex-wrap gap-2">
              {DIETS.map((d) => <Chip key={d.value} pressed={dietary.includes(d.value)} onClick={() => setDietary((l) => (l.includes(d.value) ? l.filter((x) => x !== d.value) : [...l, d.value]))}>{tr(d.label)}</Chip>)}
            </div>
            <Field label={tr("Selling point")} maxLength={200} placeholder={tr("Slow cooked for six hours")} value={f.selling} onChange={set("selling")} />
            <label className="flex items-center justify-between gap-2 text-sm">{tr("We recommend this dish")}<Switch label={tr("We recommend this dish")} checked={recommended} onChange={setRecommended} /></label>
            <Select label={tr("Shown as popular")} value={f.popularity} onChange={(v) => setF((s) => ({ ...s, popularity: v }))}
              options={[{ value: "", label: tr("Decided by sales") }, { value: "yes", label: tr("Always") }, { value: "no", label: tr("Never") }]} />
          </div>
        </details>

        <details className="border-t border-line pt-3" open={combo.length > 0}>
          <summary className="cursor-pointer text-sm font-medium">{tr("Combo meal")}</summary>
          <div className="mt-3 grid gap-2">
            <p className="text-xs text-muted">{tr("Choose the dishes in this meal. The price above is the price of the whole meal.")}</p>
            {combo.map((part, i) => (
              <div key={part.item_id} className="flex items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">{dishes.find((d) => d.id === part.item_id)?.name_en}</span>
                <input type="number" min={1} max={10} aria-label={tr("Quantity")} value={part.qty} onChange={(e) => setCombo((l) => l.map((x, k) => (k === i ? { ...x, qty: Math.max(1, Number(e.target.value)) } : x)))} className="h-9 w-16 rounded-md border border-line bg-surface px-2" />
                <Button type="button" size="icon" variant="ghost" aria-label={tr("Remove")} onClick={() => setCombo((l) => l.filter((_, k) => k !== i))}><Icon name="trash" size={16} /></Button>
              </div>
            ))}
            <Select label={tr("Add a dish to the meal")} value="" onChange={(v) => v && setCombo((l) => [...l, { item_id: Number(v), qty: 1 }])}
              options={[{ value: "", label: tr("Choose a dish") }, ...singles.filter((d) => !combo.some((x) => x.item_id === d.id)).map((d) => ({ value: String(d.id), label: d.name_en }))]} />
          </div>
        </details>

        <div className="grid gap-3 border-t border-line pt-3">
          <p className="text-sm font-medium">{tr("Sizes and add-ons")}</p>
          {groups.map((g, i) => <OptionGroupEditor key={g.id} group={g} dishPrice={f.price} onChange={(next) => setGroup(i, next)} onRemove={() => setGroups((l) => l.filter((_, k) => k !== i))} />)}
          <Button type="button" size="sm" variant="outline" onClick={() => setGroups((l) => [...l, { id: newId(), label: "", enabled: true, priceMode: "add", min: "0", max: "", choices: [newChoice()] }])}>{tr("+ Option group")}</Button>
        </div>

        <Button type="submit" size="lg" loading={busy}>{tr("Save dish")}</Button>
        {dish && <Button variant="ghost" className="text-danger" onClick={() => void remove()}>{tr("Delete dish")}</Button>}
      </form>
    </Sheet>
  );
}
