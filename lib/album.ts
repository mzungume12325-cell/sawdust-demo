// Photos come from the public Google Photos album (site.album).
// - data/album.json is a snapshot taken at build time (scripts/sync-album.mjs), so pages
//   have photos in the HTML even without JavaScript.
// - In the browser, useAlbum() swaps in the live list from /album.php, a small PHP script
//   on Hostinger that re-reads the album every 30 minutes. New photos show up without a rebuild.
import snapshot from "@/data/album.json";
import { site } from "./site";

export type AlbumEntry = { id: string; w: number; h: number; taken: number };

export type Photo = {
  id: string;
  /** Big picture in the full-screen viewer */
  src: string;
  /** Gallery grid picture (with a smaller choice for phones in thumbSet) */
  thumb: string;
  thumbSet?: string;
  /** Small fixed-shape tile for the drifting rows (tileSet: phone and desktop sizes) */
  tile?: string;
  tileSet?: string;
  /** Tiny square for the viewer's strip of thumbnails */
  mini?: string;
  alt: string;
  width: number;
  height: number;
};

const LH3 = "https://lh3.googleusercontent.com/pw/";

// Google Photos resizes on request: =w<width>, -h<height>-c crops, -rw serves WebP (much smaller).
export function toPhotos(entries: AlbumEntry[]): Photo[] {
  return entries.map((e, i) => {
    const u = `${LH3}${e.id}`;
    return {
      id: e.id,
      src: `${u}=w1600-rw`,
      thumb: `${u}=w800-rw`,
      thumbSet: `${u}=w400-rw 400w, ${u}=w800-rw 800w`,
      tile: `${u}=w600-h432-c-rw`,
      tileSet: `${u}=w360-h288-c-rw 360w, ${u}=w600-h432-c-rw 600w`,
      mini: `${u}=w160-h160-c-rw`,
      alt: `Custom chainsaw carving by ${site.owner} in ${site.location} — ${i + 1}`,
      width: e.w || 800,
      height: e.h || 1000,
    };
  });
}

export function isAlbumEntryList(value: unknown): value is AlbumEntry[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((e) => e && typeof e.id === "string" && /^[\w-]+$/.test(e.id))
  );
}

export const snapshotEntries = snapshot as AlbumEntry[];
export const snapshotPhotos = toPhotos(snapshotEntries);
