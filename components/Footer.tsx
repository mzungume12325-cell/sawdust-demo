import Link from "next/link";
import { posts } from "@/lib/blog";
import { features, site, socialLinks } from "@/lib/site";
import { Logo } from "./Logo";
import { FooterCta } from "./FooterCta";
import { Eyebrow } from "./ui";

const visit = [
  { href: "/gallery/", label: "Carving gallery" },
  ...(features.onSite ? [{ href: "/on-site/", label: "On-site carving & bids" }] : []),
  ...(features.signs ? [{ href: "/signs/", label: "Chainsaw signs" }] : []),
  { href: "/custom/", label: "Order a carving" },
  ...(features.gift ? [{ href: "/gift/", label: "Gift certificates" }] : []),
  { href: "/returns/", label: "Shipping and returns" },
  { href: "/#about", label: `About ${site.owner}` },
  // The blog shows up here once the first article is approved.
  ...(posts.length ? [{ href: "/blog/", label: "Blog" }] : []),
  { href: "/contact/", label: "Contact" },
];

export function Footer() {
  return (
    <footer>
      <FooterCta />
      <div className="bg-ink pb-28 text-paper lg:pb-0">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr] lg:px-12">
          <div>
            <Link prefetch={false} href="/" aria-label={site.name} className="inline-flex">
              <Logo size="xl" alt="" />
            </Link>
            <p className="mt-5 max-w-sm leading-relaxed text-paper/70">
              {site.tagline} {site.serviceAreaLine}
            </p>
          </div>
          <div>
            <Eyebrow tone="grain">Visit</Eyebrow>
            <ul className="mt-4 space-y-2.5">
              {visit.map((v) => (
                <li key={v.href}>
                  <Link prefetch={false} href={v.href} className="text-paper/80 hover:text-paper">
                    {v.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <Eyebrow tone="grain">Reach me</Eyebrow>
            <ul className="mt-4 space-y-2.5 text-paper/80">
              <li>
                <a href={site.phoneHref} className="hover:text-paper">
                  {site.phone}
                </a>
              </li>
              <li>
                <a href={site.emailHref} className="break-all hover:text-paper">
                  {site.email}
                </a>
              </li>
              {site.venmo ? <li>Venmo @{site.venmo}</li> : null}
              {socialLinks.map((l) => (
                <li key={l.label}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer" className="hover:text-paper">
                    {l.footerLabel}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="border-t border-paper/10 py-5 text-center text-sm text-paper/60">
          © {new Date().getFullYear()} {site.name}
        </div>
      </div>
    </footer>
  );
}
