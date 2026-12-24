// The search as the visitor left it, kept in the browser's own history entry (04C-D.06, Levent,
// 23 Dec 2026): the dates, the length, the travellers, the order and the filters changed on the
// results page are no part of its address, so a refresh or Back returned to the search the page
// was opened with.
//
// history.state belongs to exactly one entry: it survives a refresh and Back/Forward, and a new
// visit to the same address starts clean. The address itself does not change, which matters on
// the SEO pages. React Router keeps its own fields (usr, key, idx) in there; this adds one beside
// them. Same approach as the hotel page's checkout return (selectionRestore.js).
const KEY = 'sunskyResults';
const VERSION = 1;

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** The state this history entry holds, or null. `today` (yyyy-mm-dd) drops dates now past. */
export function readSearchState(today = new Date().toISOString().slice(0, 10)) {
  let s;
  try { s = window.history.state?.[KEY]; } catch { return null; }
  if (!s || s.v !== VERSION || !s.fetchParams || !s.filters) return null;
  const { checkIn, checkOut } = s.fetchParams;
  if (!s.undated && (!isDate(checkIn) || !isDate(checkOut) || checkIn < today)) return null;
  return s;
}

/** Keep the search with the current entry. `undated`: the traveller has chosen no dates. */
export function writeSearchState({ fetchParams, filters, band, undated }) {
  try {
    const state = { v: VERSION, fetchParams, filters, band: band ?? null, undated: !!undated };
    window.history.replaceState({ ...(window.history.state || {}), [KEY]: state }, '');
  } catch { /* a browser that refuses keeps working from the address alone */ }
}
