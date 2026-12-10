import type { Metadata, Viewport } from "next";
import { Big_Shoulders, DM_Sans } from "next/font/google";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { JsonLd } from "@/components/JsonLd";
import { MobileBar } from "@/components/MobileBar";
import { ScrollFx } from "@/components/ScrollFx";
import { VisitPing } from "@/components/VisitPing";
import { businessLd, pageMetadata, rootMetadata } from "@/lib/seo";
import { copy, site } from "@/lib/site";
import "./globals.css";

const shoulders = Big_Shoulders({ subsets: ["latin"], weight: ["800", "900"], variable: "--font-shoulders", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--font-dm", display: "swap" });

export const metadata: Metadata = {
  ...rootMetadata,
  ...pageMetadata({ title: copy.homeTitle, description: site.description, path: "/" }),
};

// Browser bar color per theme (same as --ink in app/globals.css).
const themeColor = { rustic: "#17120e", clean: "#1c2326", bold: "#111111" }[site.theme];
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme={site.theme === "rustic" ? undefined : site.theme} className={`${shoulders.variable} ${dmSans.variable} h-full antialiased`}>
      <body className="min-h-full bg-paper font-sans text-ink">
        <JsonLd data={businessLd} />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-paper focus:px-4 focus:py-2"
        >
          Skip to content
        </a>
        <Header />
        <main id="main">{children}</main>
        <Footer />
        <MobileBar />
        <ScrollFx />
        <VisitPing />
      </body>
    </html>
  );
}
