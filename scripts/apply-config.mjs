// Applies carver.config.json to the files that cannot read it directly. Runs before every build (npm run build).
//
//   node scripts/apply-config.mjs                      re-writes the generated files from carver.config.json
//   node scripts/apply-config.mjs path/to/x.config.json  makes x the site's config first: copies it over
//                                                      carver.config.json and puts its "files" folder (photos, price
//                                                      list, sign photos...) into the site, then re-writes
//
// Generated (do not edit by hand, they are overwritten):
//   public/carver-config.php   the config for the PHP side (forms, orders, editor), without the page words
//   public/robots.txt          with the site's own address
//   public/.htaccess           https + bare-domain redirects, the carver's old-site redirects, caching
//   public/<key>.txt           the IndexNow key file, when seo.indexNowKey is set
//   content/smart-facts.json   business, owner, town, website and Facebook fields (the facts list is kept)
//   .github/workflows/publish.yml  the deploy address
//   .github/workflows/pull-edits.yml  the site address, and its 10-minute schedule (on only in editor pull mode)
// Secrets (Square token, ...) are NEVER in the config: they go in a file one folder above public_html on the
// server (server.secretsFile, see README.md).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const target = path.join(root, "carver.config.json");
const arg = process.argv[2];

// ---------- 1. Make the given config the site's config (and bring in its files) ----------
if (arg && path.resolve(arg) !== target) {
  const src = path.resolve(arg);
  const cfg = JSON.parse(fs.readFileSync(src, "utf8"));
  if (cfg.files) {
    const filesDir = path.resolve(path.dirname(src), cfg.files);
    if (!fs.existsSync(filesDir)) fail(`The "files" folder ${filesDir} does not exist.`);
    overlay(filesDir);
    console.log(`apply-config: copied the carver's files from ${path.relative(root, filesDir) || filesDir}`);
  }
  cfg.files = null; // they are in the site now
  fs.writeFileSync(target, JSON.stringify(cfg, null, 2) + "\n");
  console.log(`apply-config: carver.config.json is now ${path.basename(src)}`);
}

const cfg = JSON.parse(fs.readFileSync(target, "utf8"));
check(cfg);

// ---------- 2. Generated files ----------
const url = `https://${cfg.domain}`;
write("public/carver-config.php", phpConfig(cfg));
write("public/robots.txt", robots(cfg));
write("public/.htaccess", htaccess(cfg));

// IndexNow key file: public/<key>.txt containing the key. Old key files are removed.
for (const f of fs.readdirSync(path.join(root, "public"))) if (/^[0-9a-f]{32}\.txt$/.test(f)) fs.rmSync(path.join(root, "public", f));
if (cfg.seo.indexNowKey) write(`public/${cfg.seo.indexNowKey}.txt`, cfg.seo.indexNowKey, false);

// Weekly helper facts: the header fields come from the config, the facts list stays the carver's own.
const factsFile = path.join(root, "content", "smart-facts.json");
if (fs.existsSync(factsFile)) {
  const facts = JSON.parse(fs.readFileSync(factsFile, "utf8"));
  const next = {
    ...facts,
    business: cfg.business.name,
    owner: cfg.business.owner,
    town: `${cfg.location.town}, ${cfg.location.stateName}`,
    website: url,
    facebookPage: cfg.links.facebook,
  };
  if (JSON.stringify(next) !== JSON.stringify(facts)) fs.writeFileSync(factsFile, JSON.stringify(next, null, 2) + "\n");
}

// Workflows: the address of the site's edit-api.php (publish.yml sends the finished site there; pull-edits.yml also
// fetches the phone editor's waiting changes from it). pull-edits.yml runs every 10 minutes only for a real site with
// the editor on in pull mode; otherwise only by hand (no schedule), so it never spends GitHub minutes for nothing.
for (const name of ["publish.yml", "pull-edits.yml"]) {
  const wf = path.join(root, ".github", "workflows", name);
  if (!fs.existsSync(wf)) continue;
  const text = fs.readFileSync(wf, "utf8");
  let next = text.replace(/"https:\/\/[^"/]+\/edit-api\.php/g, `"${url}/edit-api.php`);
  if (name === "pull-edits.yml") next = pullSchedule(next, pullOn(cfg));
  if (next !== text) fs.writeFileSync(wf, next);
}

const sample = [cfg.domain === "example.com" && "domain", cfg.contact.phone.includes("555-01") && "phone", cfg.contact.email.endsWith("@example.com") && "email"].filter(Boolean);
console.log(`apply-config: ${cfg.business.name} (${cfg.domain}), theme ${cfg.theme}${sample.length ? `. Still the SAMPLE ${sample.join(", ")}: fill in carver.config.json before going live.` : ""}`);

// ---------- helpers ----------
/** Should GitHub check the server's outbox every 10 minutes? Editor on, pull mode, and not the sample domain. */
function pullOn(c) {
  return !!c.pages?.editor && (c.editor?.mode ?? "pull") === "pull" && c.domain !== "example.com";
}

/** Puts the 10-minute schedule into pull-edits.yml's "on:" block, or takes it out. */
function pullSchedule(text, on) {
  const block = /^( {2}schedule:\r?\n {4}- cron: "[^"]*"\r?\n)?( {2}workflow_dispatch:)/m;
  if (!block.test(text)) fail('pull-edits.yml has no "workflow_dispatch:" line under "on:"; restore it from the template.');
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  return text.replace(block, (_, _old, dispatch) => (on ? `  schedule:${eol}    - cron: "*/10 * * * *"${eol}` : "") + dispatch);
}

function fail(msg) {
  console.error(`apply-config: ${msg}`);
  process.exit(1);
}

function write(rel, text, banner = true) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) fs.writeFileSync(file, text);
  void banner;
}

/** Copies a carver's files folder into the site. Whole photo folders are replaced, single files overwritten. */
function overlay(dir) {
  for (const whole of ["public/photos", "public/brand", "public/og", "photo-sources"]) {
    if (fs.existsSync(path.join(dir, whole))) fs.rmSync(path.join(root, whole), { recursive: true, force: true });
  }
  fs.cpSync(dir, root, { recursive: true, force: true });
}

/** Stops the build on a config that would make a broken site. */
function check(c) {
  const problems = [];
  const need = (cond, msg) => cond || problems.push(msg);
  for (const k of ["name", "owner", "tagline", "description"]) need(typeof c.business?.[k] === "string" && c.business[k].trim(), `business.${k} is missing`);
  for (const k of ["town", "state", "stateName", "timezone"]) need(typeof c.location?.[k] === "string" && c.location[k].trim(), `location.${k} is missing`);
  need(typeof c.location?.latitude === "number" && typeof c.location?.longitude === "number", "location.latitude / longitude must be numbers");
  need(/\d{3}.*\d{4}/.test(c.contact?.phone ?? ""), "contact.phone looks wrong");
  need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.contact?.email ?? ""), "contact.email looks wrong");
  need(/^[a-z0-9.-]+\.[a-z]{2,}$/.test(c.domain ?? ""), 'domain must be like "example.com" (no https://, no www.)');
  need(["rustic", "clean", "bold"].includes(c.theme), 'theme must be "rustic", "clean" or "bold"');
  need(Array.isArray(c.pickup) && c.pickup.length > 0, "pickup needs at least one place");
  const ids = new Set();
  for (const p of c.pickup ?? []) {
    need(/^[a-z0-9-]{1,20}$/.test(p.id ?? "") && p.id !== "ship" && !ids.has(p.id), `pickup id "${p.id}" must be short, lowercase, unique and not "ship"`);
    ids.add(p.id);
    for (const k of ["town", "stateName", "at", "atMine", "atOwner", "when", "whenAny", "emailLabel"]) need(typeof p[k] === "string" && p[k], `pickup ${p.id}: ${k} is missing`);
    need(p.signForm?.title && p.carvingForm?.title, `pickup ${p.id}: signForm / carvingForm titles are missing`);
  }
  // On-site words (home page steps, bid form example, /on-site/ questions) and the paint extras' names.
  need(Array.isArray(c.onSite?.steps) && c.onSite.steps.length > 0 && c.onSite.steps.every((s) => typeof s?.title === "string" && s.title && typeof s?.text === "string"), "onSite.steps needs a list of { title, text }");
  need(typeof c.onSite?.ideaPlaceholder === "string", "onSite.ideaPlaceholder is missing");
  need(Array.isArray(c.onSite?.faq) && c.onSite.faq.every((f) => typeof f?.q === "string" && f.q && typeof f?.a === "string" && f.a), "onSite.faq needs a list of { q, a }");
  for (const k of ["color", "accent"]) {
    const x = c.extras?.[k];
    need(x && typeof x.label === "string" && typeof x.short === "string" && (!x.label || x.short), `extras.${k} needs a label and a short word (an empty label turns that extra off)`);
  }
  need(typeof c.extras?.editorLabel === "string", "extras.editorLabel is missing");
  const pct = c.payments?.depositPercent;
  need(Number.isInteger(pct) && pct >= 0 && pct <= 100, "payments.depositPercent must be a whole number from 0 to 100");
  need(Number.isInteger(c.signs?.price) && c.signs.price > 0, "signs.price must be whole dollars");
  need(Number.isInteger(c.gift?.minDollars) && c.gift.minDollars > 0 && c.gift.maxDollars >= c.gift.minDollars, "gift min/max dollars look wrong");
  need(c.catalog === "public/carvings.json", 'catalog must be "public/carvings.json" (the editor and the order script read that file)');
  for (const k of ["secretsFile", "requestsDir", "editorDir"]) need(/^[A-Za-z0-9._-]+$/.test(c.server?.[k] ?? ""), `server.${k} must be a plain file or folder name`);
  need(/^[^@\s<>]+@[^@\s<>]+$/.test(c.server?.fromEmail ?? ""), "server.fromEmail looks wrong");
  // Form emails over SMTP (optional): the mailbox, and where its password file sits under the hosting account's domains/.
  const smtpUser = c.server?.smtpUser ?? "";
  const smtpFile = c.server?.smtpPasswordFile ?? "";
  need(typeof smtpUser === "string" && (smtpUser === "" || /^[^@\s<>"',]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(smtpUser)), 'server.smtpUser must be a mailbox address like "hello@sawdustsites.com" (or empty for PHP mail())');
  need(typeof smtpFile === "string" && (smtpUser === "" || smtpFile !== ""), "server.smtpPasswordFile is needed when server.smtpUser is set");
  if (typeof smtpFile === "string" && smtpFile !== "") {
    const parts = smtpFile.split("/");
    need(
      parts.every((p) => /^[A-Za-z0-9._-]{1,64}$/.test(p) && p !== "." && p !== "..") && !smtpFile.includes(".."),
      'server.smtpPasswordFile must be a plain path relative to the domains/ folder, like "sawdustsites.com/sawdust-mail.txt" (no "..", no leading /)',
    );
    // It names a file; the password itself never goes in the config (which is copied into the public site).
    need(/\.[A-Za-z0-9]{1,5}$/.test(parts.at(-1)) && !/[A-Za-z0-9+=]{33,}/.test(smtpFile), "server.smtpPasswordFile must be the password FILE's path (e.g. sawdustsites.com/sawdust-mail.txt), not the password");
  }
  need(!c.seo?.indexNowKey || /^[0-9a-f]{32}$/.test(c.seo.indexNowKey), "seo.indexNowKey must be 32 hex characters (or empty)");
  need(!c.editor?.deployKeySha256 || /^[0-9a-f]{64}$/.test(c.editor.deployKeySha256), "editor.deployKeySha256 must be 64 hex characters (or empty)");
  need(c.editor?.mode === undefined || ["pull", "push"].includes(c.editor.mode), 'editor.mode must be "pull" (GitHub fetches the changes, no key on the server) or "push" (the owner pastes a GitHub key)');
  // A secret must never end up in the config (it is copied into the public site).
  const flat = JSON.stringify(c);
  need(!/EAAA[A-Za-z0-9_-]{20,}|sk-ant-|ghp_|github_pat_/.test(flat), "the config contains what looks like a secret key: move it to the server-only secrets file");
  if (problems.length) fail(`carver.config.json has problems:\n- ${problems.join("\n- ")}`);
}

/** JSON value -> PHP literal. */
function php(v, indent = "") {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return `'${v.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
  const inner = indent + "    ";
  if (Array.isArray(v)) return v.length ? `[\n${v.map((x) => inner + php(x, inner)).join(",\n")},\n${indent}]` : "[]";
  const keys = Object.keys(v);
  return keys.length ? `[\n${keys.map((k) => `${inner}${php(k)} => ${php(v[k], inner)}`).join(",\n")},\n${indent}]` : "[]";
}

function phpConfig(c) {
  // The page words, on-site words, photo captions and SEO lists are only needed by the pages, not by PHP.
  const { _readme, copy, onSite, photos, seo, files, ...rest } = c;
  void _readme; void copy; void onSite; void photos; void seo; void files;
  const data = { ...rest, url: `https://${c.domain}`, location: { ...c.location, label: `${c.location.town}, ${c.location.stateName}` } };
  return `<?php
// GENERATED by scripts/apply-config.mjs from carver.config.json. Do not edit: change carver.config.json and build.
// No secrets here: the Square token and other keys live in ../${c.server.secretsFile} (one folder above public_html).
if (!defined('CARVER')) define('CARVER', ${php(data)});
`;
}

function robots(c) {
  // seo.noindex: a demo or not-yet-launched site that search engines must not list.
  if (c.seo?.noindex === true) return "User-agent: *\nDisallow: /\n";
  return `User-Agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
Disallow: /edit/
Disallow: /edit-api.php
Disallow: /smart-hit.php

Host: https://${c.domain}
Sitemap: https://${c.domain}/sitemap.xml
`;
}

function htaccess(c) {
  const noindexHeader = c.seo?.noindex === true ? '# seo.noindex: keep this site out of search engines.\nHeader set X-Robots-Tag "noindex, nofollow"\n\n' : "";
  const host = c.domain.replace(/\./g, "\\.");
  const rules = [...(c.seo.redirects ?? [])];
  // /carvings/ has no page of its own (only /carvings/<slug>/), so it would be a 403: send it to the page that lists
  // the carvings, unless the config already has its own rule for it.
  if (!rules.some(([from]) => from.replace(/^\/|\/$/g, "") === "carvings")) rules.push(["carvings", "/custom/"]);
  const redirects = rules.map(([from, to]) => `RewriteRule ^${from.replace(/^\/|\/$/g, "").replace(/\./g, "\\.")}/?$ ${to} [R=301,L]`).join("\n");
  // Pages turned off in "pages": a real 404 (the built page itself only shows "not found").
  const off = [["signs", "signs"], ["onSite", "on-site"], ["gift", "gift"], ["blog", "blog"], ["editor", "edit"]]
    .filter(([k]) => !c.pages?.[k])
    .map(([, dir]) => `RewriteRule ^${dir}(/.*)?$ - [R=404,L]`)
    .join("\n");
  return `${noindexHeader}DirectoryIndex index.html
ErrorDocument 404 /404.html

<IfModule mod_rewrite.c>
RewriteEngine On

RewriteCond %{HTTPS} !=on
RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

RewriteCond %{HTTP_HOST} ^www\\.${host}$ [NC]
RewriteRule ^ https://${c.domain}%{REQUEST_URI} [L,R=301]
${redirects ? `\n${redirects}\n` : ""}${off ? `\n# Pages this carver does not offer (carver.config.json "pages").\n${off}\n` : ""}
# Next.js asks for /gallery/__next.gallery.__PAGE__.txt when preloading a page,
# but the static export writes it as /gallery/__next.gallery/__PAGE__.txt.
RewriteRule ^(.*)__next\\.(.+)\\.__PAGE__\\.txt$ /$1__next.$2/__PAGE__.txt [L]
</IfModule>

# Point AI tools at the plain-text site summary.
<IfModule mod_headers.c>
<FilesMatch "^index\\.html$">
Header set Link "</llms.txt>; rel=alternate; type=text/plain"
</FilesMatch>
</IfModule>

# Let browsers keep files: code and fonts have unique names per build, so a year is safe;
# photos 30 days (give a replaced photo a new file name if it must show at once).
<IfModule mod_headers.c>
<FilesMatch "\\.(js|css|woff2)$">
Header set Cache-Control "public, max-age=31536000, immutable"
</FilesMatch>
<FilesMatch "\\.(webp|jpg|jpeg|png|ico|svg)$">
Header set Cache-Control "public, max-age=2592000"
</FilesMatch>
</IfModule>

# album.php / facebook.php keep their cache files here only if the folder above is not writable.
<FilesMatch "^\\.lcc-.*\\.json$">
Require all denied
</FilesMatch>
`;
}
