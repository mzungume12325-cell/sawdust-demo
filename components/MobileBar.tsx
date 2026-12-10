"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { mainAction, site } from "@/lib/site";
import { buttonClass } from "./ui";

// Phones only: Call and the page's main action stay at the bottom of the screen.
export function MobileBar() {
  const pathname = usePathname() ?? "/";
  const onSigns = pathname.startsWith("/signs");
  const onCarvings = pathname.startsWith("/custom");
  // A design page (/carvings/fox/) opens the order form with that design picked.
  const design = pathname.match(/^\/carvings\/([^/]+)/)?.[1];
  const action = onSigns
    ? { href: "#order", label: "Order a sign" }
    : onCarvings
      ? { href: "#order", label: "Order a carving" }
      : design
        ? { href: `/custom/?design=${design}#order`, label: "Order this carving" }
        : pathname.startsWith("/gift")
          ? { href: "#gift", label: "Buy a gift certificate" }
          : { href: mainAction.href, label: mainAction.short };
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 flex gap-2.5 border-t border-paper/10 bg-ink/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md lg:hidden">
      <a href={site.phoneHref} className={buttonClass("outlineLight", "flex-1 min-h-12")}>
        Call
      </a>
      <Link prefetch={false} href={action.href} className={buttonClass("primary", "flex-[1.6] min-h-12")}>
        {action.label}
      </Link>
    </div>
  );
}
