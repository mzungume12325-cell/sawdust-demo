"use client";
// The owner's editor for the carving list (/edit/). It talks to /edit-api.php, which checks everything again.
// Pull mode (editor.mode, the default): the change waits on the server and GitHub fetches, builds and publishes it
// within about 10 minutes. Push mode: the server commits it to GitHub at once and the site is rebuilt in minutes.
import { useCallback, useEffect, useRef, useState } from "react";
import { editorConfig, extras } from "@/lib/site";

type Size = { h: number; price: number; name: string };
type Design = {
  slug: string; name: string; perFoot: number; min: number; max: number; sizes?: Size[];
  sign: "always" | "optional" | null; eagle: boolean; painted: boolean; photo: string; alt: string; blurb: string;
};
type Status = { state: "live" | "publishing" | "stuck"; minutes?: number; summary?: string[]; waiting?: number };
type Draft = {
  slug: string; name: string; blurb: string; mode: "foot" | "sizes"; perFoot: string; min: string; max: string;
  sizes: { name: string; h: string; price: string }[]; sign: "always" | "optional" | "none"; eagle: boolean; painted: boolean;
  photo: string; newPhoto: string;
};
type View = "loading" | "setup" | "login" | "key" | "list" | "edit" | "helper";
// This week's draft from the weekly helper (scripts/smart-weekly.mjs). Nothing in it is on the website until approved.
type ItemStatus = "new" | "published" | "skipped" | "used";
type Count = { name: string; count: number };
type Helper = {
  id: string; week: string; summary: string; tip: string;
  report: { from?: string; to?: string; views?: number; visitors?: number; viewsBefore?: number; visitorsBefore?: number; hasBefore?: boolean; topPages?: Count[]; sources?: Count[] };
  facebook: { text: string; status: ItemStatus } | null;
  article: { title: string; description: string; body: string; status: ItemStatus; slug?: string } | null;
  listings: { slug: string; name: string; blurb: string; status: ItemStatus }[];
};
const waiting = (h: Helper | null) =>
  h ? (h.article?.status === "new" ? 1 : 0) + (h.facebook?.status === "new" ? 1 : 0) + h.listings.filter((l) => l.status === "new").length : 0;
const shortDay = (d?: string) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "");
const pageName = (p: string) => (p === "/" ? "Home page" : p.replace(/^\/|\/$/g, "").replace(/^carvings\//, "").replace(/[-/]/g, " "));

async function api(action: string, body?: unknown) {
  const res = await fetch(`/edit-api.php?action=${action}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json", "X-LCC-Edit": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
  const json = await res.json().catch(() => null);
  if (!json) throw new Error("The website did not answer. Check your signal and try again.");
  if (!json.ok) throw Object.assign(new Error(json.error || "Something went wrong."), { status: res.status });
  return json;
}

// Pull mode: GitHub checks for saved changes every 10 minutes (.github/workflows/pull-edits.yml).
const pull = (editorConfig as { mode?: string }).mode !== "push";
const liveIn = pull ? "about 10 minutes" : "about 3 minutes";

const heights = Array.from({ length: 16 }, (_, i) => (i + 1) / 2);
const feet = (h: number) => `${h} ft`;
const priceLine = (d: Design) => (d.sizes?.length ? d.sizes.map((s) => `$${s.price}`).join(" · ") : `$${d.perFoot} per foot, ${feet(d.min)} to ${feet(d.max)}`);

const toDraft = (d?: Design): Draft =>
  d
    ? {
        slug: d.slug, name: d.name, blurb: d.blurb, mode: d.sizes?.length ? "sizes" : "foot", perFoot: String(d.perFoot), min: String(d.min), max: String(d.max),
        sizes: (d.sizes ?? []).map((s) => ({ name: s.name, h: String(s.h), price: String(s.price) })),
        sign: d.sign ?? "none", eagle: d.eagle, painted: d.painted, photo: d.photo, newPhoto: "",
      }
    : { slug: "", name: "", blurb: "", mode: "foot", perFoot: "", min: "1", max: "4", sizes: [], sign: "none", eagle: false, painted: false, photo: "", newPhoto: "" };

/** Crops the middle of a phone photo to the site's 4:5 shape, 1200 x 1500, as a JPEG. */
async function cropPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (img.naturalWidth < 480 || img.naturalHeight < 600) throw new Error("That photo is too small. Use one straight from your phone.");
    const want = 4 / 5;
    let w = img.naturalWidth, h = img.naturalHeight;
    if (w / h > want) w = h * want; else h = w / want;
    const canvas = document.createElement("canvas");
    canvas.width = 1200;
    canvas.height = 1500;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This phone could not read the photo.");
    ctx.drawImage(img, (img.naturalWidth - w) / 2, (img.naturalHeight - h) / 2, w, h, 0, 0, 1200, 1500);
    return canvas.toDataURL("image/jpeg", 0.86);
  } catch (e) {
    throw e instanceof Error && e.message.startsWith("That photo") ? e : new Error("That photo could not be opened. Try another one.");
  } finally {
    URL.revokeObjectURL(url);
  }
}

const field = "w-full rounded-[12px] border border-ink/25 bg-white px-3.5 py-3 text-base";
const label = "mt-4 block text-sm font-bold";
const primary = "w-full rounded-full bg-blaze px-6 py-3.5 text-base font-bold text-paper disabled:opacity-50";
const quiet = "w-full rounded-full border border-ink/30 px-6 py-3 text-base font-bold disabled:opacity-50";

export function EditorApp() {
  const [view, setView] = useState<View>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [designs, setDesigns] = useState<Design[]>([]);
  const [status, setStatus] = useState<Status>({ state: "live" });
  const [pendingPhotos, setPendingPhotos] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(toDraft());
  const [confirm, setConfirm] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [form, setForm] = useState({ code: "", password: "", key: "" });
  const [minPassword, setMinPassword] = useState(10);
  const [helper, setHelper] = useState<Helper | null>(null);
  const [words, setWords] = useState({ title: "", body: "", facebook: "", listings: {} as Record<string, string> });
  const [copied, setCopied] = useState(false);
  const [ask, setAsk] = useState(""); // which "put this on your website?" box is open
  const fileRef = useRef<HTMLInputElement>(null);

  const run = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 401 && view !== "login") setView("login");
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [view]);

  const load = useCallback(async () => {
    const data = await api("get");
    setDesigns(data.designs);
    setStatus(data.status);
    setPendingPhotos(data.pendingPhotos ?? []);
    setView((v) => (!data.hasKey ? "key" : v === "helper" ? "helper" : "list"));
    // The weekly helper's draft. The editor still works if it cannot be read.
    api("smart-get").then((h) => setHelper(h.draft ?? null)).catch(() => {});
  }, []);

  const start = useCallback(async () => {
    const s = await api("state");
    setMinPassword(s.minPassword ?? 10);
    if (!s.hasPassword) return setView("setup");
    if (!s.signedIn) return setView("login");
    await load();
  }, [load]);

  useEffect(() => {
    start().catch((e: Error) => { setError(e.message); setView("login"); });
  }, [start]);

  // While a change is being published, check every 20 seconds (pull mode: every minute) until it is live.
  useEffect(() => {
    if ((view !== "list" && view !== "helper") || status.state !== "publishing") return;
    const id = window.setInterval(() => { load().catch(() => {}); }, pull ? 60000 : 20000);
    return () => window.clearInterval(id);
  }, [view, status.state, load]);

  const photoOf = (d: { slug: string; photo: string }) => (pendingPhotos.includes(d.slug) ? `/edit-api.php?action=photo&slug=${d.slug}` : d.photo);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = () =>
    run(async () => {
      const sizes = draft.mode === "sizes" ? draft.sizes.map((s) => ({ name: s.name.trim(), h: Number(s.h), price: Number(s.price) })) : [];
      if (draft.mode === "sizes" && sizes.length === 0) throw new Error("Add at least one size, or switch to a price per foot.");
      const key = draft.slug || "new";
      const data = await api("save", {
        designs: [{
          slug: draft.slug, photoKey: key, name: draft.name, blurb: draft.blurb, perFoot: Number(draft.perFoot), min: Number(draft.min), max: Number(draft.max),
          sizes, sign: draft.sign === "none" ? null : draft.sign, eagle: draft.eagle, painted: draft.painted,
        }],
        photos: draft.newPhoto ? { [key]: draft.newPhoto } : {},
      });
      setConfirm(false);
      await load();
      if (!data.changed) setError("Nothing was different, so nothing was published.");
    });

  const openHelper = () => {
    if (!helper) return;
    setWords({
      title: helper.article?.title ?? "", body: helper.article?.body ?? "", facebook: helper.facebook?.text ?? "",
      listings: Object.fromEntries(helper.listings.map((l) => [l.slug, l.blurb])),
    });
    setError(""); setAsk(""); setCopied(false); setView("helper");
  };
  const approve = (body: Record<string, unknown>) =>
    run(async () => {
      const data = await api("smart-approve", { id: helper?.id, ...body });
      setHelper(data.draft);
      setStatus(data.status);
      setAsk("");
    });
  const mark = (body: Record<string, unknown>) =>
    run(async () => {
      const data = await api("smart-mark", { id: helper?.id, ...body });
      setHelper(data.draft);
      setAsk("");
    });
  const copy = (text: string) =>
    run(async () => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
      } catch {
        throw new Error("Copying did not work on this phone. Press and hold the text to copy it.");
      }
    });

  const head = (title: string, sub?: string) => (
    <header className="mb-5">
      <h1 className="display text-4xl uppercase leading-none">{title}</h1>
      {sub && <p className="mt-2 text-mute">{sub}</p>}
    </header>
  );
  // The "on its way" note. Pull mode: saved on the website, live within about 10 minutes, with what is waiting.
  const publishing = (pushText: string) => {
    if (status.state !== "publishing") return null;
    if (!pull) return <p role="status" className="mb-4 rounded-[12px] bg-pine px-4 py-3 font-bold text-paper">{pushText}</p>;
    const list = status.summary ?? [];
    return (
      <div role="status" className="mb-4 rounded-[12px] bg-pine px-4 py-3 text-paper">
        <p className="font-bold">Saved. {(status.waiting ?? 1) > 1 ? "Your changes go" : "Your change goes"} live on your website in about 10 minutes. You can close this page.</p>
        {list.length > 0 && <p className="mt-1 text-sm text-paper/80">Waiting: {list.slice(-3).join(", ")}{list.length > 3 ? `, and ${list.length - 3} more` : ""}</p>}
      </div>
    );
  };
  const problem = error && <p role="alert" className="mt-4 rounded-[12px] bg-blaze/10 px-4 py-3 font-bold text-blaze-deep">{error}</p>;

  if (view === "loading") return <p className="text-mute">Loading…</p>;

  if (view === "setup" || (view === "login" && codeSent)) {
    return (
      <section>
        {head(view === "setup" ? "Set up your editor" : "New password", "We email a code to the business address to make sure it is you. Then you choose a password.")}
        {!codeSent ? (
          <button className={primary} disabled={busy} onClick={() => run(async () => { await api("code", {}); setCodeSent(true); })}>
            Email me a code
          </button>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api("password", { code: form.code, password: form.password }); setCodeSent(false); setForm({ code: "", password: "", key: "" }); await load(); }); }}>
            <p className="rounded-[12px] bg-sawdust px-4 py-3">The code was sent to the business email. It works for 15 minutes.</p>
            <label className={label} htmlFor="code">Code from the email</label>
            <input id="code" className={field} inputMode="numeric" autoComplete="one-time-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} required />
            <label className={label} htmlFor="newpw">Choose a password (at least {minPassword} characters)</label>
            <input id="newpw" className={field} type="password" autoComplete="new-password" minLength={minPassword} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
            <button className={`${primary} mt-5`} disabled={busy}>Save password</button>
          </form>
        )}
        {problem}
      </section>
    );
  }

  if (view === "login") {
    return (
      <section>
        {head("Edit my site", "Sign in to change your carvings.")}
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api("login", { password: form.password }); setForm({ code: "", password: "", key: "" }); await load(); }); }}>
          <label className={label} htmlFor="pw">Password</label>
          <input id="pw" className={field} type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
          <button className={`${primary} mt-5`} disabled={busy}>Sign in</button>
        </form>
        <button className="mt-4 underline" disabled={busy} onClick={() => run(async () => { await api("code", {}); setCodeSent(true); })}>
          Forgot password? Email me a code
        </button>
        {problem}
      </section>
    );
  }

  if (view === "key") {
    return (
      <section>
        {head("One last step", "The editor needs a key so it can save your changes to the website. You make it once on GitHub.")}
        <ol className="list-decimal space-y-2 pl-5">
          <li>Open <a className="font-bold underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">GitHub: new key</a> and sign in.</li>
          <li>Token name: <strong>Website editor</strong>. Expiration: <strong>No expiration</strong>.</li>
          <li>Repository access: <strong>Only select repositories</strong>, then pick <strong>{editorConfig.githubRepo.split("/").pop()}</strong>.</li>
          <li>Permissions, Repository permissions, <strong>Contents</strong>: <strong>Read and write</strong>.</li>
          <li>Tap <strong>Generate token</strong>, copy it, and paste it below.</li>
        </ol>
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { await api("key", { key: form.key }); setForm({ code: "", password: "", key: "" }); await load(); }); }}>
          <label className={label} htmlFor="key">Paste the key here</label>
          <input id="key" className={field} type="password" autoComplete="off" value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} required />
          <button className={`${primary} mt-5`} disabled={busy}>Connect</button>
        </form>
        {problem}
      </section>
    );
  }

  if (view === "edit") {
    const shown = draft.newPhoto || (draft.slug ? photoOf(draft) : "");
    return (
      <section>
        <button className="mb-4 font-bold underline" onClick={() => { setError(""); setConfirm(false); setView("list"); }}>← Back to carvings</button>
        {head(draft.slug ? "Edit carving" : "Add a carving")}

        <div className="flex items-end gap-4">
          {shown ? <img src={shown} alt="" className="aspect-[4/5] w-32 rounded-[14px] object-cover" /> : <div className="grid aspect-[4/5] w-32 place-items-center rounded-[14px] bg-sawdust text-sm text-mute">No photo</div>}
          <div className="flex-1">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run(async () => set({ newPhoto: await cropPhoto(f) })); }} />
            <button className={quiet} disabled={busy} onClick={() => fileRef.current?.click()}>{shown ? "Change photo" : "Add photo"}</button>
            <p className="mt-2 text-sm text-mute">Tall photos work best. The middle is kept.</p>
          </div>
        </div>

        <label className={label} htmlFor="name">Name</label>
        <input id="name" className={field} value={draft.name} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
        <label className={label} htmlFor="blurb">Description</label>
        <textarea id="blurb" className={field} rows={4} maxLength={700} value={draft.blurb} onChange={(e) => set({ blurb: e.target.value })} />

        <p className={label}>How is it priced?</p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {(["foot", "sizes"] as const).map((m) => (
            <button key={m} aria-pressed={draft.mode === m} className={`rounded-[12px] border px-3 py-3 font-bold ${draft.mode === m ? "border-pine bg-pine text-paper" : "border-ink/25 bg-white"}`}
              onClick={() => set({ mode: m, sizes: m === "sizes" && draft.sizes.length === 0 ? [{ name: "Small", h: "1.5", price: "" }] : draft.sizes })}>
              {m === "foot" ? "By the foot" : "Set sizes"}
            </button>
          ))}
        </div>

        {draft.mode === "foot" ? (
          <div className="grid grid-cols-3 gap-2">
            <div><label className={label} htmlFor="pf">$ per foot</label><input id="pf" className={field} inputMode="numeric" value={draft.perFoot} onChange={(e) => set({ perFoot: e.target.value.replace(/\D/g, "") })} /></div>
            <div><label className={label} htmlFor="min">Shortest</label><select id="min" className={field} value={draft.min} onChange={(e) => set({ min: e.target.value })}>{heights.map((h) => <option key={h} value={h}>{feet(h)}</option>)}</select></div>
            <div><label className={label} htmlFor="max">Tallest</label><select id="max" className={field} value={draft.max} onChange={(e) => set({ max: e.target.value })}>{heights.map((h) => <option key={h} value={h}>{feet(h)}</option>)}</select></div>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {draft.sizes.map((s, i) => {
              const change = (patch: Partial<Draft["sizes"][number]>) => set({ sizes: draft.sizes.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="grid grid-cols-[1fr_5.5rem_5.5rem_2.5rem] items-center gap-2">
                  <input aria-label="Size name" className={field} placeholder="Small" maxLength={12} value={s.name} onChange={(e) => change({ name: e.target.value })} />
                  <select aria-label="Height" className={field} value={s.h} onChange={(e) => change({ h: e.target.value })}>{heights.map((h) => <option key={h} value={h}>{feet(h)}</option>)}</select>
                  <input aria-label="Price in dollars" className={field} inputMode="numeric" placeholder="$" value={s.price} onChange={(e) => change({ price: e.target.value.replace(/\D/g, "") })} />
                  <button aria-label={`Remove ${s.name || "size"}`} className="text-2xl font-bold text-blaze-deep" onClick={() => set({ sizes: draft.sizes.filter((_, n) => n !== i) })}>×</button>
                </div>
              );
            })}
            {draft.sizes.length < 6 && <button className="font-bold underline" onClick={() => set({ sizes: [...draft.sizes, { name: "", h: "2", price: "" }] })}>+ Add a size</button>}
          </div>
        )}

        <label className={label} htmlFor="sign">Does it hold a sign?</label>
        <select id="sign" className={field} value={draft.sign} onChange={(e) => set({ sign: e.target.value as Draft["sign"] })}>
          <option value="none">No sign</option>
          <option value="optional">Buyer can choose a sign or no sign</option>
          <option value="always">Always has a sign</option>
        </select>
        {/* The paint extras' tick box ("eagle" in carvings.json); hidden when the config offers neither extra. */}
        {extras.color.label || extras.accent.label ? (
          <label className="mt-4 flex items-center gap-3"><input type="checkbox" className="size-5" checked={draft.eagle} onChange={(e) => set({ eagle: e.target.checked })} /><span>{extras.editorLabel}</span></label>
        ) : null}
        <label className="mt-3 flex items-center gap-3"><input type="checkbox" className="size-5" checked={draft.painted} onChange={(e) => set({ painted: e.target.checked })} /><span>It comes painted at no extra cost</span></label>

        {problem}
        {!confirm ? (
          <button className={`${primary} mt-6`} disabled={busy} onClick={() => { setError(""); setConfirm(true); }}>Save</button>
        ) : (
          <div className="mt-6 rounded-[16px] bg-sawdust p-4">
            <p className="font-bold">Put this on your website?</p>
            <p className="mt-1 text-mute">Buyers will see it in {liveIn}, and new orders will be billed at these prices.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button className={quiet} disabled={busy} onClick={() => setConfirm(false)}>Not yet</button>
              <button className={primary} disabled={busy} onClick={save}>{busy ? "Saving…" : "Yes, publish"}</button>
            </div>
          </div>
        )}
      </section>
    );
  }

  if (view === "helper" && helper) {
    const r = helper.report ?? {};
    const card = "mt-5 rounded-[16px] border border-ink/15 bg-white p-4";
    const done = (text: string) => <p className="mt-3 rounded-[12px] bg-sawdust px-4 py-3 font-bold">{text}</p>;
    const askBox = (text: string, yes: () => void) => (
      <div className="mt-4 rounded-[16px] bg-sawdust p-4">
        <p className="font-bold">Put this on your website?</p>
        <p className="mt-1 text-mute">{text}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className={quiet} disabled={busy} onClick={() => setAsk("")}>Not yet</button>
          <button className={primary} disabled={busy} onClick={yes}>{busy ? "Saving…" : "Yes, publish"}</button>
        </div>
      </div>
    );
    return (
      <section>
        <button className="mb-4 font-bold underline" onClick={() => { setError(""); setView("list"); }}>← Back to carvings</button>
        {head("Weekly helper", `Draft for the week of ${shortDay(helper.week)}. Nothing goes on your website until you say so.`)}
        {publishing("Publishing… it usually takes about 3 minutes. You can close this page.")}
        {problem}

        <div className={card}>
          <h2 className="text-lg font-bold">Your week{r.from ? `, ${shortDay(r.from)} to ${shortDay(r.to)}` : ""}</h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <p className="rounded-[12px] bg-sawdust p-3"><span className="display block text-4xl leading-none">{r.visitors ?? 0}</span><span className="text-sm text-mute">visitors{r.hasBefore ? ` (${r.visitorsBefore ?? 0} the week before)` : ""}</span></p>
            <p className="rounded-[12px] bg-sawdust p-3"><span className="display block text-4xl leading-none">{r.views ?? 0}</span><span className="text-sm text-mute">pages looked at{r.hasBefore ? ` (${r.viewsBefore ?? 0} before)` : ""}</span></p>
          </div>
          {helper.summary && <p className="mt-3">{helper.summary}</p>}
          {!!r.topPages?.length && (
            <>
              <h3 className="mt-4 text-sm font-bold uppercase tracking-wide text-mute">Most looked at</h3>
              <ul className="mt-1">{r.topPages.map((p) => <li key={p.name} className="flex justify-between gap-3 border-b border-ink/10 py-1.5"><span className="capitalize">{pageName(p.name)}</span><span className="font-bold">{p.count}</span></li>)}</ul>
            </>
          )}
          {!!r.sources?.length && (
            <>
              <h3 className="mt-4 text-sm font-bold uppercase tracking-wide text-mute">Where visitors came from</h3>
              <ul className="mt-1">{r.sources.map((p) => <li key={p.name} className="flex justify-between gap-3 border-b border-ink/10 py-1.5"><span>{p.name === "direct" ? "Typed the address or a saved link" : p.name === "ai" ? "AI assistants" : p.name.charAt(0).toUpperCase() + p.name.slice(1)}</span><span className="font-bold">{p.count}</span></li>)}</ul>
            </>
          )}
        </div>

        {helper.tip && (
          <div className={`${card} border-pine`}>
            <h2 className="text-lg font-bold">Tip of the week</h2>
            <p className="mt-2">{helper.tip}</p>
          </div>
        )}

        {helper.facebook && (
          <div className={card}>
            <h2 className="text-lg font-bold">Facebook post</h2>
            <p className="mt-1 text-sm text-mute">Change the words if you like, copy it, and post it on your Page.</p>
            <label className="sr-only" htmlFor="fb">Facebook post</label>
            <textarea id="fb" className={`${field} mt-3`} rows={7} value={words.facebook} onChange={(e) => { setCopied(false); setWords({ ...words, facebook: e.target.value }); }} />
            <button className={`${primary} mt-3`} disabled={busy} onClick={() => copy(words.facebook)}>{copied ? "Copied ✓" : "Copy the post"}</button>
            {helper.facebook.status === "new" ? (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button className={quiet} disabled={busy} onClick={() => mark({ what: "facebook", status: "used" })}>I posted it</button>
                <button className={quiet} disabled={busy} onClick={() => mark({ what: "facebook" })}>Skip</button>
              </div>
            ) : done(helper.facebook.status === "used" ? "Marked as posted. The helper will remember." : "Skipped.")}
          </div>
        )}

        {helper.article && (
          <div className={card}>
            <h2 className="text-lg font-bold">Article for your website</h2>
            {helper.article.status === "new" ? (
              <>
                <p className="mt-1 text-sm text-mute">An article helps people nearby find you on Google. Read it and fix anything that is not right. A line starting with ## is a heading.</p>
                <label className={label} htmlFor="atitle">Title</label>
                <input id="atitle" className={field} maxLength={90} value={words.title} onChange={(e) => setWords({ ...words, title: e.target.value })} />
                <label className={label} htmlFor="abody">Article</label>
                <textarea id="abody" className={field} rows={18} value={words.body} onChange={(e) => setWords({ ...words, body: e.target.value })} />
                {ask === "article" ? askBox(`It will show on your website's blog in ${liveIn}.`, () => approve({ what: "article", article: { title: words.title, description: helper.article?.description ?? "", body: words.body } })) : (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button className={quiet} disabled={busy} onClick={() => mark({ what: "article" })}>Skip</button>
                    <button className={primary} disabled={busy} onClick={() => { setError(""); setAsk("article"); }}>Publish</button>
                  </div>
                )}
              </>
            ) : done(helper.article.status === "published" ? `Published: ${helper.article.title}` : "Skipped this week's article.")}
          </div>
        )}

        {helper.listings.map((l) => (
          <div key={l.slug} className={card}>
            <h2 className="text-lg font-bold">New description: {l.name}</h2>
            {l.status === "new" ? (
              <>
                <label className="sr-only" htmlFor={`l-${l.slug}`}>Description for {l.name}</label>
                <textarea id={`l-${l.slug}`} className={`${field} mt-3`} rows={5} maxLength={700} value={words.listings[l.slug] ?? ""} onChange={(e) => setWords({ ...words, listings: { ...words.listings, [l.slug]: e.target.value } })} />
                {ask === l.slug ? askBox(`It replaces the description on this carving's page in ${liveIn}.`, () => approve({ what: "listing", slug: l.slug, blurb: words.listings[l.slug] ?? "" })) : (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button className={quiet} disabled={busy} onClick={() => mark({ what: "listing", slug: l.slug })}>Skip</button>
                    <button className={primary} disabled={busy} onClick={() => { setError(""); setAsk(l.slug); }}>Use this</button>
                  </div>
                )}
              </>
            ) : done(l.status === "published" ? "Published." : "Skipped.")}
          </div>
        ))}
      </section>
    );
  }

  return (
    <section>
      {head("My carvings", "Tap a carving to change its photo, words or prices.")}
      {helper && (
        <button className={`mb-4 flex w-full items-center gap-3 rounded-[16px] p-4 text-left ${waiting(helper) ? "bg-pine text-paper" : "border border-ink/15 bg-white"}`} onClick={openHelper}>
          <span className="flex-1">
            <span className="block text-lg font-bold">Weekly helper</span>
            <span className={`block text-sm ${waiting(helper) ? "text-paper/80" : "text-mute"}`}>
              {waiting(helper) ? `${waiting(helper)} thing${waiting(helper) === 1 ? "" : "s"} waiting for your OK` : "This week's report and tip"}
            </span>
          </span>
          <span aria-hidden="true" className="text-2xl">›</span>
        </button>
      )}
      {publishing("Publishing your change… it usually takes about 3 minutes. You can close this page.")}
      {status.state === "stuck" && <p role="alert" className="mb-4 rounded-[12px] bg-blaze/10 px-4 py-3 font-bold text-blaze-deep">Your last change has not gone live after {status.minutes} minutes. Your site is still showing the old version. Tell Claude.</p>}
      {problem}
      <ul className="mt-4 space-y-3">
        {designs.map((d) => (
          <li key={d.slug}>
            <button className="flex w-full items-center gap-4 rounded-[16px] border border-ink/15 bg-white p-3 text-left" onClick={() => { setError(""); setConfirm(false); setDraft(toDraft(d)); setView("edit"); }}>
              <img src={photoOf(d)} alt="" loading="lazy" className="aspect-[4/5] w-16 rounded-[10px] object-cover" />
              <span className="flex-1">
                <span className="block text-lg font-bold">{d.name}</span>
                <span className="block text-sm text-mute">{priceLine(d)}</span>
              </span>
              <span aria-hidden="true" className="text-2xl text-mute">›</span>
            </button>
          </li>
        ))}
      </ul>
      <button className={`${primary} mt-5`} onClick={() => { setError(""); setConfirm(false); setDraft(toDraft()); setView("edit"); }}>+ Add a carving</button>
      <button className="mt-6 block underline" onClick={() => run(async () => { await api("logout", {}); setView("login"); })}>Sign out</button>
    </section>
  );
}
