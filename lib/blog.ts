// Articles for /blog/. Each one is a JSON file in content/blog/, written by the weekly helper and approved by the
// owner in /edit/ (see content/blog/README.md). Read from disk when the site is built.
import fs from "node:fs";
import path from "node:path";
import { features } from "./site";

export type Post = { slug: string; date: string; title: string; description: string; body: string; carvings: string[] };
export type Block = { type: "h" | "p"; text: string };

const dir = path.join(process.cwd(), "content", "blog");

// With the blog turned off in carver.config.json (pages.blog) there are no posts, so /blog/ is never linked.
export const posts: Post[] = (features.blog && fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as Post)
  .filter((p) => p.slug && p.title && p.body && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
  .map((p) => ({ ...p, description: p.description || "", carvings: p.carvings || [] }))
  .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.slug.localeCompare(b.slug)));

export const postPath = (slug: string) => `/blog/${slug}/`;
export const findPost = (slug: string) => posts.find((p) => p.slug === slug);

/** Turns the plain text of an article into headings and paragraphs. */
export function blocks(body: string): Block[] {
  const out: Block[] = [];
  let open = false; // true while the last block is a paragraph that the next line may join
  for (const line of body.split("\n")) {
    const text = line.trim();
    if (!text) open = false;
    else if (text.startsWith("## ")) { out.push({ type: "h", text: text.slice(3).trim() }); open = false; }
    else if (open) out[out.length - 1].text += " " + text;
    else { out.push({ type: "p", text }); open = true; }
  }
  return out.filter((b) => b.text);
}

/** "December 8, 2026" */
export const longDate = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
