/* global process, console */
/**
 * Writes every page of the website as its own HTML file, with its own title, description and content, so search engines and
 * link previews see the page without running scripts. Set SITE_URL (https://…) to add canonical links, previews and a sitemap.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(app, "dist");
const { render, PAGES, NOT_FOUND, FAQ } = await import(pathToFileURL(join(app, "dist-ssr/entry-server.js")).href);
const site = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
const template = readFileSync(join(dist, "index.html"), "utf8");
const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const json = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

function head(p) {
  const url = site && p.index !== false ? site + p.path : "";
  const tags = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    p.index === false && '<meta name="robots" content="noindex" />',
    '<meta property="og:type" content="website" />', '<meta property="og:site_name" content="DineFlow" />',
    `<meta property="og:title" content="${esc(p.title)}" />`, `<meta property="og:description" content="${esc(p.description)}" />`,
    '<meta name="twitter:card" content="summary_large_image" />',
    url && `<link rel="canonical" href="${url}" />`, url && `<meta property="og:url" content="${url}" />`, url && `<meta property="og:image" content="${site}/social.jpg" />`,
    p.path === "/" && json({ "@context": "https://schema.org", "@type": "SoftwareApplication", name: "DineFlow", applicationCategory: "BusinessApplication", operatingSystem: "Web", description: p.description }),
    p.path === "/features" && json({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }),
  ];
  return tags.filter(Boolean).join("\n    ");
}

for (const p of [...PAGES, NOT_FOUND]) {
  const html = template.replace(/<!--seo-->[\s\S]*<!--\/seo-->/, () => head(p)).replace("<!--app-->", await render(p.path));
  const file = join(dist, p.path === "/" ? "index.html" : `${p.path.slice(1)}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
}
writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\n${site ? `Sitemap: ${site}/sitemap.xml\n` : ""}`);
if (site) writeFileSync(join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${site}${p.path}</loc></url>`).join("\n")}\n</urlset>\n`);
rmSync(join(app, "dist-ssr"), { recursive: true });
console.log(`Prerendered ${PAGES.length + 1} pages${site ? ` for ${site}` : ". SITE_URL is not set, so there are no canonical links or sitemap"}.`);
