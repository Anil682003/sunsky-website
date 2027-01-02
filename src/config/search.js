// Search limits shared by the pages and the "Show all" warmer (plain Node: no import.meta.env here).

/**
 * How far ahead a calendar asks which departure days can be flown. The endpoint takes 31 days per
 * request, so a quarter costs three; the full twelve-month horizon would cost twelve. Days past it
 * were never judged and stay selectable rather than greyed on no evidence.
 */
export const DEPARTURE_LOOKAHEAD_DAYS = 92;

/** Above this many destinations the cheapest request is a POST: the list is too long for a URL. */
export const MANY_DESTINATIONS = 8;
