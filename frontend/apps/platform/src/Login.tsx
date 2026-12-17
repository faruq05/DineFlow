import { tr } from "@dineflow/i18n";
import { useState, type FormEvent } from "react";
import { Button, Card, Field, Icon, LangSwitch } from "@dineflow/ui";
import { api, session } from "./api";

/** DineFlow staff only. Restaurant accounts get the same "invalid credentials" answer as a wrong password. */
export function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string }>("/platform/auth/login", { method: "POST", body: { email: email.trim(), password } });
      session.set(r.token);
      onDone();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="relative grid min-h-dvh place-items-center p-4">
      <div className="absolute right-4 top-4"><LangSwitch /></div>
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <span className="grid size-14 place-items-center rounded-lg bg-primary text-primary-fg shadow-card"><Icon name="chart" size={26} /></span>
          <div>
            <h1 className="text-2xl">{tr("DineFlow Platform")}</h1>
            <p className="mt-1 text-sm text-muted">{tr("For DineFlow staff only")}</p>
          </div>
        </div>
        <Card className="p-6">
          <form onSubmit={(e) => void submit(e)} className="grid gap-4">
            <Field label={tr("Email")} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Field label={tr("Password")} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" size="lg" loading={busy}>{tr("Sign in")}</Button>
          </form>
        </Card>
        <p className="mt-4 text-center text-xs text-muted">{tr("Restaurant staff sign in to their own dashboard instead.")}</p>
      </div>
    </main>
  );
}
