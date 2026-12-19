/**
 * The hotel page's photo gallery, capped (Levent, 19 Dec 2026).
 *
 * Hotelbeds sends many hotels with 100-260 photos (Senza The Inn: 263, 107 of them of the
 * restaurant). The general gallery shows at most GALLERY_MAX of them:
 *   - the main image (the first in the supplier's order) always first;
 *   - then the hotel's other photos in their existing order, up to the cap;
 *   - room-specific photos (those with a roomCode) are kept apart and NOT capped: the room
 *     cards and the gallery's Rooms tab still show every one of them.
 * Nothing is removed from the supplier record or the cache: this only chooses what the page
 * shows, so lifting the cap later is one number.
 */
export const GALLERY_MAX = 40;

/** The supplier's display order (the same rule the hero always used). */
export const imageOrder = (im) => im?.visualOrder ?? im?.order ?? 999;

/**
 * PURE. { general, rooms, total }: `general` the capped gallery (main image first), `rooms` every
 * room-specific photo, `total` the photos the record has. Image objects as the record has them.
 */
export function hotelGallery(images, max = GALLERY_MAX) {
  const list = (Array.isArray(images) ? images : []).filter((im) => im && im.url);
  const sorted = [...list].sort((a, b) => imageOrder(a) - imageOrder(b));
  const main = sorted[0] || null;
  const general = [];
  const rooms = [];
  for (const im of sorted) {
    if (im === main) general.push(im);
    else if (im.roomCode) rooms.push(im);
    else if (general.length < max) general.push(im);
  }
  return { general, rooms, total: list.length };
}
