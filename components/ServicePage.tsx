import { site } from "@/lib/site";
import { ButtonLink, Eyebrow } from "./ui";

type Action = { label: string; href: string };

// Layout shared by the Signs, On-site and Custom pages: photo hero, short intro, two buttons,
// then any extra sections the page adds.
export function ServicePage({
  image,
  imageAlt,
  imageWidth,
  imageHeight,
  imageSet,
  imagePosition = "center",
  eyebrow,
  title,
  intro,
  lead,
  body,
  primary,
  secondary,
  afterHero,
  afterIntro,
  children,
}: {
  image: string;
  imageAlt: string;
  imageWidth: number;
  imageHeight: number;
  /** WebP sizes for phones/desktop, e.g. "/photos/x-800.webp 800w, /photos/x-1600.webp 1600w" */
  imageSet?: string;
  imagePosition?: string;
  eyebrow: string;
  title: string;
  intro?: string;
  lead: React.ReactNode;
  body: React.ReactNode;
  primary: Action;
  secondary: Action;
  /** Shown right under the photo, before the intro text. */
  afterHero?: React.ReactNode;
  /** Shown right after afterHero, before the intro text. */
  afterIntro?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <>
      {/* The photo is never covered by the words: above them on phones, beside them on desktop. */}
      <section className="relative overflow-hidden bg-ink text-paper lg:flex lg:min-h-[720px] lg:items-end">
        <div className="relative h-[52svh] min-h-[320px] lg:absolute lg:inset-y-0 lg:left-[40%] lg:right-0 lg:h-auto">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image}
            srcSet={imageSet}
            sizes="(min-width: 1024px) 60vw, 100vw"
            alt={imageAlt}
            width={imageWidth}
            height={imageHeight}
            fetchPriority="high"
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: imagePosition }}
          />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(23,18,14,.6)_0%,rgba(23,18,14,0)_24%,rgba(23,18,14,0)_72%,rgba(23,18,14,1)_100%)] lg:bg-[linear-gradient(90deg,rgba(23,18,14,1)_0%,rgba(23,18,14,.3)_22%,rgba(23,18,14,0)_45%),linear-gradient(180deg,rgba(23,18,14,.55)_0%,rgba(23,18,14,0)_22%)]" />
        </div>
        <div className="relative mx-auto -mt-8 w-full max-w-7xl px-6 pb-12 lg:mt-0 lg:px-12 lg:pb-20 lg:pt-40">
          <Eyebrow tone="grain">
            {eyebrow} · {site.location}
          </Eyebrow>
          <h1 className="display mt-3 max-w-[560px] text-[64px] leading-[0.86] sm:text-8xl lg:text-[104px]">{title}</h1>
          {intro ? <p className="mt-5 max-w-md text-base leading-relaxed text-paper/88 sm:text-lg">{intro}</p> : null}
        </div>
      </section>
      {afterHero}
      {afterIntro}
      <section className="mx-auto max-w-3xl px-6 py-16 lg:py-24">
        <p className="text-lg leading-relaxed text-ink/85 lg:text-xl">{lead}</p>
        <p className="mt-5 leading-relaxed text-mute">{body}</p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <ButtonLink href={primary.href}>{primary.label}</ButtonLink>
          <ButtonLink href={secondary.href} variant="outlineDark">
            {secondary.label}
          </ButtonLink>
        </div>
      </section>
      {children}
    </>
  );
}
