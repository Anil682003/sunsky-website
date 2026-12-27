import { describe, it, expect } from 'vitest';
import { groupRoomsByBoard, findRateAgain, boardCount, NO_BOARD_LABEL } from './roomBoards';

// Shapes mirror what HotelDetail builds from /hotel-availability/search.
const rate = (o) => ({
  name: 'Double', roomCode: 'DBL', board: 'Room Only', boardCode: 'RO',
  price: 100, currency: 'EUR', supplier: 'hotelbeds', rateKey: 'k', ...o,
});

describe('groupRoomsByBoard', () => {
  it('collapses a room\'s many rates into one card per board', () => {
    // Real Mallorca shape: the same room+board repeats once per rate class.
    const groups = groupRoomsByBoard([
      rate({ price: 330.42, board: 'Room Only', boardCode: 'RO' }),
      rate({ price: 348.54, board: 'Room Only', boardCode: 'RO' }),
      rate({ price: 348.54, board: 'Room Only', boardCode: 'RO' }),
      rate({ price: 350.55, board: 'Bed and Breakfast', boardCode: 'BB' }),
      rate({ price: 384.81, board: 'Half Board', boardCode: 'HB' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].boards.map((b) => b.boardLabel)).toEqual(['Room Only', 'Bed and Breakfast', 'Half Board']);
    expect(groups[0].boards[0].price).toBe(330.42);   // the cheapest Room Only, not all three
  });

  it('surfaces a board that the old price-sorted cut would have hidden', () => {
    // The whole point: Half Board exists, but never inside the five cheapest rates.
    const rates = [
      ...Array.from({ length: 8 }, (_, i) => rate({ name: `Room ${i}`, roomCode: `R${i}`, price: 100 + i })),
      rate({ name: 'Room 0', roomCode: 'R0', board: 'Half Board', boardCode: 'HB', price: 400 }),
    ];
    const groups = groupRoomsByBoard(rates);
    const room0 = groups.find((g) => g.name === 'Room 0');
    expect(room0.boards.map((b) => b.boardLabel)).toEqual(['Room Only', 'Half Board']);
    expect(boardCount(groups)).toBe(2);
  });

  it('orders rooms by their cheapest option, and boards within a room by price', () => {
    const groups = groupRoomsByBoard([
      rate({ name: 'Suite', roomCode: 'SUI', price: 500, boardCode: 'HB', board: 'Half Board' }),
      rate({ name: 'Suite', roomCode: 'SUI', price: 300, boardCode: 'RO', board: 'Room Only' }),
      rate({ name: 'Twin', roomCode: 'TWN', price: 200, boardCode: 'RO', board: 'Room Only' }),
      rate({ name: 'Twin', roomCode: 'TWN', price: 250, boardCode: 'BB', board: 'Bed and Breakfast' }),
    ]);
    expect(groups.map((g) => g.name)).toEqual(['Twin', 'Suite']);
    expect(groups[0].boards.map((b) => b.price)).toEqual([200, 250]);
    expect(groups[1].boards.map((b) => b.price)).toEqual([300, 500]);
  });

  it('keeps each option pointing at its ORIGINAL rate, so the right rateKey is booked', () => {
    const groups = groupRoomsByBoard([
      rate({ price: 300, boardCode: 'RO', rateKey: 'ro-expensive' }),
      rate({ price: 200, boardCode: 'RO', rateKey: 'ro-cheap' }),
      rate({ price: 400, boardCode: 'HB', board: 'Half Board', rateKey: 'hb' }),
    ]);
    const [ro, hb] = groups[0].boards;
    expect(ro.rateKey).toBe('ro-cheap');
    expect(ro.index).toBe(1);          // index into the INPUT array
    expect(hb.rateKey).toBe('hb');
    expect(hb.index).toBe(2);
  });

  it('exposes the cheapest option of each room', () => {
    const groups = groupRoomsByBoard([
      rate({ price: 500, boardCode: 'AI', board: 'All Inclusive' }),
      rate({ price: 120, boardCode: 'RO' }),
    ]);
    expect(groups[0].cheapest.price).toBe(120);
  });

  it('one heading per identical visible name, whatever the supplier or room code (Step 49)', () => {
    const groups = groupRoomsByBoard([
      rate({ name: 'Double Sea View', roomCode: 'DBL-A', price: 150, supplier: 'hotelbeds' }),
      rate({ name: 'Double  Sea View ', roomCode: null, price: 100, supplier: 'w2m' }),
      rate({ name: 'DOUBLE SEA VIEW', roomCode: 'X', price: 90 }),          // not identical: own heading
    ]);
    expect(groups.map((g) => g.name)).toEqual(['DOUBLE SEA VIEW', 'Double Sea View']);
    const sea = groups.find((g) => g.name === 'Double Sea View');
    expect(sea.boards).toHaveLength(1);
    expect(sea.boards[0].supplier).toBe('w2m');                            // the cheapest keeps its own rate
    expect(sea.boards[0].index).toBe(1);
  });

  it('non-refundable cheaper: the refundable option stays beside it (ROOM-P1 §5)', () => {
    const g = groupRoomsByBoard([
      rate({ name: 'Double', price: 100, refundable: false }),
      rate({ name: 'Double', price: 130, refundable: true }),
    ])[0];
    expect(g.boards.map((b) => [b.cancelClass, b.price])).toEqual([['NR', 100], ['RF', 130]]);
  });

  it('refundable strictly cheaper replaces the non-refundable; equal prices keep both', () => {
    const cheaper = groupRoomsByBoard([rate({ name: 'D', price: 120, refundable: false }), rate({ name: 'D', price: 110, refundable: true })])[0];
    expect(cheaper.boards.map((b) => b.cancelClass)).toEqual(['RF']);
    const equal = groupRoomsByBoard([rate({ name: 'D', price: 120, refundable: false }), rate({ name: 'D', price: 120, refundable: true })])[0];
    expect(equal.boards.map((b) => b.cancelClass).sort()).toEqual(['NR', 'RF']);
  });

  it('an unknown cancellation class stays only when cheaper than every confirmed one', () => {
    const shown = groupRoomsByBoard([rate({ name: 'D', price: 90 }), rate({ name: 'D', price: 100, refundable: true })])[0];
    expect(shown.boards.map((b) => b.cancelClass).sort()).toEqual(['RF', 'UNKNOWN']);
    const hidden = groupRoomsByBoard([rate({ name: 'D', price: 110 }), rate({ name: 'D', price: 100, refundable: false })])[0];
    expect(hidden.boards.map((b) => b.cancelClass)).toEqual(['NR']);
  });

  /* All three classes on ONE board. This is what the hotel page crashed on (Crystal Sunset
     Pearl Collection, Antalya, 21 Dec 2026: "Something went wrong on this page" the moment the
     live check returned its rates). Dropping the non-refundable rate left its key behind, and
     reading the price back off the map it had just been removed from threw
     "Cannot read properties of undefined (reading 'price')". Two classes never reproduce it,
     so both orders of the three are here. */
  it('survives a board offered as NR, RF and UNKNOWN at once', () => {
    const g = groupRoomsByBoard([
      rate({ name: 'D', price: 120, refundable: false }),   // NR
      rate({ name: 'D', price: 110, refundable: true }),    // RF — cheaper, so the NR goes
      rate({ name: 'D', price: 130 }),                      // UNKNOWN — dearer, so it goes too
    ])[0];
    expect(g.boards.map((b) => [b.cancelClass, b.price])).toEqual([['RF', 110]]);
  });

  it('keeps an unknown rate that undercuts all three, whatever order they arrive in', () => {
    const g = groupRoomsByBoard([
      rate({ name: 'D', price: 90 }),                       // UNKNOWN — cheapest of the three
      rate({ name: 'D', price: 110, refundable: true }),
      rate({ name: 'D', price: 120, refundable: false }),
    ])[0];
    expect(g.boards.map((b) => [b.cancelClass, b.price])).toEqual([['UNKNOWN', 90], ['RF', 110]]);
  });

  /* The decision is made on the rates as they arrived, not on what is left mid-way: dropping
     the dearer non-refundable rate must not change whether the unknown one is kept. */
  it('judges the unknown rate against the prices the board came back with', () => {
    const g = groupRoomsByBoard([
      rate({ name: 'D', price: 200, refundable: false }),   // NR, the dearest
      rate({ name: 'D', price: 100, refundable: true }),    // RF, cheaper: the NR goes
      rate({ name: 'D', price: 150 }),                      // UNKNOWN, dearer than the RF
    ])[0];
    expect(g.boards.map((b) => b.cancelClass)).toEqual(['RF']);
  });

  it('groups by name when no room code is supplied (Diana has none)', () => {
    const groups = groupRoomsByBoard([
      { name: 'Double', board: 'Half Board', price: 200, supplier: 'diana' },
      { name: 'Double', board: 'Room Only', price: 150, supplier: 'diana' },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].boards).toHaveLength(2);
  });

  it('room codes do not split a heading', () => {
    const groups = groupRoomsByBoard([
      rate({ name: 'Double', roomCode: ' dbl ', price: 100 }),
      rate({ name: 'Double', roomCode: 'DBL', price: 120, boardCode: 'BB', board: 'Bed and Breakfast' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].boards).toHaveLength(2);
  });

  it('labels a rate with no board rather than inventing a meal plan', () => {
    const groups = groupRoomsByBoard([{ name: 'Double', price: 100 }]);
    expect(groups[0].boards[0].boardLabel).toBe(NO_BOARD_LABEL);
  });

  it('falls back to the board CODE when only the code is present', () => {
    const groups = groupRoomsByBoard([rate({ board: '', boardCode: 'UAI' })]);
    expect(groups[0].boards[0].boardLabel).toBe('UAI');
  });

  it('drops rates with no usable price — they cannot be booked', () => {
    // Note null and '': Number() turns both into 0, which is finite. Without an explicit
    // check they would be offered as free rooms and sort above every real rate.
    const groups = groupRoomsByBoard([
      rate({ price: null }),
      rate({ price: undefined, boardCode: 'BB' }),
      rate({ price: NaN, boardCode: 'HB' }),
      rate({ price: '', boardCode: 'SC' }),
      rate({ price: 0, boardCode: 'FB' }),
      rate({ price: -50, boardCode: 'PB' }),
      rate({ price: 120, boardCode: 'AI', board: 'All Inclusive' }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].boards.map((b) => b.boardLabel)).toEqual(['All Inclusive']);
  });

  it('accepts a numeric price given as a string', () => {
    const groups = groupRoomsByBoard([rate({ price: '249.50' })]);
    expect(groups[0].boards[0].price).toBe(249.5);
  });

  it('returns nothing for empty or malformed input instead of throwing', () => {
    expect(groupRoomsByBoard([])).toEqual([]);
    expect(groupRoomsByBoard(null)).toEqual([]);
    expect(groupRoomsByBoard(undefined)).toEqual([]);
    expect(groupRoomsByBoard('nope')).toEqual([]);
    expect(groupRoomsByBoard([{ price: null }])).toEqual([]);
  });

  it('names an unnamed room rather than rendering a blank card', () => {
    const groups = groupRoomsByBoard([{ price: 100, board: 'Room Only' }]);
    expect(groups[0].name).toBe('Room');
  });

  it('handles a big real-world hotel without collapsing distinct inventory', () => {
    // 12 rooms x 3 boards x 4 rate classes = 144 rates in, 12 rooms x 3 boards out.
    const many = [];
    for (let r = 0; r < 12; r++) {
      for (const [code, label] of [['RO', 'Room Only'], ['BB', 'Bed and Breakfast'], ['HB', 'Half Board']]) {
        for (let k = 0; k < 4; k++) {
          many.push(rate({ name: `Room ${r}`, roomCode: `R${r}`, boardCode: code, board: label, price: 100 + r * 10 + k }));
        }
      }
    }
    const groups = groupRoomsByBoard(many);
    expect(groups).toHaveLength(12);
    expect(groups.every((g) => g.boards.length === 3)).toBe(true);
    expect(boardCount(groups)).toBe(3);
  });
});

describe('boardCount', () => {
  it('counts distinct boards across every room', () => {
    const groups = groupRoomsByBoard([
      rate({ name: 'A', roomCode: 'A', boardCode: 'RO', board: 'Room Only', price: 1 }),
      rate({ name: 'B', roomCode: 'B', boardCode: 'RO', board: 'Room Only', price: 2 }),
      rate({ name: 'B', roomCode: 'B', boardCode: 'AI', board: 'All Inclusive', price: 3 }),
    ]);
    expect(boardCount(groups)).toBe(2);
  });

  it('is zero for nothing', () => {
    expect(boardCount([])).toBe(0);
    expect(boardCount(undefined)).toBe(0);
  });
});

describe('short Dutch names never merge rooms', () => {
  const rates = [
    rate({ name: 'STANDARD ROOM', nameNl: 'Standaardkamer', nameFullNl: 'Standaard kamer', price: 100, rateKey: 'a' }),
    rate({ name: 'STANDARD DOUBLE', nameNl: 'Standaardkamer', nameFullNl: 'Standaard tweepersoonskamer', price: 90, rateKey: 'b' }),
    rate({ name: 'Standaardkamer', nameNl: 'Standaardkamer', price: 80, rateKey: 'manual' }),
    rate({ name: 'Standard Double Room', nameNl: 'Standaardkamer', nameFullNl: 'Standaard tweepersoonskamer', price: 95, supplier: 'w2m', rateKey: 'c' }),
  ];
  it('one heading per complete name, each showing both names', () => {
    const groups = groupRoomsByBoard(rates, 'nl');
    expect(groups.map((g) => [g.name, g.fullName])).toEqual([
      ['Standaardkamer', null], ['Standaardkamer', 'Standaard tweepersoonskamer'], ['Standaardkamer', 'Standaard kamer'],
    ]);
    expect(new Set(groups.map((g) => g.key)).size).toBe(3);
    expect(findRateAgain(groups, rates[0], 'nl')).toMatchObject({ rateKey: 'a' });
    expect(findRateAgain(groups, rates[1], 'nl')).toMatchObject({ rateKey: 'b' });
  });
  it('the headings are the same rooms as before the short names', () => {
    const before = rates.map((r) => ({ ...r, nameNl: r.nameFullNl || r.nameNl, nameFullNl: null }));
    const shape = (list) => groupRoomsByBoard(list, 'nl').map((g) => [g.key, g.boards.map((b) => b.rateKey)]);
    expect(shape(rates)).toEqual(shape(before));
  });
});

describe('rooms under their Dutch name', () => {
  const rates = [
    rate({ name: 'DOUBLE SEA VIEW', nameNl: 'Tweepersoonskamer met zeezicht', price: 120, rateKey: 'hb' }),
    rate({ name: 'Double Room Sea View', nameNl: 'Tweepersoonskamer met zeezicht', price: 100, supplier: 'w2m', rateKey: 'w2m' }),
    rate({ name: 'Lagoon Pavilion', nameNl: null, price: 200 }),
  ];
  it('one heading per visible name: the Dutch one in Dutch, the supplier\'s in English', () => {
    const nl = groupRoomsByBoard(rates, 'nl');
    expect(nl.map((g) => g.name)).toEqual(['Tweepersoonskamer met zeezicht', 'Lagoon Pavilion']);
    expect(nl[0].cheapest).toMatchObject({ rateKey: 'w2m', index: 1, name: 'Double Room Sea View' });
    expect(groupRoomsByBoard(rates, 'en').map((g) => g.name)).toEqual(['Double Room Sea View', 'DOUBLE SEA VIEW', 'Lagoon Pavilion']);
  });
  it('finds a rate again in the language of the groups, or by the supplier\'s own name', () => {
    expect(findRateAgain(groupRoomsByBoard(rates, 'nl'), rates[0], 'nl')).toMatchObject({ index: 1 });
    // The next answer came without Dutch names: the room is still there.
    const bare = rates.map((r) => ({ ...r, nameNl: null }));
    expect(findRateAgain(groupRoomsByBoard(bare, 'nl'), rates[0], 'nl')).toBeNull();
    expect(findRateAgain(groupRoomsByBoard(bare), rates[0])).toMatchObject({ index: 0 });
  });
});
