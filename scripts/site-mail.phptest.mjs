// Tests for site_mail() in public/site-common.php (form emails over SMTP through a real mailbox, else PHP mail()),
// run in php-wasm. php-wasm has no network, so the SMTP connection (site_smtp_open) and mail() (site_php_mail) are
// replaced by fakes that answer like smtp.hostinger.com and write down everything they are sent.
//
//   npm run test:php      (PHP_WASM_DIR: see setup-square.phptest.mjs)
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

// The hosting account: domains/<carver>/public_html is the site; the shared mailbox password sits under domains/.
const DOMAINS = "/srv/domains";
const ABOVE = `${DOMAINS}/carver.example`;
const PUB = `${ABOVE}/public_html`;
const PASS_FILE = `${DOMAINS}/sawdustsites.com/sawdust-mail.txt`;
const PASSWORD = "Sup3r-Secret-Mailbox-Pw!";
const USER = "hello@sawdustsites.com";
const LOG = "/srv/fake-log.json";
const MODE = "/srv/fake-mode.txt";

// Fakes, loaded before site-common.php (which only defines its own when these don't exist yet).
const FAKES = String.raw`<?php
function fake_log(string $kind, $data): void {
    $all = is_file('${LOG}') ? json_decode(file_get_contents('${LOG}'), true) : [];
    $all[] = [$kind, $data];
    file_put_contents('${LOG}', json_encode($all));
}
function site_php_mail(string $to, string $subject, string $body, string $headers, string $params): bool {
    fake_log('mail', compact('to', 'subject', 'body', 'headers', 'params'));
    return true;
}
function site_smtp_open(string $host, int $port) {
    $mode = is_file('${MODE}') ? trim(file_get_contents('${MODE}')) : 'ok';
    fake_log('open', "$host:$port");
    if ($mode === 'refuse') return 'connect: Connection refused';
    $queue = ["220 smtp.hostinger.com ESMTP ready\r\n"];
    $state = ['step' => 'cmd'];
    return [
        'write' => function (string $s) use (&$queue, &$state, $mode) {
            fake_log('write', $s);
            if ($state['step'] === 'user') { $state['step'] = 'pass'; $queue[] = "334 UGFzc3dvcmQ6\r\n"; return; }
            if ($state['step'] === 'pass') {
                $state['step'] = 'cmd';
                $queue[] = $mode === 'badlogin' ? "535 5.7.8 Error: authentication failed\r\n" : "235 2.7.0 Authentication successful\r\n";
                return;
            }
            if ($state['step'] === 'data') { $state['step'] = 'cmd'; $queue[] = "250 2.0.0 Ok: queued as ABC123\r\n"; return; }
            $cmd = strtoupper(substr($s, 0, 4));
            if ($cmd === 'EHLO') { $queue[] = "250-smtp.hostinger.com\r\n"; $queue[] = "250-AUTH PLAIN LOGIN\r\n"; $queue[] = "250 8BITMIME\r\n"; }
            elseif ($s === "AUTH LOGIN\r\n") { $state['step'] = 'user'; $queue[] = "334 VXNlcm5hbWU6\r\n"; }
            elseif ($cmd === 'MAIL' || $cmd === 'RCPT') $queue[] = "250 2.1.0 Ok\r\n";
            elseif ($cmd === 'DATA') { $state['step'] = 'data'; $queue[] = "354 End data with <CR><LF>.<CR><LF>\r\n"; }
            elseif ($cmd === 'QUIT') $queue[] = "221 2.0.0 Bye\r\n";
            else $queue[] = "500 what\r\n";
        },
        'line' => function () use (&$queue) { return $queue ? array_shift($queue) : false; },
        'close' => function () { fake_log('close', ''); },
    ];
}
`;

async function setup() {
  const { PHP, loadNodeRuntime } = wasm;
  const php = new PHP(await loadNodeRuntime("8.3", { emscriptenOptions: { processId: 1 } }));
  php.mkdir(PUB);
  php.mkdir(path.posix.dirname(PASS_FILE));
  for (const f of ["send.php", "site-common.php"]) php.writeFile(`${PUB}/${f}`, fs.readFileSync(path.join(root, "public", f)));
  php.writeFile("/srv/fakes.php", FAKES);
  const baseConfig = fs.readFileSync(path.join(root, "public", "carver-config.php"), "utf8");
  assert.match(baseConfig, /'smtpUser' => '[^']*',\n\s*'smtpPasswordFile' => '[^']*'/, "carver-config.php has the SMTP settings");
  const requestsDir = baseConfig.match(/'requestsDir' => '([^']+)'/)[1];
  const fromEmail = baseConfig.match(/'fromEmail' => '([^']+)'/)[1];
  const toEmail = baseConfig.match(/'contact' => \[[^\]]*'email' => '([^']+)'/)[1];
  const business = baseConfig.match(/'business' => \[\s*'name' => '([^']+)'/)[1];
  const domain = baseConfig.match(/'domain' => '([^']+)'/)[1];

  /** Writes carver-config.php with these SMTP settings, clears the fake's log and the mail-errors file. */
  const prepare = ({ user = USER, file = "sawdustsites.com/sawdust-mail.txt", password = PASSWORD, mode = "ok" } = {}) => {
    php.writeFile(`${PUB}/carver-config.php`, baseConfig.replace(/'smtpUser' => '[^']*'/, () => `'smtpUser' => '${user}'`).replace(/'smtpPasswordFile' => '[^']*'/, () => `'smtpPasswordFile' => '${file}'`));
    if (password === null) { if (php.fileExists(PASS_FILE)) php.unlink(PASS_FILE); } else php.writeFile(PASS_FILE, password + "\n");
    php.writeFile(MODE, mode);
    if (php.fileExists(LOG)) php.unlink(LOG);
    const errs = `${ABOVE}/${requestsDir}/mail-errors.txt`;
    if (php.fileExists(errs)) php.unlink(errs);
  };
  const log = () => (php.fileExists(LOG) ? JSON.parse(php.readFileAsText(LOG)) : []);
  const writes = () => log().filter(([k]) => k === "write").map(([, d]) => d);
  const mails = () => log().filter(([k]) => k === "mail").map(([, d]) => d);
  const mailErrors = () => (php.fileExists(`${ABOVE}/${requestsDir}/mail-errors.txt`) ? php.readFileAsText(`${ABOVE}/${requestsDir}/mail-errors.txt`) : "");
  /** Calls site_mail() with these arguments; returns what it returned. */
  const send = async (to, subject, body, headers) => {
    const r = await php.run({
      code: `<?php require '/srv/fakes.php'; require '${PUB}/site-common.php';
        $a = json_decode(base64_decode('${Buffer.from(JSON.stringify([to, subject, body, headers])).toString("base64")}'), true);
        echo json_encode(site_mail($a[0], $a[1], $a[2], $a[3]));`,
    });
    if (r.errors) assert.fail(r.errors);
    return JSON.parse(r.text);
  };
  return { php, prepare, log, writes, mails, mailErrors, send, fromEmail, toEmail, business, domain, requestsDir };
}

const SUBJECT = "=?UTF-8?B?" + Buffer.from("Sign order: The Smiths – Est. 2020 (Jo Smith)").toString("base64") + "?=";

test("site_mail: with the mailbox password, sends over SMTP with the right envelope, headers and dot-stuffing", { skip: !wasm && "php-wasm not found (set PHP_WASM_DIR)" }, async (ctx) => {
  const t = await setup();
  ctx.after(() => t.php.exit()); // also when an assertion fails, so the test run ends
  t.prepare();
  const body = "Order for the Smiths\n.hidden line starting with a dot\n.\nBye ✓\n";
  const headers = [`From: ${t.business} website <${t.fromEmail}>`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Reply-To: Jo Smith <jo@example.org>"];
  assert.equal(await t.send(t.toEmail, SUBJECT, body, headers), true);
  assert.deepEqual(t.mails(), [], "mail() not used");
  assert.deepEqual(t.log()[0], ["open", "smtp.hostinger.com:465"]);
  const w = t.writes();
  assert.deepEqual(w.slice(0, 8), [
    `EHLO ${t.domain}\r\n`,
    "AUTH LOGIN\r\n",
    Buffer.from(USER).toString("base64") + "\r\n",
    Buffer.from(PASSWORD).toString("base64") + "\r\n",
    `MAIL FROM:<${USER}>\r\n`,
    `RCPT TO:<${t.toEmail}>\r\n`,
    "DATA\r\n",
    w[7],
  ]);
  assert.equal(w[8], "QUIT\r\n");
  const data = w[7];
  assert.ok(data.endsWith("\r\n.\r\n"), "ends with <CRLF>.<CRLF>");
  const [head, text] = data.split("\r\n\r\n");
  const lines = head.split("\r\n");
  assert.ok(lines.includes(`From: ${t.business} website <${USER}>`), "From: same name, the mailbox address");
  assert.ok(lines.includes(`To: ${t.toEmail}`));
  assert.ok(lines.includes(`Subject: ${SUBJECT}`), "encoded subject kept as is");
  assert.ok(lines.includes("Reply-To: Jo Smith <jo@example.org>"), "Reply-To is the buyer");
  assert.ok(lines.includes("Content-Type: text/plain; charset=UTF-8"));
  assert.ok(lines.includes("Content-Transfer-Encoding: 8bit"));
  assert.equal(lines.filter((l) => /^MIME-Version:/.test(l)).length, 1);
  assert.ok(lines.some((l) => /^Date: /.test(l)) && lines.some((l) => /^Message-ID: <[0-9a-f]{24}@sawdustsites\.com>$/.test(l)));
  assert.ok(!head.includes(t.fromEmail) || t.fromEmail === USER, "the old sender address is not used over SMTP");
  assert.equal(text, "Order for the Smiths\r\n..hidden line starting with a dot\r\n..\r\nBye ✓\r\n.\r\n", "CRLF line ends and dot-stuffing");
  assert.equal(t.mailErrors(), "");

  // Several recipients + Bcc (thanks.php): every one gets a RCPT TO, the Bcc line is not in the message.
  t.prepare();
  const ok = await t.send("buyer@example.org, Friend <friend@example.net>", "=?UTF-8?B?VGhhbmtz?=", "Hi\n", [`From: ${t.business} <${t.fromEmail}>`, `Reply-To: ${t.toEmail}`, `Bcc: ${t.toEmail}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8"]);
  assert.equal(ok, true);
  const w2 = t.writes();
  assert.deepEqual(w2.filter((x) => x.startsWith("RCPT")), ["RCPT TO:<buyer@example.org>\r\n", "RCPT TO:<friend@example.net>\r\n", `RCPT TO:<${t.toEmail}>\r\n`]);
  const msg2 = w2.find((x) => x.endsWith("\r\n.\r\n"));
  assert.ok(!/^Bcc:/im.test(msg2), "no Bcc line in the message");
  assert.ok(msg2.includes(`From: ${t.business} <${USER}>\r\n`) && msg2.includes("To: buyer@example.org, Friend <friend@example.net>\r\n"));

  // Editor email with no MIME-Version and one very long line: MIME-Version added, sent quoted-printable.
  t.prepare();
  const long = "word ".repeat(400);
  assert.equal(await t.send(t.toEmail, "Website editor code", long + "\n.end\n", [`From: ${t.business} <${t.fromEmail}>`, "Content-Type: text/plain; charset=utf-8"]), true);
  const msg3 = t.writes().find((x) => x.endsWith("\r\n.\r\n"));
  assert.match(msg3, /\r\nMIME-Version: 1\.0\r\n/);
  assert.match(msg3, /\r\nContent-Transfer-Encoding: quoted-printable\r\n/);
  assert.ok(msg3.split("\r\n").every((l) => l.length <= 998), "no line over 998 bytes");
  assert.match(msg3, /\r\n\.\.end\r\n\.\r\n$/, "dot-stuffing after encoding");
});

test("site_mail: no password file, or SMTP fails: mail() exactly as before, plus a line in mail-errors.txt without secrets", { skip: !wasm && "php-wasm not found (set PHP_WASM_DIR)" }, async (ctx) => {
  const t = await setup();
  ctx.after(() => t.php.exit()); // also when an assertion fails, so the test run ends
  const headers = [`From: ${t.business} website <${t.fromEmail}>`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Reply-To: Jo <jo@example.org>"];
  const expected = { to: t.toEmail, subject: SUBJECT, body: "Hello\n", headers: headers.join("\r\n"), params: `-f${t.fromEmail}` };

  // smtpUser empty (the default, and Luca's): plain mail(), nothing logged, no connection.
  t.prepare({ user: "", file: "" });
  assert.equal(await t.send(t.toEmail, SUBJECT, "Hello\n", headers), true);
  assert.deepEqual(t.mails(), [expected]);
  assert.ok(!t.log().some(([k]) => k === "open"));
  assert.equal(t.mailErrors(), "");

  // smtpUser set but the password file is missing: mail() + a note.
  t.prepare({ password: null });
  assert.equal(await t.send(t.toEmail, SUBJECT, "Hello\n", headers), true);
  assert.deepEqual(t.mails(), [expected]);
  assert.ok(!t.log().some(([k]) => k === "open"));
  assert.match(t.mailErrors(), /^\d{4}-\d\d-\d\dT[^ ]+ no SMTP password file, sent with mail\(\) instead\n$/);

  // An empty password file counts as missing.
  t.prepare({ password: "   " });
  await t.send(t.toEmail, SUBJECT, "Hello\n", headers);
  assert.equal(t.mails().length, 1);
  assert.match(t.mailErrors(), /no SMTP password file/);

  // A path that tries to climb out is ignored (the build refuses it too).
  t.prepare({ file: "../../etc/passwd.txt" });
  await t.send(t.toEmail, SUBJECT, "Hello\n", headers);
  assert.equal(t.mails().length, 1);
  assert.ok(!t.log().some(([k]) => k === "open"));

  // Wrong password: the server says 535. Fallback to mail(), the log has the server's answer but never the password.
  t.prepare({ mode: "badlogin" });
  assert.equal(await t.send(t.toEmail, SUBJECT, "Hello\n", headers), true);
  assert.deepEqual(t.mails(), [expected]);
  assert.ok(t.log().some(([k]) => k === "close"), "connection closed");
  const errs = t.mailErrors();
  assert.match(errs, /SMTP failed, sent with mail\(\) instead: login: 535 5\.7\.8 Error: authentication failed\n$/);
  assert.equal(errs.split("\n").filter(Boolean).length, 1);
  for (const secret of [PASSWORD, Buffer.from(PASSWORD).toString("base64"), "Sup3r"]) assert.ok(!errs.includes(secret), "no password in the log");

  // Can't connect: fallback + note.
  t.prepare({ mode: "refuse" });
  await t.send(t.toEmail, SUBJECT, "Hello\n", headers);
  assert.equal(t.mails().length, 1);
  assert.match(t.mailErrors(), /SMTP failed, sent with mail\(\) instead: connect: Connection refused\n$/);
});

test("send.php contact form, end to end, goes out over SMTP", { skip: !wasm && "php-wasm not found (set PHP_WASM_DIR)" }, async (ctx) => {
  const t = await setup();
  ctx.after(() => t.php.exit()); // also when an assertion fails, so the test run ends
  t.prepare();
  t.php.writeFile(`${PUB}/run-send.php`, `<?php require '/srv/fakes.php'; require __DIR__ . '/send.php';`);
  const message = "Do you carve bears?\n.Just checking\nThanks!";
  const form = new URLSearchParams({ form: "contact", name: "Jo Smith", email: "jo@example.org", phone: "", message, website: "" }).toString();
  const r = await t.php.run({
    scriptPath: `${PUB}/run-send.php`,
    relativeUri: "/send.php",
    method: "POST",
    body: new TextEncoder().encode(form),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    $_SERVER: { REMOTE_ADDR: "203.0.113.9", REQUEST_METHOD: "POST" },
  });
  assert.equal(r.httpStatusCode, 200, r.text + (r.errors ?? ""));
  assert.deepEqual(JSON.parse(r.text), { ok: true, emailed: true });
  assert.deepEqual(t.mails(), [], "mail() not used");
  const w = t.writes();
  assert.ok(w.includes(`MAIL FROM:<${USER}>\r\n`) && w.includes(`RCPT TO:<${t.toEmail}>\r\n`));
  const data = w.find((x) => x.endsWith("\r\n.\r\n"));
  const head = data.split("\r\n\r\n")[0].split("\r\n");
  assert.ok(head.includes(`From: ${t.business} website <${USER}>`));
  assert.ok(head.includes("Reply-To: Jo Smith <jo@example.org>"));
  assert.ok(head.includes("Subject: =?UTF-8?B?" + Buffer.from("Website inquiry from Jo Smith").toString("base64") + "?="));
  assert.ok(head.some((l) => /^Content-Type: multipart\/mixed; boundary="lcc[0-9a-f]{24}"$/.test(l)));
  assert.match(data, /Content-Transfer-Encoding: 8bit\r\n\r\nWEBSITE MESSAGE\r\n\r\nDo you carve bears\?\r\n\.\.Just checking\r\nThanks!\r\n/);
  assert.match(data, /Name: Jo Smith\r\nEmail: jo@example\.org\r\n/);
  assert.equal(t.mailErrors(), "");
  // The request is saved and marked emailed.
  const saved = await t.php.run({ code: `<?php foreach (glob('${ABOVE}/${t.requestsDir}/*-contact-*/status.txt') as $f) echo file_get_contents($f);` });
  assert.match(saved.text, /^emailed /);

  // The same form with the mailbox password wrong: still emailed (with mail()), and the reason is logged.
  t.prepare({ mode: "badlogin" });
  const r2 = await t.php.run({
    scriptPath: `${PUB}/run-send.php`,
    relativeUri: "/send.php",
    method: "POST",
    body: new TextEncoder().encode(form),
    headers: { "content-type": "application/x-www-form-urlencoded" },
    $_SERVER: { REMOTE_ADDR: "203.0.113.10", REQUEST_METHOD: "POST" },
  });
  assert.deepEqual(JSON.parse(r2.text), { ok: true, emailed: true });
  const m = t.mails();
  assert.equal(m.length, 1);
  assert.equal(m[0].to, t.toEmail);
  assert.equal(m[0].params, `-f${t.fromEmail}`);
  assert.ok(m[0].headers.startsWith(`From: ${t.business} website <${t.fromEmail}>\r\n`), m[0].headers);
  assert.match(t.mailErrors(), /login: 535/);
});
