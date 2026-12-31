import { tr } from "@dineflow/i18n";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button, Card, Field, Icon, LangSwitch, Photo, cx, scene } from "@dineflow/ui";
import { ENDED, api, session } from "./api";
import { Enrol, PinSignIn, deviceToken } from "./PinLogin";

export function Login({ onDone }: { onDone: () => void }) {
  const [screen, setScreen] = useState<"signin" | "signup" | "forgot" | "pin" | "enrol">(deviceToken.get() ? "pin" : "signin");
  if (screen === "pin") return <PinSignIn onDone={onDone} onOther={() => setScreen("signin")} onForget={() => { deviceToken.set(null); setScreen("signin"); }} />;
  if (screen === "enrol") return <Enrol onDone={() => setScreen("pin")} onBack={() => setScreen("signin")} />;
  if (screen === "signup") return <Signup onDone={onDone} onBack={() => setScreen("signin")} />;
  if (screen === "forgot") return <Forgot onBack={() => setScreen("signin")} />;
  return <SignIn onDone={onDone} onSignup={() => setScreen("signup")} onForgot={() => setScreen("forgot")} onEnrol={() => setScreen("enrol")} />;
}

function Forgot({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/password/forgot", { method: "POST", body: { email } });
      setSent(true);
    } catch (x) {
      setError((x as Error).message);
    }
    setBusy(false);
  }
  return (
    <Frame title={tr("Forgot your password?")} subtitle={tr("We will email you a link to choose a new one.")}>
      <Card className="p-6">
        {sent ? <p role="status" className="text-sm">{tr("If that email has an account, a reset link is on its way. It works once, for 60 minutes.")}</p> : (
          <form onSubmit={(e) => void submit(e)} className="grid gap-4">
            <Field label={tr("Email")} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" size="lg" loading={busy}>{tr("Email me a link")}</Button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm"><button type="button" onClick={onBack} className="cursor-pointer font-medium text-primary underline">{tr("Back to sign in")}</button></p>
    </Frame>
  );
}

/** Where the emailed link lands. The token sits after "#", so it is never sent to a server log. */
export function ResetPassword() {
  const [link] = useState(() => new URLSearchParams(window.location.hash.slice(1)));
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/password/reset", { method: "POST", body: { email: link.get("email"), token: link.get("token"), password } });
      session.set(null);
      setDone(true);
    } catch (x) {
      setError((x as Error).message);
    }
    setBusy(false);
  }
  return (
    <Frame title={tr("Choose a new password")} subtitle={link.get("email") ?? ""}>
      <Card className="p-6">
        {done ? <p role="status" className="text-sm">{tr("Your password is changed and other devices are signed out.")}</p> : (
          <form onSubmit={(e) => void submit(e)} className="grid gap-4">
            <Field label={tr("New password")} type="password" required minLength={10} autoComplete="new-password" hint={tr("At least 10 characters")} value={password} onChange={(e) => setPassword(e.target.value)} />
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" size="lg" loading={busy}>{tr("Save new password")}</Button>
          </form>
        )}
      </Card>
      <p className="mt-4 text-center text-sm"><a href="/" className="font-medium text-primary underline">{tr("Back to sign in")}</a></p>
    </Frame>
  );
}

export function Frame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[1.15fr_1fr]">
      <div className="relative isolate flex min-h-60 flex-col justify-between overflow-hidden bg-fg p-6 pb-16 text-white sm:min-h-72 lg:min-h-dvh lg:p-12">
        <Photo src={scene("chef")} eager className="absolute inset-0 -z-20 size-full" />
        <div aria-hidden className="df-scrim absolute inset-0 -z-10" />
        <span className="flex items-center gap-3 font-display text-lg font-bold">
          <span className="grid size-10 place-items-center rounded-md bg-primary text-primary-fg"><Icon name="table" /></span>{tr("DineFlow")}
        </span>
        <div>
          <p className="max-w-lg font-display text-2xl font-bold leading-tight sm:text-3xl lg:text-5xl">{tr("Run the whole floor from one screen.")}</p>
          <ul className="mt-6 hidden max-w-xl gap-3 lg:grid">
            {([["qr", "Guests order from a QR code on their table"], ["flame", "Orders reach the kitchen at once"], ["bill", "Bills, cash and card settle in one place"]] as const).map(([icon, text]) => (
              <li key={text} className="flex items-center gap-3 text-sm"><span className="grid size-9 place-items-center rounded-full bg-white/15 backdrop-blur"><Icon name={icon} size={16} /></span>{tr(text)}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="relative -mt-8 grid content-center rounded-t-[1.75rem] bg-bg px-4 py-8 lg:mt-0 lg:rounded-none lg:p-12">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-4 flex justify-end"><LangSwitch /></div>
          {sessionStorage.getItem(ENDED) && <p role="status" className="mb-4 rounded-md border border-line bg-low p-3 text-sm">{tr("Your sign-in ended. Please sign in again.")}</p>}
          <h1 className="text-3xl">{title}</h1>
          <p className="mb-5 mt-1 text-sm text-muted">{subtitle}</p>
          {children}
        </div>
      </div>
    </main>
  );
}

function SignIn({ onDone, onSignup, onForgot, onEnrol }: { onDone: () => void; onSignup: () => void; onForgot: () => void; onEnrol: () => void }) {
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
    <Frame title={tr("Service terminal")} subtitle={tr("DineFlow staff sign in")}>
      <Card className="p-6">
        <form onSubmit={(e) => void submit(e)} className="grid gap-4">
          <Field label={tr("Email")} type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label={tr("Password")} type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" loading={busy}>{tr("Clock in")}</Button>
          <button type="button" onClick={onForgot} className="cursor-pointer text-sm font-medium text-primary underline">{tr("Forgot your password?")}</button>
          <button type="button" onClick={onEnrol} className="cursor-pointer text-sm font-medium text-primary underline">{tr("Enrol this device for PIN sign-in")}</button>
        </form>
      </Card>
      <p className="mt-4 text-center text-sm text-muted">{tr("New restaurant?")}{" "}<button type="button" onClick={onSignup} className="cursor-pointer font-medium text-primary underline">{tr("Create your workspace")}</button></p>
    </Frame>
  );
}

const DRAFT = "dineflow.signup.draft";
const EMPTY = { restaurant: "", branch: "", owner: "", email: "", password: "", tables: "6", vat: "5", duty: "0", service: "5", staffName: "", staffEmail: "", staffPassword: "", staffRole: "waiter" };
const STEPS = ["Restaurant", "Tables and tax", "Invite staff"];

function Signup({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<typeof EMPTY>(() => {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(DRAFT) ?? "{}") }; } catch { return EMPTY; }
  });
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const bind = (k: keyof typeof EMPTY) => ({ value: f[k], onChange: (e: { target: { value: string } }) => { setSaved(false); setF((s) => ({ ...s, [k]: e.target.value })); } });

  function saveDraft() {
    const { password: _a, staffPassword: _b, ...rest } = f; // passwords are never stored
    localStorage.setItem(DRAFT, JSON.stringify(rest));
    setSaved(true);
  }

  async function launch() {
    setBusy(true);
    setError("");
    try {
      const r = await api<{ token: string }>("/auth/signup", { method: "POST", body: { restaurant_name: f.restaurant.trim(), name: f.owner.trim(), email: f.email.trim(), password: f.password } });
      session.set(r.token);
    } catch (x) {
      setError((x as Error).message);
      setBusy(false);
      return;
    }
    // The workspace exists now; anything that fails below can be finished in Settings.
    const bps = (v: string) => Math.round((Number(v) || 0) * 100);
    const work: Promise<unknown>[] = [api("/dashboard/settings", { method: "PATCH", body: { branch: f.branch.trim() || null, charges: [
      { name: "Service charge", rate_bps: bps(f.service), on: "food" },
      { name: "Supplementary duty", rate_bps: bps(f.duty), on: "food" },
      { name: "VAT", rate_bps: bps(f.vat), on: "running" },
    ].filter((c) => c.rate_bps > 0) } })];
    const count = Math.min(40, Math.max(0, Math.floor(Number(f.tables) || 0)));
    for (let n = 1; n <= count; n++) work.push(api("/dashboard/tables", { method: "POST", body: { name: `T${n}`, capacity: 4 } }));
    if (f.staffEmail.trim()) work.push(api("/dashboard/staff", { method: "POST", body: { name: f.staffName.trim() || "Staff", email: f.staffEmail.trim(), password: f.staffPassword, role: f.staffRole } }));
    const failed = (await Promise.allSettled(work)).filter((x) => x.status === "rejected").length;
    localStorage.removeItem(DRAFT);
    if (failed) window.alert(tr("Your workspace is ready, but {0} setup step(s) did not finish. Check Settings and QR management.", failed));
    onDone();
  }

  function next(e: FormEvent) {
    e.preventDefault();
    if (step < STEPS.length - 1) setStep(step + 1);
    else void launch();
  }

  return (
    <Frame title={tr("DineFlow partner")} subtitle={tr("Set up your dine-in workspace")}>
      <Card className="p-6">
        <ol className="mb-5 grid grid-cols-3 gap-2" aria-label={tr("Setup steps")}>
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className="grid gap-1.5">
              <span className={cx("h-1.5 rounded-full", i <= step ? "bg-primary" : "bg-high")} />
              <span className={cx("text-xs", i === step ? "font-semibold" : "text-muted")}>{i + 1}. {tr(s)}</span>
            </li>
          ))}
        </ol>
        <form onSubmit={next} className="grid gap-3">
          {step === 0 && (
            <>
              <Field label={tr("Restaurant name")} required maxLength={120} {...bind("restaurant")} />
              <Field label={tr("Primary branch")} maxLength={80} placeholder={tr("Gulshan")} {...bind("branch")} />
              <Field label={tr("Your name")} required maxLength={120} autoComplete="name" {...bind("owner")} />
              <Field label={tr("Owner email")} type="email" required autoComplete="username" {...bind("email")} />
              <Field label={tr("Password")} type="password" required minLength={10} autoComplete="new-password" hint={tr("At least 10 characters")} {...bind("password")} />
            </>
          )}
          {step === 1 && (
            <>
              <Field label={tr("Number of tables")} type="number" min={0} max={40} required {...bind("tables")} />
              <div className="grid grid-cols-3 gap-2">
                <Field label={tr("VAT %")} type="number" min={0} max={50} step="0.01" required {...bind("vat")} />
                <Field label={tr("Duty %")} type="number" min={0} max={50} step="0.01" required {...bind("duty")} />
                <Field label={tr("Service %")} type="number" min={0} max={50} step="0.01" required {...bind("service")} />
              </div>
              <p className="text-xs text-muted">{tr("You can change all of these later.")}</p>
            </>
          )}
          {step === 2 && (
            <>
              <p className="text-sm text-muted">{tr("Optional. Add your first team member now, or later in Settings.")}</p>
              <Field label={tr("Name")} maxLength={120} autoComplete="off" {...bind("staffName")} />
              <Field label={tr("Email")} type="email" autoComplete="off" {...bind("staffEmail")} />
              <Field label={tr("Password")} type="password" minLength={10} required={!!f.staffEmail} autoComplete="new-password" {...bind("staffPassword")} />
              <label className="grid gap-1 text-sm font-medium">{tr("Role")}
                <select {...bind("staffRole")} className="h-11 rounded-md border border-line bg-surface px-3 font-normal"><option value="waiter">{tr("Waiter")}</option><option value="kitchen">{tr("Kitchen")}</option></select>
              </label>
            </>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={step === 0 ? onBack : () => setStep(step - 1)}>{tr("Back")}</Button>
            <Button variant="outline" onClick={saveDraft}>{saved ? tr("Draft saved") : tr("Save draft")}</Button>
            <Button type="submit" size="lg" className="ml-auto" loading={busy}>{step === STEPS.length - 1 ? tr("Launch workspace") : tr("Continue")}</Button>
          </div>
        </form>
      </Card>
    </Frame>
  );
}
