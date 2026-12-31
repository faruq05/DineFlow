import { useEffect, useId, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FAQ, TOPICS, type Topic } from "../faq";
import { Icon, MoreLink, cx } from "../ui";

export function Faq() {
  const [params] = useSearchParams();
  const [topic, setTopic] = useState<Topic | "all">("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(FAQ[0]!.q);
  const id = useId();
  const wanted = params.get("topic");
  useEffect(() => { if (wanted && wanted in TOPICS) setTopic(wanted as Topic); }, [wanted]);
  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return FAQ.filter((f) => (topic === "all" || f.topic === topic) && words.every((w) => `${f.q} ${f.a} ${TOPICS[f.topic]}`.toLowerCase().includes(w)));
  }, [topic, query]);

  return (
    <div>
      <label htmlFor={`${id}s`} className="mb-2 block text-sm font-semibold">Search questions</label>
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-muted" />
        <input id={`${id}s`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try “VAT”, “kitchen” or “PIN”" className="h-14 w-full rounded-full border border-beige bg-white pl-14 pr-5 outline-none transition focus:border-ember focus:ring-4 focus:ring-ember/15" />
      </div>
      <div role="group" aria-label="Question topics" className="no-bar -mx-5 my-6 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">
        {(["all", ...Object.keys(TOPICS)] as (Topic | "all")[]).map((t) => <button key={t} type="button" aria-pressed={topic === t} onClick={() => setTopic(t)} className={cx("min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition-colors", topic === t ? "border-ink bg-ink text-ivory" : "border-beige bg-white hover:border-ember")}>{t === "all" ? "All" : TOPICS[t]}</button>)}
      </div>
      <p className="sr-only" role="status">{found.length} questions shown</p>
      <div className="border-t border-beige">
        {found.map((f) => {
          const on = open === f.q;
          const n = FAQ.indexOf(f);
          return (
            <div key={f.q} className={cx("relative border-b border-beige transition-colors duration-300", on && "bg-white")}>
              <span aria-hidden className={cx("absolute inset-y-0 left-0 w-1 origin-top bg-ember transition-transform duration-500", on ? "scale-y-100" : "scale-y-0")} />
              <h3><button type="button" id={`${id}q${n}`} aria-expanded={on} aria-controls={`${id}a${n}`} onClick={() => setOpen(on ? null : f.q)} className={cx("flex w-full items-center justify-between gap-5 px-5 py-5 text-left font-sans text-lg font-semibold transition-colors hover:text-deep", on && "text-deep")}>{f.q}
                <span aria-hidden className={cx("relative grid size-9 shrink-0 place-items-center rounded-full border transition-colors", on ? "border-deep bg-deep text-white" : "border-beige")}><span className="absolute h-0.5 w-3.5 rounded bg-current" /><span className={cx("absolute h-3.5 w-0.5 rounded bg-current transition-transform duration-300", on && "rotate-90 scale-y-0")} /></span></button></h3>
              <div id={`${id}a${n}`} role="region" aria-labelledby={`${id}q${n}`} className={cx("fold", on && "open")}><div><p className="max-w-[68ch] px-5 pb-6 leading-relaxed text-muted">{f.a}</p></div></div>
            </div>
          );
        })}
      </div>
      {!found.length && <div className="swap grid justify-items-center gap-3 py-14 text-center"><Icon name="search" size={34} className="text-ember" /><p className="text-lg font-semibold">No answer matches that yet.</p><button type="button" className="font-semibold text-deep underline underline-offset-4" onClick={() => { setQuery(""); setTopic("all"); }}>Clear the search</button></div>}
      <div className="mt-8 flex flex-wrap items-center justify-between gap-3"><p className="text-muted">Still have a question?</p><MoreLink to="/contact#contact">Contact us</MoreLink></div>
    </div>
  );
}
