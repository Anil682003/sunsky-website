import { SITE_DESCRIPTION, SITE_TITLE } from './hotelHead';

/**
 * The tab title, meta description, canonical and robots tag after a move INSIDE the site.
 *
 * The server writes all four for the page a visitor (or crawler) first loads. React Router then
 * moves between pages without a request, so whatever a page does not set itself stays as the
 * previous page left it. That is how the hotel tab kept the first hotel's name (08.21 §3).
 *
 * The rule is simple and the same for every page that uses it: a page writes all of its tags
 * when it shows, and when it goes the site-wide title and description come back and its
 * canonical and robots tags are removed. Restoring "what was there before" is NOT the rule:
 * on a first load that is the server's tags for this very page, so putting them back after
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

/**
 * @param {{ title?: string, description?: string|null, canonical?: string|null, robots?: string|null }} head
 *   `description` null removes the tag (a page with nothing written has none, as server-side);
 *   `robots` is written only when it is not the default `index,follow`.
 */
export function setDocumentHead({ title, description, canonical, robots } = {}) {
  if (typeof document === 'undefined') return;
  document.title = title || SITE_TITLE;

  if (description) tag('meta[name="description"]', DESCRIPTION).setAttribute('content', description);
  else tag('meta[name="description"]')?.remove();

  if (canonical) tag('link[rel="canonical"]', CANONICAL).setAttribute('href', canonical);
  else tag('link[rel="canonical"]')?.remove();

  if (robots && robots !== 'index,follow') tag('meta[name="robots"]', ROBOTS).setAttribute('content', robots);
  else tag('meta[name="robots"]')?.remove();
}

/** Back to the site-wide title and description, with no canonical or robots tag of a page. */
export function resetDocumentHead() {
  setDocumentHead({ title: SITE_TITLE, description: SITE_DESCRIPTION });
}
