"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mainAction, nav, site } from "@/lib/site";
import { Logo } from "./Logo";
import { buttonClass } from "./ui";

function isActive(pathname: string, href: string) {
  const path = pathname.endsWith("/") ? pathname : `${pathname}/`;
  return href === "/" ? path === "/" : path.startsWith(href);
}

// Clear over the hero photo; solid once you scroll or open the menu.
export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Escape closes the phone menu.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const links = nav.filter((n) => n.href !== "/");

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 text-paper transition-colors duration-200 ${
        scrolled || open ? "bg-ink/95 shadow-lg shadow-black/25 backdrop-blur-md" : "bg-gradient-to-b from-ink/70 to-transparent"
      }`}
    >
      <div className="mx-auto flex min-h-[4.5rem] max-w-7xl items-center justify-between gap-4 px-4 py-2 sm:min-h-[5.5rem] sm:px-6 lg:px-12">
        <Link prefetch={false} href="/" aria-label={site.name} className="flex min-h-11 items-center gap-3">
          <Logo size="md" alt="" />
          <span className="display hidden text-2xl sm:inline">{site.name}</span>
        </Link>
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {links.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link prefetch={false}
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-full px-3.5 py-2 text-[15px] font-medium transition-colors ${
                  active ? "bg-paper/15 text-paper" : "text-paper/80 hover:bg-paper/10 hover:text-paper"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Link prefetch={false} href={mainAction.href} className={buttonClass("primary", "ml-3 min-h-11 px-5 text-sm")}>
            {mainAction.short}
          </Link>
        </nav>
        <button
          type="button"
          className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-full border-[1.5px] border-paper/35 lg:hidden"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
        >
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          <span className="flex flex-col gap-1.5" aria-hidden="true">
            <span className={`block h-0.5 w-5 bg-paper transition ${open ? "translate-y-2 rotate-45" : ""}`} />
            <span className={`block h-0.5 w-5 bg-paper transition ${open ? "opacity-0" : ""}`} />
            <span className={`block h-0.5 w-5 bg-paper transition ${open ? "-translate-y-2 -rotate-45" : ""}`} />
          </span>
        </button>
      </div>
      {open ? (
        <nav id="mobile-nav" className="border-t border-paper/10 bg-ink px-4 pb-6 pt-2 lg:hidden" aria-label="Mobile" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
          <div className="mx-auto flex max-w-7xl flex-col">
            {nav.map((item) => (
              <Link prefetch={false}
                key={item.href}
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className="display border-b border-paper/10 py-4 text-3xl text-paper"
              >
                {item.label}
              </Link>
            ))}
            <Link prefetch={false} href={mainAction.href} className={buttonClass("primary", "mt-5")}>
              {mainAction.long}
            </Link>
            <a href={site.phoneHref} className={buttonClass("outlineLight", "mt-3")}>
              Call {site.phone}
            </a>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
