"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { site } from "@/lib/site";
import { useScrollProgress } from "./useScrollProgress";
import { buttonClass, Eyebrow } from "./ui";

// Home page: the newest Facebook posts in two rows that drift opposite ways as you scroll.
// Cards come from /facebook.php, which re-reads the public Page feed every hour, because
// Facebook picture links stop working after a few days. If that fails, Facebook's own
// Page feed embed is shown instead, so the section is never blank.

type Card = { img: string; w: number; h: number; caption: string; time: number; kind: string };

function isCardList(value: unknown): value is Card[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((c) => c && typeof c.img === "string" && /^https:\/\/[a-z0-9.-]+\.fbcdn\.net\//.test(c.img))
  );
}

const dateLabel = (ms: number) =>
  ms > 0 ? new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" }) : "";

function useFacebookCards(): Card[] | null | "failed" {
  const [cards, setCards] = useState<Card[] | null | "failed">(null);
  useEffect(() => {
    let cancelled = false;
    fetch("/facebook.php", { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => !cancelled && setCards(isCardList(data) ? data : "failed"))
      .catch(() => !cancelled && setCards("failed"));
    return () => {
      cancelled = true;
    };
  }, []);
  return cards;
}

const cardBox = "h-52 w-64 shrink-0 overflow-hidden rounded-3xl sm:h-60 sm:w-80";

function PostCard({ card, eager }: { card: Card; eager: boolean }) {
  return (
    <a
      href={site.facebookShare}
      target="_blank"
      rel="noopener noreferrer"
      className={`group relative ${cardBox} bg-ink text-left text-paper shadow-lg shadow-ink/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blaze`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={card.img}
        alt={card.caption || `Facebook post by ${site.name}`}
        loading={eager ? "eager" : "lazy"}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
      />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-ink/95 via-ink/20 to-transparent" />
      <span className="absolute left-3 top-3 rounded-full bg-paper/95 px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-pine">
        Facebook
      </span>
      {card.kind === "video" ? (
        <span
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-ink/70 text-sm text-paper"
          aria-hidden="true"
        >
          ▶
        </span>
      ) : null}
      <span className="absolute inset-x-0 bottom-0 p-4">
        {card.time ? (
          <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-grain">{dateLabel(card.time)}</span>
        ) : null}
        <span className="mt-1 line-clamp-2 text-sm font-medium leading-snug text-paper">
          {card.caption || "See this post on Facebook"}
        </span>
      </span>
    </a>
  );
}

function FacebookEmbed() {
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setWidth(Math.round(Math.min(500, Math.max(180, el.clientWidth))));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const src =
    width === null
      ? null
      : `https://www.facebook.com/plugins/page.php?${new URLSearchParams({
          href: site.facebook,
          tabs: "timeline",
          width: String(width),
          height: "640",
          small_header: "true",
          adapt_container_width: "true",
          hide_cover: "false",
          show_facepile: "false",
        })}`;
  return (
    <div className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
      <div ref={boxRef} className="mx-auto w-full max-w-[500px] overflow-hidden rounded-3xl bg-paper shadow-xl shadow-ink/10">
        {src ? (
          <iframe
            key={width}
            title={`Newest posts from ${site.name} on Facebook`}
            src={src}
            width={width ?? 500}
            height={640}
            loading="lazy"
            className="mx-auto block border-0"
            allow="encrypted-media; clipboard-write; picture-in-picture; web-share"
          />
        ) : (
          <div className="h-[640px]" />
        )}
      </div>
    </div>
  );
}

export function FacebookFeed() {
  const sectionRef = useRef<HTMLElement>(null);
  const progress = useScrollProgress(sectionRef);
  const cards = useFacebookCards();

  const rows = useMemo(() => {
    if (!Array.isArray(cards)) return null;
    const split: Card[][] = [[], []];
    cards.forEach((c, i) => split[i % 2].push(c));
    // Repeat each row so it stays wider than the screen while it drifts.
    return split.map((row) => (row.length === 0 ? row : Array.from({ length: Math.max(2, Math.ceil(12 / row.length)) }, () => row).flat()));
  }, [cards]);

  const shift = 280 + 420 * (progress ?? 0);

  return (
    <section ref={sectionRef} id="facebook" className="overflow-x-hidden bg-paper py-[72px] text-ink lg:py-28">
      <div className="mx-auto w-full max-w-7xl px-6 lg:px-12">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <Eyebrow tone="pine">Live from Facebook</Eyebrow>
            <h2 className="display mt-3 max-w-2xl text-5xl sm:text-6xl lg:text-7xl">Follow along on Facebook.</h2>
          </div>
          <div className="max-w-xs">
            <p className="text-[15px] leading-relaxed text-mute">
              Two rows drift the opposite way as you scroll. Tap a post to open it on Facebook.
            </p>
            <a href={site.facebookShare} target="_blank" rel="noopener noreferrer" className={buttonClass("dark", "mt-5")}>
              Open the Facebook page
            </a>
          </div>
        </div>
      </div>

      {cards === "failed" ? (
        <FacebookEmbed />
      ) : (
        <div className="mt-10 flex flex-col gap-4">
          {[0, 1].map((r) => {
            const x = progress === null ? 0 : r === 0 ? -shift : shift - 700;
            const row = rows?.[r];
            return (
              <div key={r} className="overflow-hidden">
                <div className="flex w-max gap-4 will-change-transform" style={{ transform: `translate3d(${x}px, 0, 0)` }}>
                  {row
                    ? row.map((card, i) => <PostCard key={`${card.img}-${i}`} card={card} eager={i < 4} />)
                    : Array.from({ length: 6 }, (_, i) => <div key={i} className={`${cardBox} animate-pulse bg-char/10`} />)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
