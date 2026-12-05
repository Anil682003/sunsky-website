// A multi-room offer, room by room (Levent, 5 Dec 2026). Supplier room names already hold "+"
// and counts ("Villa Deluxe 2 rooms + Transfer"), so a joined name like "A + 2× B" can read as
// more rooms than were booked. The trip summary and the checkout list each room on its own line.

/** PURE. One name per room, or null for fewer than two rooms (the room keeps its own name). */
export function roomNamesOf(names) {
  const list = (Array.isArray(names) ? names : []).map((n) => String(n ?? '').trim()).filter(Boolean);
  return list.length > 1 ? list : null;
}

export default roomNamesOf;
