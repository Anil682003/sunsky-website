/**
 * Where the cookie overview goes inside the CMS's Cookiebeleid section.
 *
 * The policy text is written in the dashboard; the table of cookies comes from code
 * (components/CookieOverview), so it always matches the cookie settings screen. The text decides
 * where the table sits:
 *   1. a line reading exactly "[cookie-overzicht]" is replaced by the table;
 *   2. otherwise the table follows the paragraph that mentions the "cookieoverzicht" (the
 *      policy's section 5 says "Het actuele cookieoverzicht vermeldt ...");
 *   3. otherwise it closes the section.
 */
const MARKER = /^[ \t]*\[cookie-overzicht\][ \t]*$/im;

/** Is this CMS section the cookie policy? */
export const isCookiePolicySection = (section) => /cookie/i.test(String(section?.heading || ''));

/** The section body split around the overview: { before, after }. */
export function splitAtCookieOverview(body) {
  const text = String(body ?? '');
  const m = MARKER.exec(text);
  if (m) {
    return { before: text.slice(0, m.index).replace(/\s+$/, ''), after: text.slice(m.index + m[0].length).replace(/^\s+/, '') };
  }
  const paragraphs = text.split(/\n[ \t]*\n/);
  const at = paragraphs.findIndex((p) => /cookieoverzicht/i.test(p));
  if (at >= 0) {
    return { before: paragraphs.slice(0, at + 1).join('\n\n'), after: paragraphs.slice(at + 1).join('\n\n') };
  }
  return { before: text, after: '' };
}
