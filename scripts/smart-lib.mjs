// The parts of the weekly helper that need no internet, so they can be tested (scripts/smart.test.mjs):
// turning daily visit counts into a report, writing the instructions for Claude, and checking what comes back.

const sum = (list) => list.reduce((a, b) => a + b, 0);
const total = (obj) => sum(Object.values(obj ?? {}).map(Number));

/** Adds up a run of days: views, visitors, views per page and arrivals per source. */
function addUp(days) {
  const pages = {};
  const from = {};
  for (const d of days) {
    for (const [p, n] of Object.entries(d.views ?? {})) pages[p] = (pages[p] ?? 0) + Number(n);
    for (const [s, n] of Object.entries(d.from ?? {})) from[s] = (from[s] ?? 0) + Number(n);
  }
  return { views: total(pages), visitors: sum(days.map((d) => Number(d.visitors) || 0)), pages, from };
}
const top = (obj, n) => Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([name, count]) => ({ name, count }));

/**
 * The weekly report, made only from the counted numbers (Claude never writes a number in it).
 * `days` is oldest first and ends yesterday. The last 7 days are "this week", the 7 before are "last week".
 */
export function makeReport(days) {
  const now = addUp(days.slice(-7));
  const before = addUp(days.slice(-14, -7));
  const counted = days.filter((d) => total(d.views) > 0).length;
  return {
    from: days.at(-7)?.day ?? days[0]?.day ?? "",
    to: days.at(-1)?.day ?? "",
    daysCounted: Math.min(7, days.slice(-7).filter((d) => total(d.views) > 0).length),
    views: now.views,
    visitors: now.visitors,
    viewsBefore: before.views,
    visitorsBefore: before.visitors,
    hasBefore: before.views > 0,
    topPages: top(now.pages, 6),
    sources: top(now.from, 6),
    monthViews: addUp(days).views,
    daysWithVisits: counted,
  };
}

/** The shape Claude must answer in. */
export const draftSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "tip", "facebook", "article", "listings"],
  properties: {
    summary: { type: "string", description: "One or two plain sentences on how the week went, using only the numbers given." },
    tip: { type: "string", description: "One clear thing the owner can do this week to get found more." },
    facebook: { type: "string", description: "A Facebook Page post, ready to copy." },
    article: {
      type: "object",
      additionalProperties: false,
      required: ["title", "description", "body", "carvings"],
      properties: {
        title: { type: "string" },
        description: { type: "string", description: "One sentence for search results, 150 characters at most." },
        body: { type: "string", description: 'Plain text. A blank line between paragraphs. A line starting with "## " is a heading.' },
        carvings: { type: "array", items: { type: "string" }, description: "Slugs of 1 to 3 carvings the article is about." },
      },
    },
    listings: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["slug", "blurb"], properties: { slug: { type: "string" }, blurb: { type: "string" } } },
    },
  },
};

const priceLine = (d) =>
  d.sizes?.length ? d.sizes.map((s) => `${s.name} ${s.h} ft $${s.price}`).join(", ") : `$${d.perFoot} per foot, ${d.min} to ${d.max} ft (from $${d.perFoot * d.min})`;

export const systemPrompt = `You are the weekly website helper for a one-person chainsaw carving business. Once a week you draft a few things for the owner (named under BUSINESS below). The owner reads every word on their phone and nothing is published until they approve it, so write what they would be glad to put their name on.

The one rule that matters most: say only what the FACTS and the PRICE LIST below say. The owner's customers will hold them to every word. Do not invent or guess anything about the business: no customers, reviews, stories, awards, history, numbers, tools, kinds of wood, delivery times, opening hours, street addresses, distances or drive times. If a detail is not written below, leave it out. Every price or size you mention must match the price list exactly.

Voice: the owner's own, first person ("I carve...", "my shop"). Plain, friendly, short sentences, the way a craftsman talks to a neighbor. No hype words (stunning, unique, perfect, elevate, masterpiece), no exclamation marks in a row, no hashtags, no emoji in the article, and no long dashes.

What to write:

1. article: one article for the website's blog, 350 to 550 words, written to help people nearby find the business when they search. Pick ONE angle that a real buyer would search for, tied to one place from LOCAL PLACES or to one carving, for example how to get a carved bear if you live in that town, what size to choose for a porch, or how pickup and shipping work. Name the place naturally in the title and a few times in the text; do not stuff it. Use 2 to 4 "## " headings. Say how to order and how pickup works using the facts. End with one plain sentence telling the reader what to do next. Do not repeat a title or angle from PAST ARTICLES. In "carvings" list the slugs of the 1 to 3 carvings it is about.

2. facebook: a post for the business's Facebook Page, 2 to 4 short sentences about one carving or the article's topic, ending with one full link to the matching page on the website. Add ?utm_source=facebook&utm_medium=social&utm_campaign=weekly to that link. One emoji at most.

3. summary: one or two sentences on how the week went, using only numbers from THIS WEEK'S VISITS. If there were no visits counted yet, say the counter has just started and numbers will show next week.

4. tip: one specific thing the owner can do this week to get found more, based on the visit numbers and on what worked before (WHAT HAPPENED WITH PAST DRAFTS). It must be something the owner can do on their own in a few minutes, such as posting a photo of the carving people looked at most. Not general advice.

5. listings: for each carving under NEW CARVINGS, a description of 2 to 4 sentences for its page (what it is, where it looks good, sizes and price from the list). If there are none, return an empty list.`;

/** The week's facts, as the message Claude reads. */
export function userPrompt({ facts, catalog, report, state, posts, today }) {
  const newOnes = catalog.designs.filter((d) => !(state.listed ?? []).includes(d.slug));
  const ship = `Carvings ${catalog.shipMaxFeet} ft or less ship anywhere in the lower 48 states: ${catalog.shipByHeight.map((t) => `up to ${t.upTo} ft $${t.price}`).join(", ")} per carving. Taller carvings are pickup only.`;
  const ready = `Each carving is ready in about ${Math.round(catalog.readyDays / 7)} weeks.`;
  const who = facts.owner || "the owner";
  const history = (state.history ?? []).slice(-8).map((h) => {
    const parts = [];
    if (h.article) parts.push(`article "${h.article.title}": ${who} ${h.article.result === "published" ? "published it" : h.article.result === "skipped" ? "skipped it" : "did not act on it"}`);
    if (h.facebook) parts.push(`Facebook post: ${h.facebook === "used" ? `${who} posted it` : h.facebook === "skipped" ? `${who} skipped it` : "no answer"}`);
    return `- week of ${h.week}: ${parts.join("; ") || "nothing recorded"}`;
  });
  return [
    `Today is ${today}.`,
    `BUSINESS: ${facts.business}, ${facts.town}. Owner: ${facts.owner}. Website: ${facts.website}`,
    `FACTS:\n${[...facts.facts, ship, ready].map((f) => `- ${f}`).join("\n")}`,
    `WEBSITE PAGES:\n${Object.entries(facts.pages).map(([k, v]) => `- ${k}: ${facts.website}${v}`).join("\n")}`,
    `PRICE LIST (slug | name | prices | page):\n${catalog.designs.map((d) => `- ${d.slug} | ${d.name} | ${priceLine(d)} | ${facts.website}/carvings/${d.slug}/\n  current description: ${d.blurb}`).join("\n")}`,
    `LOCAL PLACES (towns near the shop and the pickup spot; use the name only, never a distance): ${facts.localPlaces.join(", ")}`,
    `THIS WEEK'S VISITS (${report.from} to ${report.to}):\n${JSON.stringify(report, null, 1)}`,
    `PAST ARTICLES:\n${posts.length ? posts.map((p) => `- ${p.date}: ${p.title}`).join("\n") : "- none yet"}`,
    `WHAT HAPPENED WITH PAST DRAFTS:\n${history.length ? history.join("\n") : "- this is the first week"}`,
    `NEW CARVINGS (write a listing for each):\n${newOnes.length ? newOnes.map((d) => `- ${d.slug} | ${d.name} | ${priceLine(d)}`).join("\n") : "- none"}`,
  ].join("\n\n");
}

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

/**
 * Checks Claude's draft before it is sent to the owner. Returns a list of problems (empty when it is fine).
 * Prices are the part most worth checking by machine: every "$123" in the text must be a price that can be
 * worked out from the price list, the shipping prices or the facts.
 */
export function checkDraft(draft, { catalog, facts, posts }) {
  const problems = [];
  const slugs = new Set(catalog.designs.map((d) => d.slug));
  const a = draft?.article;
  if (!a || typeof a.title !== "string" || typeof a.body !== "string") return ["The draft has no article."];
  if (a.title.length < 10 || a.title.length > 90) problems.push(`Article title is ${a.title.length} characters (10 to 90 allowed).`);
  if (words(a.body) < 250 || words(a.body) > 800) problems.push(`Article is ${words(a.body)} words (250 to 800 allowed).`);
  if (posts.some((p) => p.title.trim().toLowerCase() === a.title.trim().toLowerCase())) problems.push("Article title repeats an earlier article.");
  for (const s of a.carvings ?? []) if (!slugs.has(s)) problems.push(`Article names a carving that is not on the list: ${s}`);
  if (typeof draft.facebook !== "string" || draft.facebook.length < 40 || draft.facebook.length > 1200) problems.push("Facebook post is missing or the wrong length.");
  else if (!draft.facebook.includes(facts.website)) problems.push("Facebook post has no link to the website.");
  if (typeof draft.tip !== "string" || draft.tip.length < 20) problems.push("The tip is missing.");
  for (const l of draft.listings ?? []) if (!slugs.has(l.slug)) problems.push(`Listing for a carving that is not on the list: ${l.slug}`);

  const allowed = allowedPrices(catalog);
  for (const m of facts.facts.join(" ").matchAll(/\$(\d[\d,]*)/g)) allowed.add(Number(m[1].replace(/,/g, "")));
  const text = [a.title, a.description, a.body, draft.facebook, draft.tip, draft.summary, ...(draft.listings ?? []).map((l) => l.blurb)].join("\n");
  const wrong = [...new Set([...text.matchAll(/\$\s?(\d[\d,]*(?:\.\d+)?)/g)].map((m) => Number(m[1].replace(/,/g, ""))))].filter((n) => !allowed.has(n));
  if (wrong.length) problems.push(`Prices that are not on the price list: ${wrong.map((n) => `$${n}`).join(", ")}`);
  if (/[—–]/.test(text)) problems.push("The text uses long dashes.");
  return problems;
}

/** Every dollar amount a buyer can really be quoted: each size of each carving, per-foot prices, extras and shipping. */
export function allowedPrices(catalog) {
  const out = new Set();
  for (const d of catalog.designs) {
    if (d.sizes?.length) for (const s of d.sizes) out.add(s.price);
    else {
      out.add(d.perFoot);
      for (let h = d.min; h <= d.max + 1e-9; h += 0.5) out.add(d.perFoot * h);
    }
    if (d.setOff) out.add(d.setOff);
  }
  for (const t of catalog.shipByHeight ?? []) out.add(t.price);
  for (const k of ["customWords", "colored", "eagleWhite"]) {
    const v = catalog[k];
    if (typeof v === "number") out.add(v);
    else if (v && typeof v === "object") for (const n of Object.values(v)) if (typeof n === "number") out.add(n);
  }
  return out;
}
