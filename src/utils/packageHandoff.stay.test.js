// The stay a flight's own times give, and which flights fit a package's stay (Levent, 3 Dec 2026).
import { describe, it, expect } from 'vitest';
import {
  stayOfFlight, stayFitIndexes, stayFlights, flightMatchesStay, matchStayFlights, splitBookedLegs, actualTravelDays, homeDateOf, packageParams, packageFromParams, matrixDays,
} from './packageHandoff';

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

describe('stayOfFlight: the admin rule (check-in = landing date, check-out = return date, whatever the hour)', () => {
  it('an overnight outbound checks in on its landing date, a 02:50 return checks out that day (REV D §4.1)', () => {
    expect(stayOfFlight(VF)).toEqual({ checkin: '2027-04-06', checkout: '2027-04-13' });
  });
  it('a morning landing checks in that day', () => {
    expect(stayOfFlight(PC)).toEqual({ checkin: '2027-04-05', checkout: '2027-04-13' });
  });
  it('00:00, 03:59 and 04:00 all check out on the day the flight leaves, also on the first of a month', () => {
    const at = (t) => ({ ...PC, retLegs: [{ departure: `2027-04-13T${t}` }] });
    expect(stayOfFlight(at('04:00')).checkout).toBe('2027-04-13');
    expect(stayOfFlight(at('03:59')).checkout).toBe('2027-04-13');
    expect(stayOfFlight(at('00:00')).checkout).toBe('2027-04-13');
    expect(stayOfFlight({ ...PC, retLegs: [{ departure: '2027-05-01T01:00' }] }).checkout).toBe('2027-05-01');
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
    expect([...stayFitIndexes([PC, VF], '2027-04-06', '2027-04-13')]).toEqual([1]);
    expect(stayFlights([PC, VF], '2027-04-06', '2027-04-13')).toEqual([VF]);
  });
  it('none fits, or the stay is unknown: no preference, every flight competes', () => {
    expect(stayFitIndexes([PC], '2027-04-06', '2027-04-13')).toBe(null);
    expect(stayFlights([PC], '2027-04-06', '2027-04-13')).toEqual([PC]);
    expect(stayFitIndexes([PC, VF], null, '2027-04-12')).toBe(null);
    expect(stayFlights([PC, VF], undefined, undefined)).toEqual([PC, VF]);
    expect(stayFlights(undefined, '2027-04-06', '2027-04-13')).toEqual([]);
  });
});

// Levent, 3 Dec 2026: "For a fixed hotel stay, offer only flight combinations that match both
// hotel dates", by the local dates and times at the destination airport (Frontend Logic Master §2).
describe('flightMatchesStay / matchStayFlights: only flights that make exactly the hotel stay', () => {
  it('the April example: the VF landing 6 Apr 01:30 matches check-in 6 Apr; the Pegasus landing 5 Apr does not', () => {
    expect(flightMatchesStay(VF, '2027-04-06', '2027-04-13')).toBe(true);
    expect(flightMatchesStay(PC, '2027-04-06', '2027-04-13')).toBe(false);
    expect(matchStayFlights([PC, VF], '2027-04-06', '2027-04-13')).toEqual([VF]);
    // The same Pegasus for a stay that does start on 5 Apr.
    expect(matchStayFlights([PC, VF], '2027-04-05', '2027-04-13')).toEqual([PC]);
  });

  it('a return at 03:59 and one at 04:00 make the same stay', () => {
    const back = (t) => ({ ...PC, retLegs: [{ from: 'HRG', to: 'CGN', departure: `2027-04-13T${t}`, arrival: '2027-04-13T12:10' }] });
    expect(flightMatchesStay(back('03:59'), '2027-04-05', '2027-04-12')).toBe(false);
    expect(flightMatchesStay(back('03:59'), '2027-04-05', '2027-04-13')).toBe(true);
    expect(flightMatchesStay(back('04:00'), '2027-04-05', '2027-04-13')).toBe(true);
    expect(flightMatchesStay(back('04:00'), '2027-04-05', '2027-04-12')).toBe(false);
  });

  it('long haul over the date line: the local landing date two calendar days later is the check-in', () => {
    // BRU 5 Apr 10:00 → SIN 6 Apr 06:00 → AKL 7 Apr 09:00 (local). Home AKL 20 Apr 03:30, which
    // is the check-out date; it lands in Brussels on 20 Apr, the same calendar day.
    const LH = {
      totalPrice: 5200,
      outLegs: [
        { from: 'BRU', to: 'SIN', departure: '2027-04-05T10:00', arrival: '2027-04-06T06:00' },
        { from: 'SIN', to: 'AKL', departure: '2027-04-06T08:30', arrival: '2027-04-07T09:00' },
      ],
      retLegs: [
        { from: 'AKL', to: 'SIN', departure: '2027-04-20T03:30', arrival: '2027-04-20T10:30' },
        { from: 'SIN', to: 'BRU', departure: '2027-04-20T12:00', arrival: '2027-04-20T19:00' },
      ],
    };
    expect(stayOfFlight(LH)).toEqual({ checkin: '2027-04-07', checkout: '2027-04-20' });
    expect(flightMatchesStay(LH, '2027-04-07', '2027-04-20')).toBe(true);
    expect(flightMatchesStay(LH, '2027-04-06', '2027-04-20')).toBe(false);
    expect(flightMatchesStay(LH, '2027-04-07', '2027-04-19')).toBe(false);
  });

  it('a flight whose dates cannot be read never matches; no stay to match keeps the list', () => {
    expect(flightMatchesStay({ outLegs: [{ departure: '2027-04-05T01:50' }], retLegs: PC.retLegs }, '2027-04-05', '2027-04-12')).toBe(false);
    expect(matchStayFlights([PC, VF], null, '2027-04-12')).toEqual([PC, VF]);
    expect(matchStayFlights(undefined, '2027-04-06', '2027-04-13')).toEqual([]);
  });
});

describe('splitBookedLegs: the checkout booking flight back into out / return', () => {
  const legs = [...VF.outLegs, ...VF.retLegs];
  it('by outCount from the hotel page', () => {
    expect(splitBookedLegs({ legs, outCount: 2, to: 'HRG' })).toEqual({ outLegs: VF.outLegs, retLegs: VF.retLegs });
    expect(stayOfFlight(splitBookedLegs({ legs, outCount: 2 }))).toEqual({ checkin: '2027-04-06', checkout: '2027-04-13' });
  });
  it('without outCount: the way out ends at the first leg landing at the destination airport', () => {
    expect(splitBookedLegs({ legs, to: 'HRG' })).toEqual({ outLegs: VF.outLegs, retLegs: VF.retLegs });
  });
  it('nothing to split: null', () => {
    expect(splitBookedLegs({ legs: VF.outLegs, to: 'HRG' })).toBe(null);
    expect(splitBookedLegs({ legs, to: 'AYT' })).toBe(null);
    expect(splitBookedLegs({ legs, outCount: 4 })).toBe(null);
    expect(splitBookedLegs(null)).toBe(null);
  });
});

// V2.1 REV D §4.1, D06 / D07 / D10: the days of a trip run to the landing at home.
describe('actualTravelDays: from leaving home to landing home', () => {
  const leg = (airline, flightNumber, departure, arrival) => ({ airline, flightNumber, departure, arrival });
  const offer = (back, home, travelDays, legs = null) => ({
    departureAirport: 'BRU', arrivalAirport: 'AYT', stay: { checkin: '2027-04-05', checkout: back },
    flight: {
      travelDays, price: 500,
      outbound: { departureDate: '2027-04-05', legs: [leg('XQ', '1', '2027-04-05T08:00', '2027-04-05T13:00')] },
      inbound: { departureDate: back, ...(home ? { arrivalDate: home } : {}), legs: legs || [leg('XQ', '2', `${back}T23:30`)] },
    },
  });
  it('home the same day: the searched length; home the next day: one more', () => {
    expect(actualTravelDays(offer('2027-04-12', '2027-04-12', 8).flight)).toBe(8);
    expect(actualTravelDays(offer('2027-04-12', '2027-04-13', 8).flight)).toBe(9);
    expect(actualTravelDays(offer('2027-05-03', '2027-05-04', 29).flight)).toBe(30);
  });
  it('a connection home counts its last landing; a landing that is not stated is never guessed', () => {
    const legs = [leg('TK', '1', '2027-04-12T20:00', '2027-04-12T21:30'), leg('TK', '2', '2027-04-12T23:00', '2027-04-13T01:10')];
    expect(actualTravelDays(offer('2027-04-12', null, 8, legs).flight)).toBe(9);
    expect(actualTravelDays(offer('2027-04-12', null, 8).flight)).toBe(8);
    expect(actualTravelDays(undefined)).toBe(null);
    expect(homeDateOf({ retLegs: legs })).toBe('2027-04-13');
  });
  it('the landing date travels to the hotel page; the searched length stays what it was', () => {
    const o = offer('2027-04-12', '2027-04-13', 8);
    const p = packageParams(o);
    expect([p.pkgRet, p.pkgHome, p.pkgDays]).toEqual(['2027-04-12', '2027-04-13', '8']);
    const q = { ...p, checkIn: '2027-04-05', checkOut: '2027-04-12' };
    expect(packageFromParams((k) => q[k])).toMatchObject({ retdate: '2027-04-12', homedate: '2027-04-13', travelDays: 8 });
    const [d] = matrixDays([{ ...o, date: '2027-04-05', state: 'AVAILABLE', sunskyPayableTotal: 900, travelDays: 8 }]);
    expect([d.travelDays, d.tripDays]).toEqual([8, 9]);
  });
});
