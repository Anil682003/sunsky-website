// filters.js — website content-filter API (holiday theme, geo cascade).
//
// The search flow: the site asks the ADMIN content API which hotels match the chosen
// content filters, gets back a list of hotelCodes, and passes those to the CACHE price
// search (/contracts/cheapest?hotelCodes=...). This module is the admin half.
//
// Admin calls go through axiosInstance, whose baseURL already ends in /api, so the paths
// here are relative to /api (endpoints live at /api/hotel-filters/*).
import axiosInstance from '../services/axiosInstance';
import { sharedGet } from './sharedGet';
import { facetsParams } from '../utils/facetsParams.js';

/**
 * Holiday/theme types for the filter chips.
 * With a destinationCode → only themes that apply to THAT destination, each with a hotel
 * count: [{ id, name, icon, hotels }]. Without → the full list.
 */
export async function fetchThemes(destinationCode) {
  const params = destinationCode ? { destinationCode } : {};
  const { data } = await axiosInstance.get('/hotel-filters/themes', { params });
  return data?.data ?? [];
}

/**
 * Home-page typeahead: search destinations, AREAS and hotels by name in one call.
 *
 * Three kinds of answer to "Side": the city it is in, the AREA itself (every hotel in Side —
 * `zones`, each with a `hotels` count and the (destinationCode, zoneCode) pair that scopes a
 * results URL), and hotels whose name contains it.
 *
 * Each hotel carries `image` — the URL of its master photo as a thumbnail, or null when the
 * hotel has none (~8% of them), in which case the caller keeps its icon.
 *
 * Pass an AbortSignal so a superseded keystroke's request is cancelled rather than merely
 * ignored; an aborted call resolves to the empty result, never throws.
 *
 * Each hotel also carries `zoneName` — its resort area inside the city ("Side" in Antalya) — or
 * null when it sits in no zone. The dropdown shows it ahead of the city.
 *
 * @returns {Promise<{ destinations:{code,name,country}[], zones:{zoneCode,name,destinationCode,destinationName,country,hotels}[], hotels:{hotelCode,name,destinationCode,destinationName,zoneName,country,stars,image}[] }>}
 */
export async function searchDestinationsAndHotels(q, limit = 6, { signal } = {}) {
  const query = String(q ?? '').trim();
  const empty = { destinations: [], zones: [], hotels: [] };
  if (query.length < 2) return empty;
  try {
    const { data } = await axiosInstance.get('/hotel-filters/search', { params: { q: query, limit }, signal });
    // `zones` defaulted, so a response from an older backend can't crash the dropdown.
    return { ...empty, ...(data?.data ?? {}) };
  } catch {
    return empty;
  }
}

/** Countries that have hotels → [{ code, isoCode, name, flag, flagUrl }]. Cascade level 1. */
export async function fetchCountries() {
  // Shared: the results page and the search pickers ask for the same list (api/sharedGet.js).
  const data = await sharedGet('/hotel-filters/countries');
  return data?.data ?? [];
}

/**
 * Destinations (cities) in one or more countries that have hotels. Cascade level 2.
 * @param {string|string[]} countryCode one code or a list
 * @returns {Promise<{code,name,countryCode,countryName,flag,flagUrl}[]>}
 */
export async function fetchDestinations(countryCode) {
  const codes = Array.isArray(countryCode) ? countryCode : [countryCode].filter(Boolean);
  if (!codes.length) return [];
  // Shared: the results page and the Where picker ask for the same countries at once.
  const data = await sharedGet('/hotel-filters/destinations', { params: { countryCode: [...codes].sort().join(',') } });
  return data?.data ?? [];
}

/** Cities by code, each with its country → [{ code, name, countryCode, countryName }]. */
export async function fetchDestinationCountries(destinationCodes) {
  const codes = (Array.isArray(destinationCodes) ? destinationCodes : [destinationCodes]).filter(Boolean);
  if (!codes.length) return [];
  const data = await sharedGet('/hotel-filters/destinations', { params: { destinationCode: [...codes].sort().join(',') } });
  return data?.data ?? [];
}

/**
 * The week an undated HOTEL ONLY search should price for these destinations, or null to keep the
 * page's own default (a week, 30 days out).
 *
 * Flight + Hotel without a date is answered from the admin's 12-month search, so it finds a
 * summer destination's season by itself. Hotel Only has no such search: it prices the default
 * week, and in winter that is the two or three hotels a summer destination keeps open (Bodrum
 * All Inclusive: one result in December, twenty-eight for the same party in June, Levent 14 Dec
 * 2026). The admin answers from the months its stored package winners sit in, and answers null
 * whenever the near dates are good enough, so a year-round destination is left exactly as it is.
 *
 * Shared and cached like the other public lookups: one request per scope per minute.
 *
 * @returns {Promise<{ checkIn:string, checkOut:string }|null>}
 */
export async function fetchUndatedStay(destinationCodes) {
  const codes = [...new Set((Array.isArray(destinationCodes) ? destinationCodes : [destinationCodes])
    .filter(Boolean).map((c) => String(c).trim().toUpperCase()))].sort();
  if (!codes.length) return null;
  const data = await sharedGet('/flight-availability/season', { params: { destinations: codes.join(',') } });
  const stay = data?.stay;
  return stay?.checkIn && stay?.checkOut ? { checkIn: stay.checkIn, checkOut: stay.checkOut } : null;
}
/**
 * The cheapest stored stay of ONE hotel sold without a flight, over the coming 12 months: the dates a
 * Hotel Only page opens on when the traveller chose none (HD-05). Never a supplier call.
 * @returns {Promise<{ stay: { checkIn:string, checkOut:string, nights:number }|null, state: 'found'|'none'|'unknown' }>}
 */
export async function fetchHotelCheapestStay(params) {
  const { data } = await axiosInstance.get('/flight-availability/hotel-cheapest-stay', { params, timeout: 45_000 });
  return { stay: data?.stay ?? null, state: data?.state ?? 'unknown' };
}

/**
 * Zones inside the given destinations that have hotels. Cascade level 3.
 * @returns {Promise<{zoneCode,name,destinationCode,destinationName}[]>}
 */
export async function fetchZones(destinationCodes) {
  const codes = Array.isArray(destinationCodes) ? destinationCodes : [destinationCodes].filter(Boolean);
  if (!codes.length) return [];
  const { data } = await axiosInstance.get('/hotel-filters/zones', {
    params: { destinationCodes: codes.join(',') },
  });
  return data?.data ?? [];
}

/**
 * Airports a traveller can fly INTO, each already resolved to the destination codes it
 * serves — the "Flying to" filter's option list.
 *
 * The admin side only returns airports linked to at least one destination that has bookable
 * hotels, so every option here narrows the search to something real. That is why the list is
 * fetched rather than hardcoded: an airport the team links in the dashboard shows up on its
 * own, and one with nothing behind it never appears.
 *
 * @param {string|string[]} countryCode scope the list to the countries in the current search
 * @returns {Promise<{code,name,countryCode,countryName,flag,destinations:string[],cityNames:string[],zoneCodes:string[]}[]>}
 */
export async function fetchArrivalAirports(countryCode, { signal } = {}) {
  const codes = Array.isArray(countryCode) ? countryCode : [countryCode].filter(Boolean);
  const { data } = await axiosInstance.get('/hotel-filters/arrival-airports', {
    params: codes.length ? { countryCode: codes.join(',') } : {},
    signal,
  });
  return data?.data ?? [];
}

/**
 * Departure airports the agency sells FROM — the §25 Sunsky master list, held in the admin
 * dashboard (not hard-coded here). With no params → the full master list. With
 * `{ destination, checkIn, checkOut }` → each airport is annotated with §26 validity (does a
 * real flight to that destination exist for those dates) and `filtered` holds only the valid
 * ones; `cacheHasData` is false when the flight cache has nothing for the destination yet
 * (in which case NOTHING is hidden — the full list is returned).
 *
 * @returns {Promise<{airports:object[], filtered:object[]|null, cacheHasData:boolean}>}
 */
export async function fetchDepartureAirports(params = {}, { signal } = {}) {
  const { data } = await axiosInstance.get('/flight-availability/departure-airports', { params, signal });
  return { airports: data?.airports ?? [], filtered: data?.filtered ?? null, cacheHasData: !!data?.cacheHasData };
}

/**
 * The flight half of a Flight + Hotel from-price (§33): the cheapest ELIGIBLE flight (Sunsky
 * §23 priority) from one departure airport to each requested arrival airport, for the search
 * dates. Returns `{ [arrivalCode]: { price, currency, priorityClass, stops } | null }` — the
 * website adds each fare to the matching hotel's cached price to build the package total.
 * Empty/`null` for a route means no eligible flight (the hotel stays sellable hotel-only, §35).
 */
export async function fetchPackageFares({ origin, checkIn, checkOut, adults, children, childAges, childAgesReturn, arrivals, routing }, { signal } = {}) {
  const { data } = await axiosInstance.get('/flight-availability/package-fares', {
    params: {
      // Each child pays the fare of their age on the flight date (build order, step 9): ages
      // on the departure date, and on the return date when it differs. Never dates of birth.
      origin, checkIn, checkOut, adults, children,
      childAges: childAges || undefined,
      childAgesReturn: childAgesReturn || undefined,
      // Build order, step 13: 'nonstop' → only non-stop flights (narrows the airport policy).
      routing: routing || undefined,
      arrivals: Array.isArray(arrivals) ? arrivals.join(',') : arrivals,
    },
    signal,
  });
  return data?.fares ?? {};
}

/**
 * Complete Flight + Hotel packages (admin package engine): the cheapest valid package per hotel,
 * with its own price, dates, departure airport and flights. POST, because the content filter's
 * hotelCodes can be a long list. See src/pages/Results/packageResults.js for the body.
 */
// A safety net, not a waiting time: a stored package search answers in about a second. A FRESH one
// is computed live: "Show all" with a departure airport ticked took 11 s for one group of 20
// destinations and 14-20 s with four groups at once (23 Nov 2026), so at 20 s groups were lost
// and shown as "could not be loaded". The server finishes and stores its answer either way.
export const PACKAGE_TIMEOUT_MS = 45_000;

// A timed-out or network-failed group is asked ONCE more before it counts as failed: by then the
// server has usually stored the answer it was computing, so the second ask takes about a second.
// A real refusal (4xx) or an abort by the page is never repeated.
const retryable = (err) => !err?.response && err?.name !== 'CanceledError' && err?.code !== 'ERR_CANCELED';

export async function fetchPackages(body, { signal } = {}) {
  const ask = () => axiosInstance.post('/flight-availability/packages', body, { signal, timeout: PACKAGE_TIMEOUT_MS });
  try {
    return (await ask()).data;
  } catch (err) {
    if (signal?.aborted || !retryable(err)) throw err;
    return (await ask()).data;
  }
}

/**
 * The hotels of ONE search (every code its price answer listed) in the order of a name, star or
 * distance sort. The price searches know none of the three, so without this the page could only
 * sort the hotels it had already loaded.
 * @returns {Promise<string[]>}
 */
export async function fetchHotelOrder(hotelCodes, sortBy, { signal } = {}) {
  const { data } = await axiosInstance.post('/hotel-filters/order', { hotelCodes, sortBy }, { signal });
  const list = data?.data?.hotelCodes;
  if (!Array.isArray(list)) throw new Error('no hotel order in the answer');
  return list.map(String);
}

/**
 * Resolve the content filters to matching hotelCodes (+ attributes).
 * Pass the SEARCH destination so the set stays bounded and fast.
 *
 * @returns {Promise<{ count:number, hotelCodes:string[], attributes:Record<string,object> }>}
 */
export async function fetchMatchingHotels({ destinationCode, countryCode, themes = [] } = {}) {
  const params = {};
  if (destinationCode) params.destinationCode = destinationCode;
  if (countryCode)     params.countryCode = countryCode;
  if (themes.length)   params.themes = themes.join(',');
  const { data } = await axiosInstance.get('/hotel-filters/hotels', { params });
  return data?.data ?? { count: 0, hotelCodes: [], attributes: {} };
}

/**
 * Faceted search over a SCOPE of countries and/or destinations (multi-country search).
 * Returns the matching hotelCodes (+ attributes) AND every content facet with a count —
 * holiday, stars, facilities, activities — the way the reference site shows them.
 *
 * The optional `filters` narrow the returned hotelCodes (a hotel must match ALL selected
 * facets); the facet COUNTS stay at scope level so every option stays visible with its count.
 *
 * ASK ONLY FOR WHAT YOU WILL USE. `hotelCodes` matter only when a content facet is selected
 * (they restrict the cache); the per-hotel `attributes` map matters only for a client-side
 * distance sort. A whole-country search is ~8k hotels: requesting both makes the response
 * ~1 MB, requesting neither makes it ~7 KB. Hence the explicit opt-ins below — the server
 * then aggregates the match in SQL instead of shipping every row.
 *
 * @param {{ countries?: string[], destinations?: string[] }} scope
 * @param {{ themes?, stars?, facilities?, activities?, accommodation?, kids?, maxBeach?, maxCentre? }} [filters]
 * @param {{ codes?: boolean, attrs?: boolean, signal?: AbortSignal }} [opts]
 * @returns {Promise<{
 *   scope:{ countries:string[], destinations:string[], hotelCount:number },
 *   matchedDestinations:string[],
 *   hotelCodes?:string[],
 *   attributes?:Record<string,object>,
 *   included:{ hotelCodes:boolean, attributes:boolean },
 *   facets:{ holiday, stars, facilities, activities, accommodation, kids, beachDistance, centreDistance }
 * }>}
 */
export async function fetchFacets({ countries = [], destinations = [], zones = [] } = {}, filters = {}, opts = {}) {
  // counts: false → only what the cache prices (matchedDestinations, hotelCodes), without the
  // sidebar's facet counts, so page 1 can be priced while the counts load (admin facets?counts=0).
  // The query itself is utils/facetsParams, shared with the "Show all" warmer.
  const { signal } = opts;
  const params = facetsParams({ countries, destinations, zones }, filters, opts);
  const empty = {
    scope: { countries, destinations, hotelCount: 0 },
    matchedDestinations: [], hotelCodes: [], attributes: {},
    included: { hotelCodes: false, attributes: false },
    facets: { holiday: [], stars: [], facilities: [], activities: [], accommodation: [], kids: [], beachDistance: [], centreDistance: [], review: [] },
  };
  if (!countries.length && !destinations.length) return empty;
  const { data } = await axiosInstance.get('/hotel-filters/facets', { params, signal });
  return data?.data ?? empty;
}
