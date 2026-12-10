"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { features, giftConfig, signConfig, site } from "@/lib/site";
import { buttonClass } from "./ui";

// /gift/: buy a gift certificate. Sent to /gift-order.php, which makes a Square invoice for the amount (due now).
// Once it's paid, thanks.php (every 10 minutes) emails the certificate with its GIFT-XXXXXX code to the buyer,
// and to the person it's for if the buyer asked. The code works in the sign and carving order forms.

// Quick amounts and limits from carver.config.json "gift" (gift-order.php checks the same limits).
const amounts = giftConfig.amounts;
const MIN = giftConfig.minDollars;
const MAX = giftConfig.maxDollars;
const input =
  "mt-1 min-h-12 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 text-ink outline-none ring-blaze/30 focus:ring-2";
const label = "block text-sm font-semibold text-char";
const pill = (on: boolean) =>
  `min-h-12 rounded-full border-[1.5px] px-4 font-bold transition-colors ${
    on ? "border-pine bg-pine text-paper" : "border-ink/20 bg-paper text-ink hover:border-ink/40"
  }`;

export function GiftForm() {
  const [amount, setAmount] = useState<number>(100);
  const [other, setOther] = useState("");
  const [useOther, setUseOther] = useState(false);
  const [sendTo, setSendTo] = useState<"me" | "them">("me");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const [invoiceUrl, setInvoiceUrl] = useState<string | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const dollars = useOther ? Math.round(Number(other) || 0) : amount;

  useEffect(() => {
    if (status === "done") doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [status]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (dollars < MIN || dollars > MAX) return setError(`Gift certificates go from $${MIN} to $${MAX}.`);
    const data = new FormData(e.currentTarget);
    data.set("amount", String(dollars));
    data.set("sendTo", sendTo);
    setStatus("sending");
    try {
      const res = await fetch("/gift-order.php", { method: "POST", body: data });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; invoiceUrl?: string | null } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "Send failed");
      setInvoiceUrl(json.invoiceUrl ?? null);
      setStatus("done");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error && err.message !== "Send failed" && err.message !== "Failed to fetch"
          ? err.message
          : `That didn't go through. Please call or text ${site.phone}.`,
      );
    }
  }

  if (status === "done") {
    return (
      <div ref={doneRef} className="scroll-mt-28 rounded-[28px] bg-pine p-6 text-paper sm:p-8" role="status">
        <p className="display text-4xl">Almost done!</p>
        <p className="mt-3 leading-relaxed text-paper/85">
          {invoiceUrl
            ? `Pay the $${dollars} on Square and the gift certificate for ${to} arrives by email within about 10 minutes${
                sendTo === "them" ? ", to you and to them" : ""
              }. The invoice is also in your email.`
            : `I'll email you a Square invoice for $${dollars} shortly. Once it's paid, the gift certificate for ${to} comes by email.`}
        </p>
        {invoiceUrl && (
          <a href={invoiceUrl} target="_blank" rel="noopener noreferrer" className={buttonClass("primary", "mt-6 w-full sm:w-auto")}>
            Pay ${dollars}
          </a>
        )}
        <p className="mt-4 text-sm text-paper/70">Questions? Call or text {site.phone}.</p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-7 rounded-[28px] bg-paper p-5 sm:p-8">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <fieldset>
        <legend className={label}>Amount *</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {amounts.map((a) => (
            <button
              key={a}
              type="button"
              aria-pressed={!useOther && amount === a}
              onClick={() => {
                setUseOther(false);
                setAmount(a);
              }}
              className={pill(!useOther && amount === a)}
            >
              ${a}
              {features.signs && a === signConfig.price ? <span className="ml-1 text-xs font-medium opacity-80">a family sign</span> : null}
            </button>
          ))}
          <button type="button" aria-pressed={useOther} onClick={() => setUseOther(true)} className={pill(useOther)}>
            Other
          </button>
        </div>
        {useOther && (
          <label className={`${label} mt-3`}>
            Amount in dollars (${MIN}–${MAX})
            <input
              value={other}
              onChange={(e) => setOther(e.target.value.replace(/[^0-9]/g, ""))}
              inputMode="numeric"
              className={input}
              placeholder="e.g. 120"
              autoFocus
            />
          </label>
        )}
      </fieldset>

      <label className={label}>
        Who is it for? *
        <input name="to" required maxLength={80} value={to} onChange={(e) => setTo(e.target.value)} className={input} placeholder="e.g. Mom and Dad" />
      </label>
      <label className={label}>
        A short message (optional)
        <input name="message" maxLength={300} className={input} placeholder="Merry Christmas! Pick out something for the porch." />
      </label>

      <fieldset>
        <legend className={label}>Who gets the certificate email? *</legend>
        <div className="mt-2 grid gap-2.5 sm:grid-cols-2" role="radiogroup">
          {(
            [
              ["me", "Send it to me", "Print it or forward it yourself"],
              ["them", "Email it to them", "You get a copy too"],
            ] as const
          ).map(([v, t, d]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={sendTo === v}
              onClick={() => setSendTo(v)}
              className={`rounded-2xl border-[1.5px] px-4 py-3.5 text-left transition-colors ${
                sendTo === v ? "border-pine bg-pine text-paper" : "border-ink/20 bg-paper text-ink hover:border-ink/40"
              }`}
            >
              <span className="block font-bold">{t}</span>
              <span className={`block text-sm ${sendTo === v ? "text-paper/80" : "text-mute"}`}>{d}</span>
            </button>
          ))}
        </div>
        {sendTo === "them" && (
          <label className={`${label} mt-3`}>
            Their email *
            <input name="toEmail" type="email" required className={input} />
          </label>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Your name *
          <input name="name" required autoComplete="name" className={input} />
        </label>
        <label className={label}>
          Phone
          <input name="phone" type="tel" autoComplete="tel" className={input} />
        </label>
      </div>
      <label className={label}>
        Your email * <span className="font-normal text-mute">(the Square invoice goes here)</span>
        <input name="email" type="email" required autoComplete="email" className={input} />
      </label>

      <div className="space-y-3">
        <button type="submit" disabled={status === "sending"} className={buttonClass("primary", "w-full disabled:opacity-60")}>
          {status === "sending" ? "One moment…" : `Buy a $${dollars || "…"} gift certificate`}
        </button>
        <p className="text-sm text-mute" aria-live="polite">
          {error || `Good for any ${features.signs ? "sign or " : ""}carving. Never expires. Anything left over stays on the code for next time.`}
        </p>
      </div>
    </form>
  );
}
