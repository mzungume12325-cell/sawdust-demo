"use client";

import { useState } from "react";
import signList from "@/data/signs.json";
import type { Photo } from "@/lib/album";
import { AlbumViewer } from "./AlbumViewer";

// Signs page: a small album of finished family-name signs. Photos live in public/photos/signs
// (WebP sizes -600 and -1600); data/signs.json lists them in the order shown:
// [{ "slug": "smiths", "name": "The Smith's", "w": 1600, "h": 1200 }]. Empty list = the section is left off.
const signs = signList as { slug: string; name: string; w: number; h: number }[];
const photos: Photo[] = signs.map((s) => ({
  id: s.slug,
  src: `/photos/signs/${s.slug}-1600.webp`,
  thumb: `/photos/signs/${s.slug}-600.webp`,
  mini: `/photos/signs/${s.slug}-600.webp`,
  alt: `Chainsaw-carved log sign: ${s.name}`,
  width: s.w,
  height: s.h,
}));

export function SignGallery() {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={`Show bigger: ${p.alt}`}
              className="group relative block aspect-[4/3] w-full overflow-hidden rounded-2xl bg-char focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blaze lg:rounded-[20px]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.thumb}
                alt={p.alt}
                width={600}
                height={450}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
              />
              <span className="pointer-events-none absolute inset-0 bg-ink/0 transition group-hover:bg-ink/15" />
            </button>
          </li>
        ))}
      </ul>
      {open !== null ? (
        <AlbumViewer photos={photos} index={open} onClose={() => setOpen(null)} onChange={setOpen} label="Recent signs" markNewest={false} />
      ) : null}
    </>
  );
}
