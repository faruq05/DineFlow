import { useState, type FormEvent } from "react";
import { AppBackdrop, Button, Card, Field } from "@dineflow/ui";
import { api, session } from "./api";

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
      const r = await api<{ token: string }>("/auth/login", { method: "POST", body: { email, password } });
      session.set(r.token);
      onDone();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <AppBackdrop />
      <Card glass className="w-full max-w-sm p-6">
        <form onSubmit={submit} className="grid gap-4">
          <div>
            <h1 className="text-2xl">Staff sign in</h1>
            <p className="text-sm text-muted">DineFlow restaurant dashboard</p>
          </div>
          <Field label="Email" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" loading={busy}>Sign in</Button>
        </form>
      </Card>
    </main>
  );
}
