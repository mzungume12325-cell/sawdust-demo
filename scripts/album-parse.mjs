// Reads photo entries out of a public Google Photos shared-album page.
// public/album.php does the same thing in PHP on the live server; keep the two in step.
//
// Each photo in the page data looks like:
//   ["AF1Qip...",["https://lh3.googleusercontent.com/pw/<id>",<width>,<height>,...],<takenMs>,"<hash>",<tzOffset>,<addedMs>,...
// Returns [{ id, w, h, taken }] newest first (by the date the photo was taken,
// then by the date it was added to the album).
export const ENTRY_RE =
  /\["AF1Qip[\w-]+",\["https:\/\/lh3\.googleusercontent\.com\/pw\/([\w-]+)",(\d+),(\d+),[\s\S]{0,400}?\],(\d{13}),"[^"]*",-?\d+,(\d{13})/g;

export function parseAlbumHtml(html) {
  const byId = new Map();
  for (const m of html.matchAll(ENTRY_RE)) {
    const [, id, w, h, taken, added] = m;
    if (!byId.has(id)) byId.set(id, { id, w: +w, h: +h, taken: +taken, added: +added });
  }
  return [...byId.values()]
    .sort((a, b) => b.taken - a.taken || b.added - a.added)
    .map(({ id, w, h, taken }) => ({ id, w, h, taken }));
}
