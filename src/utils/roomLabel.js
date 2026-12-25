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

/** PURE. The same two for a booking handed to the checkout ({ room, roomNl, roomNames, roomNamesNl }). */
export const bookedRoomName = (booking, lang) => shownRoomName({ name: booking?.room, nameNl: booking?.roomNl }, lang);
export const bookedRoomNames = (booking, lang) => shownRoomNames(booking, lang);

export default roomNamesOf;
