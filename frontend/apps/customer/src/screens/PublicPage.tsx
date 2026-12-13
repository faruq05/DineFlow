import { tr } from "@dineflow/i18n";
import { restaurant } from "@dineflow/mocks";
import { Badge, Icon, LangSwitch, Photo, scene } from "@dineflow/ui";
import { useMenu } from "../data";
import { FoodVisual } from "../FoodVisual";
import { priceLabel } from "../parts";

/** A restaurant's public web page (/r/its-name). Ordering still starts from the QR code on a table. */
export function PublicPage() {
  const { profile, menu, categories } = useMenu();
  return (
    <main className="min-h-dvh pb-10">
      <header className="relative isolate flex min-h-72 flex-col justify-between overflow-hidden p-4 text-white sm:p-8">
        <Photo src={scene("dining-room")} eager className="absolute inset-0 -z-20 size-full" />
        <div aria-hidden className="df-scrim absolute inset-0 -z-10" />
        <div className="flex justify-end"><LangSwitch /></div>
        <div className="mx-auto w-full max-w-5xl">
          <h1 className="text-4xl leading-tight sm:text-5xl">{restaurant.name}</h1>
          {profile.tagline && <p className="mt-2 max-w-xl text-sm opacity-90">{profile.tagline}</p>}
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {profile.address && <li className="flex items-center gap-2"><Icon name="table" size={16} />{profile.address}</li>}
            {profile.hours && <li className="flex items-center gap-2"><Icon name="clock" size={16} />{profile.hours}</li>}
          </ul>
        </div>
      </header>
      <div className="mx-auto grid max-w-5xl gap-8 px-4 pt-6">
        <p className="df-card flex items-center gap-3 p-4 text-sm"><Icon name="qr" />{tr("To order, scan the QR code on your table.")}</p>
        {categories.length === 0 && <p className="text-center text-sm text-muted">{tr("The menu is not online yet.")}</p>}
        {categories.map((category) => (
          <section key={category} aria-label={category}>
            <h2 className="mb-3 text-2xl">{category}</h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {menu.filter((m) => m.category === category).map((m) => (
                <li key={m.id} className="df-card flex gap-3 p-3">
                  <FoodVisual item={m} size="sm" className="size-20 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base">{m.name}</h3>
                      <span className="df-price shrink-0 text-sm text-primary">{priceLabel(m)}</span>
                    </div>
                    <p className="text-xs text-muted">{m.description}</p>
                    {!!m.allergens?.length && <p className="mt-1 text-xs"><span className="font-semibold">{tr("Allergens:")}</span>{" "}{m.allergens.map((a) => tr(a)).join(", ")}</p>}
                    <div className="mt-1 flex flex-wrap gap-1">
                      {!m.available && <Badge tone="danger">{tr("Sold out")}</Badge>}
                      {m.tags.map((t) => <Badge key={t} tone="secondary" className="capitalize">{tr(t)}</Badge>)}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </main>
  );
}
