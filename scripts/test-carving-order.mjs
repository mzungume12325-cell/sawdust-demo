// Places ONE real test carving order on the LIVE Carvings page in Chrome: the first carving in public/carvings.json,
// picked up at the first pickup place, invoice to the business's own email (contact.email in carver.config.json).
// Cancel the test invoice in Square after.
// SHIP=1 instead ships the first carving that can ship, at its smallest size, to a test address
// (SHIP_STREET, SHIP_CITY, SHIP_STATE, SHIP_ZIP; the defaults are clearly fake).
// Usage: node scripts/test-carving-order.mjs <screenshot.png>
// Needs Playwright: npm i -D playwright, or set PLAYWRIGHT_PATH to an installed copy.
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const config = JSON.parse(fs.readFileSync(new URL("../carver.config.json", import.meta.url), "utf8"));
const catalog = JSON.parse(fs.readFileSync(new URL("../public/carvings.json", import.meta.url), "utf8"));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
await page.goto(`https://${config.domain}/custom/#order`, { waitUntil: "domcontentloaded" });
const form = page.locator("#order form");
await form.waitFor({ timeout: 60000 });
if (process.env.SHIP) {
  const d = catalog.designs.find((x) => (x.sizes ? x.sizes[0].h : x.min) <= catalog.shipMaxFeet);
  if (!d) throw new Error("No carving is small enough to ship.");
  await form.getByRole("button", { name: new RegExp(esc(d.name)) }).click();
  // The form starts in the middle of the sizes: step down to the smallest.
  const shorter = form.getByRole("button", { name: "Shorter" });
  while (await shorter.isEnabled().catch(() => false)) await shorter.click();
  await form.getByRole("radio", { name: /Ship it/ }).click();
  await form.locator('input[name="street"]').fill(process.env.SHIP_STREET || "123 Main St");
  await form.locator('input[name="city"]').fill(process.env.SHIP_CITY || config.location.town);
  await form.locator('select[name="state"]').selectOption(process.env.SHIP_STATE || config.location.state);
  await form.locator('input[name="zip"]').fill(process.env.SHIP_ZIP || "00000");
} else {
  const d = catalog.designs[0];
  await form.getByRole("button", { name: new RegExp(esc(d.name)) }).click();
  await form.getByRole("radio", { name: new RegExp(esc(config.pickup[0].carvingForm.title)) }).click();
}
await form.locator('input[name="name"]').fill(`${config.business.owner} TEST`);
await form.locator('input[name="email"]').fill(config.contact.email);
const [res] = await Promise.all([
  page.waitForResponse((r) => r.url().includes("/carve-order.php") && r.request().method() === "POST", { timeout: 60000 }),
  form.getByRole("button", { name: /Order my carving|Order \d+ carvings/ }).click(),
]);
console.log("carve-order.php said:", res.status(), await res.text());
const done = page.locator('[role="status"]');
await done.waitFor({ timeout: 30000 });
console.log("customer sees:", (await done.innerText()).replace(/\s+/g, " "));
const pay = page.getByRole("link", { name: /Pay the/ });
console.log("pay button:", (await pay.count()) ? `${await pay.innerText()} -> ${await pay.getAttribute("href")}` : "NONE");
await done.screenshot({ path: process.argv[2] || "test-carving-order.png" });
await browser.close();
