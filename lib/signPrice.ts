// Sign pricing, from carver.config.json "signs". public/order.php has the same rule (it bills from the same
// config, never from the browser): the base price covers up to includedLetters letters, each extra letter costs
// extraLetter, up to maxLetters. Only letters and numbers count; spaces, apostrophes and other marks are free.
// The deposit is payments.depositPercent (half), the rest at pickup.
import { depositOf, signConfig } from "./site";

export const SIGN_BASE_PRICE = signConfig.price;
export const INCLUDED_LETTERS = signConfig.includedLetters;
export const EXTRA_LETTER_PRICE = signConfig.extraLetter;
export const MAX_LETTERS = signConfig.maxLetters;
/** Characters the box accepts (letters plus spaces and marks). Roomy so free spaces never cut off a name. Same as order.php. */
export const MAX_WORDING_CHARS = 70;

export function countLetters(wording: string): number {
  return (wording.match(/[\p{L}\p{N}]/gu) ?? []).length;
}

export function signPrice(wording: string) {
  const letters = countLetters(wording);
  const extra = Math.max(0, letters - INCLUDED_LETTERS);
  const total = SIGN_BASE_PRICE + extra * EXTRA_LETTER_PRICE;
  const deposit = depositOf(total * 100) / 100;
  return { letters, extra, total, deposit, balance: total - deposit, tooLong: letters > MAX_LETTERS };
}
