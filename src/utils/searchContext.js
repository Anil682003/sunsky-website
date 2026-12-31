// What the traveller has explicitly chosen in the search on screen, for a hotel opened by name in the
// header (Hotel Detail Page V1.1, HD-05): the hotel page keeps those choices and fills in only what is
// missing. A default never counts as a choice: an undated search has no dates here.
import { readSearchState } from '../pages/Results/searchState';

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const codes = (v) => (Array.isArray(v) ? v : String(v || '').split(',')).map((c) => String(c).trim().toUpperCase()).filter(Boolean);

function party(from) {
  const adults = from('adults');
  if (!adults) return null;
  const out = { adults: String(adults), children: String(from('children') || '0'), rooms: String(from('rooms') || '1') };
  for (const k of ['childAges', 'childDobs', 'occupancy']) if (from(k)) out[k] = String(from(k));
  return out;
}

/**
 * @returns {{ transport?: 'package'|'hotel_only', origins: string[], checkIn?: string, checkOut?: string,
 *   duration?: string, party: object|null }|null}  null when the page on screen holds no search
 */
export function activeSearchContext(today = new Date().toISOString().slice(0, 10)) {
  const { pathname, search } = window.location;
  const q = new URLSearchParams(search);
  const dates = (checkIn, checkOut) => (isDate(checkIn) && isDate(checkOut) && checkIn >= today && checkOut > checkIn ? { checkIn, checkOut } : {});
  if (pathname.startsWith('/hotel/')) {
    const picked = q.get('pickedFrom');
    return {
      ...(q.get('transport') ? { transport: q.get('transport') === 'hotel_only' ? 'hotel_only' : 'package' } : {}),
      origins: codes(q.get('origins') || picked),
      // `dated`: the search that opened that hotel had dates of its own (Results writes it).
      ...(q.get('dated') === '1' ? dates(q.get('checkIn'), q.get('checkOut')) : {}),
      party: party((k) => q.get(k)),
    };
  }
  const s = readSearchState(today);
  if (!s) return null;
  return {
    transport: s.filters.transport === 'package' ? 'package' : 'hotel_only',
    origins: codes(s.filters.origins),
    ...(s.undated ? (q.get('duration') ? { duration: q.get('duration') } : {}) : dates(s.fetchParams.checkIn, s.fetchParams.checkOut)),
    party: party((k) => s.fetchParams[k]),
  };
}

/**
 * Those choices on a hotel link without a search of its own. With dates the page opens on them
 * (`auto=day`); without, it looks up the hotel's cheapest dates (`auto=1`, already in the link).
 */
export function withSearchContext(href, ctx) {
  if (!href || !ctx) return href;
  const [path, query = ''] = href.split('?');
  const q = new URLSearchParams(query);
  if (ctx.transport) q.set('transport', ctx.transport);
  if (ctx.transport !== 'hotel_only' && ctx.origins?.length) q.set('origins', ctx.origins.join(','));
  for (const [k, v] of Object.entries(ctx.party || {})) q.set(k, v);
  if (ctx.checkIn) {
    q.set('checkIn', ctx.checkIn);
    q.set('checkOut', ctx.checkOut);
    q.set('nights', String(Math.round((Date.parse(ctx.checkOut) - Date.parse(ctx.checkIn)) / 86_400_000)));
    q.set('auto', 'day');
    q.set('dated', '1');
  } else if (ctx.duration) q.set('duration', ctx.duration);
  return `${path}?${q.toString()}`;
}
