"use client";

import { useState } from "react";
import { AlbumViewer } from "./AlbumViewer";
import { useAlbum } from "./useAlbum";

// Gallery page: every album photo in masonry columns, newest first.
export function GalleryGrid() {
  const { photos } = useAlbum();
  const [open, setOpen] = useState<number | null>(null);

  return (
    <>
      <div className="gallery-mosaic">
        {photos.map((photo, i) => (
          <figure key={photo.id}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              className="group relative block w-full overflow-hidden rounded-2xl bg-char text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blaze"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.thumb}
                srcSet={photo.thumbSet}
                sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw"
                alt={photo.alt}
                width={photo.width}
                height={photo.height}
                loading={i < 6 ? "eager" : "lazy"}
                referrerPolicy="no-referrer"
                className="h-auto w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
              <span className="pointer-events-none absolute inset-0 bg-ink/0 transition group-hover:bg-ink/20" />
              {i === 0 ? (
                <span className="absolute left-3 top-3 rounded-full bg-blaze px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                  Just added
                </span>
              ) : null}
            </button>
          </figure>
        ))}
      </div>
      {open !== null ? <AlbumViewer photos={photos} index={open} onClose={() => setOpen(null)} onChange={setOpen} /> : null}
    </>
  );
}
