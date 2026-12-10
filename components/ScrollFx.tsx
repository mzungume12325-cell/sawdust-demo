"use client";
// Makes every page react to scrolling, without each page having to opt in:
// - a thin progress line across the top of the screen
// - headings, photos, cards and list items fade and rise into place as they come into view
// - the big photo at the top of a page slowly grows as you scroll past it
// Nothing is hidden unless this script is running, the first screen is never hidden (so the page still shows
// instantly), and none of it runs for visitors who ask for reduced motion or on the owner's editor.
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const TARGETS = "h2, article, figure, details, form, dl > div, ol > li, ul > li, img";

/** True when the element sits in a strip that is wider than its box (a carousel or a sliding row). */
function inSideScroller(el: HTMLElement, stop: HTMLElement): boolean {
  for (let p = el.parentElement; p && p !== stop; p = p.parentElement) {
    if (p.scrollWidth > p.clientWidth + 8 && getComputedStyle(p).overflowX !== "visible") return true;
  }
  return false;
}

export function ScrollFx() {
  const pathname = usePathname();

  useEffect(() => {
    const root = document.documentElement;
    const main = document.getElementById("main");
    if (!main || pathname.startsWith("/edit")) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const waiting = new Set<HTMLElement>();
    const marked: HTMLElement[] = [];
    const timers: number[] = [];
    let hero: HTMLElement | null = null;

    const show = (el: HTMLElement, order: number) => {
      waiting.delete(el);
      el.style.setProperty("--fx-d", `${Math.min(order, 5) * 70}ms`);
      el.classList.add("fx-in");
      // Once it has arrived, hand the element back untouched so its own hover effects work again.
      timers.push(window.setTimeout(() => { el.classList.remove("fx", "fx-in"); el.style.removeProperty("--fx-d"); }, 1500));
    };

    let queued = false;
    const update = () => {
      queued = false;
      const vh = window.innerHeight;
      const max = root.scrollHeight - vh;
      root.style.setProperty("--fx-page", max > 0 ? Math.min(1, window.scrollY / max).toFixed(4) : "0");
      root.style.setProperty("--fx-top", Math.min(1, window.scrollY / Math.max(1, vh)).toFixed(3));
      // Anything at or above the bottom edge of the screen is shown. Measuring on every scroll (instead of waiting
      // for the browser to report it) means a fast flick or a jump link can never leave something hidden.
      if (waiting.size) {
        const line = vh * 0.93;
        let n = 0;
        for (const el of Array.from(waiting)) if (el.getBoundingClientRect().top < line) show(el, n++);
      }
    };
    const onScroll = () => {
      if (!queued) {
        queued = true;
        requestAnimationFrame(update);
      }
    };

    if (!still) {
      root.classList.add("fx-on");

      // The top photo of a page: only when its section clips it, so growing it cannot cover anything.
      const first = main.querySelector("section");
      const topImg = first?.querySelector("img");
      if (first && topImg && getComputedStyle(first).overflow.includes("hidden") && topImg.getBoundingClientRect().height > window.innerHeight * 0.4) {
        hero = topImg as HTMLElement;
        hero.classList.add("fx-hero");
      }

      const fold = window.innerHeight * 0.93;
      for (const el of Array.from(main.querySelectorAll<HTMLElement>(TARGETS))) {
        if (el === hero || el.closest("[data-nofx]") || el.closest("nav")) continue;
        if (el.parentElement?.closest(".fx")) continue; // one effect per group, not one on every layer
        if (inSideScroller(el, main)) continue; // rows that slide sideways manage themselves
        const rect = el.getBoundingClientRect();
        if (rect.top < fold || rect.width === 0) continue; // already on the first screen: leave it alone
        const cs = getComputedStyle(el);
        if (cs.translate !== "none" || cs.scale !== "none" || cs.position === "fixed" || cs.position === "sticky") continue;
        el.classList.add("fx");
        marked.push(el);
        waiting.add(el);
      }
    }

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    // Photos that load late push things around, so look again shortly after the page settles.
    timers.push(window.setTimeout(update, 800), window.setTimeout(update, 2500));

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      timers.forEach((t) => window.clearTimeout(t));
      marked.forEach((el) => { el.classList.remove("fx", "fx-in"); el.style.removeProperty("--fx-d"); });
      hero?.classList.remove("fx-hero");
      root.classList.remove("fx-on");
    };
  }, [pathname]);

  return <div className="fx-progress" aria-hidden="true" />;
}
