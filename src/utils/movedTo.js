/**
 * PURE, Node-safe (the server imports it). Where a moved SEO URL sends the visitor.
 *
 * 08.21 §2 (Levent, 21 Dec 2026): a hotel link carries the visitor's travel selection in its
 * query string (dates, passengers, rooms, airports, duration, product). When the URL they
 * used has moved (a renamed slug, the code as last segment, a different capitalisation),
 * the redirect used to send them to the bare new path, so the hotel page opened with every
 * one of those choices gone. The query and the #fragment now travel with it, unchanged.
 *
 * Only a path on this site is accepted, so a redirect can never point at another host.
 *
 * @param {string} redirectTo the resolver's target path, e.g. /hotel/turkije/antalya/delphin-imperial
 * @param {string} [search]   the request's own query, with or without its "?"
 * @param {string} [hash]     the request's #fragment (the browser never sends it to the server)
 * @returns {string|null}     the full target, or null when redirectTo is not a path on this site
 */
export function movedTo(redirectTo, search = '', hash = '') {
  const to = String(redirectTo || '');
  if (!to.startsWith('/') || to.startsWith('//') || to.includes('\\')) return null;
  const query = String(search || '').replace(/^\?/, '');
  const fragment = String(hash || '').replace(/^#/, '');
  const [path, own = ''] = to.split('#')[0].split('?');
  const joined = [own, query].filter(Boolean).join('&');
  return `${path}${joined ? `?${joined}` : ''}${fragment ? `#${fragment}` : ''}`;
}
