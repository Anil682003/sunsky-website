import { describe, it, expect, afterEach } from 'vitest';
import { buildContext, mapAirtuerkFlight, maxStops, fareBreakdown, flightTotalShown, badgeFlights } from './flightData';
import { setPartyRoundingForTest } from '../../utils/partyRounding';

// Levent's desktop acceptance list, 23 Dec 2026: point 03 (€ 182 p.p. beside € 404 for two) and
// point 02 (a "direct" outbound with a stop on the way back).

const search = (o = {}) => buildContext(new URLSearchParams({
  from: 'Brussels (BRU)', to: 'Antalya (AYT)', tripType: 'roundtrip', date: '2027-01-22', returnDate: '2027-01-29', adults: '2', ...o,
}));
const leg = (from, to, d1, d2) => ({ from, to, departure: d1.slice(0, 16), arrival: d2.slice(0, 16), airline: 'VF', flightNumber: '66', departureUtc: d1, arrivalUtc: d2 });
const outLeg = leg('BRU', 'AYT', '2027-01-22T15:50:00Z', '2027-01-22T19:35:00Z');
const back = [leg('AYT', 'SAW', '2027-01-29T04:40:00Z', '2027-01-29T06:10:00Z'), leg('SAW', 'BRU', '2027-01-29T08:10:00Z', '2027-01-29T11:50:00Z')];
const live = (o) => ({ currency: 'EUR', legs: [outLeg, ...back], outbound: { legs: [outLeg] }, inbound: { legs: back }, ...o });
const adt = (unit, n) => ({ paxType: 'ADT', quantity: n, totalPerPax: unit, subtotal: unit * n });

afterEach(() => setPartyRoundingForTest(null));

describe('Flight Only: the price per person and the total agree', () => {
  it('shares the charged total out over the adults, margin included', () => {
    setPartyRoundingForTest(true);
    const f = mapAirtuerkFlight(live({ totalPrice: 403.96, margin: 40, marginPerAdult: 20, fareBreakdown: [adt(80, 2), adt(101.98, 2)] }), search(), 0);
    expect(f.price).toBe(202);
    expect(flightTotalShown(f)).toBe(404);
    expect(f.priceFor).toBe('person');
  });
  it('with a child it states the ADULT price, margin included, and says so', () => {
    const f = mapAirtuerkFlight(live({ totalPrice: 523.96, margin: 60, marginPerAdult: 20, fareBreakdown: [adt(181.98, 2), { paxType: 'CHD', quantity: 1, totalPerPax: 100, subtotal: 100 }] }), search({ children: '1' }), 0);
    expect(f.price).toBe(202);
    expect(f.priceFor).toBe('adult');
    expect(fareBreakdown(f).perAdult).toBe(202);
  });
});

describe('Flight Only: direct and duration', () => {
  it('a direct outbound with a stop on the way back is not a direct trip', () => {
    const f = mapAirtuerkFlight(live({ totalPrice: 400 }), search({ direct: 'true' }), 0);
    expect([f.out.stops, f.ret.stops, maxStops(f)]).toEqual([0, 1, 1]);
  });
  it('durations use the real instants; unknown ones never win the Fastest badge', () => {
    const f = mapAirtuerkFlight(live({ totalPrice: 400 }), search(), 0);
    expect(f.out.durLabel).toBe('3h 45m');
    expect(f.ret.durLabel).toBe('7h 10m');
    const bare = { ...outLeg, departureUtc: undefined, arrivalUtc: undefined };
    const g = mapAirtuerkFlight({ totalPrice: 1500, legs: [bare], currency: 'EUR' }, search({ tripType: 'oneway' }), 1);
    expect([g.out.durLabel, g.totalMin]).toEqual(['—', 0]);
    badgeFlights([{ ...f, price: 900 }, g, { ...f, price: 300 }]);
    expect(g.badge).toBe('');
  });
});
