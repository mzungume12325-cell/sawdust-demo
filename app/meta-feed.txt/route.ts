import { carvingCatalog as cat, designPath, designs, fromPrice, priceSentence, titleName } from "@/lib/carvings";
import { absoluteUrl, site } from "@/lib/site";

// Facebook / Instagram (Meta Commerce Manager) catalog feed, tab-separated, built from public/carvings.json:
// https://<domain>/meta-feed.txt (add it in Commerce Manager as a scheduled data feed).
// Every design, "from" price = smallest size, same as each design page. Buyers order on the website.
export const dynamic = "force-static";

const clean = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

export function GET() {
  const header = ["id", "title", "description", "availability", "condition", "price", "link", "image_link", "brand", "product_type", "material"];
  const rows = designs.map((d) => [
    `carving-${d.slug}`,
    `Chainsaw-Carved ${titleName(d)}, from ${d.min} ft`,
    `${d.blurb} ${d.sizes ? priceSentence(d) : `$${d.perFoot} per foot, ${d.min} to ${d.max} ft.`} Hand carved in ${site.location}, sealed for outdoors, ready in about ${Math.round(cat.readyDays / 7)} weeks.`,
    "in stock",
    "new",
    `${fromPrice(d).toFixed(2)} USD`,
    absoluteUrl(designPath(d.slug)),
    absoluteUrl(d.big),
    site.name,
    "Home & Garden > Decor > Chainsaw carvings",
    "Wood",
  ]);
  const body = [header, ...rows].map((r) => r.map(clean).join("\t")).join("\n") + "\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
