import { notFound } from "next/navigation";
import signs from "@/data/signs.json";
import { JsonLd } from "@/components/JsonLd";
import { Reviews } from "@/components/Reviews";
import { ServicePage } from "@/components/ServicePage";
import { SignGallery } from "@/components/SignGallery";
import { SignOrderForm } from "@/components/SignOrderForm";
import { Eyebrow } from "@/components/ui";
import { breadcrumbLd, pageMetadata, serviceLd } from "@/lib/seo";
import { copy, depositOf, depositWord, features, photos, pickupText, signConfig as sc, site } from "@/lib/site";

const title = "Custom Chainsaw Signs";
const half = depositWord === "Half";
const description = `Order a chainsaw-carved family name sign from ${site.location} for $${sc.price} (up to ${sc.includedLetters} letters, $${sc.extraLetter} per extra letter): ${half ? "half to order, half at pickup" : `${depositWord} to order, the rest at pickup`}, ready ${sc.readyText}. Pick up ${pickupText.on}.`;
const deposit = depositOf(sc.price * 100) / 100;

export const metadata = pageMetadata({
  title,
  description,
  path: "/signs/",
  image: { url: "/og/signs.jpg", width: 1200, height: 630, alt: photos.signsOg.alt },
});

export default function SignsPage() {
  // Turned off in carver.config.json (pages.signs): the address shows "page not found".
  if (!features.signs) notFound();
  return (
    <>
      <JsonLd data={[breadcrumbLd("Chainsaw signs", "/signs/"), serviceLd(title, description, "/signs/")]} />
      <ServicePage
        image="/photos/signs-hero-1600.webp"
        imageSet="/photos/signs-hero-800.webp 800w, /photos/signs-hero-1600.webp 1600w"
        imageAlt={photos.signsHero.alt}
        imageWidth={photos.signsHero.width ?? 1800}
        imageHeight={photos.signsHero.height ?? 1350}
        imagePosition={photos.signsHero.position ?? "center"}
        eyebrow={`$${sc.price} · ready ${sc.readyText.replace(/^within /, "in ")}`}
        title="Signs made with a chainsaw."
        intro="Your family name, farm name or welcome sign, cut into a real log. Order it right here."
        afterHero={
          signs.length ? (
          <section id="recent" className="bg-sawdust">
            <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-12 lg:py-20">
              <div className="flex flex-col justify-between gap-4 px-2 sm:px-0 md:flex-row md:items-end">
                <div>
                  <Eyebrow>Recent signs · ${sc.price}</Eyebrow>
                  <h2 className="display mt-3 text-5xl sm:text-6xl">Family name signs like these.</h2>
                </div>
                <p className="max-w-sm leading-relaxed text-mute">
                  Signs like these are ${sc.price}. Tap one to see it bigger, then order yours below.
                </p>
              </div>
              <div className="mt-8">
                <SignGallery />
              </div>
            </div>
          </section>
          ) : null
        }
        afterIntro={
          <section id="order" className="scroll-mt-20 bg-sawdust">
            <div className={`mx-auto grid max-w-7xl gap-10 px-4 pb-16 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:gap-16 lg:px-12 lg:pb-24${signs.length ? "" : " pt-16 lg:pt-24"}`}>
              <div className="px-2 sm:px-0 lg:pt-4">
                <Eyebrow>Order online</Eyebrow>
                <h2 className="display mt-3 text-5xl sm:text-6xl">Order your sign.</h2>
                <ul className="mt-6 space-y-4 text-[17px] leading-relaxed text-ink/85">
                  <li>
                    <strong className="font-bold">${sc.price}</strong> for a family name sign{signs.length ? " like the ones above" : ""}, up to{" "}
                    {sc.includedLetters} letters. Longer names are <strong className="font-bold">${sc.extraLetter} per extra letter</strong>.
                  </li>
                  <li>
                    <strong className="font-bold">{depositWord} to order</strong> (${deposit} for a ${sc.price} sign), paid on a Square
                    invoice. The other {half ? "half" : "part"} when you pick it up.
                  </li>
                  <li>
                    <strong className="font-bold">Ready {sc.readyText}.</strong>
                  </li>
                  <li>
                    <strong className="font-bold">Pick it up</strong> {pickupText.mine}.
                  </li>
                </ul>
                <p className="mt-6 leading-relaxed text-mute">
                  Something bigger or a different style? Call or text {site.phone} and I'll price it.
                </p>
                {features.gift ? (
                  <p className="mt-3 leading-relaxed">
                    Giving a sign as a gift but don&apos;t know the wording?{" "}
                    <a href="/gift/" className="font-bold text-pine underline underline-offset-4">
                      Get a gift certificate →
                    </a>
                  </p>
                ) : null}
              </div>
              <SignOrderForm />
            </div>
          </section>
        }
        lead={copy.signsLead}
        body={`A family name sign is $${sc.price} for up to ${sc.includedLetters} letters, $${sc.extraLetter} for each extra letter. For something bigger or a different style, call or text and I can usually give you a price pretty fast.`}
        primary={{ label: "Order my sign", href: "#order" }}
        secondary={{ label: "Call about a sign", href: site.phoneHref }}
      >
        <Reviews tone="sawdust" />
      </ServicePage>
    </>
  );
}
