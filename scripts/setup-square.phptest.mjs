// Tests for public/setup-square.php ("Connect your Square"), run in PHP compiled to WebAssembly (php-wasm), so no
// PHP install or web server is needed and Square is never called (the Square answer comes from a fixture file).
//
//   npm run test:php
//
// php-wasm is not a dependency of the site. The test looks for @php-wasm/node + @php-wasm/universal in node_modules,
// else in the folder named by PHP_WASM_DIR (a node_modules folder, e.g. after `npx @php-wasm/cli`); without either
// it is skipped.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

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

const TOKEN = "EAAAtest_" + "x".repeat(40) + "-SECRETTOKENVALUE";
const CODE = "ABCD-EFGH-JKLM-NPQR";
const ABOVE = "/srv";
const PUB = "/srv/public_html";
const LOCATIONS = {
  status: 200,
  body: {
    locations: [
      { id: "LMAIN123", name: "Main shop", status: "ACTIVE", timezone: "America/Denver", address: { locality: "Testville", administrative_district_level_1: "CO" } },
      { id: "LOLD456", name: "Old stand", status: "INACTIVE", timezone: "America/Denver" },
      { id: "LFAIR789", name: "Fair booth", status: "ACTIVE", timezone: "America/Denver" },
    ],
  },
};

test("setup-square.php: 404 without the code file, codes, rate limit, connect, then off", { skip: !wasm && "php-wasm not found (set PHP_WASM_DIR)" }, async () => {
  const { PHP, loadNodeRuntime } = wasm;
  const php = new PHP(await loadNodeRuntime("8.3", { emscriptenOptions: { processId: 1 } }));
  php.mkdir(PUB);
  for (const f of ["setup-square.php", "site-common.php", "carver-config.php"]) php.writeFile(`${PUB}/${f}`, fs.readFileSync(path.join(root, "public", f)));
  php.writeFile(`${PUB}/404.html`, "<h1>Page not found</h1>");
  php.writeFile(`${ABOVE}/fixture.json`, JSON.stringify(LOCATIONS));
  const cfg = php.readFileAsText(`${PUB}/carver-config.php`);
  const secretsName = cfg.match(/'secretsFile' => '([^']+)'/)[1];
  const secretsPath = `${ABOVE}/${secretsName}`;
  // An existing secrets file with another key: it must be kept.
  php.writeFile(secretsPath, "<?php return ['other_key' => 'keep-me'];\n");

  let ip = "203.0.113.7";
  const run = async (opts = {}) => {
    const form = opts.form ? new URLSearchParams(opts.form).toString() : undefined;
    const r = await php.run({
      scriptPath: `${PUB}/setup-square.php`,
      relativeUri: `/setup-square.php${opts.query ?? ""}`,
      method: form ? "POST" : "GET",
      body: form === undefined ? undefined : new TextEncoder().encode(form),
      headers: form ? { "content-type": "application/x-www-form-urlencoded" } : {},
      env: { SAWDUST_SQUARE_FIXTURE: `${ABOVE}/fixture.json` },
      $_SERVER: { REMOTE_ADDR: ip, REQUEST_METHOD: form ? "POST" : "GET", QUERY_STRING: (opts.query ?? "").replace(/^\?/, "") },
    });
    const text = r.text;
    assert.ok(!text.includes(TOKEN) && !text.includes("SECRETTOKENVALUE"), "the token must never be in the page");
    return { status: r.httpStatusCode, text };
  };

  // 1. No setup code file: 404, also for POSTs and the guide.
  assert.equal((await run()).status, 404);
  assert.equal((await run({ query: "?help" })).status, 404);
  assert.equal((await run({ form: { action: "check", code: CODE, token: TOKEN } })).status, 404);

  // 2. With the file: the form and the guide.
  php.writeFile(`${ABOVE}/site-setup-code.txt`, CODE + "\n");
  let r = await run();
  assert.equal(r.status, 200);
  assert.match(r.text, /Connect your Square/);
  assert.match(r.text, /name="viewport"/);
  r = await run({ query: "?help" });
  assert.equal(r.status, 200);
  assert.match(r.text, /developer\.squareup\.com/);
  assert.match(r.text, /Production/);

  // 3. Wrong code: refused, nothing written.
  r = await run({ form: { action: "check", code: "WRONG-CODE", token: TOKEN } });
  assert.equal(r.status, 422);
  assert.match(r.text, /setup code is not right/);
  assert.match(r.text, /4 more times/);
  assert.ok(!php.readFileAsText(secretsPath).includes("square_token"));

  // 4. Rate limit: after 5 wrong codes from one address even the right code is refused...
  for (let i = 0; i < 4; i++) await run({ form: { action: "check", code: `BAD${i}`, token: TOKEN } });
  r = await run({ form: { action: "check", code: CODE, token: TOKEN } });
  assert.equal(r.status, 429);
  assert.match(r.text, /too many wrong setup codes/i);
  // ...but another address is not blocked.
  ip = "198.51.100.20";

  // 5. Right code (any case, spaces), an Application ID instead of a token: friendly error.
  r = await run({ form: { action: "check", code: "abcd efgh jklm npqr", token: "sq0idp-abcdefghijklmnopqrstuv" } });
  assert.equal(r.status, 422);
  assert.match(r.text, /Application ID/);

  // 6. Right code + token: Square's (mocked) locations are listed, inactive ones left out.
  r = await run({ form: { action: "check", code: "abcd efgh jklm npqr", token: `  ${TOKEN}\n` } });
  assert.equal(r.status, 200);
  assert.match(r.text, /Main shop/);
  assert.match(r.text, /Fair booth/);
  assert.doesNotMatch(r.text, /Old stand/);
  const step = r.text.match(/name="step" value="([0-9a-f]+)"/)[1];
  assert.ok(php.fileExists(`${ABOVE}/site-setup-pending.json`));

  // 7. A location that was not offered, or a forged step, is refused.
  r = await run({ form: { action: "save", step, location: "LOLD456" } });
  assert.match(r.text, /pick one of your Square locations/);
  r = await run({ form: { action: "save", step: "0".repeat(48), location: "LFAIR789" } });
  assert.match(r.text, /run out/);
  assert.ok(!php.readFileAsText(secretsPath).includes("square_token"));

  // 8. Pick "Fair booth": token + location written, other keys kept, file 0600, code + pending files gone.
  r = await run({ form: { action: "save", step, location: "LFAIR789" } });
  assert.equal(r.status, 200);
  assert.match(r.text, /Square is connected to Fair booth/);
  assert.match(r.text, /turned itself off/);
  const saved = await php.run({ code: `<?php echo json_encode(include '${secretsPath}');` });
  const secrets = JSON.parse(saved.text);
  assert.deepEqual(secrets, { other_key: "keep-me", square_token: TOKEN, square_location: "LFAIR789", square_env: "production", square_timezone: "America/Denver" });
  const mode = await php.run({ code: `<?php echo decoct(fileperms('${secretsPath}') & 0777);` });
  assert.equal(mode.text, "600");
  assert.ok(!php.fileExists(`${ABOVE}/site-setup-code.txt`), "setup code file deleted");
  assert.ok(!php.fileExists(`${ABOVE}/site-setup-pending.json`), "pending file deleted");
  // The site's own loader (site-common.php load_config) now finds Square.
  const loaded = await php.run({ code: `<?php require '${PUB}/site-common.php'; $c = load_config(); echo $c ? $c['square_location'] : 'none';` });
  assert.equal(loaded.text, "LFAIR789");

  // 9. The page is off again: 404 for everything, the step can't be replayed.
  assert.equal((await run()).status, 404);
  assert.equal((await run({ form: { action: "save", step, location: "LMAIN123" } })).status, 404);
  assert.equal((await run({ form: { action: "check", code: CODE, token: TOKEN } })).status, 404);

  // 10. Nothing written anywhere outside the secrets file holds the token (logs, rate files).
  const all = await php.run({
    code: `<?php $out = []; $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator('${ABOVE}', FilesystemIterator::SKIP_DOTS));
      foreach ($it as $f) if ($f->getPathname() !== '${secretsPath}' && strpos((string)file_get_contents($f->getPathname()), 'SECRETTOKENVALUE') !== false) $out[] = $f->getPathname();
      echo json_encode($out);`,
  });
  assert.deepEqual(JSON.parse(all.text), []);
  php.exit();
});

test("make-setup-code makes long codes from the easy-to-read letters", async () => {
  const { makeCode } = await import("./make-setup-code.mjs");
  const a = makeCode(), b = makeCode();
  assert.match(a, /^[A-HJKMNP-Z2-9]{4}(-[A-HJKMNP-Z2-9]{4}){3}$/);
  assert.notEqual(a, b);
});
