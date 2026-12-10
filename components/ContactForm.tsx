"use client";

import { useState, type FormEvent } from "react";
import { site } from "@/lib/site";
import { buttonClass } from "./ui";

// Sends to /send.php (saved on the server and emailed to the owner). If that fails, opens the
// visitor's email app with the message filled in.
export function ContactForm() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    if (!name || !email || !message) return;
    data.set("form", "contact");
    setStatus("sending");
    setError("");
    try {
      const res = await fetch("/send.php", { method: "POST", body: data });
      const json = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (res.status === 422 && json?.error) {
        setStatus("idle");
        setError(json.error);
        return;
      }
      if (!res.ok || !json?.ok) throw new Error("Send failed");
      form.reset();
      setStatus("sent");
    } catch {
      const mail = new URL(site.emailHref);
      mail.searchParams.set("subject", `Website inquiry from ${name}`);
      mail.searchParams.set("body", `${message}\n\n— ${name}\n${email}`);
      window.location.href = mail.toString();
      setStatus("error");
    }
  }

  const field =
    "mt-1 min-h-12 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 text-ink outline-none ring-blaze/30 focus:ring-2";

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="text" name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-char">
          Name *
          <input name="name" required autoComplete="name" className={field} />
        </label>
        <label className="block text-sm font-medium text-char">
          Email *
          <input name="email" type="email" required autoComplete="email" className={field} />
        </label>
      </div>
      <label className="block text-sm font-medium text-char">
        Phone (optional)
        <input name="phone" type="tel" autoComplete="tel" className={field} />
      </label>
      <label className="block text-sm font-medium text-char">
        What would you like carved? *
        <textarea
          name="message"
          required
          rows={6}
          className="mt-1 w-full rounded-[14px] border border-ink/15 bg-paper px-3.5 py-3 text-ink outline-none ring-blaze/30 focus:ring-2"
        />
      </label>
      <button
        type="submit"
        disabled={status === "sending"}
        className={buttonClass("primary", "disabled:opacity-60")}
      >
        {status === "sending" ? "Sending…" : "Send message"}
      </button>
      <p className="text-sm text-mute" aria-live="polite">
        {status === "sent"
          ? "Got it. I’ll get back to you soon."
          : status === "error"
            ? "Opening your email app as a backup."
            : error || `Or call me at ${site.phone}.`}
      </p>
    </form>
  );
}
