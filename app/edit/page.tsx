import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EditorApp } from "@/components/EditorApp";
import { features } from "@/lib/site";

export const metadata: Metadata = { title: "Edit my site", robots: { index: false, follow: false } };

// The owner's editor. Signing in and saving are handled by public/edit-api.php.
export default function EditPage() {
  // Turned off in carver.config.json (pages.editor): the address shows "page not found".
  if (!features.editor) notFound();
  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <EditorApp />
    </main>
  );
}
