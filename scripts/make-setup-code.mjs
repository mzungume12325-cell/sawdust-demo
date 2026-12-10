// Makes the one-time setup code that switches on the "Connect your Square" page (public/setup-square.php).
//
//   node scripts/make-setup-code.mjs                 prints a new code and where to put it
//   node scripts/make-setup-code.mjs --out <folder>  also writes <folder>/site-setup-code.txt (a folder OUTSIDE this repo)
//
// The code never goes into git or the config. Put it in a file named site-setup-code.txt in the folder ONE LEVEL
// ABOVE public_html on the server (next to the secrets file), then give the code to the carver (by phone or in
// person is best). The page deletes the file itself once Square is connected; without the file the page is a 404.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FILE_NAME = "site-setup-code.txt"; // same name as SETUP_CODE_FILE in public/setup-square.php
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

export function makeCode(groups = 4, size = 4) {
  const out = [];
  for (let g = 0; g < groups; g++) {
    let s = "";
    for (let i = 0; i < size; i++) s += alphabet[crypto.randomInt(alphabet.length)];
    out.push(s);
  }
  return out.join("-"); // 16 characters from 31: about 79 bits, with 5 wrong tries an hour allowed
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const code = makeCode();
  const i = process.argv.indexOf("--out");
  let config = {};
  try {
    config = JSON.parse(fs.readFileSync(path.join(root, "carver.config.json"), "utf8"));
  } catch {
    // no config: the domain is just left out of the instructions
  }
  const domain = config.domain ?? "<domain>";
  console.log(`Setup code: ${code}\n`);
  if (i > -1) {
    const dir = path.resolve(process.argv[i + 1] ?? "");
    if (!process.argv[i + 1] || !fs.existsSync(dir)) {
      console.error(`--out needs an existing folder.`);
      process.exit(1);
    }
    if ((dir + path.sep).startsWith(root + path.sep)) {
      console.error("Refusing to write the code inside the website folder (it could end up in git or on the public site).");
      process.exit(1);
    }
    fs.writeFileSync(path.join(dir, FILE_NAME), code + "\n", { mode: 0o600 });
    console.log(`Wrote ${path.join(dir, FILE_NAME)}. Upload it to the server as described below, then delete this copy.\n`);
  }
  console.log(`1. On the server, make a file named ${FILE_NAME} in the folder ONE LEVEL ABOVE public_html
   (on Hostinger: File Manager, domains/${domain}/, next to public_html) containing just the code.
2. Give the code to the carver by phone or in person, and send them to https://${domain}/setup-square.php
   It walks them through getting their Square token (https://${domain}/setup-square.php?help).
3. Once they connect Square, the page deletes the file and turns itself off. To redo it later, make a new code.
Never put this code in git, the config, or an email together with the page address.`);
}
