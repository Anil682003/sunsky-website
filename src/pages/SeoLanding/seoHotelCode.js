import { createContext, useContext } from 'react';

/**
 * The Hotelbeds code behind a readable hotel URL.
 *
 * WHY A CONTEXT AND NOT A ROUTE PARAM. The permanent hotel URL is
 * /hotel/turkije/antalya/monart-city (SEO Master §5), whose last segment is a NAME slug, not
 * a code. `HotelDetail` is driven by a code, and the slug cannot be turned into one without
 * asking the backend. So `SeoLanding` resolves it and hands it down, which is also the only
 * way this works for a visitor arriving cold from Google: router state would be empty and a
 * query parameter would create a second URL for the same hotel.
 *
 * This exists so that the readable URL IS the hotel page rather than a thin page beside it.
 * §8 allows exactly one canonical page per Hotelbeds code, and two URLs both showing the
 * hotel - one rich, one summary - is the duplicate that rule is there to prevent.
 */
export const SeoHotelCodeContext = createContext(null);

/** The resolved code when rendered under a readable hotel URL, else null. */
export function useSeoHotelCode() {
  return useContext(SeoHotelCodeContext);
}

/**
 * The authored SEO text behind a readable hotel URL: `{ intro, content }` from the resolver,
 * or null.
 *
 * SEPARATE FROM THE CODE ABOVE so that nothing which only needs the code re-renders when the
 * text arrives, and so `useSeoHotelCode()` keeps returning a code rather than an object.
 *
 * `SeoLanding` already has this text when it renders the hotel page, so handing it down costs
 * no request. On /hotel/:hotelCode there is no SeoLanding above, and the page asks the
 * resolver for it by code instead (useHotelSeoContent).
 */
export const SeoHotelPageContext = createContext(null);

/** The authored Intro and Main Content when rendered under a readable hotel URL, else null. */
export function useSeoHotelPage() {
  return useContext(SeoHotelPageContext);
}
