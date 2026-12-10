// The weekly website helper. GitHub runs it every Monday morning (.github/workflows/smart-weekly.yml).
//
// What it does:
//   1. Reads the price list, the facts it may use (content/smart-facts.json) and the articles already published.
//   2. Asks the website for last month's visit counts and what the owner did with earlier drafts.
//   3. Asks Claude for this week's draft: one local article, one Facebook post, a tip, and a description for any
//      new carving. The visit report itself is made here from the counted numbers, not written by Claude.
//   4. Checks the draft (lengths, carving names, and that every price in it is on the price list).
//   5. Leaves the draft on the website, where the owner approves or skips each part in /edit/. They get an email.
// Nothing is published by this script.
//
// Needs: ANTHROPIC_API_KEY (the Claude API key) and DEPLOY_KEY (the same key the publish job uses).
// Try it without sending anything:  node scripts/smart-weekly.mjs --print
// Try it without Claude or the website:  node scripts/smart-weekly.mjs --print --fixture some-draft.json --stats some-stats.json
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { checkDraft, draftSchema, makeReport, systemPrompt, userPrompt } from "./smart-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), "utf8"));
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? null : process.argv[i + 1] ?? "";
};
const printOnly = process.argv.includes("--print");

const facts = read("content/smart-facts.json");
const catalog = read("public/carvings.json");
const blogDir = path.join(root, "content", "blog");
const posts = fs.readdirSync(blogDir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(blogDir, f), "utf8")));
const api = `${facts.website}/edit-api.php`;
const MODEL = "claude-opus-5-5";

async function site(action, body) {
  const res = await fetch(`${api}?action=${action}`, {
    method: body ? "POST" : "GET",
    headers: { "X-Deploy-Key": process.env.DEPLOY_KEY ?? "", "User-Agent": "carver-site-weekly-helper", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error(`The website did not accept "${action}" (${res.status}): ${json?.error ?? "no answer"}`);
  return json;
}

/** One request to Claude. Returns the draft as an object. `fix` is the list of problems from a first try. */
async function askClaude(client, prompt, earlier, fix) {
  // A second try is one fresh message: the same facts, the first draft, and what was wrong with it.
  const content =
    earlier && fix
      ? `${prompt}\n\nYOUR FIRST DRAFT:\n${JSON.stringify(earlier)}\n\nThat draft has these problems. Fix them and send the whole draft again:\n${fix.map((p) => `- ${p}`).join("\n")}`
      : prompt;
  const messages = [{ role: "user", content }];
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: systemPrompt,
    messages,
    output_config: { format: { type: "json_schema", schema: draftSchema } },
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined to write this week's draft.");
  if (response.stop_reason === "max_tokens") throw new Error("Claude's answer was cut off before it finished.");
  const text = response.content.find((b) => b.type === "text")?.text ?? "";
  console.log(`Claude used ${response.usage.input_tokens} tokens in and ${response.usage.output_tokens} out.`);
  return JSON.parse(text);
}

async function main() {
  const fixture = arg("--fixture");
  const statsFile = arg("--stats");
  if (!fixture && !process.env.ANTHROPIC_API_KEY) {
    // Not an error: the helper is simply not switched on until the owner adds their Claude API key.
    console.log("No ANTHROPIC_API_KEY yet, so the weekly helper did not run. Add it under the repository's Settings, Secrets and variables, Actions.");
    return;
  }
  if (!statsFile && !process.env.DEPLOY_KEY) throw new Error("DEPLOY_KEY is missing, so the visit counts cannot be read.");

  const stats = statsFile ? JSON.parse(fs.readFileSync(statsFile, "utf8")) : await site("smart-stats");
  const report = makeReport(stats.days);
  const prompt = userPrompt({ facts, catalog, report, state: stats.state, posts, today: stats.today });

  let draft;
  if (fixture) draft = JSON.parse(fs.readFileSync(fixture, "utf8"));
  else {
    const client = new Anthropic();
    draft = await askClaude(client, prompt);
    const problems = checkDraft(draft, { catalog, facts, posts });
    if (problems.length) {
      console.log(`First draft had problems, asking once more:\n${problems.join("\n")}`);
      draft = await askClaude(client, prompt, draft, problems);
    }
  }
  const problems = checkDraft(draft, { catalog, facts, posts });
  if (problems.length) throw new Error(`The draft was not sent to the owner because of these problems:\n${problems.join("\n")}`);

  // Only carvings that are really new get a listing, whatever came back.
  const fresh = new Set(catalog.designs.map((d) => d.slug).filter((s) => !(stats.state.listed ?? []).includes(s)));
  const out = { week: stats.today, report, summary: draft.summary, tip: draft.tip, facebook: draft.facebook, article: draft.article, listings: (draft.listings ?? []).filter((l) => fresh.has(l.slug)) };

  if (printOnly) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  const saved = await site("smart-draft", out);
  console.log(`Draft ${saved.id} is waiting for the owner at ${facts.website}/edit/`);
}

main().catch((error) => {
  if (error instanceof Anthropic.AuthenticationError) console.error("The Claude API key was not accepted. Check the ANTHROPIC_API_KEY secret.");
  else if (error instanceof Anthropic.RateLimitError) console.error("Claude is busy or the account is out of credit. Check billing at platform.claude.com, then run this again.");
  else if (error instanceof Anthropic.APIError) console.error(`Claude API error ${error.status}: ${error.message}`);
  else console.error(error.message);
  process.exit(1);
});
