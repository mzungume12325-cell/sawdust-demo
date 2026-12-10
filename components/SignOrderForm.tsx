"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { pickups as places, signConfig, site } from "@/lib/site";
import { buttonClass } from "./ui";
import {
  EXTRA_LETTER_PRICE,
  INCLUDED_LETTERS,
  MAX_LETTERS,
  MAX_WORDING_CHARS,
  SIGN_BASE_PRICE,
  signPrice,
} from "@/lib/signPrice";
import { codeHint, splitPayment, useCodeValue } from "@/lib/codes";
import { money } from "@/lib/carvings";

// Signs page: order a family-name sign (price rule in carver.config.json "signs", see lib/signPrice.ts).
// Sent to /order.php, which saves the order, emails the owner, and (when Square is connected) creates a
// Square invoice: the deposit now, the rest at pickup.

// Pickup places from carver.config.json "pickup".
const pickups = places.map((p) => ({ value: p.id, title: p.signForm.title, detail: p.signForm.detail }));

const input =
  "mt-1 min-h-12 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 text-ink outline-none ring-blaze/30 focus:ring-2";
const label = "block text-sm font-semibold text-char";

type Result = { invoiceUrl?: string; orderId?: string; total?: number; deposit?: number; balance?: number };

export function SignOrderForm() {
  const [wording, setWording] = useState("");
  const [pickup, setPickup] = useState<string>(pickups[0].value);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result>({});
  const [code, setCode] = useState("");
  const doneRef = useRef<HTMLDivElement>(null);
  const price = signPrice(wording);
  // A thank-you code or gift certificate comes off the deposit first (order.php does the same and has the final say).
  const codeState = useCodeValue(code);
  const pay = splitPayment(price.total * 100, codeState.cents);

  useEffect(() => {
    if (status === "done") doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [status]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (price.tooLong) {
      setError(`Online orders go up to ${MAX_LETTERS} letters. For a longer sign, call or text ${site.phone}.`);
      return;
    }
    const data = new FormData(e.currentTarget);
    data.set("pickup", pickup);
    setStatus("sending");
    try {
      const res = await fetch("/order.php", { method: "POST", body: data });
      const json = (await res.json().catch(() => null)) as ({ ok?: boolean; error?: string } & Result) | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "Send failed");
      setResult({ invoiceUrl: json.invoiceUrl, orderId: json.orderId, total: json.total, deposit: json.deposit, balance: json.balance });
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
    // The server's amounts are what Square bills; the browser's copy is the fallback.
    const cents = (v: number | undefined, fallback: number) => (v != null ? Math.round(v * 100) : fallback);
    const totalCents = cents(result.total, pay.total);
    const depositCents = cents(result.deposit, pay.deposit);
    const deposit = money(depositCents);
    const balance = money(cents(result.balance, pay.balance));
    return (
      <div ref={doneRef} className="scroll-mt-28 rounded-[28px] bg-pine p-6 text-paper sm:p-8" role="status">
        <p className="display text-4xl">Order received!</p>
        {totalCents === 0 ? (
          <p className="mt-3 leading-relaxed text-paper/85">
            Your sign: <strong>{wording}</strong>. Paid in full with your gift certificate, nothing more to pay. It&apos;s on my list!
          </p>
        ) : result.invoiceUrl ? (
          <>
            <p className="mt-3 leading-relaxed text-paper/85">
              Your sign: <strong>{wording}</strong>.{" "}
              {depositCents > 0
                ? `Pay the ${deposit} deposit to get it on my list. The Square invoice is also in your email.`
                : "Your gift certificate covers the deposit, so it's on my list. The Square invoice is in your email."}{" "}
              The other {balance} is due when you pick it up.
            </p>
            <a href={result.invoiceUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "mt-6 w-full sm:w-auto")}>
              {depositCents > 0 ? `Pay the ${deposit} deposit` : "See your invoice"}
            </a>
          </>
        ) : (
          <p className="mt-3 leading-relaxed text-paper/85">
            Your sign: <strong>{wording}</strong>. I&apos;ll email you a Square invoice for the {deposit} deposit shortly.
            The other {balance} is due when you pick it up.
          </p>
        )}
        <p className="mt-4 text-sm text-paper/70">
          Ready {signConfig.readyText}. Questions? Call or text {site.phone}.
          {result.orderId ? ` Order ${result.orderId}.` : ""}
        </p>
      </div>
    );
  }

  const preview = wording.trim() || "The Dunn's";

  return (
    <form onSubmit={onSubmit} className="space-y-7 rounded-[28px] bg-paper p-5 sm:p-8">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <div>
        <label className={label}>
          Exactly what to carve *
          <input
            name="wording"
            required
            maxLength={MAX_WORDING_CHARS}
            value={wording}
            onChange={(e) => setWording(e.target.value)}
            className={input}
            placeholder="e.g. The Dunn's"
            autoComplete="off"
          />
        </label>
        <p className="mt-1.5 text-[13px] text-mute">
          Type it the way it should read, apostrophes and all. ${SIGN_BASE_PRICE} includes up to {INCLUDED_LETTERS} letters
          (spaces and apostrophes are free), then ${EXTRA_LETTER_PRICE} for each extra letter, up to {MAX_LETTERS}.
        </p>
        {price.letters > 0 && (
          <p className={`mt-1 text-[13px] font-semibold ${price.tooLong ? "text-blaze" : "text-ink"}`} aria-live="polite">
            {price.tooLong
              ? `${price.letters} letters is more than ${MAX_LETTERS}. Please call or text ${site.phone} for a longer sign.`
              : price.extra > 0
                ? `${price.letters} letters: ${price.extra} extra × $${EXTRA_LETTER_PRICE}, total $${price.total}`
                : `${price.letters} of ${INCLUDED_LETTERS} letters: $${price.total}`}
          </p>
        )}
        {/* Preview: the wording on a log */}
        <div aria-hidden="true" className="mt-4 overflow-hidden rounded-2xl bg-[linear-gradient(180deg,#3a2a1d,#2a1d14)] px-4 py-6 sm:px-6">
          <div className="mx-auto max-w-md rounded-[14px] border-2 border-[#1d140e] bg-[linear-gradient(180deg,#8a5a34,#6e4526_55%,#5a381f)] px-4 py-4 text-center shadow-[inset_0_2px_8px_rgba(0,0,0,.45)]">
            <span className="display block break-words text-[clamp(28px,8vw,44px)] leading-none text-[#f3dfb8] [text-shadow:0_2px_0_#3a2414,0_0_1px_#3a2414]">
              {preview}
            </span>
          </div>
          <p className="mt-3 text-center text-[11px] font-bold uppercase tracking-[0.16em] text-grain">Preview · carved by hand</p>
        </div>
      </div>

      <label className={label}>
        Anything else I should know? (optional)
        <textarea
          name="notes"
          rows={3}
          className="mt-1 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 py-3 text-ink outline-none ring-blaze/30 focus:ring-2"
          placeholder="A year, a color, a date you need it by…"
        />
      </label>

      <fieldset>
        <legend className={label}>Where you&apos;ll pick it up *</legend>
        <div className="mt-2 grid gap-2.5 sm:grid-cols-2" role="radiogroup">
          {pickups.map((p) => (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={pickup === p.value}
              onClick={() => setPickup(p.value)}
              className={`rounded-2xl border-[1.5px] px-4 py-3.5 text-left transition-colors ${
                pickup === p.value ? "border-pine bg-pine text-paper" : "border-ink/20 bg-paper text-ink hover:border-ink/40"
              }`}
            >
              <span className="block font-bold">{p.title}</span>
              <span className={`block text-sm ${pickup === p.value ? "text-paper/80" : "text-mute"}`}>{p.detail}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Name *
          <input name="name" required autoComplete="name" className={input} />
        </label>
        <label className={label}>
          Phone
          <input name="phone" type="tel" autoComplete="tel" className={input} />
        </label>
      </div>
      <label className={label}>
        Email * <span className="font-normal text-mute">(your Square invoice goes here)</span>
        <input name="email" type="email" required autoComplete="email" className={input} />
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

      <div className="rounded-2xl bg-sawdust p-4 text-[15px] leading-relaxed text-ink">
        <div className="flex items-baseline justify-between gap-3">
          <span>Sign{price.extra > 0 ? ` (${price.letters} letters)` : ""}</span>
          <span className="font-bold">${price.total}</span>
        </div>
        {pay.used > 0 && (
          <div className="mt-1 flex items-baseline justify-between gap-3 text-mute">
            <span>{codeState.kind === "gift" ? "Gift certificate" : "Thank-you code"}</span>
            <span className="whitespace-nowrap font-semibold text-pine">−{money(pay.used)}</span>
          </div>
        )}
        <div className="mt-1 flex items-baseline justify-between gap-3 text-mute">
          <span>Deposit now (Square invoice)</span>
          <span className="font-semibold text-ink">{money(pay.deposit)}</span>
        </div>
        <div className="flex items-baseline justify-between gap-3 text-mute">
          <span>At pickup</span>
          <span className="font-semibold text-ink">{money(pay.balance)}</span>
        </div>
      </div>

      <div className="space-y-3">
        <button type="submit" disabled={status === "sending"} className={buttonClass("primary", "w-full disabled:opacity-60")}>
          {status === "sending" ? "Placing your order…" : pay.deposit > 0 ? `Order my sign · ${money(pay.deposit)} deposit` : "Order my sign"}
        </button>
        <p className="text-sm text-mute" aria-live="polite">
          {error || `Ready ${signConfig.readyText}. You'll get a Square invoice for the deposit by email.`}
        </p>
      </div>
    </form>
  );
}
