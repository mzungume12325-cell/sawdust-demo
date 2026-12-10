import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { Reviews } from "@/components/Reviews";
import { ButtonLink, Eyebrow } from "@/components/ui";
import {
  basePrice,
  canAccent,
  canColor,
  designFaqs,
  carvingCatalog as cat,
  designPath,
  designs,
  feet,
  findDesign,
  fromPrice,
  heightsFor,
  money,
  orderLink,
  priceSentence,
  priceShort,
  setOffText,
  shipFor,
  shipSentence,
  sizeName,
  titleName,
  type Design,
} from "@/lib/carvings";
import { breadcrumbLd, faqLd, pageMetadata } from "@/lib/seo";
import { absoluteUrl, depositWord, extras as paint, pickupText, site } from "@/lib/site";

// One page per carving design (/carvings/<slug>/): photo, prices by size, what's included, and an
// "Order this carving" button that opens the order form with the design picked. Each page carries
// schema.org Product data so Google can show the price and photo in search and Shopping.

export const dynamicParams = false;
export function generateStaticParams() {
  return designs.map((d) => ({ slug: d.slug }));
}

const weeks = Math.round(cat.readyDays / 7);
const titleFor = (d: Design) => `Chainsaw-Carved ${titleName(d)}`;
const describe = (d: Design) =>
  `${titleFor(d)} from ${site.name} in ${site.location}: ${d.sizes ? priceSentence(d) : `$${d.perFoot} per foot, ${feet(d.min)} to ${feet(d.max)}, from $${fromPrice(d)}.`} Sealed for outdoors, ready in about ${weeks} weeks. ${shipSentence(d) ? `Ships in the lower 48 (${shipSentence(d)}) or pick up.` : "Pickup only."} Order online.`;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = findDesign((await params).slug);
  if (!d) return {};
  return pageMetadata({
    title: `${titleFor(d)} | From $${fromPrice(d)}`,
    description: describe(d),
    path: designPath(d.slug),
    image: { url: d.big, width: 1200, height: 1500, alt: d.alt },
  });
}

function productLd(d: Design) {
  const ship = shipFor(d.min);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": absoluteUrl(designPath(d.slug)) + "#product",
    name: titleFor(d),
    description: d.blurb,
    image: [absoluteUrl(d.big)],
    sku: `carving-${d.slug}`,
    brand: { "@type": "Brand", name: site.name },
    material: "Wood",
    offers: {
      "@type": "Offer",
      url: absoluteUrl(designPath(d.slug)),
      price: fromPrice(d).toFixed(2),
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": `${site.url}/#business` },
      // Made to order: no returns (damage in shipping is repaired or replaced). Policy page: /returns/
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        applicableCountry: "US",
        returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
        merchantReturnLink: absoluteUrl("/returns/"),
      },
      // Made to order: readyDays of carving, then shipping (small pieces) or pickup.
      ...(ship != null
        ? {
            shippingDetails: {
              "@type": "OfferShippingDetails",
              shippingRate: { "@type": "MonetaryAmount", value: (ship / 100).toFixed(2), currency: "USD" },
              shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
              deliveryTime: {
                "@type": "ShippingDeliveryTime",
                handlingTime: { "@type": "QuantitativeValue", minValue: 7, maxValue: cat.readyDays, unitCode: "DAY" },
                transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 5, unitCode: "DAY" },
              },
            },
          }
        : {}),
    },
  };
}

export default async function CarvingPage({ params }: { params: Promise<{ slug: string }> }) {
  const d = findDesign((await params).slug);
  if (!d) notFound();
  const sizes = d.sizes ? heightsFor(d) : heightsFor(d).filter((h) => Number.isInteger(h) || h === d.min);
  const others = designs.filter((o) => o.slug !== d.slug);
  const shipsFrom = shipFor(d.min);
  const faqs = designFaqs(d);
  const extras: string[] = [];
  if (d.sign) extras.push(`Custom sign words +$${cat.customWords} (“Welcome” is included${d.sign === "optional" ? ", or no sign" : ""})`);
  if (d.painted) extras.push("Comes painted, no extra charge");
  else if (canColor(d)) extras.push(`${paint.color.label} +$${cat.colored}`);
  if (canAccent(d)) extras.push(`${paint.accent.label} +$${cat.eagleWhite}`);

  return (
    <div className="bg-paper pt-28 lg:pt-36">
      <JsonLd data={[breadcrumbLd(titleFor(d), designPath(d.slug)), productLd(d), faqLd(faqs)]} />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-[1fr_1.1fr] lg:gap-16 lg:px-12 lg:pb-24">
        <div className="overflow-hidden rounded-[28px] bg-sawdust">
          <img src={d.big} alt={d.alt} width={1200} height={1500} className="aspect-[4/5] w-full object-cover" />
        </div>
        <div className="px-2 sm:px-0 lg:pt-6">
          <Eyebrow>Carved in {site.location}</Eyebrow>
          <h1 className="display mt-3 text-5xl sm:text-6xl">{titleFor(d)}</h1>
          <p className="mt-4 text-2xl font-bold">
            {d.sizes ? (
              <>
                {priceShort(d)}
                {d.setOff ? <span className="text-lg font-semibold text-mute"> · {setOffText(d)}</span> : null}
              </>
            ) : (
              <>
                ${d.perFoot} per foot <span className="text-lg font-semibold text-mute">· from ${fromPrice(d)}</span>
              </>
            )}
          </p>
          <p className="mt-5 text-[17px] leading-relaxed text-ink/85">{d.blurb}</p>

          <h2 className="mt-8 text-sm font-bold uppercase tracking-[0.14em] text-mute">Sizes and prices</h2>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[17px] sm:grid-cols-3">
            {sizes.map((h) => (
              <li key={h} className="flex justify-between border-b border-ink/10 pb-1">
                <span>
                  {sizeName(d, h) ? `${sizeName(d, h)} ` : ""}
                  {feet(h)}
                </span>
                <span className="font-semibold">{money(basePrice(d, h))}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-mute">
            {d.sizes
              ? `${d.setOff ? `${setOffText(d)} in one order. ` : ""}Height includes the base.`
              : `Half feet too (${feet(d.min)} to ${feet(d.max)}). Height includes the base.`}
          </p>

          <ul className="mt-8 space-y-2.5 text-[16px] leading-relaxed text-ink/85">
            <li>✓ Carved from one log, burned details, sealed for outdoors.</li>
            {extras.map((e) => (
              <li key={e}>+ {e}</li>
            ))}
            <li>✓ {depositWord} to order on a Square invoice, the rest at pickup. Ready in about {weeks} weeks.</li>
            <li>
              ✓ Pick up {pickupText.brackets}
              {shipsFrom != null
                ? `, or shipped in the lower 48 when it's ${feet(cat.shipMaxFeet)} or less (from ${money(shipsFrom)}).`
                : "."}
            </li>
          </ul>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={orderLink(d.slug)}>Order this carving</ButtonLink>
            <ButtonLink href={site.phoneHref} variant="outlineDark">
              Call or text {site.phone}
            </ButtonLink>
          </div>
        </div>
      </div>

      <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:px-12 lg:pb-24">
        <h2 className="display px-2 text-4xl sm:px-0 sm:text-5xl">Questions about the {d.name.toLowerCase()}</h2>
        <dl className="mt-6 grid gap-x-10 gap-y-6 px-2 sm:px-0 md:grid-cols-2">
          {faqs.map((x) => (
            <div key={x.q}>
              <dt className="text-lg font-bold">{x.q}</dt>
              <dd className="mt-1.5 text-[16px] leading-relaxed text-ink/85">{x.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <Reviews />
      <section className="bg-sawdust">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-12">
          <h2 className="display px-2 text-4xl sm:px-0 sm:text-5xl">More carvings to order</h2>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {others.map((o) => (
              <a key={o.slug} href={designPath(o.slug)} className="overflow-hidden rounded-[18px] bg-paper">
                <img src={o.photo} alt={o.alt} width={480} height={600} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                <span className="block px-3 pb-3 pt-2">
                  <span className="block font-bold leading-tight">{o.name}</span>
                  <span className="block text-sm text-pine">
                    {o.sizes ? priceShort(o) : `$${o.perFoot}/ft · from $${fromPrice(o)}`}
                  </span>
                </span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
