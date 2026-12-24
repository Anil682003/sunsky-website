import { describe, it, expect } from 'vitest';
import { flightDirections, transferFlightTimes } from './flightDirections';
import { transferAirport } from './transferAirport';

// Direct out (BRU→AYT), connection back (AYT→IST→BRU): 1 leg out, 2 back.
const legs = [
  { from: 'BRU', to: 'AYT', airline: 'XQ', flightNumber: '115', departure: '2027-05-08T06:00:00', arrival: '2027-05-08T10:30:00' },
  { from: 'AYT', to: 'IST', airline: 'TK', flightNumber: '2445', departure: '2027-05-15T21:15:00', arrival: '2027-05-15T22:40:00' },
  { from: 'IST', to: 'BRU', airline: 'TK', flightNumber: '1937', departure: '2027-05-16T00:30:00', arrival: '2027-05-16T02:50:00' },
];
const flight = { tripType: 'roundtrip', to: 'AYT', legs, outCount: 1 };

describe('flightDirections', () => {
  it('splits by outCount, not down the middle (1 out, 2 back)', () => {
    const d = flightDirections(flight);
    expect(d.known).toBe(true);
    expect(d.out.map((l) => l.flightNumber)).toEqual(['115']);
    expect(d.ret.map((l) => l.flightNumber)).toEqual(['2445', '1937']);
  });

  it('without outCount, splits where the legs reach the destination', () => {
    const d = flightDirections({ tripType: 'roundtrip', to: 'AYT', legs });
    expect(d.known).toBe(true);
    expect(d.out).toHaveLength(1);
  });

  it('marks a split it cannot prove as not known', () => {
    const d = flightDirections({ tripType: 'roundtrip', legs });
    expect(d.known).toBe(false);
  });
});

describe('transferFlightTimes', () => {
  it('arrival = landing of the last leg out, return = take-off of the first leg back', () => {
    const t = transferFlightTimes(flight);
    expect(t.arrival).toBe('2027-05-08T10:30:00');
    expect(t.departure).toBe('2027-05-15T21:15:00');
    expect(t.departureLeg.flightNumber).toBe('2445');
    expect(t.ok).toBe(true);
  });

  it('two legs out, one back', () => {
    const l = [
      { from: 'CGN', to: 'IST', departure: '2027-04-04T06:00:00', arrival: '2027-04-04T10:00:00' },
      { from: 'IST', to: 'HRG', departure: '2027-04-04T12:00:00', arrival: '2027-04-04T14:10:00' },
      { from: 'HRG', to: 'CGN', departure: '2027-04-11T15:00:00', arrival: '2027-04-11T19:40:00' },
    ];
    const t = transferFlightTimes({ tripType: 'roundtrip', to: 'HRG', legs: l, outCount: 2 });
    expect(t.arrival).toBe('2027-04-04T14:10:00');
    expect(t.departure).toBe('2027-04-11T15:00:00');
  });

  it('no guessed time: a missing return time or an unprovable split offers no transfer', () => {
    const noTime = legs.map((x, i) => (i === 1 ? { ...x, departure: null } : x));
    expect(transferFlightTimes({ ...flight, legs: noTime }).ok).toBe(false);
    expect(transferFlightTimes({ tripType: 'roundtrip', legs }).ok).toBe(false);
    expect(transferFlightTimes(null).ok).toBe(false);
  });
});

describe('transferAirport with the direction split', () => {
  it('takes the airport the last leg out lands at', () => {
    expect(transferAirport({ outLegs: flightDirections(flight).out, destination: 'XXX' })).toBe('AYT');
    expect(transferAirport({ legs, tripType: 'roundtrip', outCount: 1, destination: 'XXX' })).toBe('AYT');
  });
});
