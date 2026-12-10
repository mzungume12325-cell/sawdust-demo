import test from "node:test";
import assert from "node:assert/strict";
import { parseAlbumHtml } from "./album-parse.mjs";

const entry = (id, w, h, taken, added) =>
  `["AF1QipX${id}",["https://lh3.googleusercontent.com/pw/${id}",${w},${h},null,null,null,null,null,[null,null,1],[2962222],2,[[1,1,null,1]]],${taken},"hash${id}",-18000000,${added},["AF1QipY"],[[2]]]`;

test("reads photos newest first and drops duplicates", () => {
  const html =
    "junk" +
    entry("old", 3000, 4000, 1700000000000, 1700000000001) +
    entry("new", 4032, 2268, 1787081544775, 1787087738155) +
    entry("mid", 1080, 2340, 1750000000000, 1790000000000) +
    entry("new", 4032, 2268, 1787081544775, 1787087738155);
  assert.deepEqual(parseAlbumHtml(html), [
    { id: "new", w: 4032, h: 2268, taken: 1787081544775 },
    { id: "mid", w: 1080, h: 2340, taken: 1750000000000 },
    { id: "old", w: 3000, h: 4000, taken: 1700000000000 },
  ]);
});

test("same taken date: most recently added first", () => {
  const html = entry("a", 1, 1, 1700000000000, 1700000000001) + entry("b", 1, 1, 1700000000000, 1700000000009);
  assert.deepEqual(parseAlbumHtml(html).map((e) => e.id), ["b", "a"]);
});

test("a page without photos gives an empty list", () => {
  assert.deepEqual(parseAlbumHtml("<html>sign in</html>"), []);
});
