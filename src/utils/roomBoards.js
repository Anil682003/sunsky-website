// Turn a flat list of live rates into "room type → the board options you can book it on".
//
// WHY THIS EXISTS. A hotel is priced as room-type × board × rate-class, so one hotel can come
// back with 100+ rates. Presented flat and sorted by price, the top of the list is dozens of
// near-identical Room-Only rates and the traveller never sees that Half Board or All Inclusive
// is even offered. (Measured on live Mallorca inventory: "TRH Jardin del Mar" returns 120 rates
// across 3 boards — the 5 cheapest were all Self Catering.)
//
// Two collapses happen here:
//   • by ROOM   — every rate for the same room is one card.
//   • by BOARD  — within a room, the same board appears many times, once per rate class
//                 (refundable / non-refundable / promo). Only the CHEAPEST survives, because a
//                 list showing "Room Only €330, Room Only €348, Room Only €348" is noise.
//
// Each surviving option keeps its ORIGINAL INDEX in the input array, so selection and the
// hand-off to booking (which needs that exact rateKey) stay tied to a real rate.

import { shownRoomName, fullRoomName } from './roomLabel.js';
import { groupRoomOffers, optionsOf } from './roomOffers.js';

/** Board shown when a rate carries no board information at all — never invent a meal plan. */
export const NO_BOARD_LABEL = 'Standard rate';

// THE ROOM HEADING is the visible room name, 100% identical after whitespace cleanup (Master /
// Build Step 49; case kept): offers from several suppliers or room codes under the same name
// are grouped for presentation. Grouping by the supplier ROOM CODE showed one name several
// times (Hotelbeds and W2M codes differ; W2M even used a per-offer token as code) — the
// duplicates Levent reported on 18 Oct 2026. Presentation only: each option keeps its own
// original rate (index → rateKey/bookingCode, supplier, room code).
// In Dutch the visible name is the Dutch one, so "DOUBLE SEA VIEW" and "Double Room Sea View" are
// one heading there too. A SHORT Dutch name never groups anything: "Standaardkamer" can stand for a
// "Standaard kamer" and a "Standaard tweepersoonskamer", which are two rooms. Rooms are told apart by
// the complete name behind it, which the heading shows as well (SUNSKY, 27 Dec 2026).
const tidy = (s) => String(s || 'Room').replace(/\s+/g, ' ').trim() || 'Room';
const roomKeyOf = (r, lang) => tidy(fullRoomName(r, lang) || shownRoomName(r, lang));
const boardKeyOf = (r) => String(r.boardCode || r.board || '').trim().toUpperCase() || '__none__';
/** Cancellation class of a rate: 'NR' / 'RF' / 'UNKNOWN' (ROOM-P1 §5). */
const classOf = (r) => (r.refundable === false ? 'NR' : r.refundable === true ? 'RF' : 'UNKNOWN');

/**
 * A bookable price, or null.
 *
 * The null/empty checks come FIRST and are not optional: `Number(null)` and `Number('')` are
 * both 0, which is finite — so a rate with a missing price would otherwise sail through as
 * "free", sort to the very top of the list, and be offered to the traveller at €0.
 */
function bookablePrice(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * @param {Array<{name?:string, roomCode?:string, board?:string, boardCode?:string,
 *                price?:number, currency?:string, rateKey?:string, supplier?:string}>} rooms
 * @param {string} [lang] the site language: 'nl' groups and names rooms by their Dutch name
 * @returns {Array<{ key:string, name:string, fullName:string|null, cheapest:object, boards:Array<object> }>}
 *   Rooms cheapest-first; boards within a room cheapest-first. Each board carries `index`
 *   (its position in the input) and `boardLabel` (what to print).
 */
export function groupRoomsByBoard(rooms, lang) {
  if (!Array.isArray(rooms) || rooms.length === 0) return [];

  const option = (r, index, price) => ({
    ...r,
    price,
    index,
    cancelClass: classOf(r),
    boardLabel: String(r.board || r.boardCode || '').trim() || NO_BOARD_LABEL,
  });

  // The server grouped the offers by physical room (BE-018): one leading offer per board, the
  // others under it. readRoomsAnswer gives every priced offer its facts, or none of them.
  if (rooms.some((r) => r?.offer)) {
    const rated = rooms.flatMap((r, index) => {
      const price = bookablePrice(r?.price);
      return price == null || !r.offer ? [] : [option(r, index, price)];
    });
    return groupRoomOffers(rated, {
      keyOf: (r) => roomKeyOf(r, lang),
      headingOf: (r) => ({ name: tidy(shownRoomName(r, lang)), fullName: fullRoomName(r, lang) }),
    });
  }

  const byRoom = new Map();
  rooms.forEach((r, index) => {
    // A rate with no usable price cannot be offered or booked.
    const price = bookablePrice(r?.price);
    if (price == null) return;

    const rk = roomKeyOf(r, lang);
    if (!byRoom.has(rk)) byRoom.set(rk, { key: rk, name: tidy(shownRoomName(r, lang)), fullName: fullRoomName(r, lang), boards: new Map() });
    const group = byRoom.get(rk);
    // Per board AND cancellation class the cheapest rate: a refundable option is no longer
    // dropped because a non-refundable one is cheaper (ROOM-P1 §5: NR first, RF alongside).
    const bk = `${boardKeyOf(r)}|${classOf(r)}`;
    const prev = group.boards.get(bk);
    // Strictly cheaper wins, so an equal-priced later duplicate never reshuffles the list.
    if (!prev || price < prev.price) {
      group.boards.set(bk, option(r, index, price));
    }
  });
  // Which classes stay per board (ROOM-P1 §5): a refundable rate STRICTLY cheaper than the
  // non-refundable one makes it redundant; at an equal price both stay (no blind suppression).
  // An UNKNOWN rate stays only when it is cheaper than every confirmed one of that board.
  for (const g of byRoom.values()) {
    const byBoard = new Map();
    for (const [k, b] of g.boards) {
      const board = k.slice(0, k.lastIndexOf('|'));
      if (!byBoard.has(board)) byBoard.set(board, {});
      byBoard.get(board)[b.cancelClass] = k;
    }
    for (const cls of byBoard.values()) {
      // EVERY PRICE IS READ BEFORE ANYTHING IS DELETED. Both rules are about the rates this
      // board actually came back with, so they are decided on those prices. Reading them as
      // the deletes went along crashed the page: the first delete drops the NR rate from the
      // map while `cls.NR` still holds its key, so the second line's `p('NR')` got `undefined`
      // and read `.price` off it (Crystal Sunset Pearl Collection, 21 Dec 2026 — one board
      // offered as NR, RF and UNKNOWN at once, with the refundable rate the cheaper of the
      // first two). It needs all three classes on one board, which is why no two-class test
      // caught it. The outcome is unchanged: where NR is dropped, RF was the cheaper of the
      // two, so it is `Math.min` either way.
      const priceOf = (c) => g.boards.get(cls[c])?.price ?? Infinity;
      const nr = priceOf('NR');
      const rf = priceOf('RF');
      const unknown = priceOf('UNKNOWN');
      if (cls.NR && cls.RF && rf < nr) g.boards.delete(cls.NR);
      if (cls.UNKNOWN && Math.min(nr, rf) <= unknown) g.boards.delete(cls.UNKNOWN);
    }
  }

  return [...byRoom.values()]
    .map((g) => {
      const boards = [...g.boards.values()].sort((a, b) => a.price - b.price);
      return { key: g.key, name: g.name, fullName: g.fullName, boards, cheapest: boards[0] };
    })
    .filter((g) => g.boards.length > 0)
    .sort((a, b) => a.cheapest.price - b.cheapest.price);
}

/**
 * The same offer in another live answer (its rateKey is new every time): the same room name and
 * board, of the same cancellation class when it is still sold, else the cheapest of that board.
 * Returns the group's board (with its `index`), or null when that room and board are gone.
 * `lang` is the language the groups were made in.
 */
export function findRateAgain(groups, rate, lang) {
  const offers = (groups ?? []).some((g) => g.boards.some((b) => b.offer));
  if (offers) {
    // A card can hold the same room of several suppliers, each under its own name: the traveller's
    // own offer first, then the same terms in that card, then that board's leading offer.
    const own = (b) => roomKeyOf(b, lang) === roomKeyOf(rate, lang);
    const card = groups.find((g) => optionsOf(g).some((b) => own(b) && b.supplier === rate.supplier))
      || groups.find((g) => g.key === roomKeyOf(rate, lang) || optionsOf(g).some(own));
    const same = optionsOf(card).filter((b) => boardKeyOf(b) === boardKeyOf(rate));
    const cls = (b) => b.cancelClass === classOf(rate);
    return same.find((b) => own(b) && b.supplier === rate.supplier && cls(b)) || same.find(cls) || same[0] || null;
  }
  const boards = ((groups ?? []).find((g) => g.key === roomKeyOf(rate, lang))?.boards || [])
    .filter((b) => boardKeyOf(b) === boardKeyOf(rate));
  return boards.find((b) => b.cancelClass === classOf(rate)) || boards[0] || null;
}

/** How many distinct boards are on offer across the whole hotel — drives the summary line. */
export function boardCount(groups) {
  const seen = new Set();
  for (const g of groups ?? []) for (const b of g.boards) seen.add(b.boardLabel);
  return seen.size;
}

export default groupRoomsByBoard;
