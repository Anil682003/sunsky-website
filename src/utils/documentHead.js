import { SITE_DESCRIPTION, SITE_TITLE } from './hotelHead';
import { SITE_DOMAINS, siteForHost } from './siteDomain';

/**
 * The head tags a page owns, rewritten after a move INSIDE the site: the tab title, meta
 * description, canonical, robots, the hreflang pair and the share card (Open Graph, Twitter).
 *
 * The server writes all of them for the page a visitor (or crawler) first loads. React Router
 * then moves between pages without a request, so whatever a page does not set itself stays as
 * the previous page left it. That is how the hotel tab kept the first hotel's name, and its
 * hreflang and share card kept naming it too (08.21 §3, retest 22 Dec 2026).
 *
 * The rule is simple and the same for every page that uses it: a page writes its tags when it
 * shows, and when it goes the site-wide title, description and share card come back and its
 * canonical, robots and hreflang tags are removed. Restoring "what was there before" is NOT the
 * rule: on a first load that is the server's tags for this very page, so putting them back after
 * leaving it named the previous page again.
 */

function tag(selector, create) {
  let el = document.head.querySelector(selector);
  if (!el && create) {
    el = document.createElement(create.tag);
    for (const [k, v] of Object.entries(create.attrs)) el.setAttribute(k, v);
    document.head.appendChild(el);
  }
  return el;
}

const DESCRIPTION = { tag: 'meta', attrs: { name: 'description' } };
const CANONICAL = { tag: 'link', attrs: { rel: 'canonical' } };
const ROBOTS = { tag: 'meta', attrs: { name: 'robots' } };

/** The hreflang pair, as server/seo.js hreflangTags writes it: Belgium is the default. */
const HREFLANG = [['nl-BE', SITE_DOMAINS.BE], ['nl-NL', SITE_DOMAINS.NL], ['x-default', SITE_DOMAINS.BE]];

function writeAlternates(path) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
  if (!path) return;
  const p = String(path).startsWith('/') ? String(path) : `/${path}`;
  for (const [lang, origin] of HREFLANG) {
    const el = document.createElement('link');
    el.setAttribute('rel', 'alternate');
    el.setAttribute('hreflang', lang);
    el.setAttribute('href', origin + p);
    document.head.appendChild(el);
  }
}

function setMeta(attr, key, value) {
  const selector = `meta[${attr}="${key}"]`;
  if (value) tag(selector, { tag: 'meta', attrs: { [attr]: key } }).setAttribute('content', value);
  else tag(selector)?.remove();
}

/** This domain's origin (www.sunsky.be / www.sunsky.nl), as the server writes it. */
export function siteOrigin() {
  return siteForHost(
    typeof window !== 'undefined' ? window.location.hostname : '',
    import.meta.env?.VITE_SITE_ORIGIN || SITE_DOMAINS.BE,
  ).origin;
}

/** The share card every page without its own carries (index.html, on this domain). */
function defaultShare() {
  const origin = siteOrigin();
  return { title: SITE_TITLE, description: SITE_DESCRIPTION, url: origin, image: `${origin}/sunsky-favicon.png`, large: false };
}

/**
 * The share card, the same tags server/index.js writes for a hotel. The photo's pixel size is
 * not known here, so the size tags the server may have written for another photo are removed
 * rather than left describing the wrong one.
 */
function writeShare({ title, description, url, image, large }) {
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
  setMeta('property', 'og:url', url);
  setMeta('property', 'og:image', image);
  setMeta('property', 'og:image:alt', large ? title : null);
  setMeta('property', 'og:image:width', null);
  setMeta('property', 'og:image:height', null);
  setMeta('name', 'twitter:card', large ? 'summary_large_image' : 'summary');
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);
  setMeta('name', 'twitter:image', image);
}

/**
 * @param {{ title?: string, description?: string|null, canonical?: string|null,
 *   robots?: string|null, alternates?: string|null,
 *   share?: { title: string, description: string, url: string, image?: string|null } }} head
 *   `description` null removes the tag (a page with nothing written has none, as server-side);
 *   `robots` is written only when it is not the default `index,follow`;
 *   `alternates` is the canonical PATH the hreflang pair names (null removes the pair);
 *   `share` is the page's share card; with a photo it is a large one, without, the site icon.
 *   `alternates` and `share` left out leave those tags as they are: a page that does not own
 *   them never touches them, and the page before it took its own away when it left.
 */
export function setDocumentHead({ title, description, canonical, robots, alternates, share } = {}) {
  if (typeof document === 'undefined') return;
  document.title = title || SITE_TITLE;

  if (description) tag('meta[name="description"]', DESCRIPTION).setAttribute('content', description);
  else tag('meta[name="description"]')?.remove();

  if (canonical) tag('link[rel="canonical"]', CANONICAL).setAttribute('href', canonical);
  else tag('link[rel="canonical"]')?.remove();

  if (robots && robots !== 'index,follow') tag('meta[name="robots"]', ROBOTS).setAttribute('content', robots);
  else tag('meta[name="robots"]')?.remove();

  if (alternates !== undefined) writeAlternates(alternates);
  if (share) {
    writeShare(share.image
      ? { ...share, large: true }
      : { ...share, image: defaultShare().image, large: false });
  }
}

/** Back to the site-wide title, description and share card, with no tags of a page. */
export function resetDocumentHead() {
  setDocumentHead({ title: SITE_TITLE, description: SITE_DESCRIPTION, alternates: null });
  if (typeof document !== 'undefined') writeShare(defaultShare());
}
