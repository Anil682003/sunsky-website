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

/** code → the resolved block (or null when there is nothing authored). One per tab. */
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
      // Only text an author published. `authored` is false for a hotel the resolver answered
      // for out of its automatic template, which has no words of its own to show.
      const block = page?.authored ? hotelSeoBlock(page) : null;
      cache.set(key, block);
      return block;
    })
    .catch(() => {
      // Not cached: an outage now should not silence the block for the rest of the session.
      return null;
    })
    .finally(() => inflight.delete(key));

  inflight.set(key, run);
  return run;
}

/**
 * @param {string|number|null|undefined} hotelCode
 * @returns {{ heading: string|null, intro: string, body: string }|null}
 */
export default function useHotelSeoContent(hotelCode) {
  const fromContext = useSeoHotelPage();
  // Memoised: a fresh object every render would re-run the effect below forever.
  const contextBlock = useMemo(
    () => (fromContext?.authored ? hotelSeoBlock(fromContext) : null),
    [fromContext],
  );
  const [fetched, setFetched] = useState(() => (hotelCode ? cache.get(String(hotelCode)) ?? null : null));

  useEffect(() => {
    // Nothing to ask for: no hotel yet, or the page above already handed the text down.
    if (!hotelCode || contextBlock) return undefined;
    let active = true;
    load(hotelCode).then((block) => { if (active) setFetched(block); });
    return () => { active = false; };
  }, [hotelCode, contextBlock]);

  return contextBlock || fetched;
}
