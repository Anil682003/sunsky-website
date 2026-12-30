// A multi-room offer, room by room (Levent, 5 Dec 2026). Supplier room names already hold "+"
// and counts ("Villa Deluxe 2 rooms + Transfer"), so a joined name like "A + 2× B" can read as
// more rooms than were booked. The trip summary and the checkout list each room on its own line.

/** PURE. One name per room, or null for fewer than two rooms (the room keeps its own name). */
export function roomNamesOf(names) {
  const list = (Array.isArray(names) ? names : []).map((n) => String(n ?? '').trim()).filter(Boolean);
  return list.length > 1 ? list : null;
}

// The admin sends each room's Dutch name beside the supplier's own one (Products > Hotels > Room
// Translations): `nameNl` / `roomNamesNl` here. The Dutch site shows it; the English site, and a
// room that has none, show the supplier's name. The supplier's name itself is never replaced: the
// booking, the price check and finding a rate again all work on it.
const isDutch = (lang) => String(lang || '').slice(0, 2).toLowerCase() === 'nl';
const filled = (v) => (typeof v === 'string' && v.trim() ? v : null);

/** PURE. The name of a rate ({ name, nameNl }) as this language reads it. */
export function shownRoomName(room, lang) {
  return (isDutch(lang) && filled(room?.nameNl)) || room?.name || '';
}

/** PURE. The names of a multi-room offer, one per room, or null for an offer of one room. */
export function shownRoomNames(room, lang) {
  const own = Array.isArray(room?.roomNames) ? room.roomNames : null;
  const nl = isDutch(lang) && Array.isArray(room?.roomNamesNl) ? room.roomNamesNl : null;
  // Only a full list stands in for the supplier's: a missing room would shift every later one.
  return own && nl?.length === own.length ? nl : own;
}

// A short Dutch name ("Kamer voor 1 persoon") is never the whole story: the admin sends the complete
// one ("Tweepersoonskamer voor eenpersoonsgebruik") with it, as `nameFullNl` / `roomFullNamesNl`.
// Every place that shows the first shows the second (SUNSKY, 27 Dec 2026).
const complete = (shown, full) => (filled(full) && full.trim() !== String(shown || '').trim() ? full : null);

/** PURE. The complete name to show with a short one, or null when the name shown is complete. */
export function fullRoomName(room, lang) {
  return isDutch(lang) && filled(room?.nameNl) ? complete(room.nameNl, room.nameFullNl) : null;
}

/** PURE. The same per room of a multi-room offer: a list as long as shownRoomNames(), or null. */
export function fullRoomNames(room, lang) {
  const shown = shownRoomNames(room, lang);
  const full = room?.roomFullNamesNl;
  if (!shown || shown !== room.roomNamesNl || !Array.isArray(full) || full.length !== shown.length) return null;
  return shown.map((n, i) => complete(n, full[i]));
}

/** PURE. Both on one line, for running text: "Kamer voor 1 persoon (tweepersoonskamer ...)". */
export const withFullName = (name, full) => (full ? `${name} (${full})` : name);

/** PURE. The same two for a booking handed to the checkout ({ room, roomNl, roomNames, roomNamesNl }). */
export const bookedRoomName = (booking, lang) => shownRoomName({ name: booking?.room, nameNl: booking?.roomNl }, lang);
export const bookedRoomNames = (booking, lang) => shownRoomNames(booking, lang);
export const bookedFullRoomName = (booking, lang) => fullRoomName({ nameNl: booking?.roomNl, nameFullNl: booking?.roomFullNl }, lang);
export const bookedFullRoomNames = (booking, lang) => fullRoomNames(booking, lang);

export default roomNamesOf;

// Suppliers type some names in capitals only ("DOUBLE STANDARD"). Shown as a sentence; a name with
// any small letter is somebody's own spelling and stays as it is. Display only (Hotel Detail V1.1).
const KEEP_CAPITALS = new Set(['TV', 'VIP', 'BBQ', 'AC', 'USB', 'II', 'III', 'IV']);
export function readableRoomName(name) {
  const s = String(name || '');
  if (/\p{Ll}/u.test(s) || !/\p{Lu}{4}/u.test(s)) return s;
  const out = s.replace(/[\p{L}\p{N}]+/gu, (w) => (KEEP_CAPITALS.has(w) || /\p{N}/u.test(w) ? w : w.toLowerCase()));
  return out.charAt(0).toUpperCase() + out.slice(1);
}
