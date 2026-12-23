// Renders a handbook HTML file to PDF with page numbers. Usage: node render-pdf.mjs <in.html> <out.pdf>
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire("E:/projects/DineFlow/frontend/package.json")("@playwright/test");
const [, , input, output] = process.argv;
const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
await page.goto("file:///" + resolve(input).replace(/\\/g, "/"), { waitUntil: "load" });
await page.pdf({ path: output, format: "A4", printBackground: true, displayHeaderFooter: true, headerTemplate: "<span></span>", footerTemplate: "<div style='font-size:8pt;width:100%;text-align:center;color:#6b5149'>DineFlow · <span class='pageNumber'></span> / <span class='totalPages'></span></div>", margin: { top: "18mm", bottom: "18mm", left: "16mm", right: "16mm" } });
await browser.close();
console.log("pdf written");
