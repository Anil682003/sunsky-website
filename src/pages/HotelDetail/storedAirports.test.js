import { describe, it, expect } from 'vitest';
import { airportsFromStored, storedFlight } from './storedAirports';

const leg = (from, to, departure, arrival) => ({ from, to, departure, arrival, airline: 'XQ', flightNumber: '1' });
const flight = (code, price, over = {}) => ({
  departureAirport: code, price, currency: 'EUR',
  outbound: { legs: [leg(code, 'AYT', '2027-05-10T08:00:00', '2027-05-10T12:00:00')], baggage: { checkedKg: 20, checkedPieces: null } },
  inbound: { legs: [leg('AYT', code, '2027-05-17T10:00:00', '2027-05-17T14:00:00')], baggage: { checkedKg: 20, checkedPieces: null } },
  ...over,
});
const Q = { from: 'BRU', checkin: '2027-05-10', checkout: '2027-05-17', depart: '2027-05-10' };

describe('the other airports from the stored flights', () => {
  it('one entry per airport with its cheapest flight, cheapest first, without the airport on screen', () => {
    const { alternatives, known } = airportsFromStored({ success: true, status: 'FEASIBLE',
      flights: [flight('BRU', 400), flight('DUS', 520), flight('DUS', 472), flight('CGN', 450)] }, Q);
    expect(alternatives.map((a) => [a.code, a.total, a.options])).toEqual([['CGN', 450, 1], ['DUS', 472, 2]]);
    expect(known).toBe(true);
  });

  it('a flight that makes another stay is not offered', () => {
    const early = flight('DUS', 300, { outbound: { legs: [leg('DUS', 'AYT', '2027-05-09T08:00:00', '2027-05-09T12:00:00')] } });
    expect(airportsFromStored({ success: true, status: 'FEASIBLE', flights: [early] }, Q).alternatives).toEqual([]);
  });

  it('the same stay, leaving a day before the departure date on screen, is not offered (REV D D03)', () => {
    const night = flight('DUS', 300, { outbound: { legs: [leg('DUS', 'AYT', '2027-05-09T22:00:00', '2027-05-10T02:00:00')] } });
    expect(airportsFromStored({ success: true, status: 'FEASIBLE', flights: [night] }, Q).alternatives).toEqual([]);
    expect(airportsFromStored({ success: true, status: 'FEASIBLE', flights: [night] }, { ...Q, depart: '2027-05-09' }).alternatives).toHaveLength(1);
  });

  it('no answer, or one that cannot say, is not "none"', () => {
    expect(airportsFromStored(null, Q)).toEqual({ alternatives: [], known: false });
    expect(airportsFromStored({ success: true, status: 'UNKNOWN', flights: [] }, Q).known).toBe(false);
    expect(airportsFromStored({ success: true, status: 'NOT_FEASIBLE', flights: [] }, Q).known).toBe(true);
  });

  it('a flight without a price or a way back is dropped; baggage is never overstated', () => {
    expect(storedFlight(flight('DUS', null))).toBeNull();
    expect(storedFlight(flight('DUS', 500, { inbound: null }))).toBeNull();
    const light = flight('DUS', 500);
    light.inbound.baggage = { checkedKg: 0, checkedPieces: 0 };
    expect(storedFlight(light).baggage).toEqual({ checkedKg: 0, checkedPieces: 0 });
    light.inbound.baggage = { checkedKg: null, checkedPieces: 1 };
    expect(storedFlight(light).baggage).toBeNull();
  });
});
