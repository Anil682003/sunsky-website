// The hotel page's selection, kept for the way back from the checkout (Levent, 3 Dec 2026:
// "When I select a room and travel dates on the hotel detail page, proceed to checkout, and then
// return to the detail page, my previous selection is lost").
//
// WHERE IT LIVES. In the hotel page's OWN entry of the browser history (history.state), written
// just before the checkout opens. Back (the browser's, or the checkout's "Back to hotel", which is
// history -1) returns to exactly that entry, and the router hands its state to the page as
// `location.state`. Nothing is written to cookies or browser storage (utils/deviceStorage rules),
// it never leaves this tab, and a new visit to the hotel (a new history entry) starts clean.
//
// WHAT IS KEPT. Everything the traveller chose and the live answers it was priced on: the day,
// length, airport and package; the live rooms and flights; the room and flight picked. The page
// opens on them as it was left, with the same price, and the checkout checks that price with the
// supplier again before anything is paid, as it does on every visit.
//
// READ ONCE. The page takes it out of the entry when it opens, so a reload after the traveller
// has changed something on the page opens what the address bar says, not the old selection.

const KEY = 'hdRestore';
// 2 (3 Dec 2026): flight lists hold only flights matching the hotel stay; a version-1 record,
// saved before that, is not restored (the page simply opens fresh).
const VERSION = 2;
/** Older than this, only the question (day, length, airport) is restored, not the live answers. */
export const LIVE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * PURE. The selection kept for this hotel in a location state, or null. `live` is dropped when
 * it is older than LIVE_MAX_AGE_MS (the page then asks for a new check, as on any fresh visit).
 */
export function readRestore(locationState, hotelCode, now = Date.now()) {
  const s = locationState && typeof locationState === 'object' ? locationState[KEY] : null;
  if (!s || s.v !== VERSION || !hotelCode || String(s.hotel) !== String(hotelCode)) return null;
  const fresh = Number.isFinite(s.at) && now - s.at >= 0 && now - s.at <= LIVE_MAX_AGE_MS;
  return { ...s, live: fresh && s.live ? s.live : null };
}

/** PURE. The record written to the history entry. */
export function makeRestore(hotelCode, selection, now = Date.now()) {
  return { v: VERSION, hotel: String(hotelCode), at: now, ...selection };
}

/**
 * Write the selection into the CURRENT history entry (the hotel page), keeping the router's own
 * fields (`key`, `idx`) and its state (`usr`). Returns false when the browser refused it (the
 * page then simply opens fresh on the way back, as before).
 */
export function saveRestore(record) {
  try {
    const h = window.history.state;
    if (!h || typeof h !== 'object') return false;
    window.history.replaceState({ ...h, usr: { ...(h.usr && typeof h.usr === 'object' ? h.usr : {}), [KEY]: record } }, '');
    return true;
  } catch {
    return false;
  }
}

/** Take the selection out of the current history entry once the page has opened on it. */
export function consumeRestore() {
  try {
    const h = window.history.state;
    if (!h || typeof h !== 'object' || !h.usr || typeof h.usr !== 'object' || !(KEY in h.usr)) return;
    const usr = { ...h.usr };
    delete usr[KEY];
    window.history.replaceState({ ...h, usr }, '');
  } catch {
    // Nothing to do: a reload would open the same selection again, which is harmless.
  }
}
