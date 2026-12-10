// Makes the two site sizes (480x600 webp, 1200x1500 jpg) for every photo added through the editor.
// Source: photo-sources/editor/<name>.jpg  ->  public/photos/carvings/e/<name>-480.webp and <name>-1200.jpg
// Runs before every build (see package.json). Photos that are already made are skipped.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const src = path.join(root, "photo-sources", "editor");
const out = path.join(root, "public", "photos", "carvings", "e");
fs.mkdirSync(out, { recursive: true });

let made = 0;
for (const file of fs.existsSync(src) ? fs.readdirSync(src) : []) {
  if (!file.endsWith(".jpg")) continue;
  const base = file.slice(0, -4);
  const small = path.join(out, `${base}-480.webp`);
  const big = path.join(out, `${base}-1200.jpg`);
  const input = path.join(src, file);
  if (!fs.existsSync(small)) {
    await sharp(input).rotate().resize(480, 600, { fit: "cover" }).webp({ quality: 80 }).toFile(small);
    made++;
  }
  if (!fs.existsSync(big)) {
    await sharp(input).rotate().resize(1200, 1500, { fit: "cover" }).jpeg({ quality: 82, mozjpeg: true }).toFile(big);
    made++;
  }
}
console.log(`make-carving-photos: ${made} new files`);
