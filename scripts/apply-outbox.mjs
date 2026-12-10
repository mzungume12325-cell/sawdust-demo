// Phone editor, pull mode: puts the changes fetched from the server's outbox into the repository.
// Used by .github/workflows/pull-edits.yml:
//
//   node scripts/apply-outbox.mjs <folder with page-*.json>      prints {"id", "message", "files"} as JSON
//
// Each page-*.json is one answer of edit-api.php?action=outbox: {ok, id, files: [{path, base64}], summary, more}.
// Pages are applied oldest first (by id), so a newer copy of a file wins. Only these files may be written, and each
// is checked before anything is written (one bad file = nothing written, exit 1):
//   public/carvings.json             the whole price list (JSON with a "designs" list)
//   photo-sources/editor/<name>.jpg  a new photo (a JPEG, at most 4 MB)
//   content/blog/<name>.json         an approved article (JSON with a title and a body)
// "id" is the newest change number (to acknowledge after deploying), null when nothing was waiting.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// Same list as OUTBOX_PATHS in public/edit-api.php.
const ALLOWED = /^(public\/carvings\.json|photo-sources\/editor\/[a-z0-9][a-z0-9-]{0,120}\.jpg|content\/blog\/[a-z0-9][a-z0-9-]{0,120}\.json)$/;
const MAX_PHOTO = 4 * 1024 * 1024;
const MAX_JSON = 1024 * 1024;

/** Throws unless the path is one the phone editor may change. */
export function checkPath(p) {
  if (typeof p !== "string" || !ALLOWED.test(p)) throw new Error(`Not a file the phone editor may change: ${JSON.stringify(p)}`);
  return p;
}

/** Throws unless the content is what that kind of file must hold. */
export function checkContent(p, buf) {
  if (p.endsWith(".jpg")) {
    if (buf.length > MAX_PHOTO) throw new Error(`${p} is bigger than 4 MB`);
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) throw new Error(`${p} is not a JPEG`);
    return;
  }
  if (buf.length > MAX_JSON) throw new Error(`${p} is bigger than 1 MB`);
  let data;
  try {
    data = JSON.parse(buf.toString("utf8"));
  } catch {
    throw new Error(`${p} is not valid JSON`);
  }
  if (p === "public/carvings.json") {
    if (!Array.isArray(data?.designs) || !data.designs.length || !data.designs.every((d) => typeof d?.slug === "string" && d.slug)) {
      throw new Error("public/carvings.json has no list of carvings");
    }
  } else if (typeof data?.title !== "string" || typeof data?.body !== "string" || !data.title || !data.body) {
    throw new Error(`${p} is not an article (title and body)`);
  }
}

function decode(p, b64) {
  if (typeof b64 !== "string" || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new Error(`${p}: the file did not arrive whole`);
  return Buffer.from(b64, "base64");
}

/** The commit message: "Phone editor: Changed Owl, Added Bear" (at most 6 lines named). */
export function message(summary) {
  const lines = [...new Set(summary.filter((s) => typeof s === "string" && s.trim()).map((s) => s.replace(/\s+/g, " ").trim()))];
  if (!lines.length) return "Phone editor: changes from the website";
  return `Phone editor: ${lines.slice(0, 6).join(", ")}${lines.length > 6 ? ", and more" : ""}`;
}

/**
 * Checks the pages and returns what to write: { id, message, files: Map(path => Buffer) }. Pages may come in any
 * order; they are used oldest first.
 */
export function plan(pages) {
  const used = pages
    .map((pg) => {
      if (!pg || pg.ok !== true || !(pg.id === null || Number.isInteger(pg.id)) || !Array.isArray(pg.files ?? [])) throw new Error("An outbox answer is not in the expected shape");
      return pg;
    })
    .filter((pg) => pg.id !== null)
    .sort((a, b) => a.id - b.id);
  const files = new Map();
  const summary = [];
  for (const pg of used) {
    for (const f of pg.files ?? []) {
      const p = checkPath(f?.path);
      const buf = decode(p, f.base64);
      checkContent(p, buf);
      files.delete(p);
      files.set(p, buf);
    }
    summary.push(...(Array.isArray(pg.summary) ? pg.summary : []));
  }
  const id = used.length ? used[used.length - 1].id : null;
  return { id, message: message(summary), files };
}

/** Writes the planned files under dir (the repository). Returns the paths written. */
export function write(dir, files) {
  const base = path.resolve(dir);
  for (const [p, buf] of files) {
    const to = path.resolve(base, checkPath(p));
    if (!to.startsWith(base + path.sep)) throw new Error(`${p} is outside the repository`);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.writeFileSync(to, buf);
  }
  return [...files.keys()];
}

/** Reads every page-*.json in the folder. */
export function readPages(folder) {
  return fs
    .readdirSync(folder)
    .filter((f) => /^page-\d+\.json$/.test(f))
    .map((f) => JSON.parse(fs.readFileSync(path.join(folder, f), "utf8")));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const folder = process.argv[2];
  if (!folder) {
    console.error("Usage: node scripts/apply-outbox.mjs <folder with page-*.json>");
    process.exit(1);
  }
  try {
    const { id, message: msg, files } = plan(readPages(folder));
    const written = id === null ? [] : write(root, files);
    process.stdout.write(JSON.stringify({ id, message: msg, files: written }) + "\n");
  } catch (e) {
    console.error(`apply-outbox: ${e.message}. Nothing was written.`);
    process.exit(1);
  }
}
