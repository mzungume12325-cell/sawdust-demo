// scripts/apply-config.mjs: the /carvings/ redirect in .htaccess, the checks on the SMTP settings, and the editor's
// workflows (site address, pull-edits schedule).
// Each case runs the script in a scratch folder with its own carver.config.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sample = JSON.parse(fs.readFileSync(path.join(root, "carver.config.json"), "utf8"));

function apply(change) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apply-config-"));
  try {
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.copyFileSync(path.join(root, "scripts", "apply-config.mjs"), path.join(dir, "scripts", "apply-config.mjs"));
    fs.cpSync(path.join(root, ".github"), path.join(dir, ".github"), { recursive: true });
    const cfg = structuredClone(sample);
    change(cfg);
    fs.writeFileSync(path.join(dir, "carver.config.json"), JSON.stringify(cfg, null, 2));
    const r = spawnSync(process.execPath, [path.join(dir, "scripts", "apply-config.mjs")], { encoding: "utf8" });
    const read = (f) => (fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), "utf8") : null);
    return { ok: r.status === 0, err: r.stderr, htaccess: read("public/.htaccess"), php: read("public/carver-config.php"), publish: read(".github/workflows/publish.yml"), pull: read(".github/workflows/pull-edits.yml") };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test(".htaccess always sends /carvings/ to /custom/, unless the config has its own rule", () => {
  const plain = apply((c) => { c.seo.redirects = []; }); // the site's own redirects may mention carvings
  assert.ok(plain.ok, plain.err);
  assert.equal(plain.htaccess.match(/carvings/g).length, 1);
  assert.match(plain.htaccess, /^RewriteRule \^carvings\/\?\$ \/custom\/ \[R=301,L\]$/m);

  const own = apply((c) => { c.seo.redirects = [["old-page", "/contact/"], ["/carvings/", "/gallery/"]]; });
  assert.ok(own.ok, own.err);
  assert.match(own.htaccess, /^RewriteRule \^old-page\/\?\$ \/contact\/ \[R=301,L\]\nRewriteRule \^carvings\/\?\$ \/gallery\/ \[R=301,L\]$/m);
  assert.doesNotMatch(own.htaccess, /\/custom\//);
});

test("SMTP settings: empty is fine, a mailbox + a plain relative file path is fine, anything else stops the build", () => {
  assert.ok(apply(() => {}).ok, "sample (empty smtpUser) builds");
  const good = apply((c) => { c.server.smtpUser = "hello@sawdustsites.com"; c.server.smtpPasswordFile = "sawdustsites.com/sawdust-mail.txt"; });
  assert.ok(good.ok, good.err);
  assert.match(good.php, /'smtpUser' => 'hello@sawdustsites\.com'/);
  assert.match(good.php, /'smtpPasswordFile' => 'sawdustsites\.com\/sawdust-mail\.txt'/);

  const bad = [
    [{ smtpUser: "not-an-address", smtpPasswordFile: "x.com/m.txt" }, /server\.smtpUser/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "" }, /smtpPasswordFile is needed/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "../secret.txt" }, /plain path relative/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "sawdustsites.com/../../etc/passwd.txt" }, /plain path relative/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "/home/u1/domains/x.com/m.txt" }, /plain path relative/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "sawdustsites.com\\m.txt" }, /plain path relative/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "Hunter2Password!" }, /plain path relative|not the password/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "sawdustsites.com/mailpassword" }, /not the password/],
    [{ smtpUser: "hello@sawdustsites.com", smtpPasswordFile: "x.com/aB3dE5fG7hJ9kL1mN3pQ5rS7tU9vW1xY3z.txt" }, /not the password/],
  ];
  for (const [server, why] of bad) {
    const r = apply((c) => Object.assign(c.server, server));
    assert.equal(r.ok, false, JSON.stringify(server));
    assert.match(r.err, why, JSON.stringify(server));
  }
});

test("editor workflows: the site address goes in both; pull-edits runs every 10 minutes only for a real site in pull mode", () => {
  const schedule = /^on:\n {2}schedule:\n {4}- cron: "\*\/10 \* \* \* \*"\n {2}workflow_dispatch:$/m;
  const handOnly = /^on:\n {2}workflow_dispatch:$/m;

  // The sample (example.com) never polls, so the template itself spends no GitHub minutes.
  // Each case sets everything it depends on: this test also runs in carvers' own sites, whose config differs.
  const site = (c, patch) => { c.domain = "smithcarving.com"; c.pages.editor = true; c.editor.mode = "pull"; patch?.(c); };
  const sample = apply((c) => site(c, (x) => { x.domain = "example.com"; }));
  assert.ok(sample.ok, sample.err);
  assert.match(sample.pull, handOnly);
  assert.match(sample.php, /'mode' => 'pull'/);

  const real = apply((c) => site(c));
  assert.ok(real.ok, real.err);
  assert.match(real.pull, schedule);
  assert.match(real.pull, /^ {2}API: "https:\/\/smithcarving\.com\/edit-api\.php"$/m);
  assert.match(real.publish, /"https:\/\/smithcarving\.com\/edit-api\.php\?action=deploy"/);
  assert.doesNotMatch(real.pull + real.publish, /example\.com/);

  // Push mode, the editor off, or no mode written (= pull): only the last one polls.
  assert.match(apply((c) => site(c, (x) => { x.editor.mode = "push"; })).pull, handOnly);
  assert.match(apply((c) => site(c, (x) => { x.pages.editor = false; })).pull, handOnly);
  assert.match(apply((c) => site(c, (x) => { delete x.editor.mode; })).pull, schedule);
  const bad = apply((c) => { c.editor.mode = "pulll"; });
  assert.equal(bad.ok, false);
  assert.match(bad.err, /editor\.mode/);
});
