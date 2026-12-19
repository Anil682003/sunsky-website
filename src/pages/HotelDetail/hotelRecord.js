/**
 * The hotel's content record (photos, description, facilities) from the cache, fetched once.
 *
 * Why it exists: on a readable hotel URL (/hotel/turkije/antalya/senza-...) the page used to
 * wait for the app's layout calls, then the SEO resolve, and only then ask for this record:
 * on 19 Dec 2026 it started at 1.1 s on desktop, so the hotel's name, location and photos
 * came in late. The server writes the hotel's code into the page head
 * (<meta name="sunsky-hotel-code">), so the request can start as soon as the app boots
 * (prefetchHotelRecordFromHead) and the hotel page picks the same request up (takeHotelRecord).
 */
export const CONTRACTS_API = import.meta.env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be';

const pending = new Map();

function request(code) {
  return fetch(`${CONTRACTS_API}/hotels/bulk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hotelCodes: [String(code)] }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => d?.data?.[0] || null);
}

/** Start the request for `code` now, if nothing has started it yet. */
export function prefetchHotelRecord(code) {
  const key = String(code || '');
  if (!/^\d+$/.test(key) || pending.has(key)) return;
  const p = request(key);
  p.catch(() => {}); // a failed prefetch is retried by takeHotelRecord, never reported here
  pending.set(key, p);
}

/** At boot: the code the server put in the head, if this is a hotel page. */
export function prefetchHotelRecordFromHead(doc = typeof document !== 'undefined' ? document : null) {
  const code = doc?.querySelector?.('meta[name="sunsky-hotel-code"]')?.getAttribute('content');
  if (code) prefetchHotelRecord(code);
}

/**
 * The record for `code`: the prefetched request when there is one (used once, so a later visit
 * fetches fresh), otherwise a new request. Resolves to the record or null; rejects on a network
 * error, as fetch does.
 */
export function takeHotelRecord(code) {
  const key = String(code || '');
  const early = pending.get(key);
  if (early) {
    pending.delete(key);
    return early.catch(() => request(key));
  }
  return request(key);
}
