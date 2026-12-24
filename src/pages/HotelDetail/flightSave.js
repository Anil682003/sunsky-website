// "Save flight" checks the choice before it applies it (Levent, 17 Dec 2026 §3): the flight, the
// matching hotel stay and the package total are asked live again. A failed check keeps the flight
// the traveller had; a changed price or condition is shown and needs their explicit yes.
// Pure helpers; HotelDetail.jsx makes the calls.

const datePart = (v) => (/^(\d{4}-\d{2}-\d{2})/.exec(String(v ?? '').trim()) || [])[1] || null;
const code = (v) => { const s = String(v ?? '').trim().toUpperCase(); return /^[A-Z]{3}$/.test(s) ? s : null; };

/**
 * PURE. The question that finds this flight again, in the shape of a package (packageHandoff):
 * its own flight dates and arrival airport, not the stay's. `fallback` ({ to, depdate, retdate })
 * answers for whatever the legs do not state.
 */
export function flightAsPackage(f, { from, fallback = {} } = {}) {
  const outLegs = f?.outLegs || [];
  const backLegs = f?.retLegs || [];
  const b = f?.baggage || {};
  return {
    from: code(from) || code(outLegs[0]?.from),
    to: code(outLegs[outLegs.length - 1]?.to) || fallback.to,
    depdate: datePart(outLegs[0]?.departure) || fallback.depdate,
    retdate: datePart(backLegs[0]?.departure) || fallback.retdate,
    outLegs, backLegs,
    flightPrice: Number(f?.totalPrice) > 0 ? Number(f.totalPrice) : null,
    checkedBag: Number(b.checkedKg) > 0 || Number(b.checkedPieces) > 0,
  };
}

/** PURE. A fare's checked baggage: { kg } / { pieces } / { none: true }, or null when not stated. */
export function checkedAllowance(f) {
  const b = f?.baggage;
  if (!b) return null;
  if (Number(b.checkedKg) > 0) return { kg: Number(b.checkedKg) };
  if (Number(b.checkedPieces) > 0) return { pieces: Number(b.checkedPieces) };
  return { none: true };
}

/**
 * PURE. Whether switching gives up checked baggage the traveller has now: none any more, less of
 * it, or not stated. Kilos and pieces are not compared with each other.
 */
export function losesCheckedBag(held, next) {
  const has = checkedAllowance(held);
  if (!has || has.none) return false;
  const gets = checkedAllowance(next);
  if (!gets || gets.none) return true;
  return (has.kg != null && gets.kg != null && gets.kg < has.kg)
    || (has.pieces != null && gets.pieces != null && gets.pieces < has.pieces);
}

/** PURE. The first day cancelling costs money, or null when the rate states none. */
export function chargedFrom(rate) {
  const days = (Array.isArray(rate?.cancellation) ? rate.cancellation : []).map((p) => datePart(p?.from)).filter(Boolean).sort();
  return days[0] || null;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * PURE. What the check found against what the dialog showed.
 * @param {{ total:number|null, flight:object, room:object|null }} was  the choice as it was shown
 * @param {{ total:number|null, flight:object, room:object|null }} now  the same, live
 * @param {{ total:number|null, flight:object }|null} held  the flight the traveller has now
 * @returns {{ price: {was,now}|null, baggage: {was,now}|null, cancellation: {was,now}|null, priceMoved: boolean, lostBag: boolean, any: boolean }}
 *   `cancellation` sides are { refundable, from }: free until the day before `from`.
 *   `lostBag`: the choice itself has less checked baggage than the flight they have now. Nothing
 *   moved since the list was shown, but the list does not name the baggage, so it is said here
 *   (Royal Holiday Palace, 23 Dec 2026: EUR 1,056 with 20 kg became EUR 962 without, unasked).
 *   `price` then compares the two holidays, unless the choice's own price moved.
 */
export function saveChanges(was, now, held = null) {
  // Within a euro is the same price (supplier rounding), as at the checkout.
  const moved = (from) => (from != null && now.total != null && Math.abs(now.total - from) >= 1 ? { was: from, now: now.total } : null);
  const lostBag = losesCheckedBag(held?.flight, now.flight);
  const priceMoved = moved(was.total);
  const price = priceMoved || (lostBag ? moved(held.total) : null);
  const bagWas = checkedAllowance(was.flight);
  const bagNow = checkedAllowance(now.flight);
  const baggage = lostBag ? { was: checkedAllowance(held.flight), now: bagNow }
    : same(bagWas, bagNow) ? null : { was: bagWas, now: bagNow };
  const terms = (r) => (r ? { refundable: r.refundable ?? null, from: r.refundable === false ? null : chargedFrom(r) } : null);
  const cancelWas = terms(was.room);
  const cancelNow = terms(now.room);
  const cancellation = !cancelWas || !cancelNow || same(cancelWas, cancelNow) ? null : { was: cancelWas, now: cancelNow };
  return { price, priceMoved: !!priceMoved, baggage, cancellation, lostBag, any: !!(price || baggage || cancellation) };
}

/** PURE. The list with this flight's live fare in the place of the one it showed, cheapest first. */
export function withLiveFare(flights, chosenSig, fresh, sigOf) {
  const freshSig = sigOf(fresh);
  return [...(flights || []).filter((f) => { const s = sigOf(f); return s !== chosenSig && s !== freshSig; }), fresh]
    .sort((a, b) => a.totalPrice - b.totalPrice);
}
