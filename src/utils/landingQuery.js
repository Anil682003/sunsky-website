import { destUrl } from './cmsDestinations';

/**
 * The search of an SEO landing page (/zonvakanties/turkije), which shows the existing results
 * page (Levent, 10 Dec 2026). Its address carries no query: the search is the one the holiday
 * type's card links to (`base`), and anything the visitor's own address adds (dates, party, a
 * filter) wins over it, key by key.
 */

/** PURE. `base` (a query string or URLSearchParams) with every key of `url` replacing its own. */
export function withBaseQuery(base, url) {
  const own = url instanceof URLSearchParams ? url : new URLSearchParams(url || '');
  if (!base) return own;
  const out = new URLSearchParams(base);
  for (const key of new Set(own.keys())) {
    out.delete(key);
    own.getAll(key).forEach((v) => out.append(key, v));
  }
  return out;
}

/** PURE. The query string of a /results link ('/results?a=1' → 'a=1'); '' for anything else. */
export const queryOfResultsLink = (href) => {
  const m = /^\/results\?(.*)$/.exec(String(href || ''));
  return m ? m[1] : '';
};

/**
 * The SEO page types whose page IS the existing results page (Levent, 10 Dec 2026): a holiday
 * type + country, destination or zone (/zonvakanties/turkije/antalya), Last Minute + place, and
 * the cheap-holiday country page. One commercial page per place, no separate simplified one.
 */
export const RESULTS_PAGE_TYPES = new Set(['COUNTRY', 'DESTINATION', 'ZONE', 'LAST_MINUTE', 'CHEAP_HOLIDAY']);

/** PURE. The holiday type a landing page searches by: its first segment, none for cheap holidays. */
export const landingTypeSlug = (page) => (page?.pageType === 'CHEAP_HOLIDAY'
  ? null
  : String(page?.canonicalPath || '').split('/').filter(Boolean)[0]?.toLowerCase() || null);

/**
 * PURE. The search of a landing page, as a query string: the link the holiday type's card for
 * this place opens (`searchLinkFor`, useHolidayTypeSearch), or a plain place search without a
 * type. A zone narrows its destination. null when the page names no place.
 */
export function landingBaseQuery(page, searchLinkFor = null) {
  const s = page?.search || {};
  const crumbs = Array.isArray(page?.breadcrumbs) ? page.breadcrumbs : [];
  const label = (i) => crumbs[crumbs.length - 1 - i]?.label || '';
  const zoned = s.zoneCode && s.destinationCode;
  // The place's names: the resolver's, else the trail's (…, country, destination[, zone]).
  const countryName = s.countryName || label(s.destinationCode ? (zoned ? 2 : 1) : 0);
  // A combined destination page (Sardinië = NSR + SSR, Levent 11 Dec 2026) searches all its
  // destination codes at once: the existing multi-destination search.
  const combined = Array.isArray(s.combinedDestinationCodes) && s.combinedDestinationCodes.length > 1
    ? s.combinedDestinationCodes.join(',') : null;
  const dest = s.destinationCode
    ? { type: 'city', code: combined || s.destinationCode, name: s.destinationName || label(zoned ? 1 : 0), countryName }
    : s.countryCode
      ? { type: 'country', code: s.countryCode, name: countryName }
      : null;
  // The Cheap Holiday page without a country (/goedkope-vakanties, Levent 16 Dec 2026): Flight +
  // Hotel for every destination, the existing search without a place.
  if (!dest) return page?.pageType === 'CHEAP_HOLIDAY' ? 'transport=package' : null;
  const q = new URLSearchParams(queryOfResultsLink(searchLinkFor ? searchLinkFor(dest) : destUrl(dest)));
  if (zoned) {
    // The results page scopes a zone as `<destination>:<zone>` beside its destination.
    q.set('zones', `${s.destinationCode}:${s.zoneCode}`);
    q.set('destinationLabel', s.zoneName || label(0) || q.get('destinationLabel') || '');
  }
  return q.toString();
}

/**
 * PURE. The search of a Hotel Only campaign page (04B.6, Levent 13 Dec 2026: /goedkope-hotels-turkije):
 * the Hotel Only results for the page's destination, else its country, else every destination.
 * The same place link every other page uses (destUrl), with the product switched to Hotel Only.
 */
export function campaignHotelQuery(page) {
  const s = page?.search || {};
  const dest = s.destinationCode
    ? { type: 'city', code: s.destinationCode, name: s.destinationName || s.destinationCode, countryName: s.countryName || '' }
    : s.countryCode
      ? { type: 'country', code: s.countryCode, name: s.countryName || s.countryCode }
      : null;
  const q = new URLSearchParams(dest ? queryOfResultsLink(destUrl(dest)) : '');
  q.set('transport', 'hotel_only');
  return q.toString();
}

/** The "All Inclusive" Holiday Theme (CMS Holiday Types, category Theme): its rule keeps the
 *  All Inclusive boards. The same id the homepage All Inclusive button links to (hthemes=13). */
export const ALL_INCLUSIVE_THEME_ID = 13;

/**
 * PURE. The search of a Last Minute All Inclusive campaign page (Levent, 16 Dec 2026:
 * /last-minute-all-inclusive): the Last Minute door, whose departure window (today + 42 days) the
 * server applies only while the traveller has picked no dates of their own, plus the All Inclusive
 * theme ticked as a filter the traveller can untick. Flight + Hotel for the page's destination or
 * country when it names one, else every destination and every departure airport.
 */
export function campaignLastMinuteAiQuery(page) {
  const s = page?.search || {};
  const dest = s.destinationCode
    ? { type: 'city', code: s.destinationCode, name: s.destinationName || s.destinationCode, countryName: s.countryName || '' }
    : s.countryCode
      ? { type: 'country', code: s.countryCode, name: s.countryName || s.countryCode }
      : null;
  const q = new URLSearchParams(dest ? queryOfResultsLink(destUrl(dest, null, 'last_minute')) : '');
  q.set('entry', 'last_minute');
  q.set('hthemes', String(ALL_INCLUSIVE_THEME_ID));
  q.set('transport', 'package');
  if (!dest) q.set('destinationLabel', 'Last Minute All Inclusive');
  return q.toString();
}

/**
 * PURE. The search of a Flight + Hotel campaign page (06R.07, Levent 17 Dec 2026: airport pages
 * such as /vakanties-vanaf-dusseldorf): the existing Flight + Hotel results with the page's
 * departure airports preselected, in the home search bar's shape (the first as `origin`, all of
 * them as `origins`). The visitor can change, add or remove airports; the results page checks
 * every code against the active departure list. Country or destination optional, as for HOTELS.
 */
export function campaignFlightHotelQuery(page) {
  const s = page?.search || {};
  const dest = s.destinationCode
    ? { type: 'city', code: s.destinationCode, name: s.destinationName || s.destinationCode, countryName: s.countryName || '' }
    : s.countryCode
      ? { type: 'country', code: s.countryCode, name: s.countryName || s.countryCode }
      : null;
  const q = new URLSearchParams(dest ? queryOfResultsLink(destUrl(dest)) : '');
  q.set('transport', 'package');
  q.delete('origin');
  q.delete('origins');
  const airports = (Array.isArray(s.departureAirports) ? s.departureAirports : String(s.departureAirports || '').split(','))
    .map((c) => String(c || '').trim().toUpperCase())
    .filter((c, i, all) => /^[A-Z]{3}$/.test(c) && all.indexOf(c) === i);
  if (airports.length) q.set('origin', airports[0]);
  if (airports.length > 1) q.set('origins', airports.join(','));
  return q.toString();
}
