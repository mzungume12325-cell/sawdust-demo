import { JsonLd } from "@/components/JsonLd";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { carvingCatalog as cat, feet, money, returnPolicy } from "@/lib/carvings";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { pickupText, site } from "@/lib/site";

const ships = cat.shipMaxFeet > 0 && cat.shipByHeight.length > 0;

// Shipping and returns in one place. Google Merchant Center links here as the return policy page.
// Shipping prices come from public/carvings.json; the return rule is returnPolicy in lib/carvings.ts.
export const metadata = pageMetadata({
  title: "Shipping and Returns",
  description: `How ${site.name} ships and what happens if a carving arrives damaged. ${ships ? `Carvings ${feet(cat.shipMaxFeet)} or less ship in the lower 48 states; every size can be picked up ${pickupText.towns}.` : `Every carving is picked up ${pickupText.towns}.`}`,
  path: "/returns/",
});

export default function ReturnsPage() {
  return (
    <div className="bg-paper pt-28 lg:pt-36">
      <JsonLd data={[breadcrumbLd("Shipping and returns", "/returns/")]} />
      <div className="mx-auto max-w-3xl px-6 pb-16 lg:pb-24">
        <Eyebrow>Shipping and returns</Eyebrow>
        <h1 className="display mt-3 text-5xl sm:text-6xl">Shipping and returns.</h1>

        <h2 className="mt-10 text-2xl font-bold">Shipping</h2>
        {ships ? (
          <ul className="mt-3 space-y-2.5 text-[17px] leading-relaxed text-ink/85">
            <li>Carvings {feet(cat.shipMaxFeet)} or less ship anywhere in the lower 48 states. No Alaska or Hawaii.</li>
            <li>
              Shipping is by height, per carving:{" "}
              {cat.shipByHeight.map((t, i) => `${i ? ", " : ""}${feet(t.upTo)}${i === 0 ? " or less" : ""} ${money(t.price * 100)}`).join("")}.
            </li>
            <li>Each carving is made to order and is ready in about {Math.round(cat.readyDays / 7)} weeks. Then it ships in its own box.</li>
            <li>Taller carvings are pickup only: {pickupText.onState.replace(/^at /, "")}.</li>
          </ul>
        ) : (
          <ul className="mt-3 space-y-2.5 text-[17px] leading-relaxed text-ink/85">
            <li>Carvings are not shipped. Each one is made to order and is ready in about {Math.round(cat.readyDays / 7)} weeks.</li>
            <li>Pick it up {pickupText.onState}.</li>
          </ul>
        )}

        <h2 className="mt-10 text-2xl font-bold">Returns</h2>
        <p className="mt-3 text-[17px] leading-relaxed text-ink/85">{returnPolicy}</p>
        <p className="mt-3 text-[17px] leading-relaxed text-ink/85">
          To reach me about an order, call or text {site.phone} or email {site.email}.
        </p>

        <div className="mt-10">
          <ButtonLink href="/custom/">See the carvings</ButtonLink>
        </div>
      </div>
    </div>
  );
}
