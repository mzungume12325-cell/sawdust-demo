# Sawdust Sites: chainsaw carver website template

A ready-made website for a chainsaw carver, built from Luca Chainsaw Carving's site (lucachainsawcarving.com).
Everything that is about one carver lives in **one file, `carver.config.json`**, plus their photos and price list.
The site is a static Next.js export (`out/`) with small PHP scripts for the forms, hosted on Hostinger shared hosting.

What a carver gets: home page, gallery (from a Google Photos album), carvings to order online with a Square
deposit invoice, a page per carving (Google Shopping ready), and optional pages: family name signs, on-site
carving bids, gift certificates, a blog, and a phone editor (/edit/) for their price list.

- `carver.config.json` is a clearly fake sample ("Sample Carver", Your Town, 555-0100, example.com) with two
  sample carvings and grey "Sample photo" pictures, so the template builds and can be shown.
- `examples/luca.config.json` + `examples/luca-files/` are Luca's real settings and photos: the proof that the
  template rebuilds his site page for page.

## Set up a new carver (step by step)

1. **Copy the sample config** somewhere outside this folder, e.g. `C:/carvers/smith/smith.config.json`, and fill it
   in with the carver (see "What the config controls" below). Only write things the carver told you or that are on
   their current site. **Never make up reviews, customers, numbers or stories**: leave a field empty instead
   (`yearsCarving: ""` hides that number, empty links hide their buttons).
2. **Collect their files** in a folder next to the config, e.g. `C:/carvers/smith/smith-files/`, laid out like the
   site, and set `"files": "smith-files"` in the config:
   - `public/photos/` home, about, on-site, signs and carvings photos, same names and sizes as the samples
     (run `node scripts/make-placeholder-photos.mjs` here to see the list; WebP quality ~78)
   - `public/photos/carvings/<slug>-480.webp` (480x600) and `<slug>-1200.jpg` (1200x1500) for each carving
   - `public/brand/logo.jpg` (800x800) and `logo-320.webp`, `public/og/*.jpg` (1200x630 link previews),
     `public/favicon.ico`
   - `public/carvings.json` their carvings and prices (same shape as the sample)
   - `data/signs.json` + `public/photos/signs/<slug>-600.webp`/`-1600.webp` (finished signs; empty list hides it)
   - `data/reviews.json` only real reviews copied word for word from their Google profile (empty = section hidden)
   - `content/smart-facts.json` true facts the weekly helper may use (optional)
3. **Make the site:** `node scripts/new-carver.mjs C:/sites/smith C:/carvers/smith/smith.config.json`
   (add `--copy-node-modules` to skip `npm ci`). It copies the template, puts their files in, and writes the
   generated files.
4. **Build and check:** in the new folder run `npm ci`, `npm test`, `npm run typecheck`, `npm run build`.
   Open `out/` with any static server and click through it on a phone and a computer. The build prints a warning
   while the sample phone, email or domain are still there.
5. **Put it online** (below), then do the **after launch checklist**.

To change something later: edit `carver.config.json` in the carver's folder and run `npm run build` again.

## What the config controls

| Section | What it is |
| --- | --- |
| `business` | name, the name used to sign emails, owner's first name, tagline, description, years carving (empty = hidden), price range |
| `location` | town, state code and name, map position (latitude/longitude), time zone for emails and invoices |
| `contact`, `domain` | phone, email, website address without https:// or www |
| `links` | Facebook (Page and share link), YouTube, Etsy, Google Photos album, Google reviews link, Venmo handle. Empty = left off the site |
| `theme` | `rustic` (dark wood and orange), `clean` (slate and green, no capitals), `bold` (black, white and red) |
| `pages` | turn `signs`, `onSite`, `gift`, `blog`, `editor` on or off. Off = not linked, not in the sitemap or feeds, a real 404 |
| `travel` | on-site travel time and radius, area sentences, states and cities (structured data and the on-site page), bid form example town |
| `pickup` | one or more pickup places with the short phrases used in sentences and forms (see the sample) |
| `payments` | deposit percent (50 = "half"), thank-you code value |
| `signs` | sign price, letters included, price per extra letter, most letters online, days to make it, "within 2 weeks" wording |
| `gift` | smallest and largest gift certificate, quick amounts, link preview picture |
| `catalog` | always `public/carvings.json` (carvings, prices, sizes, extras, shipping by height, days to make) |
| `titleNames` | other names for page titles and feeds, e.g. `"Owl, wings out": "Owl with wings out"` |
| `onSite` | on-site words: the numbered bid steps on the home page, the example in the bid form's idea box, the questions on /on-site/ |
| `extras` | names of the two paid paint extras (`"eagle": true` carvings in `carvings.json` get them, priced by `colored` and `eagleWhite`); empty label = not offered; the editor's tick box wording |
| `photos` | alt texts, sizes and crop of the page photos, the sign card photos |
| `copy` | the page words that are personal: headlines, about text, return policy, price rule for custom work, AI summary. `{town}`, `{phone}`, `{owner}`... are filled in |
| `seo` | keywords, "knows about", IndexNow key, redirects from their old site (`/carvings/` always goes to `/custom/` unless a redirect here says otherwise) |
| `server` | sender address for form emails, the mailbox they are sent through (`smtpUser`, `smtpPasswordFile`, see "Form emails"), and the names of the private file/folders above public_html |
| `editor` | `mode` (`"pull"`: GitHub fetches saved changes every 10 minutes, no key on the server; `"push"`: the owner pastes a GitHub key), GitHub repo and branch, sha256 of the deploy key |
| `files` | folder with the carver's own files (used by `new-carver.mjs`) |

Generated from the config on every build (`scripts/apply-config.mjs`, don't edit by hand):
`public/carver-config.php` (settings for the PHP scripts), `public/robots.txt`, `public/.htaccess`, the IndexNow key
file, the header of `content/smart-facts.json`, the deploy address in `.github/workflows/publish.yml`, and the
address and schedule in `.github/workflows/pull-edits.yml`.

## Secrets (never in the config, git, or chat)

The Square token lives only on the server, one folder **above** `public_html`, in the file named by
`server.secretsFile` (default `site-secrets.php`):

```php
<?php return ['square_token' => 'EAAA…', 'square_location' => 'L…', 'square_env' => 'production'];
```

Without it the forms still work and the carver sends invoices by hand. Square token needs: Customers read/write,
Orders write, Invoices read/write (a personal Production access token has full access). Check it with
`https://<domain>/order.php?check=1` (answers yes/no only; needs the Signs page on).

### Connect your Square (the carver does it themselves)

The easy way: the carver connects their own Square on `https://<domain>/setup-square.php`. Nobody emails a key and
nobody edits a file.

1. Run `node scripts/make-setup-code.mjs`. It prints a one-time code like `ABCD-EFGH-JKLM-NPQR`.
2. In hPanel's File Manager, make a file `site-setup-code.txt` in the folder **above** `public_html`
   (`domains/<domain>/`) with just the code in it. Never put it in git or the config.
3. Give the carver the code by phone or in person and send them to `https://<domain>/setup-square.php`.
4. They type the code, paste their Square token, pick their Square location, and the page writes the token and
   location into the secrets file above (keeping anything else in it, permissions 0600). Then it deletes the code
   file and turns itself off (404). Without the code file the page is always a 404. Five wrong codes an hour from
   one address and it stops answering for that hour. To connect again later, make a new code.

Tests: `npm run test:php` (needs php-wasm; set `PHP_WASM_DIR` to a `node_modules` folder that has `@php-wasm/node`
and `@php-wasm/universal`, otherwise the test is skipped). Square is not called in tests.

**What to tell the carver** (the same guide is on `setup-square.php?help`):

1. Go to **developer.squareup.com** and **sign in** with your normal Square email and password (the same login as
   your Square app). It costs nothing.
2. **Create an application.** Any name is fine, for example "My website". If Square asks what you are building, any
   answer is fine.
3. Open the application and choose **Credentials** on the left.
4. At the top, switch from **Sandbox** to **Production** (Sandbox is only for testing).
5. In the **Production Access token** box, tap **Show** and copy the whole token (not the Application ID, which
   starts with `sq0idp-`).
6. Paste it **only** into the setup page. It works like a password to your Square account: never email or text it to
   anyone, including whoever built your website.

(Checked against Square's developer docs, "Access tokens" and "Create an account and application", December 2026.)
Orders and form messages are saved in `server.requestsDir` and the editor's files in `server.editorDir`, both next
to `public_html`, so they survive deploys.

## Form emails (so they don't land in spam)

Every email the site sends (contact and bid form, sign/carving/gift orders, thank-you and gift codes, editor codes)
goes through `site_mail()` in `public/site-common.php`. Plain PHP `mail()` on Hostinger is filed as spam, so:

- `server.smtpUser`: a real mailbox to send through, e.g. `"hello@sawdustsites.com"` (carver sites on the same
  hosting account share it). Emails then come from "<Business name> website <smtpUser>", Reply-To the buyer as before,
  to `contact.email`. Empty = plain `mail()` from `server.fromEmail` (as before).
- `server.smtpPasswordFile`: where that mailbox's password sits on the server, relative to the hosting account's
  `domains/` folder, e.g. `"sawdustsites.com/sawdust-mail.txt"` (a file holding only the password, put there in
  hPanel's File Manager; never in git, the config or chat).

It uses SMTP over SSL (smtp.hostinger.com:465). If the file is missing or SMTP fails, the email still goes out with
`mail()` and a short line (never the password) is added to `mail-errors.txt` in `server.requestsDir`.

## Put it online (Hostinger)

1. In hPanel: add the domain to the hosting plan, turn on SSL, and add the SPF record for Hostinger mail (so form
   emails arrive). Create the `server.fromEmail` mailbox or alias. With `server.smtpUser` set, check the mailbox
   password file named by `server.smtpPasswordFile` is there (see "Form emails").
2. If a site is already there, **back it up first**: `node scripts/mirror-live.mjs live-backup-YYYY-MM-DD`.
3. `npm run build`, zip the **contents** of `out/` (including the hidden `.htaccess`), upload the zip into
   `public_html` in the File Manager, and extract it there (or "deploy static site archive"). This replaces the
   whole site.
4. Connect Square: make a setup code and let the carver use `setup-square.php` (see above), or put the secrets file
   above `public_html` by hand.
5. Gift certificates and thank-you codes: add a cron job in hPanel every 10 minutes:
   `php ~/domains/<domain>/public_html/thanks.php`.
6. Test: send the contact form, place a test sign or carving order to your own email, then cancel the test invoice
   in Square.

## After launch checklist

- **Google Search Console:** add the domain property (DNS TXT record), submit `https://<domain>/sitemap.xml`,
  request indexing for the home page and the carving pages.
- **Google Business Profile:** same name, phone and town as the config; put the reviews link in `links.googleReviews`.
- **Google Merchant Center:** add the business, verify the website (Search Console link), set shipping
  ("lower 48", by price) and return policy (`/returns/`), add `https://<domain>/merchant-feed.txt` as a scheduled feed.
- **Meta Commerce Manager (optional):** add `https://<domain>/meta-feed.txt` as a scheduled data feed.
- **IndexNow (optional):** put a 32-character hex key in `seo.indexNowKey`, rebuild, ping api.indexnow.org.

## The phone editor (/edit/)

The carver changes carvings and prices from their phone (and approves the weekly helper's articles). How a save
reaches the website is set by `editor.mode`:

- **`"pull"` (the default, no GitHub key anywhere on the web server).** A save is checked and kept in an outbox in
  the private `server.editorDir` folder above `public_html`. Every 10 minutes `.github/workflows/pull-edits.yml`
  asks `edit-api.php?action=outbox` (with the `DEPLOY_KEY` secret) whether anything is waiting; if so it writes the
  files into the repo (only `public/carvings.json`, `photo-sources/editor/*.jpg`, `content/blog/*.json`, checked by
  `scripts/apply-outbox.mjs`), commits "Phone editor: ..." to `main` with the workflow's own token, tests, builds,
  sends the site to `action=deploy`, and only then calls `action=ack`, which clears those changes from the outbox.
  If the tests or build fail, nothing is deployed or acknowledged: the commit stays on `main` to be fixed and the
  next run tries again. The editor says changes go live "in about 10 minutes" and shows what is still waiting.
  When nothing is waiting a run is one small job (no checkout, no npm).
- **`"push"` (older sites, e.g. Luca's).** The carver pastes a fine-grained GitHub key (Contents: read and write,
  only this repo) once in the editor; each save commits at once and `publish.yml` builds and deploys in ~3 minutes.

### Set up (pull mode)

1. Create a **private** repo for the site in the site owner's GitHub account and push the site to `main`:
   `gh repo create <owner>/<repo> --private --source . --push`. Set `editor.githubRepo` and `editor.branch` (`main`).
2. Make the deploy key and store it **only** as a repo secret (bash):
   `KEY=$(openssl rand -hex 32); printf %s "$KEY" | gh secret set DEPLOY_KEY -R <owner>/<repo>; printf %s "$KEY" | sha256sum`
   Put the printed sha256 (64 hex characters, not the key) in `editor.deployKeySha256`, then `unset KEY`.
   Empty = the server refuses outbox, ack and deploy.
3. `npm run build` and deploy `out/` by hand once (see "Put it online"). This also writes the site address and the
   10-minute schedule into `pull-edits.yml` (the schedule is only there when `pages.editor` is on, `editor.mode` is
   `"pull"` and the domain is not the sample `example.com`); commit and push that.
4. Check it: in the repo's Actions tab run "Phone editor changes" by hand. It should end green with "Nothing waiting."
5. The carver opens `https://<domain>/edit/`, asks for a code (emailed to `contact.email`) and chooses a password of
   at least 10 characters. Never type or see their password for them. No GitHub key is needed from the carver.
6. Rule: `main` must always be what is live, and edit `public/carvings.json` in git only when nothing is waiting in
   the outbox: the next editor change sends the whole price list as the server has it.

Note: on a private repo every scheduled run counts at least one minute against the account's GitHub Actions
minutes (about 4,300 a month per site at every 10 minutes, plus builds).

### Push mode instead

Set `"mode": "push"`, do steps 1 to 3 above (deploys still use `DEPLOY_KEY`), then the carver makes the GitHub key
and pastes it once in the editor.

The weekly helper (`.github/workflows/smart-weekly.yml`) needs the carver's own Claude API key as the
`ANTHROPIC_API_KEY` repo secret; without it it does nothing. It may only say what is in the price list and
`content/smart-facts.json`, and nothing is published until the carver approves it in /edit/.

## Work on the template

```bash
npm ci
npm run dev          # http://localhost:3000 (PHP parts don't run locally; snapshots are used)
npm test             # price list, album/Facebook readers, weekly helper, config checks, editor outbox files
npm run test:php     # Connect your Square, form emails (SMTP + mail() fallback), phone editor (outbox/ack, push), in php-wasm
npm run typecheck
npm run build        # applies the config, refreshes the album snapshot, writes out/
```

Prove Luca's site still comes out the same after a change:
`node scripts/new-carver.mjs ../luca-check examples/luca.config.json --copy-node-modules`, build there, and compare
`out/` with a build of lucachainsawcarving.com.

Notes: photos are cached by browsers for 30 days, so a changed photo needs a new file name. The PHP scripts and
their Node twins (`scripts/album-parse.mjs`, `scripts/facebook-parse.mjs`) must stay in step. LiteSpeed: no `<If>`
blocks or escaped quotes in `.htaccess` `Header` values.
