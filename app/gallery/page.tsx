import { GalleryGrid } from "@/components/GalleryGrid";
import { JsonLd } from "@/components/JsonLd";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { snapshotEntries } from "@/lib/album";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { absoluteUrl, mainAction, site } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Chainsaw Carving Gallery",
  description: `Browse recent custom chainsaw carvings, farm signs, and on-site sculptures by ${site.owner} in ${site.location}. The album updates as new pieces are finished.`,
  path: "/gallery/",
});

const collectionLd = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "Chainsaw carving gallery",
  description: `Recent custom chainsaw carvings, signs, and on-site sculptures by ${site.owner} in ${site.location}.`,
  url: absoluteUrl("/gallery/"),
  numberOfItems: snapshotEntries.length,
  isPartOf: { "@id": `${site.url}/#business` },
};

const link = "font-semibold text-grain underline underline-offset-4";

export default function GalleryPage() {
  return (
    <div className="bg-char pt-32 text-paper lg:pt-40">
      <JsonLd data={[breadcrumbLd("Gallery", "/gallery/"), collectionLd]} />
      <div className="mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-12">
        <div className="px-2 sm:px-0">
          <Eyebrow tone="grain">Updates when I add photos to the album</Eyebrow>
          <h1 className="display mt-3 text-6xl sm:text-7xl lg:text-[112px]">The work, as it happens.</h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-paper/75 sm:text-lg">
            {site.album ? (
              <>
                New pictures of chainsaw carvings, signs, and on-site sculptures show up here after they land in my{" "}
                <a href={site.album} target="_blank" rel="noopener noreferrer" className={link}>
                  Google album
                </a>
                .
              </>
            ) : (
              "Photos of finished carvings will show up here soon."
            )}
            {site.facebookShare ? (
              <>
                {" "}For the story behind each piece, I post on{" "}
                <a href={site.facebookShare} target="_blank" rel="noopener noreferrer" className={link}>
                  Facebook
                </a>
                .
              </>
            ) : null}
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={mainAction.href}>{mainAction.long}</ButtonLink>
            <ButtonLink href="/contact/" variant="outlineLight">
              Ask about a piece
            </ButtonLink>
          </div>
        </div>
        <div className="mt-12">
          <GalleryGrid />
        </div>
      </div>
    </div>
  );
}
