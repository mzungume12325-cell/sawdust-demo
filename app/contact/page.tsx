import { ContactForm } from "@/components/ContactForm";
import { JsonLd } from "@/components/JsonLd";
import { ButtonLink, Eyebrow } from "@/components/ui";
import { breadcrumbLd, pageMetadata } from "@/lib/seo";
import { absoluteUrl, features, mainAction, site, socialLinks } from "@/lib/site";

const work = ["custom chainsaw carvings", ...(features.signs ? ["signs"] : []), ...(features.onSite ? ["on-site work"] : [])];

export const metadata = pageMetadata({
  title: "Contact & Free Estimate",
  description: `Call, email, or send photos for a free estimate on ${work.length > 2 ? `${work.slice(0, -1).join(", ")}, and ${work.at(-1)}` : work.join(" and ")}. ${site.name}, ${site.location}.`,
  path: "/contact/",
});

const contactLd = {
  "@context": "https://schema.org",
  "@type": "ContactPage",
  name: `Contact ${site.name}`,
  url: absoluteUrl("/contact/"),
  mainEntity: { "@id": `${site.url}/#business` },
};

export default function ContactPage() {
  return (
    <>
      <JsonLd data={[breadcrumbLd("Contact", "/contact/"), contactLd]} />
      <section className="bg-ink pt-32 text-paper lg:pt-40">
        <div className="mx-auto max-w-7xl px-6 pb-14 lg:px-12 lg:pb-20">
          <Eyebrow tone="grain">{site.location}</Eyebrow>
          <h1 className="display mt-3 max-w-5xl text-6xl sm:text-7xl lg:text-[112px]">Let&apos;s make something together.</h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-paper/80 sm:text-lg">
            {features.signs ? "A farm sign, a custom sculpture, or a question." : "A custom sculpture, or a question."}
            {features.onSite ? " For a tree or stump, the on-site bid form is quickest: you get prices for a few heights." : ""}
          </p>
        </div>
      </section>
      <section className="mx-auto grid max-w-7xl gap-12 px-6 py-14 lg:grid-cols-[1fr_1.2fr] lg:gap-20 lg:px-12 lg:py-24">
        <div>
          <ul className="space-y-6">
            <li>
              <Eyebrow>Call or text</Eyebrow>
              <a href={site.phoneHref} className="display mt-2 block text-5xl hover:text-blaze-deep">
                {site.phone}
              </a>
            </li>
            <li>
              <Eyebrow>Email</Eyebrow>
              <a href={site.emailHref} className="mt-2 block break-all text-lg font-medium hover:text-blaze-deep">
                {site.email}
              </a>
            </li>
            <li>
              <Eyebrow>Where</Eyebrow>
              <p className="mt-2 text-lg text-mute">{site.serviceAreaLine}</p>
            </li>
            {site.venmo ? (
              <li>
                <Eyebrow>Venmo</Eyebrow>
                <a href={`https://venmo.com/u/${site.venmo}`} target="_blank" rel="noopener noreferrer" className="mt-2 block text-lg font-medium hover:text-blaze-deep">
                  @{site.venmo}
                </a>
              </li>
            ) : null}
          </ul>
          {socialLinks.length ? (
            <div className="mt-6 flex flex-wrap gap-x-5 text-sm font-semibold [&>a]:inline-flex [&>a]:min-h-11 [&>a]:items-center">
              {socialLinks.map((l) => (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-blaze-deep">
                  {l.label}
                </a>
              ))}
            </div>
          ) : null}
          {features.onSite ? (
            <div className="mt-10 rounded-[28px] bg-ink p-6 text-paper">
              <p className="display text-3xl">Got a tree or stump?</p>
              <p className="mt-2 text-paper/75">Send the trunk size, your idea and a photo for a free bid.</p>
              <ButtonLink href={mainAction.href} className="mt-5">
                {mainAction.start}
              </ButtonLink>
            </div>
          ) : null}
        </div>
        <div className="rounded-[28px] bg-sawdust p-5 sm:p-8">
          <h2 className="display text-4xl">Send a message</h2>
          <div className="mt-6">
            <ContactForm />
          </div>
        </div>
      </section>
    </>
  );
}
