// TEST HELPER. A flight answer moved to the dates the page actually asked for.
//
// The hotel page offers only flights whose own times make the hotel stay it is pricing (Levent,
// 3 Dec 2026). Many tests click "the first priced day" on the strip, which is not always the day
// their sample flights were written for; a supplier would never answer a search for 27 May with
// flights on 30 May, so the mock should not either. Every date in the fixture is moved by the
// difference between the date asked for and the date the fixture was written from, so the shape
// of each flight (an overnight landing, a return before 04:00) is kept.

const DAY_MS = 86_400_000;
const shift = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * `flights` written for an outbound date `writtenFor`, moved to the request's `depdate`.
 * Without a depdate in the body the flights come back as they are.
 */
export function onAskedDates(flights, writtenFor, body) {
  const asked = body?.depdate;
  if (!asked || !writtenFor || asked === writtenFor) return flights;
  const days = Math.round((Date.parse(`${asked}T00:00:00Z`) - Date.parse(`${writtenFor}T00:00:00Z`)) / DAY_MS);
  return JSON.parse(JSON.stringify(flights).replace(/\b(\d{4}-\d{2}-\d{2})(?=T)/g, (d) => shift(d, days)));
}
