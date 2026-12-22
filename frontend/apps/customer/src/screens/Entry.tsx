import { tr } from "@dineflow/i18n";
import { formatMoney, restaurant } from "@dineflow/mocks";
import { useTheme } from "@dineflow/theme";
import { Badge, Button, Field, Icon, LangSwitch } from "@dineflow/ui";
import { useCart } from "../cart";
import { useMenu } from "../data";
import { FoodVisual } from "../FoodVisual";
import { Hero } from "../parts";

const POINTS = [["users", "Order together", "One basket per table"], ["clock", "Live updates", "Follow your food"], ["cash", "Pay your way", "Online or cash"]] as const;

/** Screen 1: the QR landing page. */
export function Entry({ onStart, onAskChef, assistant }: { onStart: () => void; onAskChef: () => void; assistant: string | null }) {
  const { tableName, area, capacity, profile, menu, categories } = useMenu();
  const { dinerName, setDinerName } = useCart();
  const { theme } = useTheme();
  const table = tableName.replace(/^T(?=\d)/, "");
  const taste = categories.flatMap((c) => menu.filter((m) => m.category === c && m.available && m.image).slice(0, 1)).slice(0, 4);
  return (
    <main className="min-h-dvh lg:grid lg:grid-cols-[1.25fr_1fr]">
      <Hero cover={theme.hero} className="flex min-h-[24rem] flex-col justify-between p-5 text-white sm:min-h-[30rem] sm:p-8 lg:sticky lg:top-0 lg:h-dvh lg:p-14">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-black/35 px-3 py-1.5 text-xs font-medium backdrop-blur">
            <Icon name="check" size={14} />{tr("QR checked in")}
          </span>
          <span className="flex items-center gap-2"><span className="rounded-full bg-black/35 px-3 py-1.5 text-xs font-medium backdrop-blur">{tr("Dine-in only")}</span><LangSwitch className="bg-black/35" /></span>
        </div>
        <div className="pb-6 lg:pb-0">
          <p className="df-eyebrow mb-3 opacity-85">{tr("Welcome to Table")}{" "}{table}</p>
          <h1 className="max-w-2xl text-[2.6rem] leading-[1.02] sm:text-6xl xl:text-7xl">{restaurant.name}</h1>
          {profile.tagline && <p className="mt-3 max-w-md text-base text-white/90 sm:text-lg">{profile.tagline}</p>}
          <ul className="mt-6 hidden max-w-xl grid-cols-3 gap-3 sm:grid">
            {POINTS.map(([icon, title, detail]) => (
              <li key={title} className="rounded-lg border border-white/20 bg-black/30 p-3 backdrop-blur">
                <Icon name={icon} size={18} />
                <p className="mt-2 text-sm font-semibold">{tr(title)}</p>
                <p className="text-xs text-white/75">{tr(detail)}</p>
              </li>
            ))}
          </ul>
        </div>
      </Hero>

      <div className="relative z-10 mx-auto -mt-6 grid w-full max-w-xl content-center gap-4 rounded-t-[1.75rem] bg-bg p-4 pb-10 sm:p-8 lg:mt-0 lg:rounded-none">
        <section className="df-card grid gap-4 p-5" aria-label={tr("Where you are")}>
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary/12 text-primary"><Icon name="table" /></span>
            <div className="min-w-0 flex-1">
              <p className="df-eyebrow text-muted">{tr("Your table")}</p>
              <p className="font-display text-2xl font-bold leading-tight">{tr("Table")}{" "}{table}</p>
              {area && <p className="text-sm text-muted">{area}</p>}
            </div>
            {capacity && <Badge tone="accent">{capacity}{" "}{tr("seats")}</Badge>}
          </div>
          <div className="flex items-start gap-3 border-t border-line pt-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary/15 text-secondary"><Icon name="pin" /></span>
            <div className="min-w-0">
              <p className="font-display text-base font-bold">{profile.branch || restaurant.name}</p>
              {profile.address && <p className="text-sm text-muted">{profile.address}</p>}
              {profile.hours && <p className="mt-0.5 inline-flex items-center gap-1.5 text-sm text-muted"><Icon name="clock" size={14} />{profile.hours}</p>}
            </div>
          </div>
        </section>

        {taste.length > 0 && (
          <section aria-label={tr("A taste of the menu")}>
            <p className="df-eyebrow mb-2 text-muted">{tr("A taste of the menu")}</p>
            <ul className="grid grid-cols-4 gap-2 sm:gap-3">
              {taste.map((m) => (
                <li key={m.id}>
                  <button type="button" onClick={onStart} className="group block w-full cursor-pointer text-left">
                    <span className="block aspect-square overflow-hidden rounded-lg shadow-card">
                      <FoodVisual item={m} className="size-full rounded-none transition duration-300 group-hover:scale-105" />
                    </span>
                    <span className="mt-1.5 block truncate text-xs font-medium">{m.name}</span>
                    <span className="df-price block text-xs text-primary">{formatMoney(m.price)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid gap-2.5">
          <Button size="lg" block onClick={onStart}>{tr("Start ordering at Table")}{" "}{table}<Icon name="chevron" size={18} /></Button>
          {assistant && (
            <>
              <Button size="lg" block variant="secondary" onClick={onAskChef}><Icon name="spark" size={18} />{tr("Ask {0} what’s good", assistant)}</Button>
              <p className="text-center text-xs text-muted">{tr("{0} suggests from this menu only. For allergies, always ask a member of staff.", assistant)}</p>
            </>
          )}
        </div>

        <section className="df-card grid gap-2 p-5">
          <Field label={tr("Your name for the table cart")} placeholder={tr("Optional")} autoComplete="given-name" maxLength={80} value={dinerName} onChange={(e) => setDinerName(e.target.value)} />
          <p className="text-xs text-muted">{tr("Everyone who scans this table’s code shares one basket. Your name shows next to the dishes you add.")}</p>
        </section>
        <nav aria-label={tr("Legal")} className="flex justify-center gap-4 text-xs text-muted">
          {([["terms", "Terms"], ["privacy", "Privacy"], ["refunds", "Refunds"]] as const).map(([page, label]) => (
            <a key={page} href={`/legal/${page}.html`} target="_blank" rel="noreferrer" className="underline">{tr(label)}</a>
          ))}
        </nav>
      </div>
    </main>
  );
}
