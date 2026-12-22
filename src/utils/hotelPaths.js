/**
 * Every internal hotel link points at the hotel's PERMANENT URL (08.21 §2, Levent 21 Dec 2026).
 *
 * The site built its hotel links as /hotel/<code>?<travel selection>. That page works and its
 * canonical names the permanent URL, but every link Google followed was the number form, so
 * the permanent URLs got no internal links at all. Now a link is built exactly as before and
 * then pointed at /hotel/<country>/<destination>/<hotel>, with the SAME query string: the
 * dates, passengers, rooms, airports, duration and package all still travel with it.
 *
 * The admin answers 24 codes per request (/website/seo/hotel-paths). Codes are asked for in
 * batches, each code once per page view, and a hotel without a permanent URL keeps its number
 * link, which works and canonicalises to the same place. Until the answer arrives a link is
 * the number form, so nothing waits on this request and every link stays a real <a href>.
 */
import { useEffect, useState } from 'react';
import axiosInstance from '../services/axiosInstance';
import { ENDPOINTS } from '../api/endpoints';

/** What the admin accepts in one request. */
export const HOTEL_PATHS_BATCH = 24;

const CODE_HREF = /^\/hotel\/(\d+)\/?(\?[^#]*)?(#.*)?$/;

/**
 * PURE. A hotel link pointed at the hotel's permanent URL, its query and fragment unchanged.
 * Anything that is not a /hotel/<code> link, or a code with no permanent URL, comes back as it
 * went in.
 *
 * @param {string|null} href e.g. /hotel/157274?checkIn=2027-05-01&adults=2
 * @param {Record<string, string>|Map<string, string|null>|null} paths code -> permanent path
 * @returns {string|null}
 */
export function permanentHotelHref(href, paths) {
  if (!href || !paths) return href;
  const m = CODE_HREF.exec(String(href));
  if (!m) return href;
  const path = paths instanceof Map ? paths.get(m[1]) : paths[m[1]];
  if (typeof path !== 'string' || !path.startsWith('/hotel/') || path.startsWith('//')) return href;
  return `${path}${m[2] || ''}${m[3] || ''}`;
}

/* ── the shared lookup: one answer per code per page view ── */

const known = new Map();     // code -> path, or null when it has none
const pending = new Map();   // code -> Promise<void> of the batch asking for it

/** The codes worth asking about: positive numbers, each once, in order. */
function cleanCodes(codes) {
  return [...new Set((codes || []).map((c) => String(c ?? '').trim()).filter((c) => /^\d+$/.test(c)))];
}

/**
 * The permanent paths of these hotels, asking only for codes not already known or on their way.
 * Never rejects: a failed batch leaves its codes unknown, so a later page can ask again.
 *
 * @param {Array<string|number>} codes
 * @returns {Promise<Map<string, string|null>>} every known answer for these codes
 */
export async function fetchHotelPaths(codes) {
  const wanted = cleanCodes(codes);
  const ask = wanted.filter((c) => !known.has(c) && !pending.has(c));
  for (let i = 0; i < ask.length; i += HOTEL_PATHS_BATCH) {
    const batch = ask.slice(i, i + HOTEL_PATHS_BATCH);
    const done = axiosInstance.get(ENDPOINTS.seoHotelPaths(batch))
      .then(({ data }) => {
        const found = data?.data || {};
        for (const c of batch) known.set(c, typeof found[c] === 'string' ? found[c] : null);
      })
      .catch(() => {})
      .finally(() => { for (const c of batch) pending.delete(c); });
    for (const c of batch) pending.set(c, done);
  }
  await Promise.all(wanted.map((c) => pending.get(c)).filter(Boolean));
  const out = new Map();
  for (const c of wanted) if (known.has(c)) out.set(c, known.get(c));
  return out;
}

/**
 * The permanent path of one hotel, or null, waiting at most `timeoutMs` for it. For a click
 * that navigates (the header's hotel search): a slow answer must not hold the visitor up.
 */
export function hotelPathFor(code, timeoutMs = 1200) {
  const c = String(code ?? '').trim();
  if (known.has(c)) return Promise.resolve(known.get(c));
  return Promise.race([
    fetchHotelPaths([c]).then((m) => m.get(c) ?? null),
    new Promise((resolve) => { setTimeout(() => resolve(null), timeoutMs); }),
  ]);
}

/**
 * The permanent paths of the hotels a list shows, for permanentHotelHref. Starts with what is
 * already known, so a list revisited in the same visit links permanently from its first paint.
 *
 * @param {Array<string|number>} codes
 * @returns {Map<string, string|null>}
 */
export function useHotelPaths(codes) {
  const key = cleanCodes(codes).join(',');
  const [paths, setPaths] = useState(() => new Map(key.split(',').filter((c) => known.has(c)).map((c) => [c, known.get(c)])));
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    fetchHotelPaths(key.split(',')).then((found) => {
      if (live && found.size) setPaths((prev) => new Map([...prev, ...found]));
    });
    return () => { live = false; };
  }, [key]);
  return paths;
}

/** Test seam: forget every answer. */
export function __resetHotelPaths() {
  known.clear();
  pending.clear();
}
