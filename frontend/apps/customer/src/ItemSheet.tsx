import { useState } from "react";
import { Badge, Button, Chip, Field, Quantity, Sheet } from "@dineflow/ui";
import { formatMoney, type MenuItem } from "@dineflow/mocks";
import { FoodVisual } from "./FoodVisual";
import { unitPrice, type CartLine } from "./cart";

export function ItemSheet({ item, onClose, onAdd }: { item: MenuItem | null; onClose: () => void; onAdd: (l: Omit<CartLine, "key">) => void }) {
  const [qty, setQty] = useState(1);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const [note, setNote] = useState("");
  const [showErr, setShowErr] = useState(false);
  const [seen, setSeen] = useState<string | null>(null);
  if (item && item.id !== seen) { setSeen(item.id); setQty(1); setChoices({}); setNote(""); setShowErr(false); }

  if (!item) return <Sheet open={false} onClose={onClose} title="Item">{null}</Sheet>;
  const missing = (item.options ?? []).filter((o) => o.required && !choices[o.id]?.length);
  const unit = unitPrice(item, choices);

  function toggle(oid: string, cid: string, single: boolean) {
    setChoices((s) => {
      const cur = s[oid] ?? [];
      return { ...s, [oid]: single ? [cid] : cur.includes(cid) ? cur.filter((x) => x !== cid) : [...cur, cid] };
    });
  }

  return (
    <Sheet open onClose={onClose} title={item.name}
      footer={
        <div className="flex items-center justify-between gap-4">
          <Quantity label={item.name} value={qty} min={1} onChange={setQty} />
          <Button size="lg" className="flex-1" onClick={() => (missing.length ? setShowErr(true) : onAdd({ item, qty, choices, note, unit }))}>
            Add · {formatMoney(unit * qty)}
          </Button>
        </div>
      }>
      <div className="grid gap-4">
        <FoodVisual item={item} size="lg" className="h-44 w-full" />
        <p className="text-sm text-muted">{item.description}</p>
        {(item.options ?? []).map((o) => (
          <fieldset key={o.id} className="grid gap-2">
            <legend className="mb-1 flex items-center gap-2 text-sm font-medium">{o.label} {o.required ? <Badge tone="primary">Required</Badge> : <span className="text-xs font-normal text-muted">Optional</span>}</legend>
            <div className="flex flex-wrap gap-2">
              {o.choices.map((c) => (
                <Chip key={c.id} pressed={!!choices[o.id]?.includes(c.id)} onClick={() => toggle(o.id, c.id, o.required)}>
                  {c.label}{c.price ? ` +${formatMoney(c.price)}` : ""}
                </Chip>
              ))}
            </div>
            {showErr && missing.some((m) => m.id === o.id) && <p role="alert" className="text-xs text-danger">Please choose one: {o.label}</p>}
          </fieldset>
        ))}
        <Field label="Notes for the kitchen" placeholder="e.g. no onions" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}
