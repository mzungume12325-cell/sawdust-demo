import type { MetadataRoute } from "next";
import { postPath, posts } from "@/lib/blog";
import { designPath, designs } from "@/lib/carvings";
import { absoluteUrl, features } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const pages: [string, MetadataRoute.Sitemap[number]["changeFrequency"], number][] = [
    ["/", "weekly", 1],
    ["/gallery/", "weekly", 0.9],
    ...(features.signs ? [["/signs/", "monthly", 0.8] as [string, "monthly", number]] : []),
    ...(features.onSite ? [["/on-site/", "monthly", 0.8] as [string, "monthly", number]] : []),
    ["/custom/", "monthly", 0.8],
    ...designs.map((d) => [designPath(d.slug), "monthly", 0.7] as [string, "monthly", number]),
    ...(features.gift ? [["/gift/", "monthly", 0.7] as [string, "monthly", number]] : []),
    ["/returns/", "yearly", 0.5],
    ["/contact/", "yearly", 0.7],
    ...(posts.length ? [["/blog/", "weekly", 0.6] as [string, "weekly", number]] : []),
  ];
  return [
    ...pages.map(([path, changeFrequency, priority]) => ({ url: absoluteUrl(path), lastModified, changeFrequency, priority })),
    // Articles keep the day they were written as their date.
    ...posts.map((p) => ({ url: absoluteUrl(postPath(p.slug)), lastModified: new Date(`${p.date}T12:00:00Z`), changeFrequency: "yearly" as const, priority: 0.5 })),
  ];
}
