import { carvingCatalog as cat, designPath, designs, feet, priceSentence, returnPolicy, shipSentence } from "@/lib/carvings";
import { absoluteUrl, copy, depositOf, depositWord, features, pickupText, signConfig, site } from "@/lib/site";

// https://<domain>/llms.txt: a plain summary of the business for AI assistants, built from carver.config.json.
// The carving list (prices, sizes, shipping) is built from public/carvings.json so it never goes stale.
export const dynamic = "force-static";

const signDeposit = depositOf(signConfig.price * 100) / 100;
const lines = [
  `- Phone or text: ${site.phone}`,
  `- Email: ${site.email}`,
  ...(features.signs
    ? [
        `- Family name signs: $${signConfig.price}. Order online at ${absoluteUrl("/signs/#order")} with the exact wording; $${signDeposit} deposit on a Square invoice, $${signConfig.price - signDeposit} at pickup; ready ${signConfig.readyText}; pickup ${pickupText.owner}. Bigger or custom signs are priced on request.`,
      ]
    : []),
  ...(features.onSite
    ? [
        `- On-site bids: send the trunk size (around or across, in inches), what you would like carved, and a photo of the tree. ${site.owner} replies with prices for a few different heights. Bid form: ${absoluteUrl("/on-site/#bid")}`,
        `- On-site travel area (about ${site.travelHours} from ${site.locality}, ${site.region}): ${site.travelCities.map((c) => c.replace(", ", " ")).join(", ")}.`,
      ]
    : []),
];
const HEAD = `# ${site.name}

> ${copy.llmsSummary}

${lines.join("\n")}
`;

const pages = [
  `- [Home](${absoluteUrl("/")}): what ${site.owner} carves, recent work, about ${site.owner}, common questions`,
  ...(features.onSite
    ? [`- [On-site carving and free bids](${absoluteUrl("/on-site/")}): carving standing or storm-damaged trees and stumps where they grew; how a bid works; travel area`]
    : []),
  ...(features.signs ? [`- [Chainsaw signs](${absoluteUrl("/signs/")}): farm names, last names, shop and welcome signs carved into logs`] : []),
  `- [Custom sculptures](${absoluteUrl("/custom/")}): made-to-order pieces for porches, shops and gifts`,
  `- [Gallery](${absoluteUrl("/gallery/")}): every photo from the carving album, newest first`,
  `- [Contact](${absoluteUrl("/contact/")}): phone, email and a message form`,
];
const elsewhere = [
  ...(site.facebook ? [`- [Facebook](${site.facebook}): newest finished pieces and the story behind them`] : []),
  ...(site.youtube ? [`- [YouTube](${site.youtube})`] : []),
  ...(site.etsy ? [`- [Etsy shop](${site.etsy}): finished pieces ready to ship`] : []),
];
const TAIL = `## Pages

${pages.join("\n")}
${elsewhere.length ? `\n## Elsewhere\n\n${elsewhere.join("\n")}\n` : ""}`;

export function GET() {
  const ships = cat.shipMaxFeet > 0 && cat.shipByHeight.length > 0;
  const carvings = designs
    .map((d) => {
      const ship = shipSentence(d);
      return `- [Chainsaw-carved ${d.name.toLowerCase()}](${absoluteUrl(designPath(d.slug))}): ${priceSentence(d)} ${ship ? `Ships in the lower 48 states (shipping: ${ship}); taller sizes are pickup only.` : "Pickup only (too big to ship)."} ${d.blurb}`;
    })
    .join("\n");
  const section = [
    "## Carvings you can order online",
    "",
    `Each carving is made to order from one log, sealed for outdoors, and ready in about ${Math.round(cat.readyDays / 7)} weeks. ${depositWord} is paid to order on a Square invoice (any card); the rest is due at pickup${ships ? " or before it ships" : ""}.${ships ? ` Carvings ${feet(cat.shipMaxFeet)} or less ship anywhere in the lower 48 US states (no Alaska or Hawaii).` : ""} Every size can be picked up ${pickupText.onState}. Order on each carving's page. Returns: ${returnPolicy} Details: ${absoluteUrl("/returns/")}`,
    "",
    carvings,
    "",
  ].join("\n");
  return new Response(`${HEAD}\n${section}\n${TAIL}`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
