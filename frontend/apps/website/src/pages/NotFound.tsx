import { Hero } from "../sections/Blocks";
import { CtaLink } from "../ui";

export function NotFound() {
  return <Hero tall photo="fine-dining" eyebrow="Page not found" title={"This table\nis not on our floor plan."}><p className="max-w-[46ch] text-lg text-ivory/85">The page may have moved, or the address has a typing mistake. If you scanned a table code, please ask a member of staff for help.</p><div className="flex flex-wrap gap-4"><CtaLink to="/">Back to Home</CtaLink><CtaLink to="/contact#contact" look="ghost">Contact Us</CtaLink></div></Hero>;
}

/** Shown when a page breaks while running. A plain reload is the way out, so this does not rely on the app. */
export function Broken() {
  return <main className="grid min-h-dvh place-content-center justify-items-center gap-5 bg-ink p-8 text-center text-ivory"><h1 className="title-1">Something went wrong on this page.</h1><p className="max-w-[44ch] text-ivory/80">Reloading usually fixes it. If it does not, please come back a little later.</p><div className="flex gap-3"><button type="button" onClick={() => window.location.reload()} className="btn btn-primary">Reload</button><a href="/" className="btn btn-ghost">Back to Home</a></div></main>;
}
