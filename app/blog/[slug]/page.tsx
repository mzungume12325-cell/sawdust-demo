import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/JsonLd";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { blocks, findPost, longDate, postPath, posts } from "@/lib/blog";
import { designPath, findDesign, fromPrice, type Design } from "@/lib/carvings";
import { pageMetadata } from "@/lib/seo";
import { absoluteUrl, site } from "@/lib/site";

// One page per article (/blog/<slug>/). The words come from a file in content/blog/; the carvings named in the
// file are shown underneath with their photo and price, so every article leads to something a visitor can order.

export const dynamicParams = false;
export function generateStaticParams() {
  // A static site needs at least one page here, so before the first article there is one empty address that
  // answers "not found".
  return posts.length ? posts.map((p) => ({ slug: p.slug })) : [{ slug: "none-yet" }];
}

const shown = (slugs: string[]) => slugs.map(findDesign).filter((d): d is Design => !!d);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const post = findPost((await params).slug);
  if (!post) return { robots: { index: false, follow: false } };
  const first = shown(post.carvings)[0];
  return pageMetadata({
    title: post.title,
    description: post.description || post.title,
    path: postPath(post.slug),
    ...(first ? { image: { url: first.big, width: 1200, height: 1500, alt: first.alt } } : {}),
  });
}

export default async function PostPage({ params }: { params: Promise<{ slug: string }> }) {
  const post = findPost((await params).slug);
  if (!post) notFound();
  const carvings = shown(post.carvings);
  const url = absoluteUrl(postPath(post.slug));
  const ld = [
    {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "@id": `${url}#article`,
      headline: post.title,
      description: post.description || undefined,
      datePublished: post.date,
      dateModified: post.date,
      mainEntityOfPage: url,
      inLanguage: "en-US",
      ...(carvings[0] ? { image: absoluteUrl(carvings[0].big) } : {}),
      author: { "@type": "Organization", name: site.name, url: site.url },
      publisher: { "@id": `${site.url}/#business` },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl("/") },
        { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl("/blog/") },
        { "@type": "ListItem", position: 3, name: post.title, item: url },
      ],
    },
  ];

  return (
    <div className="bg-paper pt-28 lg:pt-36">
      <JsonLd data={ld} />
      <article className="mx-auto max-w-3xl px-6 pb-16 lg:pb-24">
        <Eyebrow>
          <Link prefetch={false} href="/blog/" className="hover:underline">
            Blog
          </Link>
        </Eyebrow>
        <h1 className="display mt-3 text-4xl leading-[1.05] sm:text-5xl">{post.title}</h1>
        <p className="mt-4 text-sm text-mute">
          <time dateTime={post.date}>{longDate(post.date)}</time> · {site.name}, {site.location}
        </p>

        <div className="mt-8">
          {blocks(post.body).map((b, i) =>
            b.type === "h" ? (
              <h2 key={i} className="mt-9 text-2xl font-bold">
                {b.text}
              </h2>
            ) : (
              <p key={i} className="mt-4 text-[17px] leading-relaxed text-ink/85">
                {b.text}
              </p>
            ),
          )}
        </div>

        {carvings.length > 0 && (
          <section aria-label="Carvings in this article" className="mt-12">
            <h2 className="text-2xl font-bold">Carvings in this article</h2>
            <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {carvings.map((d) => (
                <Link key={d.slug} prefetch={false} href={designPath(d.slug)} className="group block">
                  <img src={d.photo} alt={d.alt} width={480} height={600} loading="lazy" className="aspect-[4/5] w-full rounded-[14px] object-cover" />
                  <span className="mt-2 block font-bold group-hover:text-blaze-deep">{d.name}</span>
                  <span className="block text-sm text-mute">From ${fromPrice(d)}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="mt-12 flex flex-wrap gap-3">
          <ButtonLink href="/custom/">Order a carving</ButtonLink>
          <ButtonLink href="/contact/" variant="outlineDark">
            Ask {site.owner} a question
          </ButtonLink>
        </div>
      </article>
    </div>
  );
}
