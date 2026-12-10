// Makes the grey "Sample photo" pictures the template ships with, at the exact file names and sizes the pages use.
// Run once after cloning, or after deleting a photo: node scripts/make-placeholder-photos.mjs [--force]
// A carver's real photos replace these (put them in their files folder, see README.md). Existing files are kept
// unless --force is given.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const force = process.argv.includes("--force");

// [file under public/, width, height, label]
const photos = [
  ["photos/home-hero-800.webp", 800, 591, "Home photo"],
  ["photos/home-hero-1280.webp", 1280, 945, "Home photo"],
  ["photos/home-hero-1920.webp", 1920, 1418, "Home photo"],
  ["photos/about-700.webp", 700, 800, "About photo"],
  ["photos/about-1100.webp", 1100, 1257, "About photo"],
  ["photos/on-site-card-600.webp", 600, 800, "On-site card"],
  ["photos/on-site-card-900.webp", 900, 1200, "On-site card"],
  ["photos/on-site-hero-800.webp", 800, 1067, "On-site photo"],
  ["photos/on-site-hero-1300.webp", 1300, 1733, "On-site photo"],
  ["photos/on-site-hero.jpg", 1300, 1733, "On-site photo"],
  ["photos/custom-card-600.webp", 600, 800, "Carvings card"],
  ["photos/custom-card-900.webp", 900, 1200, "Carvings card"],
  ["photos/custom-hero-800.webp", 800, 600, "Carvings photo"],
  ["photos/custom-hero-1131.webp", 1131, 848, "Carvings photo"],
  ["photos/custom-hero.jpg", 1131, 848, "Carvings photo"],
  ["photos/signs-hero-800.webp", 800, 600, "Signs photo"],
  ["photos/signs-hero-1600.webp", 1600, 1200, "Signs photo"],
  ["photos/signs-hero.jpg", 1600, 1200, "Signs photo"],
  ["photos/carvings/sample-bear-480.webp", 480, 600, "Sample bear"],
  ["photos/carvings/sample-bear-1200.jpg", 1200, 1500, "Sample bear"],
  ["photos/carvings/sample-owl-480.webp", 480, 600, "Sample owl"],
  ["photos/carvings/sample-owl-1200.jpg", 1200, 1500, "Sample owl"],
  ["og/home.jpg", 1200, 630, "Link preview"],
  ["og/on-site.jpg", 1200, 630, "Link preview"],
  ["og/custom.jpg", 1200, 630, "Link preview"],
  ["og/signs.jpg", 1200, 630, "Link preview"],
  ["brand/logo.jpg", 800, 800, "Logo"],
  ["brand/logo-320.webp", 320, 320, "Logo"],
];

const svg = (w, h, label) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
  <rect width="100%" height="100%" fill="#8a7a6a"/>
  <rect x="${w * 0.04}" y="${h * 0.04}" width="${w * 0.92}" height="${h * 0.92}" fill="none" stroke="#f6efe4" stroke-width="${Math.max(2, w / 200)}" stroke-dasharray="${w / 40} ${w / 60}"/>
  <text x="50%" y="47%" font-family="Arial, sans-serif" font-size="${Math.round(Math.min(w, h) / 9)}" font-weight="700" fill="#f6efe4" text-anchor="middle">${label}</text>
  <text x="50%" y="${h * 0.47 + Math.min(w, h) / 7}" font-family="Arial, sans-serif" font-size="${Math.round(Math.min(w, h) / 18)}" fill="#f6efe4" text-anchor="middle">Sample photo: replace me</text>
</svg>`;

let made = 0;
for (const [rel, w, h, label] of photos) {
  const file = path.join(root, "public", rel);
  if (fs.existsSync(file) && !force) continue;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const img = sharp(Buffer.from(svg(w, h, label)));
  if (rel.endsWith(".webp")) await img.webp({ quality: 70 }).toFile(file);
  else await img.jpeg({ quality: 75 }).toFile(file);
  made++;
}

// favicon.ico: one 32x32 PNG wrapped in an ICO header (every browser reads this).
const ico = path.join(root, "public", "favicon.ico");
if (!fs.existsSync(ico) || force) {
  const png = await sharp(Buffer.from(svg(32, 32, ""))).png().toBuffer();
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(32, 6); // width
  head.writeUInt8(32, 7); // height
  head.writeUInt16LE(1, 10); // color planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(png.length, 14);
  head.writeUInt32LE(22, 18); // offset of the PNG
  fs.writeFileSync(ico, Buffer.concat([head, png]));
  made++;
}
console.log(`make-placeholder-photos: ${made} files made`);
