import { notFound } from "next/navigation";
import { BidForm } from "@/components/BidForm";
import { JsonLd } from "@/components/JsonLd";
import { Chip, Eyebrow } from "@/components/ui";
import { breadcrumbLd, faqLd, pageMetadata, serviceLd } from "@/lib/seo";
import { copy, features, joinList, onSiteCopy, photos, site } from "@/lib/site";

const title = `On-Site Tree & Stump Carving near ${site.locality}, ${site.region}`;
const description = copy.onSiteDescription;

// The questions come from carver.config.json (onSite.faq).
const faqs = onSiteCopy.faq;

export const metadata = pageMetadata({
  title,
  description,
  path: "/on-site/",
  image: { url: "/og/on-site.jpg", width: 1200, height: 630, alt: photos.onSiteOg.alt },
});

export default function OnSitePage() {
  // Turned off in carver.config.json (pages.onSite): the address shows "page not found".
  if (!features.onSite) notFound();
  return (
    <>
      <JsonLd
        data={[
          breadcrumbLd("On-site carving", "/on-site/"),
          serviceLd("On-site chainsaw carving", description, "/on-site/", {
            potentialAction: { "@type": "QuoteAction", name: "Request a free on-site bid", target: `${site.url}/on-site/#bid` },
          }),
          faqLd(faqs),
        ]}
      />

      {/* Photo above the words on phones, beside them on desktop (same as the other pages). */}
      <section className="relative overflow-hidden bg-ink text-paper lg:flex lg:min-h-[760px] lg:items-end">
        <div className="relative h-[52svh] min-h-[320px] lg:absolute lg:inset-y-0 lg:left-[44%] lg:right-0 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/photos/on-site-hero-1300.webp"
            srcSet="/photos/on-site-hero-800.webp 800w, /photos/on-site-hero-1300.webp 1300w"
            sizes="(min-width: 1024px) 56vw, 100vw"
            alt={photos.onSiteHero.alt}
            width={photos.onSiteHero.width}
            height={photos.onSiteHero.height}
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-[50%_0%]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(23,18,14,.6)_0%,rgba(23,18,14,0)_24%,rgba(23,18,14,0)_72%,rgba(23,18,14,1)_100%)] lg:bg-[linear-gradient(90deg,rgba(23,18,14,1)_0%,rgba(23,18,14,.3)_22%,rgba(23,18,14,0)_45%),linear-gradient(180deg,rgba(23,18,14,.55)_0%,rgba(23,18,14,0)_22%)]" />
        </div>
        <div className="relative mx-auto -mt-8 w-full max-w-7xl px-6 pb-12 lg:mt-0 lg:px-12 lg:pb-20 lg:pt-40">
          <Eyebrow tone="grain">On-site carving · free bids</Eyebrow>
          <h1 className="display mt-3 max-w-[560px] text-[72px] leading-[0.86] sm:text-8xl lg:text-[120px]">I come to the tree.</h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-paper/88 sm:text-lg">{copy.onSiteHeroText}</p>
        </div>
      </section>

      <section id="bid" className="scroll-mt-20 bg-paper">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1fr_440px] lg:gap-16 lg:px-12 lg:py-24">
          <div className="lg:order-2 lg:pt-4">
            <div className="px-2 lg:sticky lg:top-28 lg:px-0">
              <Eyebrow>Free on-site bid</Eyebrow>
              <h2 className="display mt-3 text-5xl lg:text-6xl">Tell me about your tree.</h2>
              <p className="mt-4 leading-relaxed text-mute">
                Takes a couple of minutes on your phone. I reply with prices for a few different heights, so you can pick what fits
                your yard and budget.
              </p>
              <p className="mt-4 font-medium leading-relaxed text-mute">
                Rather talk? Call or text{" "}
                <a href={site.phoneHref} className="font-bold text-blaze-deep underline underline-offset-4">
                  {site.phone}
                </a>
                . Texting photos works too.
              </p>
            </div>
          </div>
          <div className="lg:order-1">
            <BidForm />
          </div>
        </div>
      </section>

      <section className="bg-char text-paper">
        <div className="mx-auto max-w-7xl px-6 py-16 lg:px-12 lg:py-24">
          <Eyebrow tone="grain">Where I travel</Eyebrow>
          <h2 className="display mt-3 max-w-4xl text-5xl sm:text-6xl lg:text-7xl">About {site.travelHours} from {site.location}.</h2>
          <p className="mt-5 max-w-2xl leading-relaxed text-paper/70">
            On-site carving across {joinList(site.travelStates, " and ")}. Not on the list? Ask anyway. If the tree is worth the
            drive, I&apos;ll come.
          </p>
          <ul className="mt-8 flex flex-wrap gap-2">
            {site.travelCities.map((c) => (
              <li key={c}>
                <Chip className="bg-paper/10 text-paper">{c}</Chip>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-8 px-6 py-[72px] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-20 lg:px-12 lg:py-28">
        <div>
          <Eyebrow>On-site questions</Eyebrow>
          <h2 className="display mt-3 text-5xl sm:text-6xl lg:text-7xl">Before you send photos.</h2>
        </div>
        <dl>
          {faqs.map((f) => (
            <div key={f.q} className="border-t border-ink/15 py-6">
              <dt className="display text-[28px] leading-none lg:text-[30px]">{f.q}</dt>
              <dd className="mt-3 leading-relaxed text-mute">{f.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
