// Business details used across every page, read from carver.config.json (the one file to fill in for a new
// carver). Change contact info, towns, prices and words there, not in the pages.
import config from "@/carver.config.json";

export type Pickup = {
  id: string;
  town: string;
  stateName: string;
  /** "at Joe's Market in Springfield" / "in Hometown" */
  at: string;
  /** First person: "at my place in Hometown" */
  atMine: string;
  /** Third person: "at Sam's place in Hometown" */
  atOwner: string;
  /** "Saturdays" / "weekdays" */
  when: string;
  /** "any Saturday" / "any weekday" */
  whenAny: string;
  signForm: { title: string; detail: string };
  carvingForm: { title: string; detail: string };
  emailLabel: string;
};

export type Theme = "rustic" | "clean" | "bold";
type Photo = { alt: string; width?: number; height?: number; position?: string; url?: string; stack?: string[] };

const c = config as typeof config & { titleNames: Record<string, string>; files: string | null };
const digits = c.contact.phone.replace(/\D/g, "");
const url = `https://${c.domain}`;
const location = `${c.location.town}, ${c.location.stateName}`;

export const site = {
  name: c.business.name,
  owner: c.business.owner,
  tagline: c.business.tagline,
  description: c.business.description,
  yearsCarving: c.business.yearsCarving,
  priceRange: c.business.priceRange,
  location,
  locality: c.location.town,
  region: c.location.state,
  regionName: c.location.stateName,
  country: c.location.country,
  geo: { latitude: c.location.latitude, longitude: c.location.longitude },
  areaServed: c.travel.areaServed,
  serviceAreaLine: c.travel.serviceAreaLine,
  travelHours: c.travel.hours,
  travelHoursShort: c.travel.hoursShort,
  travelRadiusMiles: c.travel.radiusMiles,
  travelStates: c.travel.states,
  travelCities: c.travel.cities,
  homeCities: c.travel.homeCities,
  areaShort: c.travel.areaShort,
  areaLong: c.travel.areaLong,
  bidTownExample: c.travel.bidTownExample,
  phone: c.contact.phone,
  phoneHref: `tel:${digits}`,
  phoneIntl: `+${digits.length === 10 ? `1${digits}` : digits}`,
  email: c.contact.email,
  emailHref: `mailto:${c.contact.email}`,
  facebook: c.links.facebook,
  facebookShare: c.links.facebookShare || c.links.facebook,
  youtube: c.links.youtube,
  etsy: c.links.etsy,
  url,
  album: c.links.googlePhotosAlbum,
  googleReviews: c.links.googleReviews,
  venmo: c.links.venmo.replace(/^@/, ""),
  logo: c.photos.logo,
  theme: (["rustic", "clean", "bold"].includes(c.theme) ? c.theme : "rustic") as Theme,
} as const;

/** Optional pages. A page that is off is not linked anywhere, left out of the sitemap and feeds, and its
 *  address shows the "page not found" page. */
export const features = {
  signs: !!c.pages.signs,
  onSite: !!c.pages.onSite,
  gift: !!c.pages.gift,
  blog: !!c.pages.blog,
  editor: !!c.pages.editor,
};

export const pickups = c.pickup as Pickup[];
export const signConfig = c.signs;
export const giftConfig = c.gift;
export const payments = c.payments;
export const photos = c.photos as unknown as Record<Exclude<keyof typeof c.photos, "logo">, Photo>;
export const seoConfig = c.seo;
export const titleNames = c.titleNames;
export const editorConfig = c.editor;

/** "a", "a or b", "a, b or c" (sep is what goes before the last one: " or ", ", or ", " and "). */
export function joinList(items: string[], sep = " or "): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")}${sep}${items[items.length - 1]}`;
}

/** Fills {name}, {owner}, {town}, {phone}, {areaLong}... in a sentence from the config. */
export function fill(text: string): string {
  const values: Record<string, string> = {
    name: c.business.name,
    owner: c.business.owner,
    town: c.location.town,
    state: c.location.state,
    stateName: c.location.stateName,
    location,
    phone: c.contact.phone,
    email: c.contact.email,
    travelHours: c.travel.hours,
    areaShort: c.travel.areaShort,
    areaLong: c.travel.areaLong,
  };
  return text.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}

/** The page words from the config's "copy" section, with {placeholders} filled in. */
export const copy = Object.fromEntries(Object.entries(c.copy).map(([k, v]) => [k, fill(v)])) as Record<keyof typeof c.copy, string>;

/** On-site carving words from the config's "onSite" section: the "send me three things" steps on the home page,
 *  the example in the bid form's idea box, and the questions on /on-site/ ({placeholders} filled in). */
export const onSiteCopy = {
  steps: c.onSite.steps.map((s) => ({ title: fill(s.title), text: fill(s.text) })),
  ideaPlaceholder: fill(c.onSite.ideaPlaceholder),
  faq: c.onSite.faq.map((f) => ({ q: fill(f.q), a: fill(f.a) })),
};

type Extra = { label: string; sub?: string; short: string };
/** The two paid paint extras a carving can offer ("eagle": true in public/carvings.json, priced by "colored" and
 *  "eagleWhite" there). Their names come from the config's "extras" section; an empty label = not offered.
 *  carve-order.php reads the same names from carver-config.php. */
export const extras = c.extras as { editorLabel: string; color: Extra; accent: Extra };

// Pickup sentences, built from the pickup places in the config.
export const pickupText = {
  /** "at Joe's Market in Springfield on Saturdays or in Hometown on weekdays" */
  on: joinList(pickups.map((p) => `${p.at} on ${p.when}`)),
  /** "at Joe's Market in Springfield, Ohio on Saturdays, or in Hometown, Ohio on weekdays" */
  onState: joinList(pickups.map((p) => `${p.at}, ${p.stateName} on ${p.when}`), ", or "),
  /** "at Joe's Market in Springfield (Saturdays) or in Hometown (weekdays)" */
  brackets: joinList(pickups.map((p) => `${p.at} (${p.when})`)),
  /** "at Joe's Market in Springfield any Saturday, or at my place in Hometown any weekday" */
  mine: joinList(pickups.map((p) => `${p.atMine} ${p.whenAny}`), ", or "),
  /** "at Joe's Market in Springfield on Saturdays or at Sam's place in Hometown on weekdays" */
  owner: joinList(pickups.map((p) => `${p.atOwner} on ${p.when}`)),
  /** "in Springfield or Hometown, Ohio" */
  towns: `in ${joinList([...new Set(pickups.map((p) => p.town))])}, ${pickups[0]?.stateName ?? c.location.stateName}`,
};

/** Deposit wording: "Half" for 50%, else "30%". */
export const depositWord = payments.depositPercent === 50 ? "Half" : `${payments.depositPercent}%`;
/** Deposit in cents for a full price in cents (rounded down, same as split_payment() on the PHP side). */
export const depositOf = (fullCents: number) => Math.floor((fullCents * payments.depositPercent) / 100);

export const nav = [
  { href: "/", label: "Home", seoLabel: "Home" },
  { href: "/gallery/", label: "Gallery", seoLabel: "Carving gallery" },
  ...(features.onSite ? [{ href: "/on-site/", label: "On-site", seoLabel: "On-site carving" }] : []),
  ...(features.signs ? [{ href: "/signs/", label: "Signs", seoLabel: "Chainsaw signs" }] : []),
  { href: "/custom/", label: "Carvings", seoLabel: "Order a carving" },
  { href: "/contact/", label: "Contact", seoLabel: "Free estimate" },
];

/** The site's main call to action: the on-site bid form, or the contact page when on-site work is off. */
export const mainAction = features.onSite
  ? { href: "/on-site/#bid", short: "Get a free bid", long: "Get a free on-site bid", start: "Start my free bid" }
  : { href: "/contact/", short: "Get a free estimate", long: "Get a free estimate", start: "Ask for an estimate" };

/** Social links that are filled in (empty ones are left off the site). */
export const socialLinks = [
  { label: "Facebook", footerLabel: "Facebook", href: site.facebookShare },
  { label: "YouTube", footerLabel: "YouTube", href: site.youtube },
  { label: "Etsy", footerLabel: "Etsy shop", href: site.etsy },
].filter((l) => l.href);

export const absoluteUrl = (path: string) => `${site.url}${path}`;
