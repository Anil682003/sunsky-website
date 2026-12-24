import { splitBookedLegs } from '../../utils/packageHandoff';

/**
 * The legs of a booked flight per direction: { out, ret, known }.
 *
 * The checkout used to split a round trip's legs down the middle. That is wrong whenever the two
 * directions have a different number of legs (a direct flight out and a connection back is allowed),
 * and then the transfer was timed on the wrong flight and the wrong flight number shown (Levent,
 * 17 Dec 2026). The hotel page sends `outCount`, the number of legs out (splitBookedLegs reads it,
 * or else where the legs reach the destination).
 *
 * `known` is false when the split cannot be proven: the display then falls back to the middle, as
 * before, but nothing is booked or timed on it (no transfer is offered on a guessed flight).
 */
export function flightDirections(flight) {
  const legs = Array.isArray(flight?.legs) ? flight.legs : [];
  if (flight?.tripType !== 'roundtrip') return { out: legs, ret: [], known: legs.length > 0 };
  const split = splitBookedLegs(flight);
  if (split) return { out: split.outLegs, ret: split.retLegs, known: true };
  const half = Math.ceil(legs.length / 2);
  return { out: legs.slice(0, half), ret: legs.slice(half), known: false };
}

const ISO_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const toIso = (v) => (v && ISO_MINUTE.test(String(v)) ? `${String(v).slice(0, 16)}:00` : null);

/**
 * The flight times a transfer is timed to, never guessed: the local landing time of the last leg
 * out (arrival transfer) and the local take-off time of the first leg back (return transfer).
 * `ok` only when every time the trip needs is there (both for a round trip).
 */
export function transferFlightTimes(flight) {
  const { out, ret, known } = flightDirections(flight);
  const arrival = known ? toIso(out[out.length - 1]?.arrival) : null;
  const roundTrip = flight?.tripType === 'roundtrip';
  const departure = known && roundTrip ? toIso(ret[0]?.departure) : null;
  return {
    arrival,
    departure,
    arrivalLeg: known ? out[out.length - 1] || null : null,
    departureLeg: known && roundTrip ? ret[0] || null : null,
    ok: !!arrival && (!roundTrip || !!departure),
  };
}
