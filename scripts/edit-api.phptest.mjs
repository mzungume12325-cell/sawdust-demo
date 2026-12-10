// Tests for the phone editor's server side (public/edit-api.php), run in php-wasm: pull mode (saves go into the
// outbox; GitHub fetches them with action=outbox and confirms with action=ack) and push mode (saves are committed
// to GitHub at once). GitHub is never called: api.github.com goes through edit_github_http(), which the test
// replaces with a fake that writes down every call and answers like GitHub.
//
//   npm run test:php      (PHP_WASM_DIR: see setup-square.phptest.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);

function load() {
  for (const base of [null, process.env.PHP_WASM_DIR].filter((b) => b !== undefined)) {
    try {
      const from = base ? (m) => require(path.join(base, "@php-wasm", m, "index.cjs")) : (m) => require(`@php-wasm/${m}`);
      return { ...from("universal"), ...from("node") };
    } catch {
      // try the next place
    }
  }
  return null;
}
const wasm = load();
const skip = !wasm && "php-wasm not found (set PHP_WASM_DIR)";

const ABOVE = "/srv/site";
const PUB = `${ABOVE}/public_html`;
const GH_LOG = "/srv/gh-log.json";
const GH_CATALOG = "/srv/gh-carvings.json";
const KEY = "test-deploy-key-" + "9".repeat(40);
const PASSWORD = "correct horse battery";
const enc = (s) => new TextEncoder().encode(s);

// Loaded before edit-api.php, which then keeps this edit_github_http() instead of its own (curl to api.github.com).
const FAKES = String.raw`<?php
function edit_github_http(string $token, string $method, string $url, ?string $json) {
    $payload = $json === null ? null : json_decode($json, true);
    if (is_array($payload) && isset($payload['content']) && strlen((string)$payload['content']) > 300) $payload['content'] = 'bytes:' . strlen((string)$payload['content']);
    if (is_array($payload) && is_array($payload['tree'] ?? null)) foreach ($payload['tree'] as &$t) if (isset($t['content'])) $t['content'] = 'bytes:' . strlen($t['content']);
    unset($t);
    $log = is_file('${GH_LOG}') ? json_decode(file_get_contents('${GH_LOG}'), true) : [];
    $log[] = [$method, $url, $payload, $token];
    file_put_contents('${GH_LOG}', json_encode($log));
    $repo = '/repos/' . CARVER['editor']['githubRepo'];
    $p = substr($url, strlen('https://api.github.com'));
    $starts = fn(string $s) => strncmp($p, $s, strlen($s)) === 0;
    if ($method === 'GET' && $p === $repo) return [200, json_encode(['permissions' => ['push' => true]])];
    if ($method === 'GET' && $starts("$repo/git/ref/heads/")) return [200, json_encode(['object' => ['sha' => str_repeat('a', 40)]])];
    if ($method === 'GET' && $starts("$repo/git/commits/")) return [200, json_encode(['tree' => ['sha' => str_repeat('b', 40)]])];
    if ($method === 'GET' && $starts("$repo/contents/public/carvings.json")) return [200, json_encode(['content' => base64_encode(file_get_contents('${GH_CATALOG}'))])];
    if ($method === 'GET' && $starts("$repo/contents/content/blog/")) return [404, '{"message":"Not Found"}'];
    if ($method === 'POST' && $p === "$repo/git/blobs") return [201, json_encode(['sha' => str_repeat('c', 40)])];
    if ($method === 'POST' && $p === "$repo/git/trees") return [201, json_encode(['sha' => str_repeat('d', 40)])];
    if ($method === 'POST' && $p === "$repo/git/commits") return [201, json_encode(['sha' => str_repeat('e', 40)])];
    if ($method === 'PATCH' && $starts("$repo/git/refs/heads/")) return [200, json_encode(['object' => ['sha' => str_repeat('e', 40)]])];
    return [500, '{"message":"the fake GitHub did not expect this"}'];
}
`;

const photo = (w = 1200, h = 1500) => sharp({ create: { width: w, height: h, channels: 3, background: "#8a6a4a" } }).jpeg({ quality: 80 }).toBuffer();
const dataUrl = (buf) => "data:image/jpeg;base64," + buf.toString("base64");

/** A php-wasm site with the editor on, in the given mode, and an owner who is signed in. */
async function setup(ctx, { mode = "pull", keyHash = crypto.createHash("sha256").update(KEY).digest("hex") } = {}) {
  const { PHP, loadNodeRuntime } = wasm;
  const php = new PHP(await loadNodeRuntime("8.3", { emscriptenOptions: { processId: 1 } }));
  ctx.after(() => php.exit());
  php.mkdir(PUB);
  for (const f of ["edit-api.php", "site-common.php", "carvings.json"]) php.writeFile(`${PUB}/${f}`, fs.readFileSync(path.join(root, "public", f)));
  const cfg = fs.readFileSync(path.join(root, "public", "carver-config.php"), "utf8");
  assert.match(cfg, /'mode' => 'pull'/, "the template's default mode is pull");
  php.writeFile(
    `${PUB}/carver-config.php`,
    cfg
      .replace(/'mode' => '[a-z]+'/, `'mode' => '${mode}'`)
      .replace(/'deployKeySha256' => '[^']*'/, `'deployKeySha256' => '${keyHash}'`)
      .replace(/'editor' => (true|false)/, "'editor' => true"),
  );
  php.writeFile("/srv/fakes.php", FAKES);
  php.writeFile(`${PUB}/t.php`, "<?php require '/srv/fakes.php'; require __DIR__ . '/edit-api.php';");
  php.writeFile(GH_CATALOG, fs.readFileSync(path.join(root, "public", "carvings.json")));
  const edir = `${ABOVE}/${cfg.match(/'editorDir' => '([^']+)'/)[1]}`;

  let sid = "";
  const call = async (action, { method = "GET", json, form, key, ip = "203.0.113.5", query = "", signedIn = true } = {}) => {
    const headers = {};
    if (key !== undefined) headers["x-deploy-key"] = key;
    if (signedIn && sid) headers.cookie = `lcc_edit=${sid}`;
    let body;
    if (json !== undefined) {
      method = "POST";
      headers["content-type"] = "application/json";
      headers["x-lcc-edit"] = "1";
      body = enc(JSON.stringify(json));
    }
    if (form !== undefined) {
      method = "POST";
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = enc(new URLSearchParams(form).toString());
    }
    const r = await php.run({ scriptPath: `${PUB}/t.php`, relativeUri: `/edit-api.php?action=${action}${query}`, method, headers, body, $_SERVER: { REMOTE_ADDR: ip } });
    if (r.errors) assert.fail(r.errors);
    let data = null;
    try { data = JSON.parse(r.text); } catch { /* not JSON */ }
    return { status: r.httpStatusCode, json: data, text: r.text, headers: r.headers };
  };

  // The owner's password is set; sign in like the /edit/ page does.
  const hash = (await php.run({ code: `<?php echo password_hash('${PASSWORD}', PASSWORD_DEFAULT);` })).text;
  php.mkdir(edir);
  php.writeFile(`${edir}/auth.json`, JSON.stringify({ hash, v: "v1", at: 1 }));
  const login = await call("login", { json: { password: PASSWORD }, signedIn: false });
  assert.equal(login.status, 200, login.text);
  sid = String(login.headers["set-cookie"]).match(/lcc_edit=([^;]+)/)[1];

  const ghLog = () => (php.fileExists(GH_LOG) ? JSON.parse(php.readFileAsText(GH_LOG)) : []);
  const ls = (dir) => (php.fileExists(dir) ? php.listFiles(dir) : []);
  return { php, call, edir, ghLog, ls };
}

const bear = (patch = {}) => ({ slug: "sample-bear", name: "Sample bear", blurb: "A friendly bear carved from white pine, about as tall as you like.", perFoot: 60, min: 1, max: 5, sizes: [], sign: "optional", eagle: false, painted: false, ...patch });

test("pull mode: a save goes into the outbox, never to GitHub", { skip }, async (ctx) => {
  const t = await setup(ctx);
  const st = await t.call("state");
  assert.equal(st.json.mode, "pull");
  assert.equal(st.json.hasKey, true, "no GitHub key is needed");
  const key = await t.call("key", { json: { key: "github_pat_" + "x".repeat(40) } });
  assert.equal(key.status, 404, "the GitHub key screen is not used");

  const pic = await photo();
  const r = await t.call("save", { json: { designs: [bear({ perFoot: 75 })], photos: { "sample-bear": dataUrl(pic) } } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.changed, true);
  assert.deepEqual(r.json.summary, ["Changed Sample bear"]);
  assert.equal(r.json.status.state, "publishing");
  assert.equal(r.json.status.waiting, 1);
  assert.deepEqual(r.json.status.summary, ["Changed Sample bear"]);
  assert.deepEqual(t.ghLog(), [], "no call to GitHub");
  assert.ok(!t.php.fileExists(`${t.edir}/github-token`));
  assert.ok(!t.php.fileExists(`${t.edir}/pending.json`), "push mode's pending file is not used");

  // The outbox holds change 1 with the whole price list and the photo; the live price list is untouched.
  assert.deepEqual(t.ls(`${t.edir}/outbox`).filter((f) => /^c\d+$/.test(f)), ["c0000000001"]);
  const change = JSON.parse(t.php.readFileAsText(`${t.edir}/outbox/c0000000001/change.json`));
  assert.equal(change.id, 1);
  assert.deepEqual(change.summary, ["Changed Sample bear"]);
  assert.equal(change.files[0].path, "public/carvings.json");
  assert.match(change.files[1].path, /^photo-sources\/editor\/sample-bear-[a-z0-9]+\.jpg$/);
  assert.equal(JSON.parse(t.php.readFileAsText(`${PUB}/carvings.json`)).designs[0].perFoot, 60, "the site is not changed directly");

  // The editor shows the saved list and the waiting photo.
  const got = await t.call("get");
  assert.equal(got.json.designs.find((d) => d.slug === "sample-bear").perFoot, 75);
  assert.match(got.json.designs.find((d) => d.slug === "sample-bear").photo, /^\/photos\/carvings\/e\/sample-bear-[a-z0-9]+-480\.webp$/);
  assert.deepEqual(got.json.pendingPhotos, ["sample-bear"]);
  assert.equal(got.json.status.state, "publishing");
  const shown = await t.call("photo", { query: "&slug=sample-bear" });
  assert.equal(shown.status, 200);
  assert.equal(shown.headers["content-type"][0], "image/jpeg");

  // Saving the same thing again changes nothing and adds nothing.
  const same = await t.call("save", { json: { designs: [bear({ perFoot: 75 })], photos: {} } });
  assert.equal(same.json.changed, false);
  assert.equal(t.ls(`${t.edir}/outbox`).filter((f) => /^c\d+$/.test(f)).length, 1);

  // Validation still applies.
  const bad = await t.call("save", { json: { designs: [bear({ perFoot: 5 })] } });
  assert.equal(bad.status, 422);
  assert.match(bad.json.error, /price per foot/);
  const noPhoto = await t.call("save", { json: { designs: [bear({ slug: "", name: "Big moose" })] } });
  assert.equal(noPhoto.status, 422);
  assert.match(noPhoto.json.error, /add a photo/);
  const notJpeg = await t.call("save", { json: { designs: [bear({ slug: "", name: "Big moose", photoKey: "new" })], photos: { new: "data:image/jpeg;base64," + Buffer.from("not a photo").toString("base64") } } });
  assert.equal(notJpeg.status, 422);
  const tiny = await t.call("save", { json: { designs: [bear({ slug: "", name: "Big moose", photoKey: "new" })], photos: { new: dataUrl(await photo(300, 300)) } } });
  assert.match(tiny.json.error, /too small/);
  assert.equal(t.ls(`${t.edir}/outbox`).filter((f) => /^c\d+$/.test(f)).length, 1, "refused saves add nothing");
  assert.equal((await t.call("save", { json: { designs: [bear()] }, signedIn: false })).status, 401, "signed out: refused");
  assert.deepEqual(t.ghLog(), [], "still no call to GitHub");
});

test("pull mode: outbox needs the deploy key, returns the files, ack clears them", { skip }, async (ctx) => {
  const t = await setup(ctx);
  const pic = await photo();
  await t.call("save", { json: { designs: [bear({ perFoot: 70 })], photos: { "sample-bear": dataUrl(pic) } } });
  await t.call("save", { json: { designs: [{ ...bear({ slug: "", name: "Big Moose", photoKey: "new" }) }], photos: { new: dataUrl(pic) } } });

  // No key, a wrong key, or no key hash in the config: refused.
  assert.equal((await t.call("outbox")).status, 403);
  assert.equal((await t.call("outbox", { key: "wrong" })).status, 403);
  assert.equal((await t.call("ack", { form: { id: "2" }, key: "wrong" })).status, 403);
  assert.equal((await t.call("outbox", { key: KEY, method: "POST" })).status, 405);

  const peek = await t.call("outbox", { key: KEY, query: "&peek=1" });
  assert.deepEqual(peek.json, { ok: true, id: 2, pending: 2 });

  const box = await t.call("outbox", { key: KEY });
  assert.equal(box.status, 200, box.text);
  assert.equal(box.json.id, 2);
  assert.equal(box.json.more, false);
  assert.deepEqual(box.json.summary, ["Changed Sample bear", "Added Big Moose"]);
  const paths = box.json.files.map((f) => f.path);
  assert.equal(paths.filter((p) => p === "public/carvings.json").length, 1, "the newest price list only");
  assert.equal(paths.filter((p) => p.startsWith("photo-sources/editor/")).length, 2);
  const catalog = JSON.parse(Buffer.from(box.json.files.find((f) => f.path === "public/carvings.json").base64, "base64").toString());
  assert.equal(catalog.designs.find((d) => d.slug === "sample-bear").perFoot, 70, "change 2 started from change 1");
  assert.equal(catalog.designs.at(-1).slug, "big-moose");
  const sent = Buffer.from(box.json.files.find((f) => f.path.includes("big-moose")).base64, "base64");
  assert.ok(sent.equals(pic), "the photo arrives byte for byte");

  // ?after= skips what the workflow already has; nothing is removed by reading.
  assert.equal((await t.call("outbox", { key: KEY, query: "&after=1" })).json.files.filter((f) => f.path.startsWith("photo")).length, 1);
  assert.equal((await t.call("outbox", { key: KEY, query: "&after=2" })).json.id, null);
  assert.equal((await t.call("outbox", { key: KEY, query: "&after=x" })).status, 422);

  // Ack 1: change 2 still waits.
  const ack1 = await t.call("ack", { form: { id: "1" }, key: KEY });
  assert.deepEqual(ack1.json, { ok: true, acked: 1, pending: 1 });
  const left = await t.call("outbox", { key: KEY });
  assert.equal(left.json.id, 2);
  assert.deepEqual(left.json.summary, ["Added Big Moose"]);
  // An unknown number or a missing one is refused.
  assert.equal((await t.call("ack", { form: { id: "9" }, key: KEY })).status, 422);
  assert.equal((await t.call("ack", { form: {}, key: KEY })).status, 422);
  assert.equal((await t.call("ack", { key: KEY })).status, 405, "ack is POST only");
  assert.equal((await t.call("ack", { form: { id: "2" }, key: KEY })).status, 200);

  // Everything live: outbox empty, status live, waiting photos gone. The site's own list is what the deploy put there.
  assert.deepEqual((await t.call("outbox", { key: KEY })).json, { ok: true, id: null, pending: 0, files: [], summary: [], more: false });
  assert.deepEqual(t.ls(`${t.edir}/outbox`).filter((f) => /^c\d+$/.test(f)), []);
  assert.deepEqual(t.ls(t.edir).filter((f) => f.startsWith("photo-")), []);
  assert.equal((await t.call("get")).json.status.state, "live");
  // Acking again is harmless; the next save gets number 3 (numbers never go back).
  assert.equal((await t.call("ack", { json: { id: 2 }, key: KEY })).json.acked, 2);
  await t.call("save", { json: { designs: [bear({ perFoot: 90 })] } });
  assert.equal((await t.call("outbox", { key: KEY, query: "&peek=1" })).json.id, 3);
  // Change 3 starts from the site's own list (no deploy ran in this test).
  const c3 = JSON.parse(t.php.readFileAsText(`${t.edir}/outbox/c0000000003/change.json`));
  assert.deepEqual(c3.summary, ["Changed Sample bear"]);

  // A file that is not on the list (e.g. planted in the folder) is never handed out.
  t.php.mkdir(`${t.edir}/outbox/c0000000004`);
  t.php.writeFile(`${t.edir}/outbox/c0000000004/f0`, "<?php evil();");
  t.php.writeFile(`${t.edir}/outbox/c0000000004/change.json`, JSON.stringify({ id: 4, at: 1, summary: ["x"], files: [{ path: "public/edit-api.php", file: "f0", bytes: 13 }] }));
  const planted = await t.call("outbox", { key: KEY });
  assert.ok(!planted.json.files.some((f) => f.path === "public/edit-api.php"), "planted file not handed out");
});

test("pull mode: wrong deploy keys are rate limited per address", { skip }, async (ctx) => {
  const t = await setup(ctx);
  for (let i = 0; i < 11; i++) assert.equal((await t.call("outbox", { key: `guess-${i}`, ip: "198.51.100.9" })).status, 403);
  assert.equal((await t.call("outbox", { key: KEY, ip: "198.51.100.9" })).status, 429, "blocked, even with the right key");
  assert.equal((await t.call("deploy", { form: { sha: "a".repeat(40) }, key: KEY, ip: "198.51.100.9" })).status, 429);
  assert.equal((await t.call("outbox", { key: KEY, ip: "203.0.113.77" })).status, 200, "another address still works");
  // A site without a key hash refuses every key.
  const t2 = await setup(ctx, { keyHash: "" });
  assert.equal((await t2.call("outbox", { key: KEY })).status, 403);
});

test("pull mode: saves at the same moment keep their order and lose nothing", { skip }, async (ctx) => {
  const t = await setup(ctx);
  const blurbs = Array.from({ length: 6 }, (_, i) => `Bear description number ${i + 1}, carved in white pine.`);
  // Six saves fired together, alternating between the two carvings, each changing one thing.
  const owl = (n) => ({ slug: "sample-owl", name: "Sample owl", blurb: `Owl description number ${n}, carved in cedar.`, perFoot: 40 + n, min: 1, max: 3, sizes: [], sign: null, eagle: false, painted: false });
  const results = await Promise.all(blurbs.map((b, i) => t.call("save", { json: { designs: [i % 2 ? owl(i) : bear({ blurb: b, perFoot: 60 + i })] } })));
  for (const r of results) assert.equal(r.status, 200, r.text);
  const ids = t.ls(`${t.edir}/outbox`).filter((f) => /^c\d+$/.test(f)).sort();
  assert.deepEqual(ids, ["c0000000001", "c0000000002", "c0000000003", "c0000000004", "c0000000005", "c0000000006"]);
  // Each change's price list has every change before it.
  let prevAt = 0;
  for (let i = 1; i <= 6; i++) {
    const c = JSON.parse(t.php.readFileAsText(`${t.edir}/outbox/${ids[i - 1]}/change.json`));
    assert.equal(c.id, i);
    assert.ok(c.at >= prevAt);
    prevAt = c.at;
  }
  const box = await t.call("outbox", { key: KEY });
  const cat = JSON.parse(Buffer.from(box.json.files.find((f) => f.path === "public/carvings.json").base64, "base64").toString());
  assert.equal(cat.designs.find((d) => d.slug === "sample-bear").perFoot, 64, "the last bear save");
  assert.equal(cat.designs.find((d) => d.slug === "sample-owl").perFoot, 45, "the last owl save");
  assert.equal(box.json.summary.length, 6);
  assert.deepEqual(t.ls(`${t.edir}/outbox`).filter((f) => f.startsWith("tmp-")), [], "no half-written changes left");
});

test("pull mode: an approved article and a new description go into the outbox", { skip }, async (ctx) => {
  const t = await setup(ctx);
  const sdir = `${t.edir}/smart`;
  t.php.mkdir(sdir);
  const body = "Chainsaw carving is slow work done fast. ".repeat(12);
  const draft = {
    id: "abc123", week: "2026-12-07", at: 1, report: {}, summary: "", tip: "", facebook: null,
    article: { title: "How a bear comes out of a log", description: "From log to bear.", body, carvings: ["sample-bear"], status: "new" },
    listings: [{ slug: "sample-owl", name: "Sample owl", blurb: "An owl that watches over your porch.", status: "new" }],
  };
  t.php.writeFile(`${sdir}/draft.json`, JSON.stringify(draft));
  // The site already has an article with that name: the new one gets "-2".
  t.php.mkdir(`${PUB}/blog/how-a-bear-comes-out-of-a-log`);

  const a = await t.call("smart-approve", { json: { id: "abc123", what: "article", article: { title: "How a bear comes out of a log", description: "From log to bear.", body } } });
  assert.equal(a.status, 200, a.text);
  assert.equal(a.json.draft.article.status, "published");
  assert.equal(a.json.draft.article.slug, "how-a-bear-comes-out-of-a-log-2");
  assert.equal(a.json.status.state, "publishing");
  const l = await t.call("smart-approve", { json: { id: "abc123", what: "listing", slug: "sample-owl", blurb: "An owl that watches over your porch, carved in cedar." } });
  assert.equal(l.status, 200, l.text);
  assert.equal((await t.call("smart-approve", { json: { id: "old", what: "article" } })).status, 409, "an old draft is refused");
  assert.equal((await t.call("smart-approve", { json: { id: "abc123", what: "article", article: { title: "Another title here", body } } })).status, 422, "only one article per draft");
  assert.deepEqual(t.ghLog(), [], "no call to GitHub");

  const box = await t.call("outbox", { key: KEY });
  assert.deepEqual(box.json.summary, ['Published the article "How a bear comes out of a log"', "New description for Sample owl"]);
  const post = JSON.parse(Buffer.from(box.json.files.find((f) => f.path === "content/blog/how-a-bear-comes-out-of-a-log-2.json").base64, "base64").toString());
  assert.equal(post.title, "How a bear comes out of a log");
  assert.deepEqual(post.carvings, ["sample-bear"]);
  const cat = JSON.parse(Buffer.from(box.json.files.find((f) => f.path === "public/carvings.json").base64, "base64").toString());
  assert.equal(cat.designs.find((d) => d.slug === "sample-owl").blurb, "An owl that watches over your porch, carved in cedar.");
});

test("push mode: still commits to GitHub at once (stubbed), no outbox", { skip }, async (ctx) => {
  const t = await setup(ctx, { mode: "push" });
  const st = await t.call("state");
  assert.equal(st.json.mode, "push");
  assert.equal(st.json.hasKey, false);
  assert.match((await t.call("save", { json: { designs: [bear({ perFoot: 75 })] } })).json.error, /Connect the website key first/);

  const token = "github_pat_" + "A".repeat(40);
  const k = await t.call("key", { json: { key: token } });
  assert.equal(k.status, 200, k.text);
  assert.equal(t.php.readFileAsText(`${t.edir}/github-token`), token);
  assert.equal((await t.call("state")).json.hasKey, true);

  const pic = await photo();
  const r = await t.call("save", { json: { designs: [bear({ perFoot: 75 })], photos: { "sample-bear": dataUrl(pic) } } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.changed, true);
  assert.equal(r.json.status.state, "publishing");
  const repo = "/repos/your-github-name/your-site-repo";
  const calls = t.ghLog().map(([m, u]) => `${m} ${u.replace("https://api.github.com", "")}`);
  assert.deepEqual(calls, [
    `GET ${repo}`,
    `GET ${repo}/git/ref/heads/main`,
    `GET ${repo}/git/commits/${"a".repeat(40)}`,
    `GET ${repo}/contents/public/carvings.json?ref=${"a".repeat(40)}`,
    `POST ${repo}/git/blobs`,
    `POST ${repo}/git/trees`,
    `POST ${repo}/git/commits`,
    `PATCH ${repo}/git/refs/heads/main`,
  ]);
  const log = t.ghLog();
  assert.ok(log.slice(1).every(([, , , tok]) => tok === token), "every call uses the owner's key");
  assert.equal(log[6][2].message, "Editor: Changed Sample bear");
  assert.deepEqual(log[6][2].parents, ["a".repeat(40)]);
  assert.equal(log[5][2].tree[0].path, "public/carvings.json");
  assert.match(log[5][2].tree[1].path, /^photo-sources\/editor\/sample-bear-[a-z0-9]+\.jpg$/);
  const pending = JSON.parse(t.php.readFileAsText(`${t.edir}/pending.json`));
  assert.equal(pending.sha, "e".repeat(40));
  assert.equal(pending.catalog.designs[0].perFoot, 75);
  assert.equal((await t.call("get")).json.designs[0].perFoot, 75, "the editor shows the saved list");
  assert.ok(!t.ls(`${t.edir}/outbox`).some((f) => /^c\d+$/.test(f)), "nothing in the outbox");
  assert.equal((await t.call("outbox", { key: KEY })).json.id, null, "the outbox is empty in push mode");

  // Approving an article commits it through GitHub too.
  t.php.mkdir(`${t.edir}/smart`);
  const body = "Chainsaw carving is slow work done fast. ".repeat(12);
  t.php.writeFile(`${t.edir}/smart/draft.json`, JSON.stringify({ id: "d1", week: "2026-12-07", at: 1, report: {}, summary: "", tip: "", facebook: null, article: { title: "How a bear comes out of a log", description: "", body, carvings: [], status: "new" }, listings: [] }));
  const before = t.ghLog().length;
  const a = await t.call("smart-approve", { json: { id: "d1", what: "article", article: { title: "How a bear comes out of a log", description: "", body } } });
  assert.equal(a.status, 200, a.text);
  const after = t.ghLog().slice(before).map(([m, u, p]) => [m, u.replace("https://api.github.com", ""), p]);
  assert.deepEqual(after.map(([m, u]) => `${m} ${u}`), [
    `GET ${repo}/git/ref/heads/main`,
    `GET ${repo}/contents/public/carvings.json?ref=${"a".repeat(40)}`,
    `GET ${repo}/contents/content/blog/how-a-bear-comes-out-of-a-log.json?ref=${"a".repeat(40)}`,
    `GET ${repo}/git/commits/${"a".repeat(40)}`,
    `POST ${repo}/git/trees`,
    `POST ${repo}/git/commits`,
    `PATCH ${repo}/git/refs/heads/main`,
  ]);
  assert.equal(after[4][2].tree[0].path, "content/blog/how-a-bear-comes-out-of-a-log.json");
  assert.equal(after[5][2].message, 'Helper: Published the article "How a bear comes out of a log"');
});
