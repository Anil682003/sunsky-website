import { describe, it, expect } from 'vitest';
import { offerFacts, optionsOf, rankOffers } from './roomOffers';
import { groupRoomsByBoard, findRateAgain } from './roomBoards';

// BE-018 Rev 1.2. `o` is one offer as the page holds it: final price plus the server's facts.
let n = 0;
const o = (price, refundable, more = {}) => ({
  price, index: n++, rateKey: `k${n}`, name: 'Double', supplier: 'hotelbeds', board: 'Half Board', boardCode: 'HB', refundable, ...more,
  offer: { room: 'R1', board: 'HB', refundable, freeUntil: refundable ? '2027-03-01' : null, benefits: '', percent: 2, maxPerRoom: 50, ...more.offer },
});
const lead = (...offers) => rankOffers(offers)[0].price;

describe('which offer leads (Option B)', () => {
  it.each([[500, 510], [1000, 1020], [1500, 1530], [2000, 2040], [3000, 3050]])('non-refundable %i: refundable leads up to %i and not a cent above', (base, limit) => {
    expect(lead(o(base, false), o(limit, true))).toBe(limit);
    expect(lead(o(base, false), o(limit + 0.01, true))).toBe(base);
  });
  it('the cheaper non-refundable offer stays available under it', () => {
    expect(rankOffers([o(1000, false), o(1015, true)]).map((r) => r.price)).toEqual([1015, 1000]);
  });
  it('a cheaper or equally priced refundable offer leads, and the other adds nothing', () => {
    expect(rankOffers([o(1000, false), o(990, true)]).map((r) => r.price)).toEqual([990]);
    const same = rankOffers([o(1000, false), o(1000, true)]);
    expect(same.map((r) => r.refundable)).toEqual([true]);
  });
  it('zero in either field: no premium, the same price still prefers refundable', () => {
    for (const offer of [{ percent: 0 }, { maxPerRoom: 0 }]) {
      expect(lead(o(1000, false, { offer }), o(1000.01, true, { offer }))).toBe(1000);
      expect(rankOffers([o(1000, false, { offer }), o(1000, true, { offer })])[0].refundable).toBe(true);
    }
  });
  it('never across rooms that are not confirmed the same, other benefits or unknown terms', () => {
    expect(lead(o(1000, false), o(1010, true, { offer: { room: 'R2' } }))).toBe(1000);
    expect(lead(o(1000, false), o(1010, true, { offer: { benefits: 'transfer' } }))).toBe(1000);
    expect(lead(o(1000, false), o(1010, null))).toBe(1000);
    expect(lead(o(1000, null), o(1010, true))).toBe(1000);
  });
  it('a later free-cancellation date is a real difference and stays', () => {
    const later = o(1018, true, { offer: { freeUntil: '2027-03-20' } });
    expect(rankOffers([o(1000, false), o(1010, true), later]).map((r) => r.price)).toEqual([1010, 1000, 1018]);
  });
});

describe('the cards', () => {
  const rooms = [
    o(1000, false, { index: undefined }),
    o(1015, true, { name: 'DOUBLE SEA', supplier: 'w2m' }),           // confirmed the same room
    o(980, false, { supplier: 'w2m', offer: { room: 'R2' } }),         // the same name, not confirmed
    o(1200, false, { board: 'All Inclusive', boardCode: 'AI', offer: { board: 'AI' } }),
    o(700, false, { name: 'Single', offer: { room: 'R3' } }),
  ];
  const groups = groupRoomsByBoard(rooms);

  it('one card per heading, one leading offer per board, every priced offer still there', () => {
    expect(groups.map((g) => [g.name, g.boards.map((b) => [b.price, b.others.map((x) => x.price)])])).toEqual([
      ['Single', [[700, []]]],
      ['Double', [[980, [1000, 1015]], [1200, []]]],
    ]);
    expect(groups.flatMap(optionsOf).map((b) => b.index).sort()).toEqual([0, 1, 2, 3, 4]);
  });
  it('the order of the supplier answer does not change the result', () => {
    const shape = (g) => g.map((x) => x.boards.map((b) => [b.price, b.others.map((y) => y.price)]));
    expect(shape(groupRoomsByBoard([...rooms].reverse()))).toEqual(shape(groups));
  });
  it('finds the traveller\'s own offer again, also under "Other offers" and under another heading', () => {
    for (const r of rooms) expect(findRateAgain(groups, r)).toMatchObject({ rateKey: r.rateKey });
    expect(findRateAgain(groups, { ...rooms[0], name: 'Villa' })).toBeNull();
    expect(findRateAgain(groups, { ...rooms[0], boardCode: 'FB' })).toBeNull();
  });
});

describe('the server\'s facts', () => {
  const group = (offers, more) => ({ id: 'G', refundable: true, benefits: [], freeCancellationUntil: '2027-03-01', offers, ...more });
  const results = {
    hotelbeds: { rooms: [{ sellingRate: 100 }, { sellingRate: null }] }, w2m: { rooms: [{ sellingRate: 90 }] },
    refundPreference: { percent: 2, maxPerRoom: 50 },
    roomGroups: [{ id: 'R1', boards: [{ boardCode: 'HB', groups: [group([{ supplier: 'hotelbeds', index: 0 }, { supplier: 'w2m', index: 0 }])] }] }],
  };
  it('one per priced offer', () => {
    const facts = offerFacts(results);
    expect(facts.size).toBe(2);
    expect(facts.get('w2m|0')).toEqual({ room: 'R1', board: 'HB', refundable: true, freeUntil: '2027-03-01', benefits: '', percent: 2, maxPerRoom: 50 });
  });
  it('absent, broken or incomplete groups: none, so the page groups as before', () => {
    for (const roomGroups of [undefined, null, [], 'x', [null], [{ id: 'R1' }]]) expect(offerFacts({ ...results, roomGroups })).toBeNull();
    expect(offerFacts({ ...results, diana: { rooms: [{ sellingRate: 80 }] } })).toBeNull();
    expect(offerFacts(undefined)).toBeNull();
  });
  it('no preference sent: no premium', () => {
    expect(offerFacts({ ...results, refundPreference: undefined }).get('w2m|0')).toMatchObject({ percent: 0, maxPerRoom: 0 });
  });
});
