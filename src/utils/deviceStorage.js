/**
 * Where a non-essential thing may be kept on the visitor's device, given their cookie choice.
 *
 * WHY THIS EXISTS (cookie review, 2 Dec 2026). Remembering the last search, the travel party,
 * recent searches, a closed announcement, the answer to "switch to sunsky.nl?" and keeping a copy
 * of the header and colours for a faster next visit are all CONVENIENCES. The website works
 * without them, so they are not strictly necessary and may only persist between visits when the
 * visitor has accepted the "Functionele cookies" category. They used to sit in localStorage for
 * everyone, which the cookie list called necessary.
 *
 * TWO KINDS OF CONVENIENCE:
 *   - preferences (a search, a party, a dismissal): with consent they persist in localStorage;
 *     without it they live in sessionStorage, so the visit still works page to page (input the
 *     visitor typed themselves, kept only for this tab) and nothing is left behind after it.
 *   - caches (a copy of public site content to paint faster): with consent localStorage,
 *     without it nothing at all. The page simply waits for the live answer.
 *
 * The consent decision is read straight from the consent cookie on every call, not from React
 * state, because several of these run outside components (stores, the theme at startup).
 */
import { parseConsent } from './consentStore';

/** Keys that hold a preference (localStorage with consent, sessionStorage without). */
export const PREFERENCE_KEYS = Object.freeze([
  'sunsky.lastSearch',
  'sunsky.pax',
  'sunsky.travellers',
  'sunsky.recentSearches',
  'sunsky:favDestCodes',
  'sunsky.siteSwitch',
  'sunsky.announcementDismissed',
]);

/** Keys (and key prefixes) that hold a cache of public content (localStorage with consent only). */
export const CACHE_KEYS = Object.freeze(['sunsky.headerConfig.v1', 'sunsky.siteTheme']);
export const CACHE_PREFIXES = Object.freeze(['sunsky.shared.v1:']);

/** SUNSKY's own helpers for the purchase measurement (analytics/events, redirectHandoff). */
const MEASUREMENT_KEYS = Object.freeze(['sunsky_purchase_sent']);

const consentNow = () => {
  try {
    return typeof document === 'undefined' ? null : parseConsent(document.cookie);
  } catch {
    return null;
  }
};

const local = () => {
  try { return typeof window === 'undefined' ? null : window.localStorage; } catch { return null; }
};
const session = () => {
  try { return typeof window === 'undefined' ? null : window.sessionStorage; } catch { return null; }
};

/** True when the visitor accepted the functional category. */
export const functionalAllowed = () => consentNow()?.cat?.functional === true;

/** True when the visitor accepted analytics or marketing (what a measurement helper may store). */
export const measurementAllowed = () => {
  const cat = consentNow()?.cat;
  return cat?.analytics === true || cat?.marketing === true;
};

/** The storage a preference goes in: localStorage with functional consent, else this tab only. */
export const preferenceStorage = () => (functionalAllowed() ? local() : session());

/** The storage a content cache goes in: localStorage with functional consent, else none. */
export const cacheStorage = () => (functionalAllowed() ? local() : null);

const isCacheKey = (key) => CACHE_KEYS.includes(key) || CACHE_PREFIXES.some((p) => key.startsWith(p));

/**
 * Bring the device in line with the current choice. Run at startup and after every decision.
 *
 *   - no functional consent: every preference and cache in localStorage is removed (this also
 *     cleans up what was stored for everyone before the category existed, and what a visitor
 *     stored before withdrawing);
 *   - functional consent: preferences the visitor built up during this visit move from
 *     sessionStorage to localStorage, so accepting halfway through a visit loses nothing.
 */
export function enforceFunctionalConsent() {
  const ls = local();
  if (!ls) return;
  // SUNSKY's own measurement helpers go too once analytics and marketing are both off.
  if (!measurementAllowed()) {
    try {
      for (const key of MEASUREMENT_KEYS) ls.removeItem(key);
      session()?.removeItem('sunsky_pending_purchase');
    } catch { /* storage blocked */ }
  }
  try {
    if (functionalAllowed()) {
      const ss = session();
      if (!ss) return;
      for (const key of PREFERENCE_KEYS) {
        const kept = ss.getItem(key);
        if (kept != null) {
          if (ls.getItem(key) == null) ls.setItem(key, kept);
          ss.removeItem(key);
        }
      }
      return;
    }
    const doomed = [];
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (key && (PREFERENCE_KEYS.includes(key) || isCacheKey(key))) doomed.push(key);
    }
    for (const key of doomed) ls.removeItem(key);
  } catch {
    /* storage blocked: there is nothing on the device to bring in line */
  }
}
