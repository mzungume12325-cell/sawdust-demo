// Places ONE real test order on the LIVE Signs form in Chrome and reports what the customer sees.
// Usage: node scripts/test-sign-order.mjs <screenshot.png>
// Creates a real Square invoice to the business's own email (contact.email in carver.config.json); cancel it in
// Square afterwards. Needs Playwright: npm i -D playwright, or set PLAYWRIGHT_PATH to an installed copy.
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_PATH || "playwright");

const config = JSON.parse(fs.readFileSync(new URL("../carver.config.json", import.meta.url), "utf8"));
if (!config.pages.signs) throw new Error("The Signs page is turned off in carver.config.json.");
const pickup = config.pickup[0];

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
await page.goto(`https://${config.domain}/signs/#order`, { waitUntil: "domcontentloaded" });
await page.waitForSelector('input[name="wording"]', { timeout: 60000 });
await page.fill('input[name="wording"]', "TEST - The Smiths");
await page.getByRole("radio", { name: pickup.signForm.title }).click();
await page.fill('input[name="name"]', `${config.business.owner} TEST`);
await page.fill('input[name="email"]', config.contact.email);
const [res] = await Promise.all([
  page.waitForResponse((r) => r.url().includes("/order.php") && r.request().method() === "POST", { timeout: 60000 }),
  page.getByRole("button", { name: /Order my sign/ }).click(),
]);
console.log("order.php said:", res.status(), await res.text());
const done = page.locator('[role="status"]');
await done.waitFor({ timeout: 30000 });
console.log("customer sees:", (await done.innerText()).replace(/\s+/g, " "));
const pay = page.getByRole("link", { name: /Pay the/ });
console.log("pay button:", (await pay.count()) ? `${await pay.innerText()} -> ${await pay.getAttribute("href")}` : "NONE");
await done.screenshot({ path: process.argv[2] || "test-order.png" });
await browser.close();
