// Safety net for the price list. The website editor commits public/carvings.json on its own, and the site is
// rebuilt and published automatically, so a broken list must fail here before it can reach customers.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const catalog = JSON.parse(fs.readFileSync(path.join(root, "public", "carvings.json"), "utf8"));
const half = (n) => typeof n === "number" && Math.abs(n * 2 - Math.round(n * 2)) < 1e-9;

test("price list has carvings and its shared prices", () => {
  assert.ok(Array.isArray(catalog.designs) && catalog.designs.length > 0);
  for (const key of ["customWords", "colored", "eagleWhite", "shipMaxFeet", "readyDays", "maxItems", "maxWords"]) {
    assert.equal(typeof catalog[key], "number", key);
  }
  assert.ok(Array.isArray(catalog.shipByHeight) && catalog.shipByHeight.length > 0);
});

test("every carving is complete and priced sensibly", () => {
  const seen = new Set();
  for (const d of catalog.designs) {
    assert.match(d.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/, `slug ${d.slug}`);
    assert.ok(!seen.has(d.slug), `${d.slug} appears twice`);
    seen.add(d.slug);
    assert.ok(typeof d.name === "string" && d.name.length >= 2, `${d.slug} name`);
    assert.ok(typeof d.blurb === "string" && d.blurb.length >= 10, `${d.slug} description`);
    assert.ok(typeof d.alt === "string" && d.alt.length > 0, `${d.slug} photo text`);
    assert.ok(Number.isInteger(d.perFoot) && d.perFoot >= 1 && d.perFoot <= 500, `${d.slug} price per foot`);
    assert.ok(half(d.min) && half(d.max) && d.min >= 0.5 && d.max <= 8 && d.min <= d.max, `${d.slug} heights`);
    assert.ok([null, "always", "optional"].includes(d.sign), `${d.slug} sign`);
    assert.equal(typeof d.eagle, "boolean", `${d.slug} eagle`);
    assert.equal(typeof d.painted, "boolean", `${d.slug} painted`);
    if (d.sizes !== undefined) {
      assert.ok(Array.isArray(d.sizes) && d.sizes.length >= 1 && d.sizes.length <= 6, `${d.slug} sizes`);
      for (const s of d.sizes) {
        assert.ok(half(s.h) && s.h >= 0.5 && s.h <= 8, `${d.slug} size height`);
        assert.ok(Number.isInteger(s.price) && s.price >= 10 && s.price <= 5000, `${d.slug} size price`);
        assert.ok(typeof s.name === "string" && s.name.length > 0, `${d.slug} size name`);
      }
    }
  }
});

test("every carving photo exists, or the editor photo it is made from does", () => {
  for (const d of catalog.designs) {
    for (const p of [d.photo, d.big]) {
      assert.ok(typeof p === "string" && p.startsWith("/photos/carvings/"), `${d.slug} photo path`);
      const made = p.match(/^\/photos\/carvings\/e\/(.+)-(480\.webp|1200\.jpg)$/);
      const file = made ? path.join(root, "photo-sources", "editor", `${made[1]}.jpg`) : path.join(root, "public", p);
      assert.ok(fs.existsSync(file), `${d.slug}: missing ${made ? "editor photo" : "photo"} ${p}`);
    }
  }
});
