"use client";

import { useEffect, useState, type RefObject } from "react";

// 0 when the element's top enters the bottom of the screen, 1 when it has scrolled past.
// Returns null when the visitor prefers reduced motion (rows then stay still).
export function useScrollProgress(ref: RefObject<HTMLElement | null>): number | null {
  const [progress, setProgress] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (reduced) return;
    let frame = 0;
    const measure = () => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const span = window.innerHeight + rect.height;
      setProgress(Math.min(1, Math.max(0, (window.innerHeight - rect.top) / span)));
    };
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reduced, ref]);

  return reduced ? null : progress;
}
