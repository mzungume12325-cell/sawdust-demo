// Sets up a new carver's website: copies this template into a new folder and applies their config.
//
//   node scripts/new-carver.mjs <folder> <config.json> [--copy-node-modules]
//
// <config.json> is a filled-in copy of carver.config.json. If it has "files": "<folder>", that folder (next to the
// config file) holds the carver's own photos, price list, sign photos and so on, laid out like the site
// (public/photos/..., public/carvings.json, data/signs.json, ...). They replace the template's sample files.
// Afterwards: cd <folder>, npm ci (unless --copy-node-modules), npm run build, check out/, deploy (README.md).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const template = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const copyModules = process.argv.includes("--copy-node-modules");
if (args.length !== 2) {
  console.error("Usage: node scripts/new-carver.mjs <new folder> <config.json> [--copy-node-modules]");
  process.exit(1);
}
const dest = path.resolve(args[0]);
const config = path.resolve(args[1]);
if (!fs.existsSync(config)) {
  console.error(`No config file at ${config}`);
  process.exit(1);
}
if (fs.existsSync(dest) && fs.readdirSync(dest).length) {
  console.error(`${dest} already exists and is not empty. Pick a new folder.`);
  process.exit(1);
}
if (dest.startsWith(template + path.sep)) {
  console.error("Make the new site outside the template folder.");
  process.exit(1);
}

// Everything except build output, installed packages, git history and the examples (other carvers' files).
const skip = new Set(["node_modules", ".next", "out", ".git", "examples", "tsconfig.tsbuildinfo", "next-env.d.ts"]);
fs.mkdirSync(dest, { recursive: true });
for (const name of fs.readdirSync(template)) {
  if (skip.has(name) || name.startsWith("live-backup-")) continue;
  fs.cpSync(path.join(template, name), path.join(dest, name), { recursive: true });
}
if (copyModules && fs.existsSync(path.join(template, "node_modules"))) {
  console.log("Copying node_modules (a minute or two)...");
  fs.cpSync(path.join(template, "node_modules"), path.join(dest, "node_modules"), { recursive: true });
}

// The new site's own copy of apply-config makes the config its carver.config.json and brings in its files.
execFileSync(process.execPath, [path.join(dest, "scripts", "apply-config.mjs"), config], { stdio: "inherit" });

console.log(`
Ready: ${dest}
Next:
  cd "${dest}"
  ${copyModules ? "" : "npm ci\n  "}npm test
  npm run build        (the finished site is in out/)
Then follow "Put it online" in README.md.`);
