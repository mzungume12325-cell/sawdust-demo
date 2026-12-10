"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { onSiteCopy, site } from "@/lib/site";
import { buttonClass } from "./ui";

// On-site carving bid request: where the tree is, how big the trunk is, what they want,
// and photos. Sent to /send.php, which saves it on the server and emails the owner with the photos.
// The owner replies with prices for a few different heights.

const MAX_PHOTOS = 6;

// Shrink phone photos (often 3–8 MB) to about 2000 px so uploads are quick on a phone signal.
async function shrink(file: File): Promise<Blob> {
  try {
    if (!file.type.startsWith("image/") || file.size < 900_000) return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file; // e.g. HEIC on a desktop browser: send the original
  }
}

const input =
  "mt-1 min-h-12 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 text-ink outline-none ring-blaze/30 focus:ring-2";
const label = "block text-sm font-medium text-char";
const stepTitle = "display flex items-center gap-3 text-[30px] leading-none";
const stepNum = "display inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blaze text-xl font-black text-white";

export function BidForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");
  const [measureType, setMeasureType] = useState<"across" | "around">("around");
  const [measure, setMeasure] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const doneRef = useRef<HTMLDivElement>(null);

  // Little previews of the chosen photos (HEIC on a desktop may not preview; its name shows instead).
  const previews = useMemo(() => photos.map((f) => (f.type.startsWith("image/") ? URL.createObjectURL(f) : "")), [photos]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  // The long form turns into a short thank-you box: bring it into view.
  useEffect(() => {
    if (status === "sent") doneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [status]);

  const value = Number.parseFloat(measure);
  const across = Number.isFinite(value) && value > 0 ? (measureType === "around" ? value / Math.PI : value) : null;

  function addPhotos(list: FileList | null) {
    if (!list) return;
    // Copy now: the FileList empties when the picker is reset right after this.
    const picked = Array.from(list);
    setPhotos((prev) => [...prev, ...picked].slice(0, MAX_PHOTOS));
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    if (photos.length === 0) {
      setError("Please add at least one photo of the tree. If you can't, text them to " + site.phone + ".");
      return;
    }
    setStatus("sending");
    const form = e.currentTarget;
    const data = new FormData(form);
    data.delete("photoPicker");
    data.set("form", "bid");
    data.set("measureType", measureType);
    const shrunk = await Promise.all(photos.map(shrink));
    shrunk.forEach((blob, i) => data.append("photos[]", blob, `photo-${i + 1}.jpg`));
    try {
      const res = await fetch("/send.php", { method: "POST", body: data });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !json?.ok) throw new Error(json?.error || "Send failed");
      form.reset();
      setPhotos([]);
      setMeasure("");
      setStatus("sent");
    } catch (err) {
      setStatus("error");
      setError(
        err instanceof Error && err.message !== "Send failed" && err.message !== "Failed to fetch"
          ? err.message
          : `That didn't go through. Please text the photos and details to ${site.phone}.`,
      );
    }
  }

  if (status === "sent") {
    return (
      <div ref={doneRef} className="scroll-mt-28 rounded-[28px] bg-pine p-8 text-paper" role="status">
        <p className="display text-4xl">Got it, thank you!</p>
        <p className="mt-3 leading-relaxed text-paper/85">
          I&apos;ll look at your photos and get back to you with prices for a few different heights. If it&apos;s urgent,
          call or text {site.phone}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-9 rounded-[28px] bg-sawdust p-5 sm:p-8" noValidate={false}>
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

      <fieldset className="space-y-4">
        <legend className={stepTitle}>
          <span className={stepNum}>1</span>Measure the trunk
        </legend>
        <p className="text-sm leading-relaxed text-mute">
          Easiest way: wrap a tape measure around the trunk about waist high. Inches are fine either way, and I&apos;ll do the
          math.
        </p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How did you measure?">
          {(
            [
              ["around", "Around the trunk"],
              ["across", "Straight across"],
            ] as const
          ).map(([v, text]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={measureType === v}
              onClick={() => setMeasureType(v)}
              className={`min-h-11 rounded-full px-4 text-sm font-medium transition ${
                measureType === v ? "bg-pine text-paper" : "border border-ink/20 text-char hover:bg-paper"
              }`}
            >
              {text}
            </button>
          ))}
        </div>
        <label className={label}>
          {measureType === "around" ? "Distance around the trunk (inches) *" : "Width across the trunk (inches) *"}
          <input
            name="measure"
            required
            inputMode="decimal"
            type="number"
            min="1"
            max="600"
            step="any"
            value={measure}
            onChange={(e) => setMeasure(e.target.value)}
            className={input}
            placeholder={measureType === "around" ? "e.g. 75" : "e.g. 24"}
          />
        </label>
        {across ? (
          <p className="text-sm text-pine">That&apos;s about {Math.round(across)} inches across.</p>
        ) : null}
        <label className={label}>
          How tall is it now? (optional)
          <input name="height" className={input} placeholder="e.g. about 10 ft" />
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={stepTitle}>
          <span className={stepNum}>2</span>What would you like carved?
        </legend>
        <label className={label}>
          Tell me your idea *
          <textarea
            name="idea"
            required
            rows={4}
            className="mt-1 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 py-3 text-ink outline-none ring-blaze/30 focus:ring-2"
            placeholder={onSiteCopy.ideaPlaceholder}
          />
        </label>
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={stepTitle}>
          <span className={stepNum}>3</span>Add photos
        </legend>
        <p className="text-sm leading-relaxed text-mute">
          One of the whole tree from a few steps back, and one close up of the trunk. Up to {MAX_PHOTOS} photos.
        </p>
        <label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-[18px] border-2 border-dashed border-ink/30 bg-paper px-4 py-6 text-center text-ink transition-colors hover:border-blaze focus-within:border-blaze">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 8h3l2-3h6l2 3h3v11H4V8z" stroke="var(--blaze)" strokeWidth="2" strokeLinejoin="round" />
            <circle cx="12" cy="13" r="3.5" stroke="var(--blaze)" strokeWidth="2" />
          </svg>
          <span className="font-bold">{photos.length > 0 ? "Add more photos" : "Take or choose photos"}</span>
          <span className="text-[13px] text-mute">
            {photos.length > 0 ? `${photos.length} of ${MAX_PHOTOS} added` : `Whole tree + trunk up close · up to ${MAX_PHOTOS}`}
          </span>
          <input
            type="file"
            name="photoPicker"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              addPhotos(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        {photos.length > 0 ? (
          <ul className="flex flex-wrap gap-2">
            {photos.map((f, i) => (
              <li key={`${f.name}-${i}`} className="relative h-[72px] w-[72px] overflow-hidden rounded-xl bg-char">
                {previews[i] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={previews[i]} alt={`Photo ${i + 1}`} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center px-1 text-center text-[10px] text-paper">{f.name}</span>
                )}
                <button
                  type="button"
                  onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                  className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-ink/80 text-sm text-paper"
                  aria-label={`Remove photo ${i + 1}`}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </fieldset>

      <fieldset className="space-y-4">
        <legend className={stepTitle}>
          <span className={stepNum}>4</span>Where &amp; who
        </legend>
        <label className={label}>
          Town or ZIP where the tree is *
          <input name="town" required autoComplete="address-level2" className={input} placeholder={site.bidTownExample} />
        </label>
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
          Email
          <input name="email" type="email" autoComplete="email" className={input} />
        </label>
        <label className={label}>
          When are you hoping to have it done? (optional)
          <input name="timing" className={input} placeholder="e.g. this spring, before a party in June" />
        </label>
        <p className="text-xs text-mute">Phone or email, whichever you prefer. I&apos;ll only use it to send your bid.</p>
      </fieldset>

      <div className="space-y-3">
        <button
          type="submit"
          disabled={status === "sending"}
          className={buttonClass("primary", "w-full disabled:opacity-60")}
        >
          {status === "sending" ? "Sending…" : "Send for a bid"}
        </button>
        <p className="text-sm text-mute" aria-live="polite">
          {error || `I'll reply with prices for a few different heights. Free, no obligation.`}
        </p>
      </div>
    </form>
  );
}
