import { useRef, useState } from "react";
import { useProgress } from "../motion";
import { Icon, cx, type IconName } from "../ui";

const STOPS: { icon: IconName; place: string; title: string; text: string; status: string }[] = [
  { icon: "table", place: "Table", title: "The guest sends it", text: "Dishes, choices and notes leave the phone tied to the right table.", status: "New" },
  { icon: "bell", place: "Floor", title: "A waiter accepts it", text: "It appears on the order board, and staff take it on with one tap.", status: "Accepted" },
  { icon: "pot", place: "Kitchen", title: "The kitchen prepares it", text: "Each dish moves from pending to preparing to ready.", status: "Preparing" },
  { icon: "fork", place: "Service", title: "It is served", text: "Waiters see what is ready, serve it, and the guest sees it too.", status: "Served" },
];

/** One order travelling through the restaurant as the page scrolls. */
export function OrderFlow() {
  const ref = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const tall = useRef<HTMLSpanElement>(null);
  const ticket = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState(0);
  useProgress(ref, (p) => {
    const t = Math.min(1, p * 1.15);
    if (bar.current) bar.current.style.transform = `scaleX(${t})`;
    if (tall.current) tall.current.style.transform = `scaleY(${t})`;
    if (ticket.current) ticket.current.style.left = `${t * 100}%`;
    setAt(Math.min(STOPS.length - 1, Math.floor(t * (STOPS.length - 0.6))));
  });
  return (
    <div ref={ref} className="relative">
      <div aria-hidden className="absolute left-[12.5%] right-[12.5%] top-8 hidden h-0.5 bg-beige lg:block">
        <span ref={bar} className="block h-full origin-left scale-x-0 bg-gradient-to-r from-ember to-amber" />
        <span ref={ticket} className="absolute -top-[3.9rem] left-0 -translate-x-1/2 whitespace-nowrap rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-ivory shadow-xl after:absolute after:left-1/2 after:top-full after:-translate-x-1/2 after:border-[6px] after:border-transparent after:border-t-ink">#1042 · {STOPS[at]!.status}</span>
      </div>
      <span aria-hidden className="absolute bottom-16 left-8 top-8 w-0.5 bg-beige lg:hidden"><span ref={tall} className="block h-full origin-top scale-y-0 bg-gradient-to-b from-ember to-amber" /></span>
      <ol className="relative grid gap-10 lg:grid-cols-4 lg:gap-8">
        {STOPS.map((s, i) => (
          <li key={s.place} className="flex gap-6 lg:flex-col lg:items-center lg:text-center">
            <span className={cx("z-10 grid size-16 shrink-0 place-items-center rounded-full border transition-all duration-500", i < at ? "border-ember bg-ember text-ink" : i === at ? "pulse-dot scale-110 border-ink bg-ink text-amber" : "border-beige bg-ivory text-muted")}><Icon name={i < at ? "check" : s.icon} size={26} /></span>
            <div className={cx("transition-opacity duration-500", i <= at ? "opacity-100" : "opacity-65")}>
              <p className="eyebrow text-deep">{s.place}</p><h3 className="mt-1 text-xl font-bold tracking-tight">{s.title}</h3><p className="mt-1.5 max-w-[34ch] text-muted">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
