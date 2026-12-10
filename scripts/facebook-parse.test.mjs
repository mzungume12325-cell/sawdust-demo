import test from "node:test";
import assert from "node:assert/strict";
import { extractPosts, toCards } from "./facebook-parse.mjs";

const img = (n) => `https://scontent-ord5-1.xx.fbcdn.net/v/t39/${n}.jpg?stp=x&oe=6B10A963`;
const page = (posts) =>
  `<script>{"props":{"pageName":"Sample","timelinePosts":${JSON.stringify(posts)},"other":[1,2]}}</script>`;

test("one card per picture, newest post first", () => {
  const html = page([
    { message: "Older\npost", createdTime: 100, attachmentType: "photo", photoURL: img("a"), photoWidth: 500, photoHeight: 889 },
    { message: "Newer with \"quotes\" ] and }", createdTime: 200, attachmentType: "album", photoURL: img("b1"), albumPhotoURLs: [img("b1"), img("b2")] },
  ]);
  const cards = toCards(extractPosts(html));
  assert.equal(cards.length, 3);
  assert.deepEqual(cards.map((c) => c.img), [img("b1"), img("b2"), img("a")]);
  assert.equal(cards[0].caption, 'Newer with "quotes" ] and }');
  assert.equal(cards[2].caption, "Older post");
  assert.equal(cards[2].w, 500);
  assert.equal(cards[0].w, 0);
  assert.equal(cards[0].time, 200000);
});

test("skips pictures that are not on Facebook's image server", () => {
  const cards = toCards([{ createdTime: 1, photoURL: "https://evil.example/x.jpg" }, { createdTime: 2, photoURL: "javascript:alert(1)" }]);
  assert.deepEqual(cards, []);
});

test("a page without posts gives nothing", () => {
  assert.deepEqual(extractPosts("<html>Log in to Facebook</html>"), []);
  assert.deepEqual(extractPosts('"timelinePosts":[{"broken"'), []);
});
