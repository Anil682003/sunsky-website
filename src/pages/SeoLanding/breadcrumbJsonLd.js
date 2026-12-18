/**
 * BreadcrumbList, which §15 lists as in scope for Phase 1.
 *
 * Google requires `item` on every level but the last (Search Console, Levent 18 Dec 2026:
 * "Missing field 'item'"). A middle level with no page of its own is left out rather than
 * listed without a URL; the last level is the page itself, at its canonical URL.
 */
export function breadcrumbJsonLd(page, origin) {
  const all = page.breadcrumbs || [];
  const crumbs = all.filter((c, i) => c.path || i === all.length - 1);
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => {
      const path = c.path || (i === crumbs.length - 1 ? page.canonicalPath : null);
      return {
        '@type': 'ListItem',
        position: i + 1,
        name: c.label,
        ...(path ? { item: `${origin}${path}` } : {}),
      };
    }),
  };
}
