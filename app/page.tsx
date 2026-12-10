import Link from "next/link";
import { FacebookFeed } from "@/components/FacebookFeed";
import { JsonLd } from "@/components/JsonLd";
import { ScrollCarousel } from "@/components/ScrollCarousel";
import { ButtonLink, Chip, Eyebrow } from "@/components/ui";
import { designs } from "@/lib/carvings";
import { faqLd } from "@/lib/seo";
import { copy, depositWord, features, mainAction, onSiteCopy, photos, pickupText, signConfig, site } from "@/lib/site";

// Numbers under the hero: only the ones that are true for this carver (from carver.config.json).
const stats = [
  ...(site.yearsCarving ? [[`${site.yearsCarving} yrs`, "of professional carving"]] : []),
  ...(features.signs ? [[`$${signConfig.price}`, "family name signs"]] : []),
  ...(features.onSite ? [[site.travelHoursShort, `on-site travel from ${site.locality}`]] : []),
  ["Free", features.onSite ? "bids with a photo" : "estimates"],
];

// Cheapest price per foot on the price list, for the carvings card ("From $45/ft").
const perFoot = designs.filter((d) => !d.sizes).map((d) => d.perFoot);

const services = [
  ...(features.signs
    ? [
        {
          href: "/signs/",
          image: photos.signsCard.stack?.[0] ?? "/photos/signs-hero-800.webp",
          // Wide signs don't fit a tall card, so two are stacked, each shown whole.
          ...(photos.signsCard.stack && photos.signsCard.stack.length > 1 ? { stack: photos.signsCard.stack } : {}),
          alt: photos.signsCard.alt,
          chip: `$${signConfig.price}`,
          title: "Chainsaw signs",
          text: `Family name signs cut into real logs, $${signConfig.price}. Order online, ready ${signConfig.readyText}.`,
          link: "Order a sign",
        },
      ]
    : []),
  ...(features.onSite
    ? [
        {
          href: "/on-site/",
          image: "/photos/on-site-card-600.webp",
          imageSet: "/photos/on-site-card-600.webp 600w, /photos/on-site-card-900.webp 900w",
          alt: photos.onSiteCard.alt,
          chip: "Free bid",
          title: "On-site carving",
          text: `I come to the tree, anywhere within about ${site.travelHours} of ${site.locality}. Storm-damaged trunks and stumps too.`,
          link: "Get a bid",
        },
      ]
    : []),
  {
    href: "/custom/",
    image: "/photos/custom-card-600.webp",
    imageSet: "/photos/custom-card-600.webp 600w, /photos/custom-card-900.webp 900w",
    alt: photos.customCard.alt,
    chip: perFoot.length ? `From $${Math.min(...perFoot)}/ft` : "Order online",
    title: copy.carvingsCardTitle,
    text: copy.carvingsCardText,
    link: "Order a carving",
  },
];

// The "send me three things" cards (carver.config.json onSite.steps).
const steps = onSiteCopy.steps.map((s) => [s.title, s.text]);

const cities = site.homeCities;

const faqs = [
  ...(features.signs
    ? [
        {
          q: "How much do chainsaw signs cost?",
          a: `A family name sign is $${signConfig.price} for up to ${signConfig.includedLetters} letters, plus $${signConfig.extraLetter} for each extra letter. You pay ${depositWord === "Half" ? "half when you order (Square invoice) and half" : `${depositWord} when you order (Square invoice) and the rest`} when you pick it up. Ready ${signConfig.readyText}, pickup ${pickupText.on}. Bigger or custom signs are priced separately.`,
        },
      ]
    : []),
  ...(features.onSite
    ? [
        {
          q: "Do you travel for on-site carving?",
          a: `Yes. I am based in ${site.location}, and travel about ${site.travelHours} for on-site work: ${site.areaShort}. Storm-damaged trees, stumps, park sculptures, and pieces that stay where they grew. Bids are free.`,
        },
      ]
    : []),
  {
    q: "How do I get a free estimate?",
    a: features.onSite
      ? `For a tree or stump, use the on-site bid form: the trunk size, your idea and a photo, and I send prices for a few different heights. For anything else, call ${site.phone}, email ${site.email}, or use the contact form.`
      : `Call ${site.phone}, email ${site.email}, or use the contact form. A photo or a size helps.`,
  },
];

export default function HomePage() {
  return (
    <>
      <JsonLd data={faqLd(faqs)} />

      {/* Hero */}
      {/* The carver's photo stays uncovered: on phones it sits above the words, on desktop to their right. */}
      <section className="relative overflow-hidden bg-ink text-paper lg:flex lg:min-h-[880px] lg:items-end">
        <div className="relative h-[60svh] min-h-[360px] lg:absolute lg:inset-y-0 lg:left-[36%] lg:right-0 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/photos/home-hero-1280.webp"
            srcSet="/photos/home-hero-800.webp 800w, /photos/home-hero-1280.webp 1280w, /photos/home-hero-1920.webp 1920w"
            sizes="(min-width: 1024px) 64vw, 100vw"
            alt={photos.homeHero.alt}
            width={photos.homeHero.width}
            height={photos.homeHero.height}
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover object-[33%_28%] lg:object-[28%_30%]"
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(23,18,14,.6)_0%,rgba(23,18,14,0)_24%,rgba(23,18,14,0)_70%,rgba(23,18,14,1)_100%)] lg:bg-[linear-gradient(90deg,rgba(23,18,14,1)_0%,rgba(23,18,14,.35)_22%,rgba(23,18,14,0)_45%),linear-gradient(180deg,rgba(23,18,14,.55)_0%,rgba(23,18,14,0)_22%)]" />
        </div>
        <div className="relative mx-auto -mt-10 w-full max-w-7xl px-6 pb-12 lg:mt-0 lg:px-12 lg:pb-24 lg:pt-40">
          <Eyebrow tone="grain">{site.location} · Chainsaw carver</Eyebrow>
          <h1 className="display mt-4 max-w-[640px] text-[64px] leading-[0.86] sm:text-8xl lg:text-[112px]">
            {copy.heroTitle}
          </h1>
          <p className="mt-6 max-w-md text-base leading-relaxed text-paper/88 sm:text-xl">
            {copy.heroText}
          </p>
          <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:gap-3.5">
            <ButtonLink href={mainAction.href}>{mainAction.long}</ButtonLink>
            <span className="hidden sm:contents">
              <ButtonLink href={site.phoneHref} variant="outlineLight">
                Call {site.phone}
              </ButtonLink>
            </span>
            <span className="contents sm:hidden">
              <ButtonLink href="/gallery/" variant="outlineLight">
                See the work
              </ButtonLink>
            </span>
          </div>
        </div>
      </section>

      {/* Stats */}
      <section className="bg-ink text-paper">
        <dl className="mx-auto grid max-w-7xl grid-cols-2 gap-y-5 px-6 py-7 lg:grid-cols-4 lg:px-12 lg:py-10">
          {stats.map(([n, l]) => (
            <div key={l}>
              <dt className="display text-4xl text-flame lg:text-[56px]">{n}</dt>
              <dd className="mt-1 text-[13px] font-medium text-paper/70 lg:text-[15px]">{l}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Services */}
      <section className="mx-auto max-w-7xl px-6 py-[72px] lg:px-12 lg:py-28">
        <Eyebrow>What I carve</Eyebrow>
        <h2 className="display mt-3 max-w-4xl text-5xl sm:text-6xl lg:text-7xl">{copy.servicesTitle}</h2>
        <div className={`mt-10 grid gap-6 lg:mt-14 ${services.length === 3 ? "md:grid-cols-3" : services.length === 2 ? "md:grid-cols-2" : ""}`}>
          {services.map((s) => (
            <Link prefetch={false}
              key={s.href}
              href={s.href}
              className="group relative flex h-[420px] items-end overflow-hidden rounded-[28px] bg-ink text-paper lg:h-[560px]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {"stack" in s && s.stack ? (
                <span className="absolute inset-0 flex flex-col transition duration-500 group-hover:scale-[1.04]">
                  {s.stack.map((src, i) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={src} src={src} alt={i === 0 ? s.alt : ""} loading="lazy" className="h-1/2 w-full object-cover" />
                  ))}
                </span>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.image} srcSet={"imageSet" in s ? s.imageSet : undefined} sizes="(min-width: 768px) 400px, 100vw" alt={s.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]" />
              )}
              <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(23,18,14,0)_0%,rgba(23,18,14,.15)_40%,rgba(23,18,14,.94)_100%)]" />
              <Chip className="absolute left-6 top-6 bg-paper text-pine">{s.chip}</Chip>
              <span className="relative block p-6 pb-7">
                <span className="display block text-[44px]">{s.title}</span>
                <span className="mt-2.5 block leading-relaxed text-paper/85">{s.text}</span>
                <span className="mt-3 block text-[15px] font-bold text-grain group-hover:underline">{s.link} →</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      {site.album ? <ScrollCarousel /> : null}

      {/* On-site bid */}
      {features.onSite ? (
      <section className="bg-sawdust">
        <div className="mx-auto max-w-7xl px-6 py-[72px] lg:px-12 lg:py-28">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <Eyebrow>On-site carving · free bids</Eyebrow>
              <h2 className="display mt-3 max-w-3xl text-5xl sm:text-6xl lg:text-7xl">Got a tree? Send me three things.</h2>
            </div>
            <p className="max-w-sm text-base leading-relaxed text-mute lg:text-lg">
              I reply with prices for a few different heights, so you can pick what fits your yard and budget.
            </p>
          </div>
          <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:mt-14 lg:grid-cols-4 lg:gap-6">
            {steps.map(([t, x], i) => (
              <li key={t} className="rounded-3xl bg-paper p-6">
                <span className="display inline-flex h-11 w-11 items-center justify-center rounded-full bg-blaze text-2xl font-black text-white">
                  {i + 1}
                </span>
                <h3 className="display mt-4 text-[28px] leading-none">{t}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-mute">{x}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 flex flex-col gap-6 rounded-[28px] bg-ink p-6 text-paper sm:p-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:p-12">
            <div>
              <Eyebrow tone="grain">Where I travel</Eyebrow>
              <p className="display mt-3 text-4xl lg:text-[44px]">About {site.travelHours} from {site.location}</p>
              <ul className="mt-5 flex flex-wrap gap-2">
                {cities.map((c) => (
                  <li key={c}>
                    <Chip className="bg-paper/10 text-paper">{c}</Chip>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex shrink-0 flex-col gap-3 lg:items-center">
              <ButtonLink href="/on-site/#bid">Start my free bid</ButtonLink>
              <p className="text-sm font-medium text-paper/65 lg:text-center">or text photos to {site.phone}</p>
            </div>
          </div>
        </div>
      </section>
      ) : null}

      {site.facebook ? <FacebookFeed /> : null}

      {/* About */}
      <section id="about" className="scroll-mt-24 bg-ink text-paper">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-[72px] lg:grid-cols-2 lg:gap-16 xl:grid-cols-[560px_minmax(0,1fr)] xl:gap-20 lg:px-12 lg:py-28">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/photos/about-700.webp"
            srcSet="/photos/about-700.webp 700w, /photos/about-1100.webp 1100w"
            sizes="(min-width: 1024px) 560px, 100vw"
            alt={photos.about.alt}
            loading="lazy"
            className="h-[400px] w-full rounded-[28px] object-cover lg:h-[640px]"
          />
          <div>
            <Eyebrow tone="grain">About {site.owner}</Eyebrow>
            <h2 className="display mt-3 text-5xl sm:text-6xl lg:text-[80px]">{copy.aboutTitle}</h2>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-paper/85 lg:text-[19px]">{copy.aboutText}</p>
            {copy.aboutText2 ? <p className="mt-4 max-w-xl leading-relaxed text-paper/65">{copy.aboutText2}</p> : null}
            <ButtonLink href="/contact/" className="mt-8">
              Let&apos;s make something
            </ButtonLink>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto grid max-w-7xl gap-8 px-6 py-[72px] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-20 lg:px-12 lg:py-28">
        <div>
          <Eyebrow>Common questions</Eyebrow>
          <h2 className="display mt-3 text-5xl sm:text-6xl lg:text-7xl">Before you call.</h2>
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
