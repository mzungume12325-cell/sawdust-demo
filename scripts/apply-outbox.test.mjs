// scripts/apply-outbox.mjs: what the pull-edits workflow may write into the repository from the server's outbox.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkPath, plan, write, message } from "./apply-outbox.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64");
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 7)]);
const catalog = (perFoot) => ({ designs: [{ slug: "bear", name: "Bear", perFoot }] });
const page = (id, files, summary = [], more = false) => ({ ok: true, id, files: files.map(([p, c]) => ({ path: p, base64: Buffer.isBuffer(c) ? c.toString("base64") : b64(c) })), summary, more });

test("only the editor's files are allowed", () => {
  for (const ok of ["public/carvings.json", "photo-sources/editor/owl-mx1a2b.jpg", "content/blog/how-a-bear-comes-out-of-a-log-2.json"]) assert.equal(checkPath(ok), ok);
  for (const bad of [
    "public/edit-api.php", "public/carvings.json.bak", "/public/carvings.json", "./public/carvings.json", "../public/carvings.json",
    "photo-sources/editor/../../.github/workflows/x.jpg", "photo-sources/editor/sub/owl.jpg", "photo-sources/editor/Owl.jpg",
    "photo-sources/editor/owl.png", "photo-sources/editor/.jpg", "content/blog/README.md", "content/blog/x.json/../../y.json",
    "content\\blog\\x.json", ".github/workflows/publish.yml", "package.json", "", null, 42,
  ]) assert.throws(() => checkPath(bad), /may change/, String(bad));
});

test("pages are used oldest first, a newer copy wins, and the commit message names the changes", () => {
  const p1 = page(2, [["public/carvings.json", catalog(70)], ["photo-sources/editor/bear-a1.jpg", JPEG]], ["Changed Bear", "Added Owl"], true);
  const p2 = page(3, [["public/carvings.json", catalog(80)], ["content/blog/a-post.json", { title: "A post", body: "Words" }]], ["Published the article \"A post\""]);
  const { id, message: msg, files } = plan([p2, p1]);
  assert.equal(id, 3);
  assert.equal(msg, 'Phone editor: Changed Bear, Added Owl, Published the article "A post"');
  assert.deepEqual([...files.keys()], ["photo-sources/editor/bear-a1.jpg", "public/carvings.json", "content/blog/a-post.json"]);
  assert.equal(JSON.parse(files.get("public/carvings.json")).designs[0].perFoot, 80);
  assert.deepEqual(plan([{ ok: true, id: null, files: [], summary: [], more: false }]), { id: null, message: "Phone editor: changes from the website", files: new Map() });
});

test("message: at most six names, repeats once", () => {
  assert.equal(message(["Changed A", "Changed A", "Changed B"]), "Phone editor: Changed A, Changed B");
  assert.equal(message(["1", "2", "3", "4", "5", "6", "7"]), "Phone editor: 1, 2, 3, 4, 5, 6, and more");
  assert.equal(message([]), "Phone editor: changes from the website");
});

test("bad files stop everything", () => {
  const cases = [
    [page(1, [["public/edit-api.php", "<?php"]]), /may change/],
    [page(1, [["public/carvings.json", "not json"]]), /not valid JSON/],
    [page(1, [["public/carvings.json", { designs: [] }]]), /no list of carvings/],
    [page(1, [["photo-sources/editor/x.jpg", Buffer.from("GIF89a")]]), /not a JPEG/],
    [page(1, [["photo-sources/editor/x.jpg", Buffer.concat([JPEG, Buffer.alloc(4 * 1024 * 1024)])]]), /bigger than 4 MB/],
    [page(1, [["content/blog/x.json", { title: "No body" }]]), /not an article/],
    [{ ok: true, id: 1, files: [{ path: "public/carvings.json", base64: "@@not base64@@" }] }, /did not arrive whole/],
    [{ ok: false, error: "Not allowed." }, /expected shape/],
  ];
  for (const [pg, why] of cases) assert.throws(() => plan([pg]), why);
});

test("writes the files into the repository folder, and the command line prints the id", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apply-outbox-"));
  try {
    const { files } = plan([page(5, [["public/carvings.json", catalog(70)], ["photo-sources/editor/bear-a1.jpg", JPEG]], ["Changed Bear"])]);
    assert.deepEqual(write(dir, files), ["public/carvings.json", "photo-sources/editor/bear-a1.jpg"]);
    assert.ok(fs.readFileSync(path.join(dir, "photo-sources/editor/bear-a1.jpg")).equals(JPEG));

    // The command reads page-*.json from a folder. A bad page: exit 1 and nothing written.
    const box = path.join(dir, "box");
    fs.mkdirSync(box);
    fs.writeFileSync(path.join(box, "page-1.json"), JSON.stringify(page(1, [["public/carvings.json", catalog(70)]], ["Changed Bear"])));
    fs.writeFileSync(path.join(box, "page-2.json"), JSON.stringify(page(2, [["public/.htaccess", "x"]])));
    const bad = spawnSync(process.execPath, [path.join(here, "apply-outbox.mjs"), box], { encoding: "utf8" });
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /may change.*Nothing was written/);
    // An empty outbox: id null, nothing written (checked in a copy so the real repo is never touched).
    fs.rmSync(box, { recursive: true });
    fs.mkdirSync(box);
    fs.writeFileSync(path.join(box, "page-1.json"), JSON.stringify({ ok: true, id: null, pending: 0, files: [], summary: [], more: false }));
    const empty = spawnSync(process.execPath, [path.join(here, "apply-outbox.mjs"), box], { encoding: "utf8" });
    assert.equal(empty.status, 0, empty.stderr);
    assert.deepEqual(JSON.parse(empty.stdout), { id: null, message: "Phone editor: changes from the website", files: [] });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the workflow uses this script and acks only after deploying", () => {
  // Without the comment lines, which mention the steps too.
  const wf = fs.readFileSync(path.join(here, "..", ".github", "workflows", "pull-edits.yml"), "utf8").replace(/^\s*#.*$/gm, "");
  assert.match(wf, /node scripts\/apply-outbox\.mjs "\$RUNNER_TEMP\/outbox"/);
  assert.match(wf, /contents: write/);
  const order = ["action=outbox&peek=1", "scripts/apply-outbox.mjs", "git push", "npm ci", "npm test", "npm run build", "action=deploy", "action=ack"].map((s) => wf.indexOf(s));
  assert.ok(order.every((i) => i > 0), "every step is there");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "in this order");
  // The cheap check job has no checkout and no npm.
  const check = wf.slice(wf.indexOf("  check:"), wf.indexOf("  publish:"));
  assert.doesNotMatch(check, /checkout|npm|setup-node/);
});
