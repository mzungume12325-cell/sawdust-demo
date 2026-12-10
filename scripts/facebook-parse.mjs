// Node copy of the parsing in public/facebook.php (kept for tests). Keep the two in step.

export function extractPosts(html) {
  const key = '"timelinePosts":[';
  const at = html.indexOf(key);
  if (at < 0) return [];
  const start = at + key.length - 1;
  let depth = 0;
  let inStr = false;
  let i = start;
  for (; i < html.length; i++) {
    const c = html[i];
    if (inStr) {
      if (c === "\\") i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  try {
    const posts = JSON.parse(html.slice(start, i + 1));
    return Array.isArray(posts) ? posts : [];
  } catch {
    return [];
  }
}

const FBCDN = /^https:\/\/[a-z0-9.-]+\.fbcdn\.net\//;

export function toCards(posts) {
  const cards = [];
  for (const p of [...posts].sort((a, b) => (b.createdTime ?? 0) - (a.createdTime ?? 0))) {
    const caption = String(p.message ?? "").replace(/\s+/g, " ").trim();
    const images = Array.isArray(p.albumPhotoURLs) && p.albumPhotoURLs.length > 0 ? p.albumPhotoURLs : p.photoURL ? [p.photoURL] : [];
    const single = images.length === 1;
    for (const img of images) {
      if (typeof img !== "string" || !FBCDN.test(img)) continue;
      cards.push({
        img,
        w: single ? p.photoWidth ?? 0 : 0,
        h: single ? p.photoHeight ?? 0 : 0,
        caption,
        time: (p.createdTime ?? 0) * 1000,
        kind: String(p.attachmentType ?? ""),
      });
    }
  }
  return cards;
}
