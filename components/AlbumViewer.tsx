"use client";

import { useEffect, useRef } from "react";
import type { Photo } from "@/lib/album";

// Full-screen photo viewer: arrows/swipe to move, thumbnail strip, Esc to close.
export function AlbumViewer({
  photos,
  index,
  onClose,
  onChange,
  label = "Newest first",
  markNewest = true,
}: {
  photos: Photo[];
  index: number;
  onClose: () => void;
  onChange: (i: number) => void;
  label?: string;
  markNewest?: boolean;
}) {
  const photo = photos[index];
  const activeThumb = useRef<HTMLButtonElement>(null);
  const touchX = useRef<number | null>(null);
  const go = (i: number) => onChange(Math.min(photos.length - 1, Math.max(0, i)));

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") onChange(Math.min(photos.length - 1, index + 1));
      if (e.key === "ArrowLeft") onChange(Math.max(0, index - 1));
      if (e.key === "Home") onChange(0);
      if (e.key === "End") onChange(photos.length - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, onChange, onClose, photos.length]);

  useEffect(() => {
    activeThumb.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [index]);

  if (!photo) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex flex-col bg-ink/95 text-paper backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo viewer: ${label}`}
      onClick={onClose}
    >
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6" onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-grain">{label}</p>
          <p className="mt-0.5 text-sm text-paper/80">
            {index + 1} of {photos.length}
          </p>
        </div>
        <button
          type="button"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-paper/10 text-lg hover:bg-paper/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grain"
          onClick={onClose}
          autoFocus
        >
          <span className="sr-only">Close album</span>
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center px-12 sm:px-16"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          touchX.current = e.changedTouches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          const end = e.changedTouches[0]?.clientX;
          touchX.current = null;
          if (start == null || end == null) return;
          const dx = end - start;
          if (dx > 50) go(index - 1);
          if (dx < -50) go(index + 1);
        }}
      >
        <button
          type="button"
          className="absolute left-2 top-1/2 z-10 inline-flex min-h-12 min-w-12 -translate-y-1/2 items-center justify-center rounded-full bg-paper/10 text-2xl disabled:opacity-25 sm:left-4"
          onClick={() => go(index - 1)}
          disabled={index === 0}
        >
          <span className="sr-only">Previous photo</span>‹
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.src}
          alt={photo.alt}
          referrerPolicy="no-referrer"
          className="max-h-[min(68dvh,720px)] max-w-[min(1100px,92vw)] rounded-xl object-contain"
        />
        <button
          type="button"
          className="absolute right-2 top-1/2 z-10 inline-flex min-h-12 min-w-12 -translate-y-1/2 items-center justify-center rounded-full bg-paper/10 text-2xl disabled:opacity-25 sm:right-4"
          onClick={() => go(index + 1)}
          disabled={index === photos.length - 1}
        >
          <span className="sr-only">Next photo</span>›
        </button>
      </div>
      <nav
        className="shrink-0 border-t border-paper/10 px-3 py-3 sm:px-5"
        aria-label="All photos"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {photos.map((p, i) => {
            const current = i === index;
            return (
              <button
                key={p.id}
                ref={current ? activeThumb : undefined}
                type="button"
                onClick={() => onChange(i)}
                aria-current={current ? "true" : undefined}
                className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-grain sm:h-[4.5rem] sm:w-[4.5rem] ${
                  current ? "ring-2 ring-grain" : "opacity-70 hover:opacity-100"
                }`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.mini ?? p.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                {markNewest && i === 0 ? (
                  <span className="absolute left-1 top-1 rounded bg-blaze px-1 text-[9px] font-bold uppercase tracking-wide text-white">
                    New
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
