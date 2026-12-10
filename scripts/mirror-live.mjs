// Downloads every page and same-site file of the live site (the domain in carver.config.json) into a folder.
// Make this backup before every deploy.
// Usage: node scripts/mirror-live.mjs <outDir>
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(fs.readFileSync(path.join(root, "carver.config.json"), "utf8"));
const base = `https://${config.domain}`;
const out = process.argv[2];
if (!out) {
  console.error("Usage: node scripts/mirror-live.mjs <outDir>");
  process.exit(1);
}
const pages = config.pages ?? {};
const queue = [
  "/", "/gallery/",
  ...(pages.signs ? ["/signs/"] : []),
  ...(pages.onSite ? ["/on-site/"] : []),
  "/custom/",
  ...(pages.gift ? ["/gift/"] : []),
  "/returns/", "/contact/", "/sitemap.xml", "/robots.txt", "/favicon.ico", "/404.html", "/llms.txt",
];
const seen = new Set();
let ok = 0, failed = [];

while (queue.length) {
  const p = queue.shift();
  if (seen.has(p)) continue;
  seen.add(p);
  const res = await fetch(base + p);
  if (!res.ok) { failed.push(`${res.status} ${p}`); continue; }
  const buf = Buffer.from(await res.arrayBuffer());
  let file = p.endsWith("/") ? p + "index.html" : p;
  const dest = path.join(out, decodeURIComponent(file));
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buf);
  ok++;
  const type = res.headers.get("content-type") || "";
  if (/text|javascript|css|json|xml/.test(type)) {
    const text = buf.toString("utf8");
    const re = /(?:href|src)=["'](\/[^"'#?\s]+)|url\((\/[^)"'\s]+)\)|["'](\/_next\/static\/[^"'\s\\]+)|["'](\/(?:brand|images|photos)\/[^"'\s\\]+)/g;
    for (const m of text.matchAll(re)) {
      const u = m[1] || m[2] || m[3] || m[4];
      if (u && !seen.has(u)) queue.push(u);
    }
  }
}
console.log(`saved ${ok} files`);
if (failed.length) console.log("not found:\n" + failed.join("\n"));
