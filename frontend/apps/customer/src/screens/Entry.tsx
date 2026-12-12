import { restaurant } from "@dineflow/mocks";
import { useTheme } from "@dineflow/theme";
import { Badge, Button, Field, Icon } from "@dineflow/ui";
import { useCart } from "../cart";
import { useMenu } from "../data";
import { Hero } from "../parts";

/** Screen 1: the QR landing page. */
export function Entry({ onStart, onAskChef }: { onStart: () => void; onAskChef: () => void }) {
  const { token, tableName, area, capacity, profile } = useMenu();
  const { dinerName, setDinerName } = useCart();
  const { theme } = useTheme();
  const table = tableName.replace(/^T(?=\d)/, "");
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[1.1fr_1fr]">
      <Hero cover={theme.hero} className="flex min-h-[19rem] flex-col justify-between p-5 text-white sm:min-h-[24rem] sm:p-8 lg:sticky lg:top-0 lg:h-dvh lg:p-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur">
            <Icon name={token ? "check" : "qr"} size={14} />{token ? "QR checked in" : "Demo preview"}
          </span>
          <span className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur">Dine-in only</span>
        </div>
        <div className="pt-16">
          {profile.tagline && <p className="mb-2 max-w-md text-sm text-white/85 sm:text-base">{profile.tagline}</p>}
          <h1 className="max-w-xl text-[2.25rem] leading-[1.05] sm:text-5xl lg:text-6xl">{restaurant.name}</h1>
        </div>
      </Hero>

      <div className="relative z-10 mx-auto -mt-5 grid w-full max-w-xl content-center gap-4 rounded-t-lg bg-bg p-4 pb-10 sm:p-8 lg:mt-0 lg:rounded-none">
        <section className="df-card grid gap-4 p-5" aria-label="Where you are">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary/15 text-secondary"><Icon name="pin" /></span>
            <div className="min-w-0">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Branch</p>
              <p className="font-display text-lg font-bold">{profile.branch || restaurant.name}</p>
              {profile.address && <p className="text-sm text-muted">{profile.address}</p>}
              {profile.hours && <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted"><Icon name="clock" size={14} />{profile.hours}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3 border-t border-line pt-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><Icon name="table" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium uppercase tracking-wide text-muted">Your table</p>
              <p className="font-display text-2xl font-bold leading-tight">Table {table}</p>
              {area && <p className="text-sm text-muted">{area}</p>}
            </div>
            {capacity && <Badge tone="accent">{capacity} seats</Badge>}
          </div>
        </section>

        <section className="df-card grid gap-2 p-5">
          <Field label="Your name for the table cart" placeholder="Optional" autoComplete="given-name" maxLength={80} value={dinerName} onChange={(e) => setDinerName(e.target.value)} />
          <p className="text-xs text-muted">Everyone who scans this table’s code shares one basket. Your name shows next to the dishes you add.</p>
        </section>

        <div className="grid gap-2.5">
          <Button size="lg" block onClick={onStart}>Start ordering at Table {table}<Icon name="chevron" size={18} /></Button>
          <Button size="lg" block variant="secondary" onClick={onAskChef}><Icon name="spark" size={18} />Ask Chef AI what’s good</Button>
          <p className="text-center text-xs text-muted">Chef AI is a demo helper for now. It suggests from this menu only.</p>
        </div>
      </div>
    </main>
  );
}
