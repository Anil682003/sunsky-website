import { useEffect, useMemo, useState } from 'react';
import axiosInstance from '../../services/axiosInstance';
import { ENDPOINTS } from '../../api/endpoints';
import { useSeoHotelPage } from '../SeoLanding/seoHotelCode';
import { hotelSeoBlock } from './hotelSeoContent';

/**
 * The authored SEO text for the hotel on screen, whichever URL the visitor used.
 *
 * TWO WAYS IN, ONE ANSWER.
 *   /hotel/turkije/antalya/senza-the-inn-resort-spa — `SeoLanding` has already resolved the
 *     page to render this one, so the text comes down through context and nothing is asked
 *     for twice.
 *   /hotel/196912 — the form the site's own results cards and every shared link use. There
 *     is no SeoLanding above it, so the resolver is asked by code. It answers with the same
 *     payload the path form gets (admin seoPublic.controller.js).
 *
 * The request goes out when the page mounts, NOT when somebody opens the block: 08.21.09 §1
 * requires the complete content in the DOM "without a click or an interaction-triggered
 * fetch". The answer is cached per code for the life of the tab, so going back to a hotel
 * does not ask again.
 *
 * A failure is silence. This is supporting copy, so a resolver that is down or a hotel with
 * no SEO page leaves the block out rather than putting an error on a bookable page.
 */

/** code → the resolved page (or null when the resolver has none for it). One per tab. */
const cache = new Map();
/** code → the request in flight, so two mounts of the same hotel make one call. */
const inflight = new Map();

function load(hotelCode) {
  const key = String(hotelCode);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (inflight.has(key)) return inflight.get(key);

  const run = axiosInstance
    .get(ENDPOINTS.seoResolveHotel(key))
    .then((res) => {
      const page = res?.data?.data || res?.data || null;
      const kept = page?.status === 'OK' ? page : null;
      cache.set(key, kept);
      return kept;
    })
    .catch((err) => {
      // A 404 is an answer (no permanent URL for this hotel) and is kept. Anything else is an
      // outage, not cached, so it does not silence the page for the rest of the session.
      if (err?.response?.status === 404) cache.set(key, null);
      return null;
    })
    .finally(() => inflight.delete(key));

  inflight.set(key, run);
  return run;
}

/**
 * The resolver's whole answer for the hotel on screen: its permanent URL, title, description,
 * robots and authored text. Null until it is known, or when there is none.
 *
 * Under a readable URL it is the page `SeoLanding` already resolved. On /hotel/:hotelCode it is
 * asked for by code. Keyed by the code it answers for, so moving to another hotel never shows
 * the previous hotel's answer while the next one loads (08.21 §3).
 *
 * @param {string|number|null|undefined} hotelCode
 */
export function useHotelSeoPage(hotelCode) {
  const fromContext = useSeoHotelPage();
  const key = hotelCode ? String(hotelCode) : '';
  const [fetched, setFetched] = useState(() => (key && cache.has(key) ? { key, page: cache.get(key) } : null));

  useEffect(() => {
    // Nothing to ask for: no hotel yet, or the page above already handed the answer down.
    if (!key || fromContext) return undefined;
    let active = true;
    load(key).then((page) => { if (active) setFetched({ key, page }); });
    return () => { active = false; };
  }, [key, fromContext]);

  if (fromContext) return fromContext;
  return fetched?.key === key ? fetched.page : null;
}

/**
 * The authored SEO text for the hotel on screen, whichever URL the visitor used.
 * Only text an author published: `authored` is false for a hotel the resolver answered out of
 * its automatic template, which has no words of its own to show.
 *
 * @param {string|number|null|undefined} hotelCode
 * @returns {{ heading: string|null, intro: string, body: string }|null}
 */
export default function useHotelSeoContent(hotelCode) {
  const page = useHotelSeoPage(hotelCode);
  // Memoised: a fresh object every render would re-render the block for nothing.
  return useMemo(() => (page?.authored ? hotelSeoBlock(page) : null), [page]);
}
