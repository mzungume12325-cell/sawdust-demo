import type { Metadata } from "next";
import { absoluteUrl, features, photos, seoConfig, signConfig, site } from "./site";

const keywords = seoConfig.keywords;

type OgImage = { url: string; width: number; height: number; alt?: string };
const defaultImage: OgImage = { url: photos.ogHome.url ?? "/og/home.jpg", width: 1200, height: 630, alt: photos.ogHome.alt };

// Head tags for every page: title, description, canonical URL and a link-preview picture.
export function pageMetadata({
  title,
  description,
  path,
  image = defaultImage,
}: {
  title: string;
  description: string;
  path: string;
  image?: OgImage;
}): Metadata {
  const fullTitle = `${title} | ${site.name}`;
  const url = absoluteUrl(path);
  const img = { ...image, url: absoluteUrl(image.url), alt: image.alt ?? fullTitle };
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: url },
    openGraph: { title: fullTitle, description, url, siteName: site.name, locale: "en_US", type: "website", images: [img] },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [img.url] },
  };
}

export const rootMetadata: Metadata = {
  metadataBase: new URL(site.url),
  applicationName: site.name,
  authors: [{ name: site.name, url: site.url }],
  creator: site.name,
  publisher: site.name,
  keywords,
  category: "Arts & Crafts",
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  icons: { icon: [{ url: "/favicon.ico" }, { url: site.logo }], apple: site.logo },
  other: {
    "geo.region": `${site.country}-${site.region}`,
    "geo.placename": site.locality,
    "geo.position": `${site.geo.latitude};${site.geo.longitude}`,
    ICBM: `${site.geo.latitude}, ${site.geo.longitude}`,
  },
};

// Where on-site work is offered: a circle of travel.radiusMiles around the shop, plus the
// states and main cities by name so search engines and AI assistants can match "near me" questions.
export const travelArea = [
  {
    "@type": "GeoCircle",
    geoMidpoint: { "@type": "GeoCoordinates", latitude: site.geo.latitude, longitude: site.geo.longitude },
    geoRadius: Math.round(site.travelRadiusMiles * 1609.34),
  },
  ...site.travelStates.map((name) => ({ "@type": "State", name })),
  ...site.travelCities.map((name) => ({ "@type": "City", name })),
];

const businessId = `${site.url}/#business`;

export const businessLd = {
  "@context": "https://schema.org",
  "@type": ["LocalBusiness", "HomeAndConstructionBusiness"],
  "@id": businessId,
  name: site.name,
  description: site.description,
  url: site.url,
  image: [
    absoluteUrl(defaultImage.url),
    ...(features.signs ? [absoluteUrl("/photos/signs-hero.jpg")] : []),
    ...(features.onSite ? [absoluteUrl("/photos/on-site-hero.jpg")] : []),
    absoluteUrl("/photos/custom-hero.jpg"),
  ],
  logo: absoluteUrl(site.logo),
  telephone: site.phoneIntl,
  email: site.email,
  priceRange: site.priceRange,
  address: { "@type": "PostalAddress", addressLocality: site.locality, addressRegion: site.region, addressCountry: site.country },
  geo: { "@type": "GeoCoordinates", latitude: site.geo.latitude, longitude: site.geo.longitude },
  areaServed: travelArea,
  founder: { "@type": "Person", name: site.owner, jobTitle: "Chainsaw carver" },
  knowsAbout: seoConfig.knowsAbout,
  sameAs: [site.facebook, site.youtube, site.etsy].filter(Boolean),
  ...(features.onSite
    ? {
        potentialAction: {
          "@type": "QuoteAction",
          name: "Request an on-site carving bid",
          target: absoluteUrl("/on-site/#bid"),
        },
      }
    : {}),
  hasOfferCatalog: {
    "@type": "OfferCatalog",
    name: "Chainsaw carving services",
    itemListElement: [
      ...(features.signs ? [{ name: "Custom chainsaw signs", path: "/signs/", price: signConfig.price }] : []),
      ...(features.onSite ? [{ name: "On-site chainsaw carving", path: "/on-site/", price: 0 }] : []),
      { name: "Custom chainsaw sculptures", path: "/custom/", price: 0 },
    ].map((s) => ({
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: s.name, url: absoluteUrl(s.path) },
      ...(s.price
        ? { priceSpecification: { "@type": "PriceSpecification", price: s.price, priceCurrency: "USD" } }
        : {}),
    })),
  },
};

export function breadcrumbLd(name: string, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
      { "@type": "ListItem", position: 2, name, item: absoluteUrl(path) },
    ],
  };
}

export function serviceLd(name: string, description: string, path: string, extra: Record<string, unknown> = {}) {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name,
    serviceType: name,
    description,
    url: absoluteUrl(path),
    provider: { "@id": businessId },
    areaServed: travelArea,
    ...extra,
  };
}

export function faqLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}
