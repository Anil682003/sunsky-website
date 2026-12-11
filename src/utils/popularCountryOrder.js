/**
 * Country cards in Geo Data's "Popular order" (Levent, 11 Dec 2026): countries with an order
 * first (1, 2, 3…; a tie goes alphabetically), then every other country alphabetically by the
 * name the card shows. The input is not changed.
 *
 * @param {Array} list               the cards (or countries) to order
 * @param {(item) => number|null} rankOf  the item's Popular order, or null when it has none
 * @param {(item) => string} nameOf  the name shown on the card
 * @param {string} [locale]          for the alphabetical part
 */
export function sortByPopularOrder(list, rankOf, nameOf, locale) {
  const rank = (item) => {
    const n = Number(rankOf(item));
    return rankOf(item) != null && Number.isFinite(n) ? n : null;
  };
  const byName = (a, b) =>
    String(nameOf(a) ?? '').localeCompare(String(nameOf(b) ?? ''), locale, { sensitivity: 'base' });
  return [...(list ?? [])].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra != null && rb != null) return ra - rb || byName(a, b);
    if (ra != null) return -1;
    if (rb != null) return 1;
    return byName(a, b);
  });
}

/** A country's Popular order from a Geo Data country row, or null when none is set. */
export const popularOrderOf = (geo) =>
  geo && geo.popular !== false && geo.popularOrder != null && geo.popularOrder !== ''
    ? Number(geo.popularOrder)
    : null;
