// Winning Room Price on the hotel page (SUN-DEV-021 / BE-018 Rev 1.2).
//
// The server says which offers are the same physical room, on which board and under which terms
// (`results.roomGroups`, only while ROOM_GROUPS=on), and how much dearer a refundable offer may be
// and still lead (`results.refundPreference`). Which offer leads is decided HERE, on the price the
// customer pays: the margin is added on this page, so the server's figure is not the final one.
//
// Without groups, or with groups that do not cover every priced offer, nothing here applies and the
// page groups by name as before (roomBoards.js). Nothing is ever dropped because of a bad answer.

const SUPPLIERS = ['hotelbeds', 'diana', 'w2m'];
const cents = (v) => Math.round(Number(v) * 100);
const positive = (v) => (Number(v) > 0 ? Number(v) : 0);

/**
 * PURE. What the server knows of every offer: Map "supplier|index" → { room, board, refundable,
 * freeUntil, benefits, percent, maxPerRoom }, or null when the groups are absent or incomplete.
 */
export function offerFacts(results) {
  const groups = results?.roomGroups;
  if (!Array.isArray(groups) || !groups.length) return null;
  const percent = positive(results.refundPreference?.percent);
  const maxPerRoom = positive(results.refundPreference?.maxPerRoom);
  const facts = new Map();
  for (const room of groups) {
    for (const board of Array.isArray(room?.boards) ? room.boards : []) {
      const name = String(board.boardCode || board.boardName || '').trim().toUpperCase() || '__none__';
      for (const g of Array.isArray(board.groups) ? board.groups : []) {
        for (const o of Array.isArray(g.offers) ? g.offers : []) {
          facts.set(`${o.supplier}|${o.index}`, {
            room: room.id, board: name, refundable: g.refundable ?? null, freeUntil: g.freeCancellationUntil || null,
            benefits: [...(g.benefits || [])].sort().join('+'), percent, maxPerRoom,
          });
        }
      }
    }
  }
  const whole = SUPPLIERS.every((s) => (results[s]?.rooms || []).every((r, i) => !(Number(r?.sellingRate) > 0) || facts.has(`${s}|${i}`)));
  return whole ? facts : null;
}

/** PURE. Every option of a room card: each board's leading offer and the other offers under it. */
export const optionsOf = (group) => (group?.boards || []).flatMap((b) => [b, ...(b.others || [])]);

// Terms from worst to best. Unknown terms are never taken for better than anything.
const termsRank = (o) => (o.refundable === true ? 2 : o.refundable === false ? 1 : 0);
const freeUntil = (o) => (o.refundable === true ? o.freeUntil || '9999' : '');
const byPrice = (a, b) => cents(a.price) - cents(b.price) || termsRank(b.offer) - termsRank(a.offer)
  || freeUntil(b.offer).localeCompare(freeUntil(a.offer)) || a.index - b.index;

/** An offer adds nothing when the same room costs no more elsewhere, with the same benefits and terms as good. */
const redundant = (r, kept) => kept.some((k) => k.offer.room === r.offer.room && k.offer.benefits === r.offer.benefits
  && termsRank(k.offer) >= termsRank(r.offer) && freeUntil(k.offer) >= freeUntil(r.offer));

/**
 * PURE. The offers of one board of one card, leading offer first, then by price.
 * The cheapest leads, unless it is non-refundable and a refundable offer of the SAME confirmed room,
 * with the same benefits, costs at most MIN(percent, maxPerRoom) more: then the cheapest such one.
 */
export function rankOffers(offers) {
  const kept = [];
  for (const r of [...offers].sort(byPrice)) if (!redundant(r, kept)) kept.push(r);
  const low = kept[0];
  if (low?.offer.refundable !== false) return kept;
  const limit = cents(low.price) + Math.min(cents(low.price) * low.offer.percent / 100, cents(low.offer.maxPerRoom));
  const lead = kept.find((r) => r.offer.refundable === true && r.offer.room === low.offer.room
    && r.offer.benefits === low.offer.benefits && cents(r.price) <= limit + 1e-6);
  return lead ? [lead, ...kept.filter((r) => r !== lead)] : kept;
}

/**
 * PURE. Room cards from offers that carry `offer` (offerFacts).
 *   card   one confirmed room under one heading, Hotelbeds' name when it has one (the reference
 *          room). Rooms with the same complete name share a card for the eye only: the preference
 *          above never crosses from one to the other.
 *   row    one per board; the rest in `others`
 */
export function groupRoomOffers(rated, { keyOf, headingOf }) {
  const rooms = new Map();
  for (const r of rated) {
    if (!rooms.has(r.offer.room)) rooms.set(r.offer.room, []);
    rooms.get(r.offer.room).push(r);
  }
  const cards = new Map();
  for (const offers of rooms.values()) {
    const named = offers.find((r) => r.supplier === 'hotelbeds') || offers[0];
    const key = keyOf(named);
    if (!cards.has(key)) cards.set(key, { key, ...headingOf(named), boards: new Map() });
    const { boards } = cards.get(key);
    for (const r of offers) {
      if (!boards.has(r.offer.board)) boards.set(r.offer.board, []);
      boards.get(r.offer.board).push(r);
    }
  }
  return [...cards.values()].map((c) => {
    const boards = [...c.boards.values()].map((list) => {
      const [lead, ...others] = rankOffers(list);
      return { ...lead, others };
    }).sort(byPrice);
    return { ...c, boards, cheapest: boards[0] };
  }).sort((a, b) => byPrice(a.cheapest, b.cheapest));
}
