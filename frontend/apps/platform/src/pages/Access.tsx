import { tr } from "@dineflow/i18n";
import { useState } from "react";
import { Badge, Button, Card, Field, Select, Sheet } from "@dineflow/ui";
import { api } from "../api";
import { Empty, PageHeader, Panel, useAction, useLoad } from "../kit";
import type { AdminRow, PermissionGroup, RoleRow } from "../types";

/** DineFlow staff accounts and the roles that decide what each can see and do. All changes are saved on the server and logged. */
export function Access() {
  const [admins, reloadAdmins] = useLoad<AdminRow[]>("/platform/admins");
  const [roles, reloadRoles] = useLoad<RoleRow[]>("/platform/roles");
  const [groups] = useLoad<PermissionGroup[]>("/platform/permissions");
  const [editRole, setEditRole] = useState<RoleRow | "new" | null>(null);
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const { run, busy } = useAction();
  const reload = () => { void reloadAdmins(); void reloadRoles(); };

  const post = (path: string, email: string, done: string) => run(async () => {
    const r = await api<{ password?: string }>(path, { method: "POST" });
    if (r.password) setSecret({ email, password: r.password });
    reload();
  }, done);

  return (
    <>
      <PageHeader title={tr("Staff and roles")} subtitle={tr("Who can sign in to the DineFlow platform and what each role may do.")} />
      {secret && (
        <Card role="status" className="mb-4 border-primary/40 p-4 text-sm">
          <p className="font-semibold">{tr("One-time password for {0}", secret.email)}</p>
          <p className="mt-1 select-all font-mono text-base">{secret.password}</p>
          <p className="mt-1 text-xs text-muted">{tr("Shown once and not stored. Share it safely; they should change it after signing in.")}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setSecret(null)}>{tr("Done")}</Button>
        </Card>
      )}
      <Panel title={tr("Staff")} flush action={<Button size="sm" onClick={() => setAdding(true)} disabled={!roles}>{tr("Add staff")}</Button>}>
        {!admins ? <p role="status" className="p-4 text-sm text-muted">{tr("Loading…")}</p> : admins.length === 0 ? <Empty icon="users">{tr("No staff yet.")}</Empty> : (
          <ul className="divide-y divide-line">
            {admins.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{a.name}</span><span className="block truncate text-xs text-muted">{a.email}</span></span>
                <Select label={tr("Role")} value={String(a.role_id)} onChange={(v) => void run(() => api(`/platform/admins/${a.id}`, { method: "PATCH", body: { role_id: Number(v) } }).then(reload), tr("Role changed"))}
                  options={(roles ?? []).map((r) => ({ value: String(r.id), label: r.name }))} />
                {a.disabled && <Badge tone="danger">{tr("Disabled")}</Badge>}
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void post(`/platform/admins/${a.id}/password`, a.email, tr("Password reset"))}>{tr("Reset password")}</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void post(`/platform/admins/${a.id}/${a.disabled ? "enable" : "disable"}`, a.email, a.disabled ? tr("Enabled") : tr("Disabled"))}>{a.disabled ? tr("Enable") : tr("Disable")}</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title={tr("Roles")} className="mt-4" flush action={<Button size="sm" onClick={() => setEditRole("new")}>{tr("New role")}</Button>}>
        {!roles ? <p role="status" className="p-4 text-sm text-muted">{tr("Loading…")}</p> : (
          <ul className="divide-y divide-line">
            {roles.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <span className="min-w-0 flex-1"><span className="block font-medium">{r.name}{r.is_system && <Badge className="ml-2">{tr("Built in")}</Badge>}</span>
                  <span className="block text-xs text-muted">{r.description || tr("{0} permissions", r.permissions.length)} · {tr("{0} staff", r.staff)}</span></span>
                {!r.is_system && <Button size="sm" variant="outline" onClick={() => setEditRole(r)}>{tr("Edit")}</Button>}
                {!r.is_system && <Button size="sm" variant="outline" disabled={busy || r.staff > 0} onClick={() => void run(() => api(`/platform/roles/${r.id}`, { method: "DELETE" }).then(reload), tr("Role removed"))}>{tr("Remove")}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {groups && <RoleSheet key={editRole === null ? "none" : editRole === "new" ? "new" : editRole.id} role={editRole} groups={groups} onClose={() => setEditRole(null)} onSaved={() => { setEditRole(null); reload(); }} />}
      {roles && <StaffSheet open={adding} roles={roles} onClose={() => setAdding(false)} onCreated={(email, password) => { setAdding(false); setSecret({ email, password }); reload(); }} />}
    </>
  );
}

function RoleSheet({ role, groups, onClose, onSaved }: { role: RoleRow | "new" | null; groups: PermissionGroup[]; onClose: () => void; onSaved: () => void }) {
  const existing = role && role !== "new" ? role : null;
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [perms, setPerms] = useState<string[]>(existing?.permissions ?? []);
  const { run, busy } = useAction();
  const toggle = (k: string) => setPerms((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));
  return (
    <Sheet open={role !== null} onClose={onClose} title={existing ? tr("Edit role") : tr("New role")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await api(existing ? `/platform/roles/${existing.id}` : "/platform/roles", { method: existing ? "PATCH" : "POST", body: { name, description, permissions: perms } });
        onSaved();
      }, tr("Role saved")); }}>
        <Field label={tr("Role name")} required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        <Field label={tr("Description")} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        {groups.map((g) => (
          <fieldset key={g.group} className="grid gap-1">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{tr(g.group)}</legend>
            {g.items.map((i) => (
              <label key={i.key} className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="size-4 accent-primary" checked={perms.includes(i.key)} onChange={() => toggle(i.key)} />{tr(i.label)}
              </label>
            ))}
          </fieldset>
        ))}
        <Button type="submit" size="lg" loading={busy}>{tr("Save role")}</Button>
      </form>
    </Sheet>
  );
}

function StaffSheet({ open, roles, onClose, onCreated }: { open: boolean; roles: RoleRow[]; onClose: () => void; onCreated: (email: string, password: string) => void }) {
  const [form, setForm] = useState({ name: "", email: "", role_id: "" });
  const { run, busy } = useAction();
  return (
    <Sheet open={open} onClose={onClose} title={tr("Add staff")} side="center">
      <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        const r = await api<{ password: string }>("/platform/admins", { method: "POST", body: { ...form, role_id: Number(form.role_id) } });
        onCreated(form.email, r.password);
        setForm({ name: "", email: "", role_id: "" });
      }); }}>
        <Field label={tr("Name")} required maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Field label={tr("Email")} type="email" required maxLength={190} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Select label={tr("Role")} value={form.role_id} onChange={(v) => setForm({ ...form, role_id: v })} options={[{ value: "", label: tr("Choose a role") }, ...roles.map((r) => ({ value: String(r.id), label: r.name }))]} />
        <Button type="submit" size="lg" loading={busy} disabled={!form.role_id}>{tr("Create account")}</Button>
      </form>
    </Sheet>
  );
}
