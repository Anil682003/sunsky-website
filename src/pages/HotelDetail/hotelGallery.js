/**
 * The hotel page's photo gallery: at most 40 photos, chosen to show the whole hotel.
 *
 * Levent, 20 Dec 2026:
 *  - max 40 photos per hotel, max 1 photo per room type;
 *  - spread evenly over the categories (general, lobby, pool, beach, restaurants and bars,
 *    outdoor areas, facilities, rooms), no duplicates, no run of one category;
 *  - a category with few photos hands its slots to the others;
 *  - every room photo stays available in its own room card (the cards read the full
 *    record, not this list). Supplier records and the cache are untouched.
 *
 * How: the main image (lowest supplier order) opens the gallery. The other photos go into
 * one bucket per category, each in the supplier's own order. The buckets then take turns,
 * one photo per round, until 40 are chosen or every bucket is empty, so a category that runs
 * out simply stops taking turns. Room photos form ONE bucket holding the first photo of each
 * room type (then photos not tied to a room type): rooms take a turn like any other category
 * instead of fifteen room types filling fifteen slots in the first round.
 */
export const GALLERY_MAX = 40;

export const imageOrder = (im) => im?.visualOrder ?? im?.order ?? 999;

// Hotelbeds stores beach photos as PLA (playa); the dashboard dictionary says PLY.
const ALIAS = { PLA: 'PLY' };

// The order categories take their turn in each round (Levent's list): overview, arrival,
// water, food and drink, outdoors, facilities, rooms. Codes not listed go after these.
const TURN_ORDER = ['GEN', 'LOB', 'COM', 'PIS', 'PLY', 'RES', 'REST', 'BAR', 'TER', 'JAR', 'SPA', 'GIM', 'DEP', 'SAL', 'CON', 'HAB'];

/** The photo's category code: the room bucket for every room photo, GEN when unknown. */
export function photoCategory(im) {
  if (im?.roomCode) return 'HAB';
  const raw = String(im?.imageTypeCode || '').toUpperCase();
  return ALIAS[raw] || raw || 'GEN';
}

// The same photo is often listed twice (another order, a cache-busting query string).
const photoKey = (im) => String(im.path || im.url).split('?')[0].toLowerCase();

/**
 * @param {object[]} images  the hotel record's `images` (url, imageTypeCode, roomCode, order)
 * @param {number}   max     photos in the gallery (default 40)
 * @returns {{ photos: object[], total: number }}  photos in gallery order; total = usable photos
 */
export function hotelGallery(images, max = GALLERY_MAX) {
  const list = (Array.isArray(images) ? images : []).filter((im) => im && im.url);
  const sorted = [...list].sort((a, b) => imageOrder(a) - imageOrder(b));

  const seen = new Set();
  const unique = sorted.filter((im) => {
    const k = photoKey(im);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  if (!unique.length || max <= 0) return { photos: [], total: list.length };

  const [main, ...rest] = unique;
  const buckets = new Map();
  const roomTypes = new Set(main.roomCode ? [main.roomCode] : []);
  const loose = []; // room-category photos not tied to a room type: after one per type
  for (const im of rest) {
    const cat = photoCategory(im);
    if (cat === 'HAB') {
      if (!im.roomCode) { loose.push(im); continue; }
      if (roomTypes.has(im.roomCode)) continue;
      roomTypes.add(im.roomCode);
    }
    if (!buckets.has(cat)) buckets.set(cat, []);
    buckets.get(cat).push(im);
  }
  if (loose.length) buckets.set('HAB', [...(buckets.get('HAB') || []), ...loose]);

  const rank = (c) => { const i = TURN_ORDER.indexOf(c); return i === -1 ? TURN_ORDER.length : i; };
  const queues = [...buckets.entries()].sort((a, b) => rank(a[0]) - rank(b[0])).map(([, q]) => q);

  const photos = [main];
  while (photos.length < max && queues.some((q) => q.length)) {
    for (const q of queues) {
      if (photos.length >= max) break;
      if (q.length) photos.push(q.shift());
    }
  }
  return { photos, total: list.length };
}

/**
 * Photos for the room cards in the price section (Levent, 20 Dec 2026): one photo shown on the
 * card, up to five more of the same room type behind a click, loaded only when opened.
 *
 * A live rate names its room by the supplier's code ("DBL.KG-1"), the photo by the code it was
 * filed under ("DBL.KG"). The numeric suffix only says which occupancy variant it is, so it is
 * dropped when the exact code has no photos. Anything looser (same room type, other view)
 * would show a room the traveller is not booking, so there it stops: no photo.
 */
export const ROOM_PHOTOS_MAX = 6;

const baseCode = (code) => String(code || '').trim().toUpperCase().replace(/-\d+$/, '');

/** A lookup: room code → photo URLs (main photo first, at most `max`); [] when none. */
export function roomPhotoIndex(images, max = ROOM_PHOTOS_MAX) {
  const exact = new Map();
  const byBase = new Map();
  const seen = new Set();
  const sorted = (Array.isArray(images) ? images : [])
    .filter((im) => im && im.url && im.roomCode)
    .sort((a, b) => imageOrder(a) - imageOrder(b));
  for (const im of sorted) {
    const code = String(im.roomCode).trim().toUpperCase();
    const k = `${code}|${photoKey(im)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (!exact.has(code)) exact.set(code, []);
    exact.get(code).push(im.url);
    const base = baseCode(code);
    if (!byBase.has(base)) byBase.set(base, []);
    if (!byBase.get(base).includes(im.url)) byBase.get(base).push(im.url);
  }
  return (roomCode) => {
    const code = String(roomCode || '').trim().toUpperCase();
    if (!code) return [];
    const urls = exact.get(code) || byBase.get(baseCode(code)) || [];
    return urls.slice(0, max);
  };
}
