"use client";

import { useEffect, useState } from "react";
import { depositOf } from "./site";

// Thank-you codes ($5) and gift certificates (any value left) in the sign and carving forms.
// The browser asks /code-check.php what a code is worth so the price summary is right before ordering;
// order.php / carve-order.php check and use it again, and their numbers are what Square bills.

export type CodeState =
  | { status: "empty" | "checking" | "bad"; cents: 0; kind?: undefined }
  | { status: "ok"; cents: number; kind: "thanks" | "gift" };

export function useCodeValue(code: string): CodeState {
  const [state, setState] = useState<CodeState>({ status: "empty", cents: 0 });
  useEffect(() => {
    const c = code.trim();
    if (c.replace(/[^a-z0-9]/gi, "").length < 6) {
      setState({ status: c ? "bad" : "empty", cents: 0 });
      return;
    }
    setState({ status: "checking", cents: 0 });
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/code-check.php?code=${encodeURIComponent(c)}`);
        const json = (await res.json()) as { ok?: boolean; kind?: "thanks" | "gift"; value?: number };
        setState(json.ok && json.kind && json.value ? { status: "ok", kind: json.kind, cents: Math.round(json.value * 100) } : { status: "bad", cents: 0 });
      } catch {
        setState({ status: "bad", cents: 0 });
      }
    }, 500);
    return () => clearTimeout(t);
  }, [code]);
  return state;
}

/** Same rule as split_payment() in site-common.php: a code comes off the deposit (half) first. All cents. */
export function splitPayment(fullCents: number, codeCents: number) {
  const used = Math.min(codeCents, fullCents);
  const total = fullCents - used;
  const deposit = Math.max(0, depositOf(fullCents) - used);
  return { used, total, deposit, balance: total - deposit };
}

export function codeHint(state: CodeState, money: (cents: number) => string): string | null {
  if (state.status === "checking") return "Checking the code…";
  if (state.status === "bad") return "That code isn't right or was already used.";
  if (state.status === "ok") return state.kind === "gift" ? `Gift certificate: ${money(state.cents)} to use.` : `Thank-you code: ${money(state.cents)} off.`;
  return null;
}
