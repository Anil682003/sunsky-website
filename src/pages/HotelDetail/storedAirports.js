// The other departure airports on the hotel page: what they cost comes from the stored flights
// (admin GET /flight-availability/package-flights: the cached 256383 fares, every valid flight for
// exactly this hotel stay), never from a live search per airport. Such a price is indicative; an
// airport is checked live only when the traveller clicks it (Flight Selection V2.1 REV D §3.4,
// 25 Dec 2026). Pure helpers; HotelDetail.jsx makes the calls.
import { matchStayFlights } from '../../utils/packageHandoff';
import { pickPriorityFlight } from '../../utils/flightPriority';

const up = (v) => String(v || '').trim().toUpperCase();

/** The trip's checked baggage from its two directions; null when they cannot be compared. */
function tripBaggage(out, back) {
  if (!out || !back) return null;
  const kg = [out, back].map((b) => Number(b.checkedKg) || 0);
  const pieces = [out, back].map((b) => Number(b.checkedPieces) || 0);
  const none = [0, 1].some((i) => !kg[i] && !pieces[i]);
  if (none) return { checkedKg: 0, checkedPieces: 0 };
  if (kg[0] && kg[1]) return { checkedKg: Math.min(...kg), checkedPieces: 0 };
  if (pieces[0] && pieces[1]) return { checkedKg: 0, checkedPieces: Math.min(...pieces) };
  return null;   // kilos one way, pieces the other
}

/** PURE. A stored flight in the shape of the page's flights, or null when it cannot be used. */
export function storedFlight(f) {
  const outLegs = f?.outbound?.legs || [];
  const retLegs = f?.inbound?.legs || [];
  if (!(Number(f?.price) > 0) || !outLegs.length || !retLegs.length) return null;
  return {
    totalPrice: Number(f.price),
    currency: f.currency || 'EUR',
    outLegs, retLegs,
    stops: Math.max(outLegs.length - 1, retLegs.length - 1),
    baggage: tripBaggage(f.outbound.baggage, f.inbound.baggage),
  };
}

/**
 * PURE. The other airports with a stored flight for this stay, cheapest first.
 * @param {object} data  the /package-flights answer
 * @param {{ from: string, checkin: string, checkout: string, depart: string }} q
 *   `from`: the airport on screen, `depart`: the date its outbound leaves
 * @returns {{ alternatives: object[], known: boolean }}  each { code, total, currency, options, flight };
 *   `known` false: the stored flights cannot say (no answer, or no return fares), which is not "none".
 */
export function airportsFromStored(data, { from, checkin, checkout, depart = null }) {
  if (!data?.success || !Array.isArray(data.flights)) return { alternatives: [], known: false };
  const byAirport = new Map();
  for (const f of data.flights) {
    const code = up(f?.departureAirport);
    const card = code && code !== up(from) ? storedFlight(f) : null;
    if (!card) continue;
    if (!byAirport.has(code)) byAirport.set(code, []);
    byAirport.get(code).push(card);
  }
  const alternatives = [];
  for (const [code, list] of byAirport) {
    const flights = matchStayFlights(list, checkin, checkout)
      .filter((f) => !depart || String(f.outLegs[0].departure).slice(0, 10) === depart);
    if (flights.length) alternatives.push(airportOffer(code, pickPriorityFlight(flights), flights.length));
  }
  alternatives.sort((a, b) => a.total - b.total);
  return { alternatives, known: alternatives.length > 0 || data.status !== 'UNKNOWN' };
}

/** PURE. What one airport is shown with: its flight and that flight's fare for the whole party. */
export const airportOffer = (code, flight, options) => ({
  code, flight, options,
  total: flight.totalPrice,
  currency: flight.currency,
});
