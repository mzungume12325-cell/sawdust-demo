# Articles

One JSON file per article, shown at /blog/<slug>/. They are written by the weekly helper
(scripts/smart-weekly.mjs) and only land here after the owner approves them in /edit/.

Fields: slug, date (YYYY-MM-DD, in the carver's time zone), title, description, body, carvings (slugs of carvings to show under it).
In `body`, a blank line starts a new paragraph and a line starting with "## " is a heading.
