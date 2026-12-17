import { flightDirections } from './flightDirections';

/**
 * The airport an airport transfer starts from: where the outbound flight LANDS.
 *
 * The checkout used to search (and book) transfers from the hotel's destination code. For
 * Istanbul that is `IST`, Istanbul Airport, while AJet and Pegasus land at Sabiha Gökçen (SAW),
 * about 80 km away: on 4 Nov 2026 a DUS→SAW package was offered, priced and booked a shuttle
 * from the wrong airport. A destination code is not even always an airport (Bodrum is `BOD`,
 * its airport `BJV`).
 *
 * In order of trust:
 *   1. `outTo`, the arrival of the last outbound leg as the hotel page split the flight;
 *   2. the last outbound leg: `outLegs` as the checkout split them (flightDirections), or the
 *      raw legs split by `outCount` / where they reach the destination, for a booking handed
 *      over before `outTo` existed;
 *   3. the destination code, the old behaviour, when there is no flight to read.
 * Only a three-letter code counts as an airport; `outTo` can carry "SAW Istanbul".
 */
const iata = (v) => {
  const s = String(v ?? '').trim().split(/\s+/)[0].toUpperCase();
  return /^[A-Z]{3}$/.test(s) ? s : null;
};

export function transferAirport({ outTo, outLegs, legs, tripType, outCount, to, destination } = {}) {
  const out = Array.isArray(outLegs) ? outLegs : flightDirections({ legs, tripType, outCount, to }).out;
  return iata(outTo) || iata(out[out.length - 1]?.to) || destination || null;
}
