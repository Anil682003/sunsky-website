// How long a flight really takes. Leg times are airport-local clock times, so subtracting them is
// out by the time difference: Brussels 16:50 to Antalya 22:35 is 3h45, not 5h45. The server adds
// each leg's real instants (`departureUtc`, `arrivalUtc`; sunsky-admin airportTime withFlightTimes)
// and those are the only thing measured here. Without them there is no duration, never a guess.

const utc = (s) => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : null; };
const minutes = (a, b) => (a == null || b == null || b <= a ? null : Math.round((b - a) / 60000));

/** Minutes from the first take-off to the last landing, stopovers included; null when unknown. */
export function journeyMinutes(legs) {
  if (!Array.isArray(legs) || !legs.length) return null;
  return minutes(utc(legs[0]?.departureUtc), utc(legs[legs.length - 1]?.arrivalUtc));
}

/** Minutes in the air for one leg; null when unknown. */
export const legMinutes = (leg) => journeyMinutes(leg ? [leg] : []);

/** Minutes between two legs. Both clocks are the same airport's, so they may be subtracted. */
export function layoverMinutes(before, after) {
  return minutes(utc(before?.arrivalUtc), utc(after?.departureUtc))
    ?? minutes(Date.parse(before?.arrival || ''), Date.parse(after?.departure || ''));
}
