// Refreshes data/album.json from the Google Photos album (links.googlePhotosAlbum in carver.config.json) before a build.
// No album in the config: data/album.json stays as it is (an empty list when missing) and the build goes on.
// If the album can't be read (offline, Google changed the page), the existing
// snapshot is kept and the build continues: the live site still loads the
// current list from /album.php.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseAlbumHtml } from "./album-parse.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const config = JSON.parse(fs.readFileSync(path.join(root, "carver.config.json"), "utf8"));
const ALBUM_URL = config.links?.googlePhotosAlbum ?? "";
const out = path.join(root, "data", "album.json");

if (!ALBUM_URL) {
  if (!fs.existsSync(out)) {
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, "[]\n");
  }
  console.log("sync-album: no album in carver.config.json, skipped");
  process.exit(0);
}

try {
  const res = await fetch(ALBUM_URL, { headers: { "user-agent": "Mozilla/5.0", "accept-language": "en-US" } });
  if (!res.ok) throw new Error(`album page returned ${res.status}`);
  const entries = parseAlbumHtml(await res.text());
  if (entries.length === 0) throw new Error("no photos found in the album page");
  const before = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")).length : 0;
  fs.writeFileSync(out, JSON.stringify(entries, null, 1) + "\n");
  console.log(`sync-album: ${entries.length} photos (was ${before})`);
} catch (err) {
  if (!fs.existsSync(out)) throw err;
  console.warn(`sync-album: kept the existing snapshot (${err.message})`);
}
