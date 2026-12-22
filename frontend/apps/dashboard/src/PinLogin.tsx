import { tr } from "@dineflow/i18n";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Card, Field } from "@dineflow/ui";
import { api, session } from "./api";
import { Frame } from "./Login";

const KEY = "dineflow.staff.device";
/** The secret this device got when the owner enrolled it. */
export const deviceToken = {
  get: () => localStorage.getItem(KEY),
  set: (t: string | null) => (t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY)),
};
const headers = () => ({ "X-Device-Token": deviceToken.get() ?? "" });

export function Enrol({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ device_token: string }>("/auth/device/enrol", { method: "POST", body: { code } });
      deviceToken.set(r.device_token);
      onDone();
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
    }
  }
  return (
    <Frame title={tr("Enrol this device")} subtitle={tr("Ask the owner for a code from Settings, then Staff.")}>
      <Card className="p-6">
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <Field label={tr("Enrolment code")} required maxLength={8} autoComplete="off" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" loading={busy}>{tr("Enrol")}</Button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm"><button type="button" onClick={onBack} className="cursor-pointer font-medium text-primary underline">{tr("Back to sign in")}</button></p>
    </Frame>
  );
}

interface Person { id: number; name: string; role: string }

export function PinSignIn({ onDone, onOther, onForget }: { onDone: () => void; onOther: () => void; onForget: () => void }) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [restaurant, setRestaurant] = useState("");
  const [who, setWho] = useState<Person | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ data: Person[]; restaurant: { name: string } }>("/auth/device/staff", { headers: headers() })
      .then((r) => { setPeople(r.data); setRestaurant(r.restaurant.name); })
      .catch(() => onForget()); // this device was removed by the owner
  }, [onForget]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!who) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string }>("/auth/pin-login", { method: "POST", headers: headers(), body: { user_id: who.id, pin } });
      session.set(r.token);
      onDone();
    } catch (x) {
      setError((x as Error).message);
      setPin("");
      setBusy(false);
    }
  }
  return (
    <Frame title={restaurant || tr("Staff sign in")} subtitle={who ? tr("Hi {0}, enter your PIN", who.name) : tr("Tap your name")}>
      <Card className="p-6">
        {!who ? (
          <ul className="grid gap-2">
            {people?.map((p) => <li key={p.id}><Button variant="outline" className="w-full" onClick={() => setWho(p)}>{p.name}</Button></li>)}
            {people?.length === 0 && <li className="text-sm text-muted">{tr("No one has a PIN yet. The owner sets PINs in Settings.")}</li>}
          </ul>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="grid gap-4">
            <Field label={tr("PIN")} type="password" inputMode="numeric" required maxLength={6} autoComplete="off" autoFocus value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" size="lg" loading={busy}>{tr("Clock in")}</Button>
            <button type="button" onClick={() => { setWho(null); setPin(""); setError(""); }} className="cursor-pointer text-sm font-medium text-primary underline">{tr("Not you?")}</button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm"><button type="button" onClick={onOther} className="cursor-pointer font-medium text-primary underline">{tr("Sign in with email instead")}</button></p>
    </Frame>
  );
}
