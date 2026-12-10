// Carving order pricing for the browser. The prices live in public/carvings.json; public/carve-order.php
// reads the same file and does the same math, and the server's numbers are what Square bills.
// All money here is in cents so half feet ($67.50) and half deposits ($246.25) stay exact.
import catalog from "@/public/carvings.json";
import { copy, depositOf, depositWord, extras, pickupText, titleNames } from "./site";

export type SignChoice = "welcome" | "custom" | "none";
export type Size = { h: number; price: number; name: string };
/** "sizes": only those heights, at set prices (e.g. small, medium, large). "setOff": off once per group of "setSize" different sizes (default: all of them). */
export type Design = Omit<(typeof catalog.designs)[number], "sizes" | "setOff" | "setSize"> & { sizes?: Size[]; setOff?: number; setSize?: number };
export type CarvingItem = {
  design: string;
  height: number;
  sign: SignChoice;
  words: string;
  colored: boolean;
  white: boolean;
};

export const carvingCatalog = catalog;
export const designs = catalog.designs as Design[];
export const findDesign = (slug: string) => designs.find((d) => d.slug === slug);

/** The design name in title case for page titles and product feeds: "Bear with lantern" -> "Bear with Lantern".
 *  carver.config.json "titleNames" can give a design a different name there ("Owl, wings out" -> "Owl with wings out"). */
export function titleName(d: { name: string }): string {
  const name = titleNames[d.name] ?? d.name;
  const small = new Set(["a", "an", "and", "or", "of", "with", "the", "on", "in", "to"]);
  return name.split(" ").map((w, i) => (i > 0 && small.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1))).join(" ");
}

/** Each design has its own page (SEO + Google product listings). */
export const designPath = (slug: string) => `/carvings/${slug}/`;
/** Link that opens the order form with this design already picked. */
export const orderLink = (slug: string) => `/custom/?design=${slug}#order`;
/** "From" price = the smallest size, in whole dollars (what Google shows). */
export const fromPrice = (d: Design) => basePrice(d, d.min) / 100;

/** The carving's own price at this height, in cents (set price for sized designs, else per foot). */
export function basePrice(d: Design, h: number): number {
  const size = d.sizes?.find((s) => Math.abs(s.h - h) < 1e-9);
  return size ? size.price * 100 : Math.round(d.perFoot * h * 100);
}

/** "Small", "Medium"... for sized designs, else "". */
export const sizeName = (d: Design, h: number) => d.sizes?.find((s) => Math.abs(s.h - h) < 1e-9)?.name ?? "";

/** Short price line for cards: "$90 · $185 · $245" or "$70 per foot". */
export const priceShort = (d: Design) => (d.sizes ? d.sizes.map((s) => `$${s.price}`).join(" · ") : `$${d.perFoot} per foot`);

/** One line for descriptions and feeds. */
export function priceSentence(d: Design): string {
  if (d.sizes) {
    // Lowercase "Small" -> "small", but keep short codes like "XL".
    const list = d.sizes.map((s) => `${s.name === s.name.toUpperCase() ? s.name : s.name.toLowerCase()} (${feet(s.h)}) $${s.price}`).join(", ");
    return `${d.sizes.length} sizes: ${list}${d.setOff ? `; ${setOffText(d)}` : ""}.`;
  }
  return `$${d.perFoot} per foot, ${feet(d.min)} to ${feet(d.max)}.`;
}

/** 1, 1.5, 2, ... up to the design's max (or just its set sizes). */
export function heightsFor(d: Design): number[] {
  if (d.sizes) return d.sizes.map((s) => s.h);
  const out: number[] = [];
  for (let h = d.min; h <= d.max + 1e-9; h += 0.5) out.push(Math.round(h * 2) / 2);
  return out;
}

export function feet(h: number): string {
  const whole = Math.floor(h);
  return `${whole > 0 ? whole : ""}${h % 1 ? "½" : ""} ft`;
}

export function money(cents: number): string {
  const d = cents / 100;
  return Number.isInteger(d) ? `$${d}` : `$${d.toFixed(2)}`;
}

/** A fresh item for a design, starting at a middle height (the stepper moves it from there). */
export function newItem(d: Design): CarvingItem {
  const hs = heightsFor(d);
  const mid = hs[Math.min(hs.length - 1, Math.floor(hs.length / 2))];
  return { design: d.slug, height: mid, sign: d.sign ? "welcome" : "none", words: "", colored: false, white: false };
}

export function itemLines(item: CarvingItem): { label: string; cents: number }[] {
  const d = findDesign(item.design);
  if (!d) return [];
  const lines = [{ label: itemName(item), cents: basePrice(d, item.height) }];
  if (d.sign && item.sign === "custom") lines.push({ label: "Custom sign words", cents: catalog.customWords * 100 });
  // The paint extras (names in carver.config.json "extras") are offered on designs marked "eagle" only;
  // a "painted" design comes painted for free.
  if (canColor(d) && item.colored) lines.push({ label: extras.color.label, cents: catalog.colored * 100 });
  if (canAccent(d) && item.white) lines.push({ label: extras.accent.label, cents: catalog.eagleWhite * 100 });
  return lines;
}

/** The paid color extra (extras.color): designs marked "eagle" that don't already come painted. carve-order.php has the same rule. */
export const canColor = (d: Design) => !!d.eagle && !d.painted && !!extras.color.label;
/** The paid accent extra (extras.accent, priced "eagleWhite"): designs marked "eagle". Same rule in carve-order.php. */
export const canAccent = (d: Design) => !!d.eagle && !!extras.accent.label;

export const itemTotal = (item: CarvingItem) => itemLines(item).reduce((s, l) => s + l.cents, 0);

/** "Highland cow, Medium 2½ ft" / "Fox, 2 ft". carve-order.php builds the same label. */
export function itemName(item: CarvingItem): string {
  const d = findDesign(item.design);
  if (!d) return "";
  const size = sizeName(d, item.height);
  return `${d.name}, ${size ? `${size} ` : ""}${feet(item.height)}`;
}

/** How many different sizes make one discounted set (setSize, else all of them). */
export const setSizeOf = (d: Design) => (d.sizes ? Math.min(d.setSize ?? d.sizes.length, d.sizes.length) : 0);

/** "$45 off any 3 different sizes" / "$45 off all 3 sizes". */
export function setOffText(d: Design): string {
  const k = setSizeOf(d);
  return k < (d.sizes?.length ?? 0) ? `$${d.setOff} off any ${k} different sizes` : `$${d.setOff} off all ${k} sizes`;
}

/** Most groups of k different sizes that fit these per-size counts (largest t with sum(min(count, t)) >= k*t).
 *  carve-order.php uses the same rule. */
export function countSets(counts: number[], k: number): number {
  if (k <= 0 || counts.length < k) return 0;
  let t = 0;
  while (counts.reduce((s, c) => s + Math.min(c, t + 1), 0) >= k * (t + 1)) t++;
  return t;
}

/** Set discounts: for a design with setOff, once for every group of setSize different sizes in the order. */
export function setDiscounts(items: CarvingItem[]): { label: string; cents: number }[] {
  const out: { label: string; cents: number }[] = [];
  for (const d of designs) {
    if (!d.sizes || !d.setOff) continue;
    const k = setSizeOf(d);
    const counts = d.sizes.map((s) => items.filter((i) => i.design === d.slug && Math.abs(i.height - s.h) < 1e-9).length);
    const sets = countSets(counts, k);
    if (sets > 0) out.push({ label: `${k} different ${d.name.toLowerCase()} sizes${sets > 1 ? ` × ${sets}` : ""}`, cents: sets * d.setOff * 100 });
  }
  return out;
}

/** Short description of the choices, for the cart and emails. */
export function itemDetail(item: CarvingItem): string {
  const d = findDesign(item.design);
  if (!d) return "";
  const parts: string[] = [];
  if (d.sign === "always" || d.sign === "optional") {
    if (item.sign === "custom") parts.push(`Sign: “${item.words.trim()}”`);
    else if (item.sign === "welcome") parts.push("Sign: “Welcome”");
    else parts.push("No sign");
  }
  if (d.painted) parts.push("painted");
  else if (canColor(d) && item.colored) parts.push(extras.color.short);
  if (canAccent(d) && item.white) parts.push(extras.accent.short);
  return parts.join(" · ") || "As shown";
}

export function itemProblem(item: CarvingItem): string | null {
  const d = findDesign(item.design);
  if (!d) return "Pick a design.";
  if (d.sign && item.sign === "custom" && !item.words.trim()) return "Type what the sign should say, or pick Welcome.";
  return null;
}

export const canShip = (items: CarvingItem[]) => items.length > 0 && items.every((i) => i.height <= catalog.shipMaxFeet);

/** Shipping for one carving by its height (null = too tall to ship). */
export function shipFor(height: number): number | null {
  const tier = catalog.shipByHeight.find((t) => height <= t.upTo + 1e-9);
  return tier ? tier.price * 100 : null;
}

/** The heights of this design that can be shipped (2 ft or less), with the shipping price in cents. */
export function shippable(d: Design): { h: number; ship: number }[] {
  return heightsFor(d).flatMap((h) => {
    const ship = shipFor(h);
    return ship == null ? [] : [{ h, ship }];
  });
}

/** "1 ft $25, 1½ ft $35, 2 ft $50" for this design's shippable sizes, or "" when none ship. */
export const shipSentence = (d: Design) =>
  shippable(d)
    .map(({ h, ship }) => `${sizeName(d, h) ? `${sizeName(d, h).toLowerCase()} ` : ""}${feet(h)} ${money(ship)}`)
    .join(", ");

/** Return rule (carver.config.json copy.returnPolicy). Shown on /returns/ and in each carving's questions. */
export const returnPolicy = copy.returnPolicy;

/** "Half to order on a Square invoice that takes any card." */
export const payLine = (ships: boolean) =>
  `${depositWord} to order on a Square invoice that takes any card. The other ${depositWord === "Half" ? "half" : "part"} is due at pickup${ships ? ", or before it ships" : ""}.`;

/** Questions buyers ask, answered from the price list. Shown on each carving page and given to Google and AI assistants. */
export function designFaqs(d: Design): { q: string; a: string }[] {
  const ships = shippable(d);
  const name = d.name.toLowerCase();
  const pickup = `Pick up ${pickupText.onState}.`;
  return [
    {
      q: `Do you ship the ${name}?`,
      a: ships.length
        ? `Yes. Sizes of ${feet(catalog.shipMaxFeet)} or less ship anywhere in the lower 48 states. Shipping is ${shipSentence(d)}. Taller sizes are pickup only. ${pickup}`
        : `No. This one starts at ${feet(d.min)}, which is too big to ship. ${pickup}`,
    },
    { q: "What sizes and prices are there?", a: d.sizes ? priceSentence(d) : `${priceSentence(d)} Half feet are fine too. The height includes the base.` },
    { q: "How long does it take?", a: `Each carving is made to order and is ready in about ${Math.round(catalog.readyDays / 7)} weeks.` },
    { q: "Can it stay outside?", a: "Yes. It is carved from one log and sealed for outdoors." },
    { q: "Can I return it?", a: returnPolicy },
    {
      q: "How do I pay?",
      a: payLine(ships.length > 0),
    },
  ];
}

/** Each carving ships in its own box, priced by height. */
export function shippingCents(items: CarvingItem[]): number {
  return items.reduce((s, i) => s + (shipFor(i.height) ?? 0), 0);
}

/** Lower 48 states + DC (no Alaska, Hawaii or territories). */
export const shipStates = [
  "AL", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN",
  "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT",
  "VA", "WA", "WV", "WI", "WY",
];

/** Deposit is payments.depositPercent (half) of the full price (carvings - set discounts + shipping); a thank-you code or gift certificate comes off the deposit first. */
export function orderTotals(items: CarvingItem[], ship: boolean, codeCents: number) {
  const carvings = items.reduce((s, i) => s + itemTotal(i), 0);
  const sets = setDiscounts(items);
  const setOff = sets.reduce((s, l) => s + l.cents, 0);
  const shipping = ship ? shippingCents(items) : 0;
  const full = carvings - setOff + shipping;
  const used = Math.min(codeCents, full);
  const total = full - used;
  const deposit = Math.max(0, depositOf(full) - used);
  return { carvings, sets, setOff, shipping, full, deposit, discount: used, total, balance: total - deposit };
}
