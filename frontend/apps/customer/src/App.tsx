import { tr } from "@dineflow/i18n";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { MenuItem } from "@dineflow/mocks";
import { useTheme } from "@dineflow/theme";
import { Assistant, useToast } from "@dineflow/ui";
import { api } from "./api";
import { liveHistory, liveRespond, quickStarts } from "./assistant/live";
import type { Tag } from "./assistant/tags";
import { useCart } from "./cart";
import { useMenu } from "./data";
import { useOrders } from "./orders";
import { CartScreen } from "./screens/CartScreen";
import { Checkout } from "./screens/Checkout";
import { Entry } from "./screens/Entry";
import { ItemScreen } from "./screens/ItemScreen";
import { MenuScreen } from "./screens/MenuScreen";
import { Tracking } from "./screens/Tracking";
import { CashConfirm, Review, ThankYou } from "./screens/AfterMeal";

/** Screens live in the URL hash, so the phone's back button works and /t/{token} stays intact. */
function useRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, "");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => { setRoute(read()); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  const go = useCallback((to: string) => { window.location.hash = to; }, []);
  return [route, go] as const;
}

export function App() {
  const toast = useToast();
  const cart = useCart();
  const { token, menu } = useMenu();
  const { theme } = useTheme();
  const orders = useOrders(token);
  const [route, go] = useRoute();
  const [tags, setTags] = useState<Tag[]>([]);
  const [ask, setAsk] = useState<{ id: number; text: string } | null>(null);
  // What the restaurant called its assistant, and whether it is switched on.
  const [bot, setBot] = useState({ enabled: true, name: "Chef AI", greeting: "" });
  useEffect(() => {
    let stale = false;
    api<{ enabled: boolean; name: string; greeting: string }>(`/t/${token}/assistant`)
      .then((b) => { if (!stale && b?.name) setBot(b); })
      .catch(() => { /* keep the default; the chat itself says when it is unavailable */ });
    return () => { stale = true; };
  }, [token]);
  const botName = bot.name === "Chef AI" ? tr("Chef AI") : bot.name;

  const [screen, id] = route.split("/");
  const item = screen === "item" ? menu.find((m) => m.id === id) : undefined;
  const last = orders.saved[orders.saved.length - 1]?.order;
  const onTrack = last ? () => go("track") : null;

  const askChef = useCallback((text: string) => setAsk({ id: Date.now(), text }), []);
  const openItem = useCallback((m: MenuItem) => go(`item/${m.id}`), [go]);
  const respond = useMemo(() => liveRespond(token, openItem, cart.refresh), [token, openItem, cart.refresh]);
  const history = useMemo(() => liveHistory(token, openItem, cart.refresh), [token, openItem, cart.refresh]);
  const quickAdd = useCallback((m: MenuItem) => {
    if (m.options?.some((o) => o.min > 0)) return openItem(m); // required choices must be made first
    cart.add({ item: m, qty: 1, choices: {}, note: "" });
    toast(tr("{0} added", m.name));
  }, [cart, openItem, toast]);

  let view;
  if (item) {
    view = <ItemScreen key={item.id} item={item} onOpenItem={openItem} onBack={() => go("menu")} onAdd={(l) => { cart.add(l); toast(tr("{0} added", l.item.name)); go("menu"); }} />;
  } else if (screen === "cart") {
    view = <CartScreen onBack={() => go("menu")} onCheckout={() => go("checkout")} onAdd={(mid) => { const m = menu.find((x) => x.id === mid); if (m) quickAdd(m); }} />;
  } else if (screen === "checkout") {
    view = <Checkout orders={orders} onBack={() => go("cart")} onDone={() => go("track")} />;
  } else if (screen === "track") {
    view = <Tracking orders={orders} onBack={() => go("menu")} onMore={() => go("menu")} onCash={(oid) => go(`cash/${oid}`)} onReview={(oid) => go(`review/${oid}`)} />;
  } else if (screen === "cash") {
    view = <CashConfirm orders={orders} id={id} onBack={() => go("track")} onReview={(oid) => go(`review/${oid}`)} />;
  } else if (screen === "review") {
    view = <Review key={id} orders={orders} id={id} onDone={() => go("thanks")} />;
  } else if (screen === "thanks") {
    view = <ThankYou onBack={() => go("track")} onMenu={() => go("menu")} />;
  } else if (screen === "menu" || screen === "item") {
    view = <MenuScreen tags={tags} setTags={setTags} onOpenItem={openItem} onAdd={quickAdd} onAsk={askChef} assistant={bot.enabled ? botName : null} onCart={() => go("cart")} onTrack={onTrack} onHome={() => go("")} />;
  } else {
    view = <Entry onStart={() => go("menu")} assistant={bot.enabled ? botName : null} onAskChef={() => { go("menu"); askChef(tr("What do you recommend?")); }} />;
  }

  return (
    <>
      {view}
      {bot.enabled && <Assistant title={botName} note={tr("AI waiter · you can always order from the menu")} request={ask} hideOrb={theme.assistantStyle === "inline" || screen !== "menu"}
        greeting={bot.greeting || <>{tr("Hey there,")}{" "}<span className="text-primary">{tr("what are you craving?")}</span></>} quickStarts={quickStarts} placeholder={tr("Try “spicy under 500”")}
        storageKey="dineflow.customer.assistant"
        respond={respond} loadHistory={history} />}
    </>
  );
}
