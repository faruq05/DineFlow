import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Button, Field } from "@dineflow/ui";
import { api } from "./api";
import { useAction } from "./kit";

export interface SavedSecret { id: number; hint: string | null; updated_at: string; is_test?: boolean }

/** One named place for a provider secret: shows whether it is filled, and fills, replaces or clears it. Never shows the value. */
export function SecretSlot({ provider, name, label, saved, vaultReady, isTest, onChange }: {
  provider: string; name: string; label: string; saved: SavedSecret | null; vaultReady: boolean; isTest: boolean; onChange: () => Promise<unknown>;
}) {
  const [value, setValue] = useState("");
  const action = useAction();
  return (
    <form className="grid gap-2 border-b border-line py-3 first:pt-0 last:border-0 last:pb-0" onSubmit={(e) => { e.preventDefault(); void action.run(async () => {
      await api("/platform/credentials", { method: "POST", body: { provider, name, value, is_test: isTest } });
      setValue("");
      await onChange();
    }, tr("Credential saved")); }}>
      <Field label={label} type="password" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)}
        hint={saved ? `${tr("Saved")} •••• ${saved.hint ?? ""} · ${saved.is_test === false ? `${tr("Live")} · ` : ""}${saved.updated_at}` : tr("Not set")} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" loading={action.busy} disabled={!vaultReady || !value}>{saved ? tr("Replace") : tr("Save")}</Button>
        {saved && <Button type="button" size="sm" variant="outline" onClick={() => void action.run(async () => { await api(`/platform/credentials/${saved.id}`, { method: "DELETE" }); await onChange(); }, tr("Credential removed"))}>{tr("Remove")}</Button>}
      </div>
    </form>
  );
}
