"use client";

import { useState } from "react";
import { AlbumViewer } from "./AlbumViewer";
import { useAlbum } from "./useAlbum";

// A small grid of the newest album photos (Custom page). Tapping one opens the full album.
export function AlbumStrip({ count = 8 }: { count?: number }) {
  const { photos } = useAlbum();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {photos.slice(0, count).map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Show bigger: carving ${i + 1}`}
              className="group relative block aspect-square w-full overflow-hidden rounded-2xl bg-char focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blaze lg:rounded-[20px]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.thumb}
                srcSet={p.thumbSet}
                sizes="(min-width: 1024px) 300px, 50vw"
                alt={p.alt}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
              />
            </button>
          </li>
        ))}
      </ul>
      {open !== null ? <AlbumViewer photos={photos} index={open} onClose={() => setOpen(null)} onChange={setOpen} /> : null}
    </>
  );
}
