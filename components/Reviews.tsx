import reviews from "@/data/reviews.json";
import { site } from "@/lib/site";
import { Eyebrow } from "./ui";

// Real customer reviews (copied word for word from the carver's Google Business Profile) in data/reviews.json:
// [{ "name": "Sarah M.", "stars": 5, "text": "…", "about": "Family name sign" }]
// Never write, invent or edit a review. While the list is empty this section shows nothing.

type Review = { name: string; stars: number; text: string; about?: string };
const list = reviews as Review[];
const GOOGLE_REVIEWS = site.googleReviews;

export function Reviews({ tone = "paper" }: { tone?: "paper" | "sawdust" }) {
  if (!list.length) return null;
  return (
    <section className={tone === "sawdust" ? "bg-sawdust" : "bg-paper"}>
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-12 lg:py-20">
        <div className="flex flex-col justify-between gap-3 px-2 sm:px-0 md:flex-row md:items-end">
          <div>
            <Eyebrow>From my Google reviews</Eyebrow>
            <h2 className="display mt-3 text-5xl sm:text-6xl">What folks say.</h2>
          </div>
          {GOOGLE_REVIEWS ? (
            <a href={GOOGLE_REVIEWS} target="_blank" rel="noopener noreferrer" className="font-bold text-pine underline underline-offset-4">
              Read them all on Google →
            </a>
          ) : null}
        </div>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {list.slice(0, 6).map((r) => (
            <figure key={r.name + r.text.slice(0, 20)} className="rounded-[22px] bg-white/60 p-5 shadow-sm ring-1 ring-ink/5">
              <p className="text-lg text-blaze" aria-label={`${r.stars} out of 5 stars`}>
                {"★".repeat(Math.max(0, Math.min(5, r.stars)))}
              </p>
              <blockquote className="mt-2 leading-relaxed text-ink/85">“{r.text}”</blockquote>
              <figcaption className="mt-3 text-sm font-bold">
                {r.name}
                {r.about ? <span className="font-normal text-mute"> · {r.about}</span> : null}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
