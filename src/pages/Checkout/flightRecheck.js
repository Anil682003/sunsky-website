// A flight sold on its own, asked for again when the travellers in the checkout are not the
// travellers it was priced for (Levent, 23 Dec 2026, point 23: a fare for two adults went to
// payment with a child's date of birth on the second traveller).
import { confirmFlight, CONFIRMED, PRICE_CHANGED, NOT_AVAILABLE } from '../Flights/confirmFlight';
import { mapAirtuerkFlight } from '../Flights/flightData';
import { splitFareTypes } from '../../utils/fareTypes';
import { ageAtCheckIn } from '../../utils/childDob';

const hasBag = (b) => Number(b?.checkedKg) > 0 || Number(b?.checkedPieces) > 0;

/**
 * What the checkout needs to ask for this flight again: the party it was priced for and each
 * search it came from (one, or one per flight of a multi-city trip) with the itinerary in the
 * supplier's own shape, which is what the live check matches on.
 */
export function flightSearchOf(flight, ctx) {
  const party = { adults: Number(ctx?.adults) || 0, children: Number(ctx?.children) || 0, infants: Number(ctx?.infants) || 0 };
  const one = (f, from, to, depISO, retISO) => ({
    from, to, depISO, retISO: retISO || null, tripType: retISO ? 'roundtrip' : 'oneway',
    confirm: f?.confirm || null, totalPrice: f?.totalPrice ?? null, bag: hasBag(f?.baggage || f?.out?.baggage),
  });
  const parts = Array.isArray(flight?.parts) && flight.parts.length
    ? flight.parts.map((f) => one(f, f.out?.fromCode, f.out?.toCode, f.out?.depDateISO, null))
    : [one(flight, flight?.out?.fromCode, flight?.out?.toCode, flight?.out?.depDateISO, flight?.ret?.depDateISO)];
  return { ...party, parts };
}

/** The travellers as fare types on the day of departure, or null while a date of birth is missing. */
export function fareMix(travellers, departureISO) {
  const ages = (travellers || []).map((tr) => ageAtCheckIn(tr.dateOfBirth, departureISO));
  if (!departureISO || !ages.length || ages.some((a) => a == null)) return null;
  const { adults, children, infants } = splitFareTypes(0, ages);
  return { adults, children, infants };
}

export const mixKey = (m) => (m ? `${m.adults}-${m.children}-${m.infants}` : null);

/**
 * The same flight for this party, live. Answers one of
 *   { status: 'ok', price, keys, baggage, lessBaggage }
 *   { status: 'unavailable' }  the airline does not sell it to this party
 *   { status: 'error' }        nobody could tell; never read as "sold out"
 */
export async function recheckFlight(search, mix) {
  if (!search?.parts?.length || !(mix?.adults > 0)) return { status: 'error' };
  const answers = await Promise.all(search.parts.map(async (p) => {
    const s = { ...mix, pax: mix.adults + mix.children + mix.infants, from: { code: p.from }, to: { code: p.to }, depISO: p.depISO, retISO: p.retISO, tripType: p.tripType };
    const r = await confirmFlight({ confirm: p.confirm, totalPrice: p.totalPrice }, s, { checkedBag: p.bag });
    return { ...r, p, mapped: r.flight ? mapAirtuerkFlight(r.flight, s, 0) : null };
  }));
  if (answers.some((a) => a.kind === NOT_AVAILABLE)) return { status: 'unavailable' };
  if (answers.some((a) => ![CONFIRMED, PRICE_CHANGED].includes(a.kind) || !(Number(a.mapped?.totalPrice) > 0))) return { status: 'error' };
  const sum = (pick) => Math.round(answers.reduce((n, a) => n + pick(a), 0) * 100) / 100;
  const price = sum((a) => Number(a.mapped.totalPrice));
  const single = answers.length === 1 ? answers[0].mapped : null;
  return {
    status: 'ok',
    price,
    keys: answers.flatMap((a) => a.flight.flightKeys),
    baggage: single ? (single.baggage || single.out?.baggage || null) : null,
    lessBaggage: answers.some((a) => a.p.bag && !hasBag(a.mapped.baggage || a.mapped.out?.baggage)),
  };
}
