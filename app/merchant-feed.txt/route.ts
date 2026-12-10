import { basePrice, carvingCatalog as cat, designPath, designs, priceSentence, shippable, sizeName, titleName } from "@/lib/carvings";
import { absoluteUrl, site } from "@/lib/site";

// Google Merchant Center product feed (tab-separated), built from public/carvings.json at build time:
// https://<domain>/merchant-feed.txt
// One row per design AND size that can be shipped (2 ft or less), the way a marketplace lists each size,
// because Google's free Shopping listings need a shipping price. Sizes of one design share an
// item_group_id. The smallest size keeps the plain id (carving-<slug>) it has always had. Designs that
// cannot ship (taller than shipMaxFeet in every size) still have their own page for normal search.
export const dynamic = "force-static";

const clean = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();
const ft = (h: number) => `${h} ft`;

export function GET() {
  const header = ["id", "item_group_id", "title", "description", "link", "image_link", "availability", "price", "condition", "brand", "identifier_exists", "size", "material", "shipping", "min_handling_time", "max_handling_time", "product_type"];
  const rows = designs.flatMap((d) =>
    shippable(d).map(({ h, ship }, i) => {
      const size = `${sizeName(d, h) ? `${sizeName(d, h)} ` : ""}${ft(h)}`;
      return [
        i === 0 ? `carving-${d.slug}` : `carving-${d.slug}-${String(h).replace(".", "-")}ft`,
        `carving-${d.slug}`,
        `Chainsaw-Carved ${titleName(d)}, ${size} Wood Sculpture`,
        `${d.blurb} This listing is the ${size} size. ${d.sizes ? priceSentence(d) : `All sizes: $${d.perFoot} per foot, ${d.min} to ${d.max} ft.`} Hand carved in ${site.location}, sealed for outdoors, made to order in about ${Math.round(cat.readyDays / 7)} weeks. Ships in the lower 48 states.`,
        absoluteUrl(designPath(d.slug)),
        absoluteUrl(d.big),
        "in_stock",
        `${(basePrice(d, h) / 100).toFixed(2)} USD`,
        "new",
        site.name,
        "no",
        size,
        "Wood",
        `US:::${(ship / 100).toFixed(2)} USD`,
        "7",
        String(cat.readyDays),
        "Home & Garden > Decor > Chainsaw carvings",
      ];
    }),
  );
  const body = [header, ...rows].map((r) => r.map(clean).join("\t")).join("\n") + "\n";
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
