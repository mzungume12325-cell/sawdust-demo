import { AlbumStrip } from "@/components/AlbumStrip";
import { CarvingOrderForm } from "@/components/CarvingOrderForm";
import { JsonLd } from "@/components/JsonLd";
import { Reviews } from "@/components/Reviews";
import { ServicePage } from "@/components/ServicePage";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { carvingCatalog as cat, designPath, designs, feet, priceShort } from "@/lib/carvings";
import { breadcrumbLd, pageMetadata, serviceLd } from "@/lib/seo";
import { copy, depositWord, features, photos, pickupText, site } from "@/lib/site";

const title = "Order a Chainsaw Carving";
const description = copy.customDescription;
const weeks = Math.round(cat.readyDays / 7);

export const metadata = pageMetadata({
  title,
  description,
  path: "/custom/",
  image: { url: "/og/custom.jpg", width: 1200, height: 630, alt: photos.customOg.alt },
});

export default function CustomPage() {
  return (
    <>
      <JsonLd data={[breadcrumbLd("Order a carving", "/custom/"), serviceLd(title, description, "/custom/")]} />
      <ServicePage
        image="/photos/custom-hero-1131.webp"
        imageSet="/photos/custom-hero-800.webp 800w, /photos/custom-hero-1131.webp 1131w"
        imageAlt={photos.customHero.alt}
        imageWidth={photos.customHero.width ?? 1131}
        imageHeight={photos.customHero.height ?? 848}
        eyebrow="Carvings · order online"
        title="Pick your carving."
        intro={copy.customIntro}
        afterHero={
          <section id="order" className="scroll-mt-20 bg-sawdust">
            <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-16 lg:px-12 lg:py-20">
              <div className="px-2 sm:px-0 lg:pt-4">
                <Eyebrow>Order online</Eyebrow>
                <h2 className="display mt-3 text-5xl sm:text-6xl">Priced by the foot.</h2>
                <ul className="mt-6 space-y-2 text-[17px] leading-relaxed text-ink/85">
                  {designs.map((d) => (
                    <li key={d.slug} className="flex flex-wrap justify-between gap-x-4 border-b border-ink/10 pb-2">
                      <a href={designPath(d.slug)} className="underline decoration-ink/25 underline-offset-4 hover:decoration-ink">
                        {d.name}
                      </a>
                      <span className="whitespace-nowrap font-semibold">
                        {d.sizes ? priceShort(d) : `$${d.perFoot}/ft`} · {feet(d.min).replace(" ft", "")}–{feet(d.max)}
                      </span>
                    </li>
                  ))}
                </ul>
                <ul className="mt-6 space-y-3 text-[17px] leading-relaxed text-ink/85">
                  <li>
                    <strong className="font-bold">{depositWord} to order</strong> on a Square invoice, the other{" "}
                    {depositWord === "Half" ? "half" : "part"} at pickup.
                  </li>
                  <li>
                    <strong className="font-bold">Ready in about {weeks} weeks.</strong> Sealed for outdoors, burned details included.
                  </li>
                  <li>
                    <strong className="font-bold">Pick it up</strong> {pickupText.on}.
                    {cat.shipMaxFeet > 0 && cat.shipByHeight.length ? ` Carvings ${feet(cat.shipMaxFeet)} or less can be shipped.` : null}
                  </li>
                </ul>
                <p className="mt-6 leading-relaxed text-mute">{copy.customPriceRule}</p>
                {features.gift ? (
                  <p className="mt-3 leading-relaxed">
                    Giving it as a gift and not sure what they&apos;d pick?{" "}
                    <a href="/gift/" className="font-bold text-pine underline underline-offset-4">
                      Get a gift certificate →
                    </a>
                  </p>
                ) : null}
              </div>
              <CarvingOrderForm />
            </div>
          </section>
        }
        afterIntro={
          site.album ? (
          <section className="bg-paper">
            <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-12 lg:py-20">
              <div className="flex flex-col justify-between gap-4 px-2 sm:px-0 md:flex-row md:items-end">
                <div>
                  <Eyebrow>Recent work · from my album</Eyebrow>
                  <h2 className="display mt-3 text-5xl sm:text-6xl">Fresh off the saw.</h2>
                </div>
                <ButtonLink href="/gallery/" variant="outlineDark">
                  See all the carvings
                </ButtonLink>
              </div>
              <div className="mt-8">
                <AlbumStrip />
              </div>
            </div>
          </section>
          ) : null
        }
        lead={copy.customLead}
        body={
          site.etsy ? (
            <>
              I carve these to order from {site.location}. Finished pieces also show up in the{" "}
              <a href={site.etsy} target="_blank" rel="noopener noreferrer" className="font-semibold text-pine underline underline-offset-4">
                Etsy shop
              </a>{" "}
              when I have extras ready to ship.
            </>
          ) : (
            <>I carve these to order from {site.location}.</>
          )
        }
        primary={{ label: "Order a carving", href: "#order" }}
        secondary={{ label: "Call " + site.phone, href: site.phoneHref }}
      >
        <Reviews tone="sawdust" />
      </ServicePage>
    </>
  );
}
