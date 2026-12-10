import { notFound } from "next/navigation";
import { GiftForm } from "@/components/GiftForm";
import { JsonLd } from "@/components/JsonLd";
import { Eyebrow } from "@/components/ui";
import { designPath, designs, fromPrice } from "@/lib/carvings";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { features, giftConfig, signConfig, site } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Chainsaw Carving Gift Certificates",
  description: `Give a chainsaw-carved ${features.signs ? "sign or " : ""}carving from ${site.name} in ${site.location}. Gift certificates from $${giftConfig.minDollars}, emailed right after you pay, never expire.`,
  path: "/gift/",
  image: { url: giftConfig.ogImage, width: 1200, height: 1500, alt: giftConfig.ogAlt },
});

export default function GiftPage() {
  // Turned off in carver.config.json (pages.gift): the address shows "page not found".
  if (!features.gift) notFound();
  return (
    <div className="bg-sawdust pt-28 lg:pt-36">
      <JsonLd data={[breadcrumbLd("Gift certificates", "/gift/")]} />
      <div id="gift" className="mx-auto grid max-w-7xl scroll-mt-20 gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:px-12 lg:pb-24">
        <div className="px-2 sm:px-0 lg:pt-4">
          <Eyebrow>Gift certificates</Eyebrow>
          <h1 className="display mt-3 text-5xl sm:text-6xl">Give a carving.</h1>
          <p className="mt-5 text-[17px] leading-relaxed text-ink/85">
            Not sure which carving they&apos;d pick{features.signs ? ", or what the sign should say" : ""}? Give a gift certificate and let
            them choose.
          </p>
          <ul className="mt-6 space-y-3 text-[17px] leading-relaxed text-ink/85">
            <li>
              <strong className="font-bold">Any amount from ${giftConfig.minDollars}.</strong>
              {features.signs ? ` $${signConfig.price} covers a family name sign.` : null}
            </li>
            <li>
              <strong className="font-bold">Arrives by email</strong> about 10 minutes after you pay. Great for last-minute gifts.
            </li>
            <li>
              <strong className="font-bold">Never expires.</strong> Good for any {features.signs ? "sign or " : ""}carving, online or in
              person. Anything left over stays on the code.
            </li>
          </ul>
          <p className="mt-8 text-sm font-bold uppercase tracking-[0.14em] text-mute">A few ideas</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {designs.slice(0, 6).map((d) => (
              <a key={d.slug} href={designPath(d.slug)} className="overflow-hidden rounded-[14px] bg-paper">
                <img src={d.photo} alt={d.alt} width={480} height={600} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                <span className="block px-2 pb-2 pt-1 text-xs">
                  <span className="block font-bold leading-tight">{d.name}</span>
                  <span className="text-pine">from ${fromPrice(d)}</span>
                </span>
              </a>
            ))}
          </div>
          <p className="mt-6 leading-relaxed text-mute">Questions? Call or text {site.phone}.</p>
        </div>
        <GiftForm />
      </div>
    </div>
  );
}
