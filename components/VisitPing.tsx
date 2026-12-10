"use client";
// Tells the site's own counter (public/smart-hit.php) that a page was opened, so the weekly helper can report
// visits. One small note per page: the page address and the site the visitor came from. No cookies. It is skipped
// on the owner's editor and for browsers that ask not to be tracked.
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function VisitPing() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (pathname.startsWith("/edit") || navigator.doNotTrack === "1") return;
    // Only the first page of a visit has an outside referrer; later pages came from inside the site.
    const from = first.current ? document.referrer : location.origin;
    first.current = false;
    const note = JSON.stringify({ p: pathname, r: from });
    try {
      if (!navigator.sendBeacon?.("/smart-hit.php", new Blob([note], { type: "text/plain" })))
        fetch("/smart-hit.php", { method: "POST", body: note, keepalive: true }).catch(() => {});
    } catch {
      // Counting visits must never get in a visitor's way.
    }
  }, [pathname]);

  return null;
}
