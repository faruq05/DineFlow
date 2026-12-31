import type { CSSProperties, ReactNode } from "react";
import { cartTotals, dish, taka, type Cart } from "./demo";
import { DishPic, Icon, cx, type IconName } from "./ui";

/** Small, simplified drawings of the real screens. They are illustrations: nothing here talks to a restaurant. */

const d = (ms: number) => ({ "--delay": `${ms}ms` }) as CSSProperties;
const Line = ({ l, r, strong }: { l: ReactNode; r: ReactNode; strong?: boolean }) => <div className={cx("flex justify-between gap-3", strong ? "border-t border-beige pt-2 text-sm font-semibold" : "text-muted")}><span>{l}</span><span className="tabular-nums">{r}</span></div>;
const Pill = ({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "ember" | "leaf" | "ink" | "amber" }) => (
  <span className={cx("inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[0.68rem] font-semibold", { soft: "bg-soft text-muted", ember: "bg-blush text-deep", leaf: "bg-leaf text-olive-deep", ink: "bg-ink text-ivory", amber: "bg-[#ffeeda] text-[#7f5700]" }[tone])}>{children}</span>
);
const FakeButton = ({ children, tone = "deep" }: { children: ReactNode; tone?: "deep" | "ink" }) => <span className={cx("block rounded-full py-2.5 text-center text-xs font-semibold text-white", tone === "deep" ? "bg-deep" : "bg-ink")}>{children}</span>;
const Input = ({ label, value, delay = 0 }: { label: string; value: string; delay?: number }) => <div><p className="mb-1 text-[0.68rem] text-muted">{label}</p><p className="rounded-lg border border-beige bg-white px-2.5 py-2 text-xs font-medium"><span className="swap block" style={d(delay)}>{value}</span></p></div>;

/** A drawn QR pattern: decoration, not a working code. */
const CELLS = Array.from({ length: 21 * 21 }, (_, i) => {
  const x = i % 21, y = Math.floor(i / 21);
  const eye = (a: number, b: number) => { const u = x - a, v = y - b; return u < -1 || v < -1 || u > 7 || v > 7 ? null : u < 0 || v < 0 || u > 6 || v > 6 ? false : u === 0 || v === 0 || u === 6 || v === 6 || (u > 1 && u < 5 && v > 1 && v < 5); };
  return eye(0, 0) ?? eye(14, 0) ?? eye(0, 14) ?? ((x * 7 + y * 13 + x * y * 3 + ((x ^ y) * 5)) % 11 < 5);
});
const QR = CELLS.map((on, i) => (on ? `M${i % 21} ${Math.floor(i / 21)}h1v1h-1z` : "")).join("");
export const QrArt = ({ className }: { className?: string }) => <svg aria-hidden viewBox="0 0 21 21" shapeRendering="crispEdges" className={className}><path d={QR} fill="currentColor" /></svg>;

export function Phone({ children, className, title = "The Urban Plate", tag = "Table 8" }: { children: ReactNode; className?: string; title?: string; tag?: string }) {
  return (
    <div className={cx("w-[17.5rem] max-w-full rounded-[2.6rem] bg-ink p-2.5 text-ink shadow-[0_40px_90px_-30px_rgb(23_23_20/0.6),inset_0_0_0_1.5px_#4a4944]", className)}>
      <div className="flex h-[32rem] flex-col overflow-hidden rounded-[2.05rem] bg-ivory">
        <div className="flex items-center justify-between px-5 pb-2.5 pt-4 text-xs"><span className="font-display font-bold">{title}</span><Pill tone="ember">{tag}</Pill></div>
        <div className="relative min-h-0 flex-1 overflow-hidden">{children}</div>
      </div>
    </div>
  );
}

const Row = ({ slug, delay = 0, right }: { slug: string; delay?: number; right?: ReactNode }) => {
  const x = dish(slug);
  return (
    <div className="swap flex items-center gap-2.5 rounded-xl bg-white p-2" style={d(delay)}>
      <DishPic slug={slug} className="size-12 shrink-0 rounded-lg" />
      <div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{x.name}</p><p className="text-[0.7rem] text-muted">{taka(x.price)}</p></div>
      {right ?? <span className="grid size-7 place-items-center rounded-full bg-deep text-white"><Icon name="plus" size={14} /></span>}
    </div>
  );
};
const SAMPLE: Cart = { "kacchi-biryani": 1, "mango-lassi": 2 };
const Bill = ({ cart = SAMPLE }: { cart?: Cart }) => { const t = cartTotals(cart); return <div className="grid gap-1.5 text-xs"><Line l="Food" r={taka(t.subtotal)} />{t.charges.map((c) => <Line key={c.name} l={`${c.name} ${c.rate_bps / 100}%`} r={taka(c.amount)} />)}<Line strong l="Total" r={taka(t.total)} /></div>; };
const Track = ({ at }: { at: number }) => (
  <ol className="grid gap-3">
    {["Submitted", "Accepted", "Preparing", "Served"].map((s, i) => (
      <li key={s} className="swap flex items-center gap-3 text-xs" style={d(i * 90)}>
        <span className={cx("grid size-7 place-items-center rounded-full", i < at ? "bg-olive text-white" : i === at ? "pulse-dot bg-ember text-ink" : "border border-beige text-muted")}><Icon name={i < at ? "check" : i === at ? "pot" : "clock"} size={14} /></span>
        <span className={i === at ? "font-semibold" : "text-muted"}>{s}</span>
      </li>
    ))}
  </ol>
);

export type GuestScreen = "scan" | "menu" | "dish" | "ai" | "cart" | "details" | "code" | "sent" | "track" | "bill";
/** What the guest's phone shows at each step. */
export function GuestView({ screen }: { screen: GuestScreen }) {
  const pad = "swap flex h-full flex-col gap-3 px-4 pb-4";
  switch (screen) {
    case "scan": return (
      <div className="swap grid h-full place-content-center justify-items-center gap-5 bg-ink px-5 text-center text-ivory">
        <div className="relative rounded-2xl bg-ivory p-4 text-ink" style={{ "--beam": "8.4rem" } as CSSProperties}><QrArt className="size-32" /><span className="scan-beam absolute inset-x-3 top-3 h-0.5 rounded bg-ember shadow-[0_0_14px_3px_rgb(230_106_53/0.65)]" /></div>
        <p className="text-sm font-semibold">Table 8 found</p><p className="text-xs text-ivory/70">Opens in the phone's browser. No app to install.</p>
      </div>);
    case "menu": return (
      <div className={pad}>
        <div className="flex gap-1.5 overflow-hidden text-[0.68rem] font-semibold">{["Starters", "Mains", "Desserts", "Drinks"].map((c, i) => <span key={c} className={cx("rounded-full px-3 py-1.5", i === 1 ? "bg-ink text-ivory" : "bg-white")}>{c}</span>)}</div>
        <div className="swap relative overflow-hidden rounded-2xl" style={d(80)}><DishPic slug="butter-chicken" className="h-32 w-full" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/85 to-transparent p-3 pt-8 text-xs font-semibold text-ivory">Butter Chicken<span className="float-right">{taka(38000)}</span></div></div>
        <Row slug="kacchi-biryani" delay={160} /><Row slug="vegetable-pulao" delay={230} /><Row slug="margherita-pizza" delay={300} right={<Pill>Sold out</Pill>} />
      </div>);
    case "dish": return (
      <div className={pad}>
        <DishPic slug="margherita-pizza" className="-mx-4 h-36 w-[calc(100%+2rem)] max-w-none" />
        <div><p className="font-display font-bold">Margherita Pizza</p><p className="text-xs text-muted">Tomato, mozzarella, basil.</p></div>
        <div className="grid gap-1.5 text-xs"><p className="font-semibold">Size</p>{[["10 inch", 39000], ["14 inch", 63000]].map(([n, p], i) => <div key={n} className={cx("swap flex justify-between rounded-lg border px-3 py-2", i ? "border-ember bg-blush font-semibold" : "border-beige bg-white")} style={d(i * 120)}><span>{n}</span><span>{taka(Number(p))}</span></div>)}</div>
        <Input label="Note for the kitchen" value="Well done, please" delay={320} />
        <div className="mt-auto"><FakeButton>Add to cart</FakeButton></div>
      </div>);
    case "ai": return (
      <div className={pad}>
        <p className="swap ml-auto rounded-2xl rounded-br-sm bg-ember px-3 py-2 text-xs font-medium">Something spicy and filling?</p>
        <div className="swap rounded-2xl rounded-bl-sm bg-ink p-3 text-xs leading-relaxed text-ivory" style={d(380)}>Kacchi Biryani: slow-cooked mutton, potato and saffron rice. It is medium spicy.</div>
        <Row slug="kacchi-biryani" delay={640} />
        <p className="swap ml-auto rounded-2xl rounded-br-sm bg-ember px-3 py-2 text-xs font-medium" style={d(1000)}>Yes, add that</p>
        <p className="swap w-fit rounded-2xl rounded-bl-sm bg-ink px-3 py-2 text-xs text-ivory" style={d(1350)}>Added to your cart.</p>
        <p className="mt-auto flex items-center gap-2 rounded-full border border-beige bg-white px-3 py-2.5 text-xs text-muted">Ask about the menu<Icon name="spark" size={16} className="ml-auto text-deep" /></p>
      </div>);
    case "cart": return (
      <div className={pad}><p className="font-display font-bold">Your cart</p><Row slug="kacchi-biryani" right={<Pill>1</Pill>} /><Row slug="mango-lassi" delay={90} right={<Pill>2</Pill>} /><div className="swap rounded-xl bg-white p-3" style={d(200)}><Bill /></div><p className="text-[0.7rem] text-muted">Everyone at the table can add dishes from their own phone.</p><div className="mt-auto"><FakeButton>Review and confirm</FakeButton></div></div>);
    case "details": return (
      <div className={pad}><p className="font-display font-bold">Your details</p><Input label="Full name" value="Nadia" delay={120} /><Input label="Mobile number" value="017XX XXXXXX" delay={300} /><p className="rounded-xl bg-white p-3 text-xs text-muted">You pay after your food is served.</p><div className="mt-auto"><FakeButton>Continue</FakeButton></div></div>);
    case "code": return (
      <div className={cx(pad, "items-center pt-10 text-center")}><span className="pop grid size-14 place-items-center rounded-full bg-leaf text-olive-deep"><Icon name="shield" size={26} /></span><p className="font-display font-bold">Confirm your number</p><p className="text-xs text-muted">Enter the 6-digit code we sent by SMS.</p><div className="flex gap-1.5">{"402816".split("").map((n, i) => <span key={i} className="pop grid h-10 w-8 place-items-center rounded-lg border border-beige bg-white text-sm font-semibold" style={d(300 + i * 130)}>{n}</span>)}</div><Pill tone="amber">Only if the restaurant uses it</Pill></div>);
    case "sent": return (
      <div className={cx(pad, "items-center justify-center text-center")}><span className="pop grid size-16 place-items-center rounded-full bg-olive text-white"><Icon name="check" size={30} /></span><p className="font-display text-lg font-bold">Order sent</p><p className="text-xs text-muted">Order #1042 for table 8 is with the restaurant.</p></div>);
    case "track": return <div className={pad}><p className="font-display font-bold">Order #1042</p><div className="rounded-xl bg-white p-4"><Track at={2} /></div><div className="grid gap-2 rounded-xl bg-white p-3 text-xs"><Line l="Kacchi Biryani" r={<Pill tone="ember">Preparing</Pill>} /><Line l="Mango Lassi × 2" r={<Pill tone="leaf">Ready to serve</Pill>} /></div><div className="mt-auto grid grid-cols-2 gap-2"><FakeButton tone="ink">Call a server</FakeButton><FakeButton tone="ink">Order more</FakeButton></div></div>;
    case "bill": return <div className={pad}><p className="font-display font-bold">Table 8 bill</p><div className="rounded-xl bg-white p-4"><Bill /></div><div className="swap flex items-center gap-3 rounded-xl bg-white p-3 text-xs" style={d(160)}><Icon name="bill" size={18} />Pay with cash or card at the restaurant</div><div className="swap flex items-center gap-3 rounded-xl bg-white p-3 text-xs" style={d(240)}><Icon name="card" size={18} /><span>Pay online<span className="block text-muted">If the restaurant offers it</span></span></div><div className="mt-auto"><FakeButton>Ask for the bill</FakeButton></div></div>;
  }
}

/** A plain window for the staff side. */
export function Desk({ title, tag, children, className }: { title: string; tag?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("w-full max-w-[34rem] overflow-hidden rounded-3xl border border-beige bg-white text-ink shadow-[0_40px_90px_-40px_rgb(23_23_20/0.45)]", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-beige bg-soft px-5 py-3.5"><p className="font-display text-sm font-bold">{title}</p>{tag && <Pill tone="ink">{tag}</Pill>}</div>
      <div className="h-[21rem] overflow-hidden p-5 text-sm">{children}</div>
    </div>
  );
}
const Item = ({ icon, title, note, right, delay = 0 }: { icon?: IconName; title: ReactNode; note?: ReactNode; right?: ReactNode; delay?: number }) => (
  <div className="swap flex items-center gap-3 border-b border-beige py-2.5 last:border-0" style={d(delay)}>{icon && <span className="grid size-9 shrink-0 place-items-center rounded-full bg-soft"><Icon name={icon} size={17} /></span>}<div className="min-w-0 flex-1"><p className="truncate font-medium">{title}</p>{note && <p className="truncate text-xs text-muted">{note}</p>}</div>{right}</div>
);
const Switch = ({ on }: { on: boolean }) => <span className={cx("flex h-5 w-9 shrink-0 rounded-full p-0.5", on ? "justify-end bg-olive" : "bg-beige")}><span className="size-4 rounded-full bg-white" /></span>;
const Ticket = ({ no, table, lines, tone, status, delay = 0 }: { no: string; table: string; lines: string[]; tone: "ember" | "amber" | "leaf"; status: string; delay?: number }) => (
  <div className="swap rounded-2xl border border-beige p-3" style={d(delay)}><div className="mb-2 flex justify-between text-xs"><b>{no}</b><span className="text-muted">{table}</span></div>{lines.map((l) => <p key={l} className="text-xs leading-relaxed">{l}</p>)}<div className="mt-2.5"><Pill tone={tone}>{status}</Pill></div></div>
);

export type StaffScreen = "invite" | "plan" | "settings" | "menu" | "qr" | "staff" | "charges" | "incoming" | "kitchen" | "ready" | "settle" | "history" | "report" | "ai" | "offers" | "payments";
const TITLE: Record<StaffScreen, [string, string?]> = {
  invite: ["Welcome to DineFlow", "Owner"], plan: ["Subscription", "Owner"], settings: ["Restaurant settings", "Owner"], menu: ["Menu editor", "Owner"], qr: ["QR management", "Owner"], staff: ["Staff", "Owner"], charges: ["Taxes and charges", "Owner"],
  incoming: ["Order tracking", "Waiter"], kitchen: ["Kitchen display", "Kitchen"], ready: ["Order tracking", "Waiter"], settle: ["Cashier", "Waiter"], history: ["Order history", "Waiter"], report: ["Daily report", "Owner"], ai: ["AI Waiter", "Owner"], offers: ["Offers", "Owner"], payments: ["Payments", "Owner"],
};
export function StaffView({ screen, className }: { screen: StaffScreen; className?: string }) {
  const [title, tag] = TITLE[screen];
  return <Desk title={title} tag={tag} className={className}><div key={screen}>{body(screen)}</div></Desk>;
}
function body(screen: StaffScreen): ReactNode {
  switch (screen) {
    case "invite": return <div className="grid gap-4"><p className="swap leading-relaxed text-muted">Your restaurant is set up on DineFlow. Choose your password to sign in. The link works once.</p><Input label="Restaurant" value="The Urban Plate" delay={150} /><Input label="New password" value="••••••••••••" delay={300} /><FakeButton>Save and sign in</FakeButton></div>;
    case "plan": return <><Item icon="card" title="Your plan" note="Chosen with DineFlow, monthly or longer" right={<Pill tone="leaf">Active</Pill>} /><Item icon="bill" title="Invoice" note="Issued by DineFlow for each period" right={<Pill tone="leaf">Paid</Pill>} delay={90} /><Item icon="retry" title="Change plan" note="Send a request any time" right={<Icon name="arrow" size={16} />} delay={180} /><p className="swap mt-4 rounded-xl bg-soft p-3 text-xs text-muted" style={d(280)}>A request never changes a plan by itself. DineFlow reviews it, and the change starts once the invoice is paid.</p></>;
    case "settings": return <div className="grid gap-3"><Input label="Restaurant name" value="The Urban Plate" /><div className="grid grid-cols-2 gap-3"><Input label="Branch" value="Gulshan" delay={90} /><Input label="Opening hours" value="11:00 AM to 11:00 PM" delay={150} /></div><p className="text-[0.68rem] text-muted">Look of the guest menu</p><div className="flex gap-2">{["#a63c05", "#0f5e59", "#31302d", "#7a2e4d", "#66784a"].map((c, i) => <span key={c} className={cx("pop size-9 rounded-full", i === 0 && "ring-2 ring-ember ring-offset-2")} style={{ background: c, ...d(200 + i * 60) }} />)}</div><Item title="Default language" note="Guests can switch any time" right={<b className="text-xs">English / Bangla</b>} delay={420} /></div>;
    case "menu": return <><div className="mb-2 flex gap-2 text-xs font-semibold"><Pill tone="ink">Mains</Pill><Pill>Starters</Pill><Pill>Drinks</Pill></div>{(["kacchi-biryani", "butter-chicken", "vegetable-pulao", "margherita-pizza"] as const).map((s, i) => <div key={s} className="swap flex items-center gap-3 border-b border-beige py-2 last:border-0" style={d(i * 80)}><DishPic slug={s} className="size-11 rounded-lg" /><div className="flex-1"><p className="font-medium">{dish(s).name}</p><p className="text-xs text-muted">{taka(dish(s).price)} · {i === 3 ? "Sold out" : "Available"}</p></div><Switch on={i !== 3} /></div>)}</>;
    case "qr": return <div className="grid grid-cols-3 gap-3">{["Table 1", "Table 2", "Table 3", "Terrace 5", "Rooftop 7", "Family 10"].map((t, i) => <div key={t} className="pop grid justify-items-center gap-2 rounded-2xl border border-beige p-3" style={d(i * 80)}><QrArt className="size-16" /><p className="text-xs font-semibold">{t}</p></div>)}<p className="col-span-3 text-xs text-muted">Print one per table. Replace a code any time and the old one stops working.</p></div>;
    case "staff": return <><Item icon="store" title="Farhana" note="Everything, including settings and reports" right={<Pill tone="ink">Owner</Pill>} /><Item icon="bell" title="Sabbir" note="Tables, orders and the cashier" right={<Pill tone="ember">Waiter</Pill>} delay={90} /><Item icon="pot" title="Kamal" note="Kitchen display" right={<Pill tone="leaf">Kitchen</Pill>} delay={180} /><Item icon="lock" title="Shared tablet" note="Staff pick their name and type a PIN" right={<Switch on />} delay={270} /></>;
    case "charges": return <><Item title="Service charge" note="On the food price" right={<b>5%</b>} /><Item title="Supplementary duty" note="Only if it applies to you" right={<span className="text-muted">Not set</span>} delay={90} /><Item title="VAT" note="On food plus the lines above" right={<b>5%</b>} delay={180} /><div className="swap mt-4 rounded-xl bg-soft p-4" style={d(300)}><Bill /></div></>;
    case "incoming": return <div className="grid grid-cols-2 gap-3"><div className="pop ring-live rounded-2xl"><Ticket no="#1042" table="Table 8" lines={["1 × Kacchi Biryani", "2 × Mango Lassi"]} tone="ember" status="New order" /></div><Ticket no="#1041" table="Table 3" lines={["2 × Butter Chicken"]} tone="amber" status="Preparing" delay={120} /><Ticket no="#1040" table="Rooftop 7" lines={["1 × Margherita Pizza", "Note: well done"]} tone="amber" status="Accepted" delay={200} /><Ticket no="#1039" table="Table 1" lines={["3 × Fresh Lime Soda"]} tone="leaf" status="Ready" delay={280} /></div>;
    case "kitchen": return <><p className="mb-1 text-xs text-muted">Order #1042 · Table 8</p><Item title="1 × Kacchi Biryani" note="No note" right={<Pill tone="amber">Preparing</Pill>} /><Item title="2 × Mango Lassi" note="1 of 2 ready" right={<Pill tone="amber">Preparing</Pill>} delay={90} /><p className="mb-1 mt-4 text-xs text-muted">Order #1040 · Rooftop 7</p><Item title="1 × Margherita Pizza" note="Well done, please" right={<Pill>Pending</Pill>} delay={180} /><div className="mt-4 h-1.5 overflow-hidden rounded bg-beige"><span className="block h-full w-1/2 rounded bg-ember" /></div></>;
    case "ready": return <><Item icon="bell" title="Table 8: Mango Lassi × 2" note="Ready at the pass" right={<Pill tone="leaf">Serve</Pill>} /><Item icon="users" title="Table 3 asked for a server" note="From the guest's phone" right={<Pill tone="ember">New</Pill>} delay={100} /><Item icon="bill" title="Table 1 asked for the bill" note="Everything is served" right={<Pill tone="ember">New</Pill>} delay={200} /></>;
    case "settle": return <><div className="rounded-xl bg-soft p-4"><p className="mb-3 font-semibold">Table 8</p><Bill /></div><div className="mt-4 grid grid-cols-2 gap-3"><FakeButton>Cash received</FakeButton><FakeButton tone="ink">Card received</FakeButton></div><p className="mt-4 text-xs text-muted">Opens once every dish is served. Closing the table fixes the bill and frees the table.</p></>;
    case "history": return <>{[["#1042", "Table 8", "Paid, cash"], ["#1041", "Table 3", "Paid, card"], ["#1040", "Rooftop 7", "Paid, cash"], ["#1038", "Table 2", "Cancelled"]].map(([n, t, s], i) => <Item key={n} icon="clock" title={`${n} · ${t}`} note="Dishes, notes, times and who did what" right={<Pill tone={s === "Cancelled" ? "soft" : "leaf"}>{s}</Pill>} delay={i * 80} />)}</>;
    case "report": return <><Item icon="chart" title="Sales for the day" note="In the restaurant's own time zone" /><Item icon="card" title="Payment methods" note="Cash, card and online" delay={80} /><Item icon="fork" title="Top dishes" note="From real orders" delay={160} /><Item icon="spark" title="Reviews" note="One per order, after the meal" delay={240} /></>;
    case "ai": return <><Item icon="spark" title="AI waiter on the guest menu" note="The owner switches it on" right={<Switch on />} /><Item icon="book" title="Instructions" note="Tone, house rules, announcements" right={<Icon name="arrow" size={16} />} delay={80} /><Item icon="send" title="Playground" note="Try questions before you publish" right={<Icon name="arrow" size={16} />} delay={160} /><Item icon="retry" title="Versions" note="Go back to an earlier one" right={<Icon name="arrow" size={16} />} delay={240} /></>;
    case "offers": return <><Item icon="spark" title="Today's special" note="Shown first on the guest menu" right={<Switch on />} /><Item icon="bill" title="Percentage offer" note="With a start and an end" right={<Pill tone="ember">10% off</Pill>} delay={90} /><Item icon="card" title="Coupons" note="Each code works once" delay={180} /></>;
    case "payments": return <><Item icon="bill" title="Cash" note="Recorded by staff at the cashier" right={<Switch on />} /><Item icon="card" title="Card" note="Recorded by staff at the cashier" right={<Switch on />} delay={90} /><Item icon="phone" title="Online" note="Through your own SSLCommerz store" right={<Pill tone="amber">Optional</Pill>} delay={180} /><p className="swap mt-4 rounded-xl bg-soft p-3 text-xs text-muted" style={d(260)}>Guests pay the restaurant directly. DineFlow does not hold the money.</p></>;
  }
}
