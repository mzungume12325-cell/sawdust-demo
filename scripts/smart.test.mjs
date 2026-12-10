// Safety tests for the weekly helper: the report must add up, and a draft with a wrong price, an unknown carving
// or a repeated title must never reach the owner. The draft checks use made-up test data in scripts/fixtures/
// (smart-catalog.json, smart-facts.json, smart-draft.json) so they pass for any carver; the last two tests run on
// the site's own price list and facts.
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { allowedPrices, checkDraft, draftSchema, makeReport, systemPrompt, userPrompt } from "./smart-lib.mjs";

const read = (rel) => JSON.parse(fs.readFileSync(new URL(rel, import.meta.url), "utf8"));
const catalog = read("./fixtures/smart-catalog.json");
const facts = read("./fixtures/smart-facts.json");
const good = () => read("./fixtures/smart-draft.json");
const ctx = { catalog, facts, posts: [] };

const day = (n, views = {}, from = {}, visitors = 0) => ({ day: `2026-12-${String(n).padStart(2, "0")}`, views, from, visitors });

test("report adds up this week and last week separately", () => {
  const days = [
    ...Array.from({ length: 7 }, (_, i) => day(i + 1, { "/": 2 }, { google: 1 }, 2)),
    ...Array.from({ length: 7 }, (_, i) => day(i + 8, { "/": 3, "/carvings/owl/": 1 }, { google: 2, facebook: 1 }, 3)),
  ];
  const r = makeReport(days);
  assert.equal(r.views, 28);
  assert.equal(r.visitors, 21);
  assert.equal(r.viewsBefore, 14);
  assert.equal(r.from, "2026-12-08");
  assert.equal(r.to, "2026-12-14");
  assert.deepEqual(r.topPages[0], { name: "/", count: 21 });
  assert.deepEqual(r.sources, [{ name: "google", count: 14 }, { name: "facebook", count: 7 }]);
});

test("report copes with no visits at all and with empty lists from the server", () => {
  const r = makeReport(Array.from({ length: 28 }, (_, i) => ({ day: `d${i}`, views: [], from: [], visitors: 0 })));
  assert.equal(r.views, 0);
  assert.equal(r.hasBefore, false);
  assert.deepEqual(r.topPages, []);
});

test("the sample draft passes", () => {
  assert.deepEqual(checkDraft(good(), ctx), []);
});

test("a price that is not on the price list stops the draft", () => {
  const d = good();
  d.facebook = d.facebook.replace("$90", "$85");
  assert.match(checkDraft(d, ctx).join(" "), /\$85/);
});

test("every real price is allowed, and made-up ones are not", () => {
  const ok = allowedPrices(catalog);
  for (const n of [90, 185, 245, 45, 25, 35, 50, 20, 240, 80]) assert.ok(ok.has(n), `$${n} should be allowed`);
  for (const n of [85, 99, 1000]) assert.ok(!ok.has(n), `$${n} should not be allowed`);
});

test("unknown carvings, repeated titles, short articles and missing links stop the draft", () => {
  let d = good();
  d.article.carvings = ["dragon"];
  assert.match(checkDraft(d, ctx).join(" "), /dragon/);
  d = good();
  assert.match(checkDraft(d, { ...ctx, posts: [{ title: d.article.title.toUpperCase() }] }).join(" "), /repeats/);
  d = good();
  d.article.body = "Too short.";
  assert.match(checkDraft(d, ctx).join(" "), /words/);
  d = good();
  d.facebook = "Small highland cows are ready to order, come and see them at the shop this week.";
  assert.match(checkDraft(d, ctx).join(" "), /link/);
  d = good();
  d.listings = [{ slug: "unicorn", blurb: "A unicorn carved from one log." }];
  assert.match(checkDraft(d, ctx).join(" "), /unicorn/);
});

test("the instructions carry the price list, the facts and only the new carvings", () => {
  const state = { listed: catalog.designs.map((d) => d.slug).filter((s) => s !== "owl"), history: [{ week: "2026-12-01", article: { title: "Old one", result: "published" }, facebook: "used", listings: [] }] };
  const p = userPrompt({ facts, catalog, report: makeReport([day(1, { "/": 1 }, {}, 1)]), state, posts: [{ date: "2026-12-01", title: "Old one" }], today: "2026-12-08" });
  for (const d of catalog.designs) assert.ok(p.includes(d.slug));
  assert.ok(p.includes("the shop in Sampleton"));
  assert.ok(p.includes("Old one"));
  // Past drafts are told with the owner's name, and the instructions never assume the owner is a "he".
  assert.ok(p.includes(`${facts.owner} published it`) && p.includes(`${facts.owner} posted it`));
  assert.doesNotMatch(systemPrompt + p, /\b(he|his|him|himself)\b/i);
  const newPart = p.split("NEW CARVINGS")[1];
  assert.ok(newPart.includes("owl") && !newPart.includes("fox"));
  assert.ok(systemPrompt.includes("say only what the FACTS"));
  assert.equal(draftSchema.additionalProperties, false);
});

// ---------- The site's own price list and facts (whichever carver this is) ----------
const siteCatalog = read("../public/carvings.json");
const siteFacts = read("../content/smart-facts.json");

test("every price on the site's own price list is allowed in drafts", () => {
  const ok = allowedPrices(siteCatalog);
  for (const d of siteCatalog.designs) {
    if (d.sizes?.length) for (const s of d.sizes) assert.ok(ok.has(s.price), `${d.slug} ${s.name} $${s.price}`);
    else assert.ok(ok.has(d.perFoot) && ok.has(d.perFoot * d.min), `${d.slug} $${d.perFoot} per foot`);
  }
  for (const t of siteCatalog.shipByHeight ?? []) assert.ok(ok.has(t.price), `shipping $${t.price}`);
});

test("the instructions for this site carry its carvings and its facts", () => {
  const state = { listed: [], history: [] };
  const p = userPrompt({ facts: siteFacts, catalog: siteCatalog, report: makeReport([day(1)]), state, posts: [], today: "2026-12-08" });
  for (const d of siteCatalog.designs) assert.ok(p.includes(d.slug), d.slug);
  for (const f of siteFacts.facts) assert.ok(p.includes(f), f);
  assert.ok(p.includes(siteFacts.business) && p.includes(siteFacts.website));
});
