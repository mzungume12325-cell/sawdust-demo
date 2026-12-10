"use client";

import { usePathname } from "next/navigation";
import { features, mainAction, site } from "@/lib/site";
import { ButtonLink } from "./ui";

// Orange "Got a tree?" band above the footer. Left off the On-site and Contact pages,
// which already end with the bid form or contact details. Without on-site work it asks for an estimate.
export function FooterCta() {
  const pathname = usePathname() ?? "/";
  if (pathname.startsWith("/on-site") || pathname.startsWith("/contact")) return null;
  return (
    <section className="bg-blaze text-white">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-4 py-16 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-12 lg:py-24">
        <h2 className="display max-w-3xl text-6xl sm:text-7xl lg:text-[104px]">
          {features.onSite ? "Got a tree? Let's talk." : "Got an idea? Let's talk."}
        </h2>
        <div className="flex flex-col gap-3 sm:flex-row md:flex-col md:items-end">
          <ButtonLink href={mainAction.href} variant="dark">
            {mainAction.long}
          </ButtonLink>
          <ButtonLink href={site.phoneHref} variant="outlineLight">
            Call or text {site.phone}
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
