"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { extras, pickups, site } from "@/lib/site";
import { buttonClass } from "./ui";
import { codeHint, useCodeValue } from "@/lib/codes";
import {
  basePrice,
  canAccent,
  canColor,
  canShip,
  carvingCatalog as cat,
  designs,
  feet,
  findDesign,
  heightsFor,
  itemDetail,
  itemName,
  itemProblem,
  itemTotal,
  money,
  newItem,
  orderTotals,
  priceShort,
  setSizeOf,
  shippingCents,
  shipStates,
  type CarvingItem,
  type SignChoice,
} from "@/lib/carvings";

// Custom page: order one or more carvings (design, height in half feet, sign words, extras), then pickup or
// shipping. Sent to /carve-order.php, which re-checks every price from public/carvings.json, saves the order,
// emails the owner and (with Square connected) sends one Square invoice: the deposit now, the rest at pickup / before shipping.
// The carving being set up counts as part of the order; "Add another carving" files it in the list above.

// A pickup place id from carver.config.json "pickup", or "ship".
type GetIt = string;
const firstPickup = pickups[0].id;
const weeks = Math.round(cat.readyDays / 7);
const shipsAtAll = cat.shipMaxFeet > 0 && cat.shipByHeight.length > 0;
type Result = { invoiceUrl?: string; orderId?: string; total?: number; deposit?: number; balance?: number; secondHalf?: string };

const input =
  "mt-1 min-h-12 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 text-ink outline-none ring-blaze/30 focus:ring-2";
const label = "block text-sm font-semibold text-char";
const pill = (on: boolean) =>
  `min-h-11 rounded-full border-[1.5px] px-4 text-sm font-bold transition-colors ${
    on ? "border-pine bg-pine text-paper" : "border-ink/20 bg-paper text-ink hover:border-ink/40"
  }`;

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-blaze text-sm font-bold text-paper">{n}</span>
        <span className="display text-[26px] uppercase leading-none">{title}</span>
      </h3>
      {children}
    </section>
  );
}

function Check({ on, onChange, title, sub, price }: { on: boolean; onChange: (v: boolean) => void; title: string; sub?: string; price: string }) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-[14px] border bg-paper px-3.5 py-3 ${on ? "border-[2.5px] border-pine" : "border-ink/15"}`}
    >
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="size-5 accent-[#2f4a3a]" />
      <span className="flex-1">
        <span className="block text-[15px] font-bold">{title}</span>
        {sub && <span className="block text-xs text-mute">{sub}</span>}
      </span>
      <span className="font-bold text-pine">{price}</span>
    </label>
  );
}

export function CarvingOrderForm() {
  const [cart, setCart] = useState<CarvingItem[]>([]);
  const [draft, setDraft] = useState<CarvingItem | null>(null);
  const [getIt, setGetIt] = useState<GetIt>(firstPickup);
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result>({});
  const topRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  const d = draft ? findDesign(draft.design) : undefined;
  const items = draft ? [...cart, draft] : cart;
  const shipOk = canShip(items);
  const codeState = useCodeValue(code);
  const codeOff = codeState.cents;
  const totals = orderTotals(items, getIt === "ship", codeOff);
  const secondHalf = getIt === "ship" ? "Before it ships" : "At pickup";

  useEffect(() => {
    if (getIt === "ship" && !shipOk) setGetIt(firstPickup);
  }, [getIt, shipOk]);
  // Coming from a design page (/custom/?design=fox#order): start with that design picked.
  useEffect(() => {
    const slug = new URLSearchParams(window.location.search).get("design");
    const des = slug ? findDesign(slug) : undefined;
    if (des) setDraft(newItem(des));
  }, []);
  useEffect(() => {
    if (status === "done") doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [status]);

  const update = (patch: Partial<CarvingItem>) => setDraft((cur) => (cur ? { ...cur, ...patch } : cur));
  function pick(slug: string) {
    const des = findDesign(slug);
    if (!des) return;
    setError("");
    // Keep the height when it still fits the new design.
    setDraft((cur) => {
      const fresh = newItem(des);
      if (cur && heightsFor(des).includes(cur.height)) fresh.height = cur.height;
      return fresh;
    });
  }
  function step(dir: 1 | -1) {
    if (!draft || !d) return;
    const hs = heightsFor(d);
    const i = hs.indexOf(draft.height) + dir;
    if (i >= 0 && i < hs.length) update({ height: hs[i] });
  }
  function addAnother() {
    if (!draft) return;
    const problem = itemProblem(draft);
    if (problem) return setError(problem);
    if (items.length >= cat.maxItems) return setError(`For more than ${cat.maxItems} carvings, please call or text ${site.phone}.`);
    setError("");
    setCart((c) => [...c, draft]);
    setDraft(null);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function change(i: number) {
    const item = cart[i];
    setCart((c) => {
      const rest = c.filter((_, k) => k !== i);
      return draft && !itemProblem(draft) ? [...rest, draft] : rest;
    });
    setDraft(item);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const remove = (i: number) => setCart((c) => c.filter((_, k) => k !== i));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (!items.length) return setError("Pick a carving first.");
    for (const it of items) {
      const p = itemProblem(it);
      if (p) return setError(p);
    }
    const data = new FormData(e.currentTarget);
    data.set("items", JSON.stringify(items));
    data.set("getIt", getIt);
    setStatus("sending");
    try {
      const res = await fetch("/carve-order.php", { method: "POST", body: data });
      const json = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & Result) | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "Send failed");
      setResult(json);
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error && err.message !== "Send failed" && err.message !== "Failed to fetch"
          ? err.message
          : `That didn't go through. Please call or text ${site.phone} to order.`,
      );
    }
  }

  if (status === "done") {
    const depositCents = result.deposit != null ? Math.round(result.deposit * 100) : totals.deposit;
    const totalCents = result.total != null ? Math.round(result.total * 100) : totals.total;
    const deposit = money(depositCents);
    const balance = result.balance != null ? money(Math.round(result.balance * 100)) : money(totals.balance);
    const when = result.secondHalf ?? secondHalf.toLowerCase();
    return (
      <div ref={doneRef} className="scroll-mt-28 rounded-[28px] bg-pine p-6 text-paper sm:p-8" role="status">
        <p className="display text-4xl">Order received!</p>
        <ul className="mt-3 space-y-1 text-paper/85">
          {items.map((it, i) => (
            <li key={i}>
              <strong>{itemName(it)}</strong> · {itemDetail(it)}
            </li>
          ))}
        </ul>
        <p className="mt-3 leading-relaxed text-paper/85">
          {totalCents === 0
            ? "Paid in full with your gift certificate. Nothing more to pay. It's on my list!"
            : depositCents === 0
              ? `Your gift certificate covers the deposit, so it's on my list. The other ${balance} is due ${when}; the Square invoice is in your email.`
              : result.invoiceUrl
                ? `Pay the ${deposit} deposit to get it on my list. The Square invoice is also in your email. The other ${balance} is due ${when}.`
                : `I'll email you a Square invoice for the ${deposit} deposit shortly. The other ${balance} is due ${when}.`}
        </p>
        {result.invoiceUrl && totalCents > 0 && (
          <a href={result.invoiceUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "mt-6 w-full sm:w-auto")}>
            {depositCents > 0 ? `Pay the ${deposit} deposit` : "See your invoice"}
          </a>
        )}
        <p className="mt-4 text-sm text-paper/70">
          Ready in about {weeks} weeks. I&apos;ll text you a photo when it&apos;s done. Questions? Call or text {site.phone}.
          {result.orderId ? ` Order ${result.orderId}.` : ""}
        </p>
      </div>
    );
  }

  let n = 0;
  return (
    <form onSubmit={onSubmit} className="space-y-8 rounded-[28px] bg-paper p-5 sm:p-8">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div ref={topRef} className="scroll-mt-28" />

      {cart.length > 0 && (
        <div className="rounded-[18px] bg-sawdust p-4">
          <p className="display text-2xl uppercase leading-none">
            Your order · {cart.length} carving{cart.length > 1 ? "s" : ""}
          </p>
          <ul className="mt-2 divide-y divide-ink/10">
            {cart.map((it, i) => (
              <li key={i} className="flex items-start gap-3 py-2.5">
                <div className="flex-1">
                  <p className="font-bold">{itemName(it)}</p>
                  <p className="text-xs text-mute">{itemDetail(it)}</p>
                  <p className="mt-1 flex gap-4 text-xs font-bold">
                    <button type="button" onClick={() => change(i)} className="text-pine">
                      Change
                    </button>
                    <button type="button" onClick={() => remove(i)} className="text-blaze">
                      Remove
                    </button>
                  </p>
                </div>
                <p className="font-bold">{money(itemTotal(it))}</p>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-mute">{draft ? "Setting up one more below." : "Pick another design below, or fill in your details to order."}</p>
        </div>
      )}

      <Step n={++n} title={cart.length ? "Pick another design" : "Pick a design"}>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {designs.map((des) => {
            const on = draft?.design === des.slug;
            return (
              <button
                key={des.slug}
                type="button"
                aria-pressed={on}
                onClick={() => pick(des.slug)}
                className={`overflow-hidden rounded-[18px] bg-paper text-left transition-shadow ${
                  on ? "border-[3px] border-pine shadow-lg" : "border-[1.5px] border-grain hover:shadow-md"
                }`}
              >
                <img src={des.photo} alt={des.alt} width={480} height={600} loading="lazy" className="aspect-[4/5] w-full object-cover" />
                <span className="block px-3 pb-3 pt-2">
                  <span className="block text-[15px] font-bold leading-tight">{des.name}</span>
                  <span className="block text-sm font-medium text-pine">{priceShort(des)}</span>
                  <span className="block text-xs text-mute">
                    {des.sizes ? `${des.sizes.length} sizes, ` : ""}
                    {feet(des.min).replace(" ft", "")}–{feet(des.max)}
                    {des.painted ? " · comes painted" : ""}
                  </span>
                </span>
              </button>
            );
          })}
          <a
            href="/contact/"
            className="flex flex-col items-center justify-center gap-1.5 rounded-[18px] border-[1.5px] border-dashed border-ink/35 bg-paper/50 p-4 text-center"
          >
            <span className="display text-2xl uppercase leading-none">Something else?</span>
            <span className="text-[13px] leading-snug text-mute">Any animal or idea. Tell me about it and I&apos;ll send a price.</span>
            <span className="text-[13px] font-bold text-blaze">Ask for a price →</span>
          </a>
        </div>
      </Step>

      {draft && d && (
        <>
          {d.sizes ? (
            <Step n={++n} title="Pick the size">
              <div className="grid grid-cols-3 gap-2" role="radiogroup">
                {d.sizes.map((s) => {
                  const on = draft.height === s.h;
                  return (
                    <button
                      key={s.h}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => update({ height: s.h })}
                      className={`rounded-[14px] bg-paper px-2 py-3 text-center ${on ? "border-[2.5px] border-pine" : "border border-ink/15"}`}
                    >
                      <span className="block font-bold">{s.name}</span>
                      <span className="block text-xs text-mute">{feet(s.h)}</span>
                      <span className="block font-bold text-pine">${s.price}</span>
                    </button>
                  );
                })}
              </div>
              {d.setOff ? (
                <p className="text-[13px] font-semibold text-pine">
                  Get {setSizeOf(d) < d.sizes.length ? `any ${setSizeOf(d)} different` : `all ${setSizeOf(d)}`} sizes in one order and save ${d.setOff}. Add each one with “+ Add another carving”.
                </p>
              ) : null}
              <p className="text-[13px] text-mute">Height includes the base.</p>
            </Step>
          ) : (
          <Step n={++n} title="Pick the height">
            <div className="flex items-center rounded-full border border-ink/15 bg-paper p-1.5">
              <button
                type="button"
                onClick={() => step(-1)}
                disabled={draft.height <= d.min}
                aria-label="Shorter"
                className="grid size-12 place-items-center rounded-full bg-pine text-2xl font-bold text-paper disabled:opacity-30"
              >
                −
              </button>
              <div className="flex-1 text-center" aria-live="polite">
                <p className="display text-[34px] leading-none">{feet(draft.height)}</p>
                <p className="text-xs text-mute">half feet OK</p>
              </div>
              <button
                type="button"
                onClick={() => step(1)}
                disabled={draft.height >= d.max}
                aria-label="Taller"
                className="grid size-12 place-items-center rounded-full bg-pine text-2xl font-bold text-paper disabled:opacity-30"
              >
                +
              </button>
            </div>
            <p className="flex justify-between text-xs text-mute">
              <span>{feet(d.min)}</span>
              <span>
                {d.name}: {feet(d.min).replace(" ft", "")} to {feet(d.max)}
              </span>
              <span>{feet(d.max)}</span>
            </p>
            <p className="font-bold">
              {feet(draft.height)} × ${d.perFoot} = {money(basePrice(d, draft.height))}
            </p>
            <p className="text-[13px] text-mute">Height includes the base.</p>
          </Step>
          )}

          {d.sign && (
            <Step n={++n} title="Sign wording">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["welcome", "Welcome"],
                    ["custom", `Custom words +$${cat.customWords}`],
                    ...(d.sign === "optional" ? [["none", "No sign"]] : []),
                  ] as [SignChoice, string][]
                ).map(([v, l]) => (
                  <button key={v} type="button" aria-pressed={draft.sign === v} onClick={() => update({ sign: v })} className={pill(draft.sign === v)}>
                    {l}
                  </button>
                ))}
              </div>
              {draft.sign === "custom" && (
                <label className={label}>
                  What the sign says *
                  <input
                    value={draft.words}
                    onChange={(e) => update({ words: e.target.value })}
                    maxLength={cat.maxWords}
                    className={input}
                    placeholder="e.g. Welcome to the Dunn's"
                    autoComplete="off"
                  />
                </label>
              )}
              <p className="text-[13px] text-mute">“Welcome” is included. Your own words are +${cat.customWords}.</p>
            </Step>
          )}

          <Step n={++n} title="Extras">
            <p className="flex items-center gap-2 rounded-[14px] bg-sawdust px-3.5 py-2.5 text-[13px] font-bold text-pine">
              <span aria-hidden="true">✓</span> Every carving is sealed for outdoors, and burned details are included.
            </p>
            {d.painted ? (
              <p className="rounded-[14px] border border-ink/15 bg-paper px-3.5 py-3 text-[15px]">
                <strong>Comes painted.</strong> <span className="text-mute">The {d.name.toLowerCase()} is colored at no extra charge.</span>
              </p>
            ) : canColor(d) ? (
              <Check on={draft.colored} onChange={(v) => update({ colored: v })} title={extras.color.label} sub={extras.color.sub || undefined} price={`+$${cat.colored}`} />
            ) : null}
            {canAccent(d) && (
              <Check on={draft.white} onChange={(v) => update({ white: v })} title={extras.accent.label} sub={extras.accent.sub || undefined} price={`+$${cat.eagleWhite}`} />
            )}
          </Step>

          <div className="flex items-center justify-between gap-3 rounded-[14px] bg-sawdust px-4 py-3">
            <span className="text-sm">
              This carving: <strong>{money(itemTotal(draft))}</strong>
            </span>
            <button type="button" onClick={addAnother} className={buttonClass("outlineDark", "min-h-11 px-4 text-sm")}>
              + Add another carving
            </button>
          </div>
        </>
      )}

      <Step n={++n} title="Get it & you">
        <div className="space-y-2" role="radiogroup">
          {(
            [
              ...pickups.map((p) => [p.id, p.carvingForm.title, p.carvingForm.detail, "Free"]),
              ...(shipsAtAll
                ? [
                    [
                      "ship",
                      "Ship it to me",
                      shipOk
                        ? "Lower 48 states · arrives 3–5 days after it's done"
                        : `Only when every carving is ${feet(cat.shipMaxFeet)} or less.`,
                      shipOk ? `+${money(shippingCents(items))}` : `from $${cat.shipByHeight[0].price}`,
                    ],
                  ]
                : []),
            ] as [GetIt, string, string, string][]
          ).map(([v, t, sub, price]) => {
            const disabled = v === "ship" && !shipOk;
            const on = getIt === v;
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => setGetIt(v)}
                className={`flex w-full items-center gap-3 rounded-[14px] bg-paper px-3.5 py-3 text-left ${
                  on ? "border-[2.5px] border-pine" : "border border-ink/15"
                } disabled:opacity-50`}
              >
                <span className={`grid size-[22px] shrink-0 place-items-center rounded-full border-[1.5px] ${on ? "border-pine bg-pine" : "border-mute"}`}>
                  {on && <span className="size-2 rounded-full bg-paper" />}
                </span>
                <span className="flex-1">
                  <span className="block font-bold">{t}</span>
                  <span className="block text-xs text-mute">{sub}</span>
                </span>
                <span className="font-bold text-pine">{price}</span>
              </button>
            );
          })}
        </div>
        {getIt === "ship" && (
          <fieldset className="space-y-3">
            <legend className={label}>Shipping address * <span className="font-normal text-mute">(lower 48 states)</span></legend>
            <input name="street" required autoComplete="address-line1" className={input} placeholder="Street address" aria-label="Street address" />
            <div className="grid grid-cols-[1fr_5.5rem_7rem] gap-2">
              <input name="city" required autoComplete="address-level2" className={input} placeholder="City" aria-label="City" />
              <select name="state" required autoComplete="address-level1" defaultValue="" className={input} aria-label="State">
                <option value="" disabled>
                  State
                </option>
                {shipStates.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <input
                name="zip"
                required
                inputMode="numeric"
                pattern="[0-9]{5}"
                maxLength={5}
                autoComplete="postal-code"
                className={input}
                placeholder="ZIP"
                aria-label="ZIP code"
              />
            </div>
            <p className="text-xs text-mute">
              Each carving ships in its own box: {cat.shipByHeight.map((t, i) => `${i === 0 ? "up to " : ""}${feet(t.upTo)} $${t.price}`).join(", ")}.
            </p>
          </fieldset>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            Name *
            <input name="name" required autoComplete="name" className={input} />
          </label>
          <label className={label}>
            Phone
            <input name="phone" type="tel" autoComplete="tel" className={input} placeholder="For a call or text" />
          </label>
        </div>
        <label className={label}>
          Email * <span className="font-normal text-mute">(your Square invoice goes here)</span>
          <input name="email" type="email" required autoComplete="email" className={input} />
        </label>
        <label className={label}>
          Anything else I should know? (optional)
          <textarea
            name="notes"
            rows={2}
            className="mt-1 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 py-3 text-ink outline-none ring-blaze/30 focus:ring-2"
            placeholder="A date you need it by, a question…"
          />
        </label>
        <label className={label}>
          Thank-you or gift code <span className="font-normal text-mute">(optional)</span>
          <input
            name="code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            maxLength={20}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="THANKS-… or GIFT-…"
            className={`${input} uppercase placeholder:normal-case`}
          />
          {codeHint(codeState, money) && (
            <span className={`mt-1 block text-[13px] font-semibold ${codeState.status === "bad" ? "text-blaze" : "text-pine"}`} aria-live="polite">
              {codeHint(codeState, money)}
            </span>
          )}
        </label>
      </Step>

      <div className="rounded-2xl bg-sawdust p-4 text-[15px] leading-relaxed text-ink">
        {items.length === 0 ? (
          <p className="text-mute">Pick a design to see your price.</p>
        ) : (
          <>
            {items.map((it, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3">
                <span>
                  {itemName(it)}
                  {itemTotal(it) > (findDesign(it.design) ? basePrice(findDesign(it.design)!, it.height) : 0) ? " + extras" : ""}
                </span>
                <span className="font-semibold">{money(itemTotal(it))}</span>
              </div>
            ))}
            {totals.sets.map((s) => (
              <div key={s.label} className="flex items-baseline justify-between gap-3 text-mute">
                <span>{s.label}</span>
                <span className="whitespace-nowrap font-semibold text-pine">−{money(s.cents)}</span>
              </div>
            ))}
            {totals.shipping > 0 && (
              <div className="flex items-baseline justify-between gap-3">
                <span>Shipping</span>
                <span className="font-semibold">{money(totals.shipping)}</span>
              </div>
            )}
            {codeOff > 0 && (
              <div className="flex items-baseline justify-between gap-3 text-mute">
                <span>{codeState.kind === "gift" ? "Gift certificate" : "Thank-you code"}</span>
                <span className="whitespace-nowrap font-semibold text-pine">−{money(totals.discount)}</span>
              </div>
            )}
            <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-ink/10 pt-2">
              <span className="font-bold">Total</span>
              <span className="font-bold">{money(totals.total)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-mute">
              <span>Deposit now (Square invoice)</span>
              <span className="font-semibold text-ink">{money(totals.deposit)}</span>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-mute">
              <span>{secondHalf}</span>
              <span className="font-semibold text-ink">{money(totals.balance)}</span>
            </div>
          </>
        )}
      </div>

      <div className="space-y-3">
        <button type="submit" disabled={status === "sending" || items.length === 0} className={buttonClass("primary", "w-full disabled:opacity-60")}>
          {status === "sending"
            ? "Placing your order…"
            : items.length > 1
              ? `Order ${items.length} carvings${totals.deposit ? ` · ${money(totals.deposit)} deposit` : ""}`
              : `Order my carving${items.length && totals.deposit ? ` · ${money(totals.deposit)} deposit` : ""}`}
        </button>
        <p className="text-sm text-mute" aria-live="polite">
          {error || `Ready in about ${weeks} weeks. You'll get a Square invoice for the deposit by email.`}
        </p>
      </div>
    </form>
  );
}
