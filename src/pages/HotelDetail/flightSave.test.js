import { describe, it, expect } from 'vitest';
import { flightAsPackage, saveChanges, losesCheckedBag, withLiveFare, chargedFrom } from './flightSave';
import { confirmBody } from '../../utils/packageHandoff';
import { groupRoomsByBoard, findRateAgain } from '../../utils/roomBoards';

// An evening flight that lands after midnight, into SAW, back in the morning.
const FLIGHT = {
  totalPrice: 542, baggage: { checkedKg: 20, checkedPieces: 0, handKg: 8 },
  outLegs: [{ from: 'CRL', to: 'SAW', airline: 'PC', flightNumber: '924', departure: '2027-04-10T22:50:00', arrival: '2027-04-11T03:20:00' }],
  retLegs: [{ from: 'SAW', to: 'CRL', airline: 'PC', flightNumber: '921', departure: '2027-04-17T09:50:00', arrival: '2027-04-17T12:35:00' }],
};
const flex = { refundable: true, cancellation: [{ from: '2027-04-05T23:59:00', amount: 90 }, { from: '2027-04-08', amount: 200 }] };
const side = (over = {}) => ({ total: 1000, flight: FLIGHT, room: flex, ...over });

describe('flightAsPackage', () => {
  it("asks on the flight's own dates and airport, with its fare and baggage", () => {
    const q = flightAsPackage(FLIGHT, { from: 'CRL', fallback: { to: 'IST', depdate: '2027-04-11', retdate: '2027-04-17' } });
    expect(q).toMatchObject({ from: 'CRL', to: 'SAW', depdate: '2027-04-10', retdate: '2027-04-17', flightPrice: 542, checkedBag: true });
    expect(confirmBody(q, { adults: 2, children: 0, infants: 0 })).toMatchObject({
      to: 'SAW', checkedBag: true, totalPrice: 542, productType: 'FLIGHT_HOTEL', outbound: { legs: [{ airline: 'PC', flightNumber: '924' }] },
    });
  });
});

describe('saveChanges', () => {
  it('nothing changed, or less than a euro, needs no yes', () => {
    expect(saveChanges(side(), side({ total: 1000.6 })).any).toBe(false);
  });
  it('a price either way, the baggage and the cancellation terms are each named', () => {
    expect(saveChanges(side(), side({ total: 980 })).price).toEqual({ was: 1000, now: 980 });
    const bag = saveChanges(side(), side({ flight: { ...FLIGHT, baggage: { checkedKg: 0, checkedPieces: 0, handKg: 8 } } }));
    expect(bag.baggage).toEqual({ was: { kg: 20 }, now: { none: true } });
    const strict = saveChanges(side(), side({ room: { refundable: false, cancellation: [] } }));
    expect(strict.cancellation.now).toEqual({ refundable: false, from: null });
    expect(strict.any).toBe(true);
    expect(chargedFrom(flex)).toBe('2027-04-05');
  });
  it('without a priced room only the flight is compared', () => {
    expect(saveChanges(side({ total: null, room: null }), side({ total: null, room: null })).any).toBe(false);
  });
});

describe('a choice with less checked baggage than the flight they have now', () => {
  const bag = (b) => ({ ...FLIGHT, baggage: b });
  const none = bag({ checkedKg: 0, checkedPieces: 0, handKg: 8 });
  it('asks, with the baggage and both package totals, though the fare itself did not change', () => {
    const chosen = side({ total: 962, flight: none });
    const c = saveChanges(chosen, chosen, { total: 1056, flight: FLIGHT });
    expect(c).toMatchObject({ any: true, lostBag: true, priceMoved: false, price: { was: 1056, now: 962 }, baggage: { was: { kg: 20 }, now: { none: true } } });
  });
  it("the choice's own price that moved is the one shown", () => {
    const c = saveChanges(side({ total: 962, flight: none }), side({ total: 990, flight: none }), { total: 1056, flight: FLIGHT });
    expect(c).toMatchObject({ priceMoved: true, price: { was: 962, now: 990 }, lostBag: true });
  });
  it('the same or more baggage, or none to lose, asks nothing', () => {
    expect(saveChanges(side(), side(), { total: 1056, flight: FLIGHT }).any).toBe(false);
    expect(saveChanges(side(), side(), { total: 1056, flight: none }).any).toBe(false);
    expect(losesCheckedBag(FLIGHT, bag({ checkedKg: 23 }))).toBe(false);
    expect(losesCheckedBag(FLIGHT, bag({ checkedKg: 15 }))).toBe(true);
    expect(losesCheckedBag(FLIGHT, bag({ checkedPieces: 1 }))).toBe(false);
    expect(losesCheckedBag(FLIGHT, bag(null))).toBe(true);
  });
});

it('withLiveFare renews the fare in place of the old one, cheapest first', () => {
  const sigOf = (f) => f.id;
  const list = withLiveFare([{ id: 'a', totalPrice: 500 }, { id: 'b', totalPrice: 520 }], 'a', { id: 'a', totalPrice: 560 }, sigOf);
  expect(list).toEqual([{ id: 'b', totalPrice: 520 }, { id: 'a', totalPrice: 560 }]);
});

it('findRateAgain finds the same room and board by name, and its own cancellation class first', () => {
  const rate = { name: 'Double', boardCode: 'BB', refundable: true, price: 120, rateKey: 'old' };
  const groups = groupRoomsByBoard([
    { name: 'Double', boardCode: 'BB', refundable: false, price: 100, rateKey: 'nr' },
    { name: 'Double', boardCode: 'BB', refundable: true, price: 125, rateKey: 'new' },
    { name: 'Suite', boardCode: 'BB', refundable: true, price: 90, rateKey: 's' },
  ]);
  expect(findRateAgain(groups, rate)).toMatchObject({ rateKey: 'new', index: 1 });
  expect(findRateAgain(groups, { ...rate, boardCode: 'AI' })).toBeNull();
  expect(findRateAgain(groups, { ...rate, name: 'Villa' })).toBeNull();
});
