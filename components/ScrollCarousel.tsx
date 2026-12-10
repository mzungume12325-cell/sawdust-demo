"use client";

import { useMemo, useRef, useState } from "react";
import { AlbumViewer } from "./AlbumViewer";
import { useAlbum } from "./useAlbum";
import { useScrollProgress } from "./useScrollProgress";
import { ButtonLink, Eyebrow } from "./ui";

// Home page: three rows of album photos that drift sideways as you scroll.
export function ScrollCarousel() {
  const { photos } = useAlbum();
  const sectionRef = useRef<HTMLElement>(null);
  const progress = useScrollProgress(sectionRef);
  const [open, setOpen] = useState<number | null>(null);

  const rows = useMemo(() => {
    const out: (typeof photos)[] = [[], [], []];
    photos.slice(0, 36).forEach((p, i) => out[i % 3].push(p));
    return out.map((row) => (row.length > 0 ? [...row, ...row] : row));
  }, [photos]);

  const shift = 280 + 420 * (progress ?? 0);

  return (
    <section ref={sectionRef} className="overflow-x-hidden bg-char py-[72px] text-paper lg:py-28">
      <div className="mx-auto w-full max-w-7xl px-6 lg:px-12">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <Eyebrow tone="grain">Live from my photo album</Eyebrow>
            <h2 className="display mt-3 max-w-2xl text-5xl sm:text-6xl lg:text-7xl">Fresh chips on the ground.</h2>
          </div>
          <div className="max-w-xs">
            <p className="text-[15px] leading-relaxed text-paper/70">
              Three rows drift as you scroll. Tap any carving to walk the whole album, newest to oldest.
            </p>
            <div className="mt-5 hidden md:block">
              <ButtonLink href="/gallery/" variant="outlineLight">
                See the full gallery
              </ButtonLink>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-10 flex flex-col gap-2.5 sm:gap-3.5">
        {rows.map((row, r) => {
          const x = progress === null ? 0 : r % 2 === 0 ? -shift : shift - 700;
          return (
            <div key={r} className="overflow-hidden">
              <div className="flex w-max gap-2.5 sm:gap-3.5 will-change-transform" style={{ transform: `translate3d(${x}px, 0, 0)` }}>
                {row.map((photo, i) => {
                  const albumIndex = photos.findIndex((p) => p.id === photo.id);
                  const newest = albumIndex === 0 && i === 0 && r === 0;
                  return (
                    <button
                      key={`${photo.id}-${i}`}
                      type="button"
                      onClick={() => setOpen(albumIndex === -1 ? 0 : albumIndex)}
                      className="group relative h-[140px] w-44 shrink-0 overflow-hidden rounded-2xl bg-ink text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grain sm:h-44 sm:w-56 lg:h-52 lg:w-72 lg:rounded-[20px]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.tile ?? photo.thumb}
                        srcSet={photo.tileSet}
                        sizes="(min-width: 1024px) 288px, (min-width: 640px) 224px, 176px"
                        alt={photo.alt}
                        width={photo.width}
                        height={photo.height}
                        loading={i < 4 ? "eager" : "lazy"}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                      />
                      <span className="pointer-events-none absolute inset-0 bg-ink/0 transition group-hover:bg-ink/15" />
                      {newest ? (
                        <span className="absolute left-3 top-3 rounded-full bg-blaze px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                          Just added
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-8 px-6 md:hidden">
        <ButtonLink href="/gallery/" variant="outlineLight">
          See the full gallery
        </ButtonLink>
      </div>
      {open !== null ? <AlbumViewer photos={photos} index={open} onClose={() => setOpen(null)} onChange={setOpen} /> : null}
    </section>
  );
}
