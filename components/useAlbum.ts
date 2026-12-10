"use client";

import { useEffect, useState } from "react";
import { isAlbumEntryList, snapshotPhotos, toPhotos, type Photo } from "@/lib/album";

// Starts with the build-time snapshot, then loads the live album list from /album.php.
// If that request fails (offline, local dev without PHP), the snapshot stays.
let livePromise: Promise<Photo[] | null> | null = null;

function loadLive(): Promise<Photo[] | null> {
  livePromise ??= fetch("/album.php", { headers: { Accept: "application/json" } })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => (isAlbumEntryList(data) ? toPhotos(data) : null))
    .catch(() => null);
  return livePromise;
}

export function useAlbum(): { photos: Photo[]; live: boolean } {
  const [state, setState] = useState<{ photos: Photo[]; live: boolean }>({ photos: snapshotPhotos, live: false });
  useEffect(() => {
    let cancelled = false;
    loadLive().then((photos) => {
      if (!cancelled && photos) setState({ photos, live: true });
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return state;
}
