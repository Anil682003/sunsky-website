/**
 * The authored SEO text for a hotel, prepared for the block on the hotel page
 * (08.21.09 "Hotel SEO Content Display" V1.0, 18 December 2026).
 *
 * CMS → SEO Pages → Hotel has two fields. Intro Content is a short paragraph and Main
 * Content is the long text, and the authored Main Content opens with its own "## " heading:
 *
 *     ## Op vakantie naar Senza The Inn Resort & Spa
 *
 *     Ontdek de Turkse Rivièra tijdens jouw verblijf in …
 *
 * The approved mock-up shows that line as the card's title, with the Intro under it and the
 * rest behind "Meer lezen". So the heading is lifted out of the body rather than printed
 * twice, which is all this file does: it reads the author's own words and never writes any.
 * A hotel whose Main Content has no leading heading keeps its whole body, and the card falls
 * back to the title the caller passes in.
 */

/** A "## Heading" on the first non-empty line, or null. */
const LEADING_H2 = /^\s*##\s+(.+?)\s*$/;

/**
 * Split the authored Main Content into the card heading and the body under it.
 *
 * PURE.
 *
 * @param {string|null|undefined} content the Main Content field, as the author typed it
 * @returns {{ heading: string|null, body: string }}
 */
export function splitSeoContent(content) {
  const text = String(content ?? '').replace(/\r\n?/g, '\n');
  if (!text.trim()) return { heading: null, body: '' };

  const lines = text.split('\n');
  let i = 0;
  while (i < lines.length && !lines[i].trim()) i += 1;

  const m = LEADING_H2.exec(lines[i] ?? '');
  // A "### " sub-heading is not the title: LEADING_H2 does not match it, and it stays in the
  // body where the author put it.
  if (!m) return { heading: null, body: text.trim() };

  return { heading: m[1], body: lines.slice(i + 1).join('\n').trim() };
}

/**
 * What the hotel page should show, from the resolver's answer.
 *
 * `null` when there is nothing authored: §1 of the brief, "hide the entire block when both
 * content fields are empty". A page with only one of the two is shown without placeholders,
 * which is why `intro` and `body` are independent here and the caller renders what it gets.
 *
 * PURE.
 *
 * @param {{ intro?: string|null, content?: string|null }|null|undefined} page
 * @returns {{ heading: string|null, intro: string, body: string }|null}
 */
export function hotelSeoBlock(page) {
  const intro = String(page?.intro ?? '').trim();
  const { heading, body } = splitSeoContent(page?.content);
  if (!intro && !body && !heading) return null;
  return { heading, intro, body };
}
