// The stay a flight's own times give, and which flights fit a package's stay (Levent, 3 Dec 2026).
import { describe, it, expect } from 'vitest';
import { stayOfFlight, stayFitIndexes, stayFlights } from './packageHandoff';

// Jasmine Palace, 5 Apr 2027 from CGN, 9 days: the package's own flight (VF via SAW, lands
// 6 Apr 01:30; home 13 Apr 02:50) makes the stay 6 → 12 Apr.
const VF = {
  totalPrice: 2400,
  outLegs: [
    { from: 'CGN', to: 'SAW', departure: '2027-04-05T12:05', arrival: '2027-04-05T16:15' },
    { from: 'SAW', to: 'HRG', departure: '2027-04-05T23:45', arrival: '2027-04-06T01:30' },
  ],
  retLegs: [
    { from: 'HRG', to: 'SAW', departure: '2027-04-13T02:50', arrival: '2027-04-13T06:45' },
    { from: 'SAW', to: 'CGN', departure: '2027-04-13T08:30', arrival: '2027-04-13T11:05' },
  ],
};
// The cheaper Pegasus the page took: lands 5 Apr 09:15, a day before the stay starts.
const PC = {
  totalPrice: 2100,
  outLegs: [{ from: 'CGN', to: 'HRG', departure: '2027-04-05T01:50:00', arrival: '2027-04-05T09:15:00' }],
  retLegs: [{ from: 'HRG', to: 'CGN', departure: '2027-04-13T01:50:00', arrival: '2027-04-13T12:10:00' }],
};

describe('stayOfFlight: the admin rule (check-in = landing date, check-out = return date, before 04:00 the day before)', () => {
  it('an overnight outbound checks in on its landing date, a 02:50 return checks out the day before', () => {
    expect(stayOfFlight(VF)).toEqual({ checkin: '2027-04-06', checkout: '2027-04-12' });
  });
  it('a morning landing checks in that day', () => {
    expect(stayOfFlight(PC)).toEqual({ checkin: '2027-04-05', checkout: '2027-04-12' });
  });
  it('04:00 exactly checks out the same day; 03:59 the day before', () => {
    const at = (t) => ({ ...PC, retLegs: [{ departure: `2027-04-13T${t}` }] });
    expect(stayOfFlight(at('04:00')).checkout).toBe('2027-04-13');
    expect(stayOfFlight(at('03:59')).checkout).toBe('2027-04-12');
    expect(stayOfFlight(at('00:00')).checkout).toBe('2027-04-12');
  });
  it('the day before crosses a month', () => {
    expect(stayOfFlight({ ...PC, retLegs: [{ departure: '2027-05-01T01:00' }] }).checkout).toBe('2027-04-30');
  });
  it('a return with no time keeps its own date; no landing date or no return is unknown', () => {
    expect(stayOfFlight({ ...PC, retLegs: [{ departure: '2027-04-13' }] }).checkout).toBe('2027-04-13');
    expect(stayOfFlight({ ...PC, outLegs: [{ departure: '2027-04-05T01:50' }] })).toBe(null);
    expect(stayOfFlight({ ...PC, retLegs: [] })).toBe(null);
    expect(stayOfFlight(null)).toBe(null);
  });
});

describe('stayFitIndexes / stayFlights', () => {
  it('only the flights that make exactly this stay', () => {
    expect([...stayFitIndexes([PC, VF], '2027-04-06', '2027-04-12')]).toEqual([1]);
    expect(stayFlights([PC, VF], '2027-04-06', '2027-04-12')).toEqual([VF]);
  });
  it('none fits, or the stay is unknown: no preference, every flight competes', () => {
    expect(stayFitIndexes([PC], '2027-04-06', '2027-04-12')).toBe(null);
    expect(stayFlights([PC], '2027-04-06', '2027-04-12')).toEqual([PC]);
    expect(stayFitIndexes([PC, VF], null, '2027-04-12')).toBe(null);
    expect(stayFlights([PC, VF], undefined, undefined)).toEqual([PC, VF]);
    expect(stayFlights(undefined, '2027-04-06', '2027-04-12')).toEqual([]);
  });
});
