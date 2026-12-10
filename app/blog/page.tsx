import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { Eyebrow } from "@/components/ui";
import { longDate, postPath, posts } from "@/lib/blog";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { copy, features } from "@/lib/site";

// The list of articles. They come from content/blog/ (written by the weekly helper, approved by the owner in /edit/).
// Until the first article is approved the page asks search engines not to list it, and nothing links to it.
export const metadata = {
  ...pageMetadata({
    title: "Chainsaw Carving Blog",
    description: copy.blogDescription,
    path: "/blog/",
  }),
  ...(posts.length ? {} : { robots: { index: false, follow: true } }),
};

export default function BlogPage() {
  // Turned off in carver.config.json (pages.blog): the address shows "page not found".
  if (!features.blog) notFound();
  return (
    <div className="bg-paper pt-28 lg:pt-36">
      <JsonLd data={[breadcrumbLd("Blog", "/blog/")]} />
      <div className="mx-auto max-w-3xl px-6 pb-16 lg:pb-24">
        <Eyebrow>Blog</Eyebrow>
        <h1 className="display mt-3 text-5xl sm:text-6xl">Carving notes.</h1>
        {posts.length === 0 ? (
          <p className="mt-8 text-[17px] leading-relaxed text-ink/85">The first article is on its way.</p>
        ) : (
          <ul className="mt-10 space-y-8">
            {posts.map((p) => (
              <li key={p.slug} className="border-b border-ink/10 pb-8">
                <p className="text-sm text-mute">{longDate(p.date)}</p>
                <h2 className="mt-1 text-2xl font-bold leading-snug">
                  <Link prefetch={false} href={postPath(p.slug)} className="hover:text-blaze-deep">
                    {p.title}
                  </Link>
                </h2>
                {p.description && <p className="mt-2 text-[17px] leading-relaxed text-ink/85">{p.description}</p>}
                <Link prefetch={false} href={postPath(p.slug)} className="mt-3 inline-flex min-h-11 items-center font-bold text-blaze-deep underline">
                  Read it
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
