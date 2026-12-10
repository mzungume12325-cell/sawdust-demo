import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { ButtonLink } from "@/components/ui";
import { site } from "@/lib/site";

export const metadata: Metadata = { title: { absolute: `Page not found | ${site.name}` }, robots: { index: false } };

export default function NotFound() {
  return (
    <div className="flex min-h-[85svh] flex-col items-center justify-center bg-ink px-6 pb-20 pt-32 text-center text-paper">
      <Logo size="lg" />
      <h1 className="display mt-8 text-6xl sm:text-7xl">That page isn&apos;t here.</h1>
      <p className="mt-4 max-w-md text-paper/70">The carving you were looking for may have moved. Head back home or browse the gallery.</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <ButtonLink href="/">Back home</ButtonLink>
        <ButtonLink href="/gallery/" variant="outlineLight">
          See the gallery
        </ButtonLink>
      </div>
    </div>
  );
}
