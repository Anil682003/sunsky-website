import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';
import { filterDefaults } from './filterDefaults';
import { priceScale } from './priceScale';

// ── Module mocks ──────────────────────────────────────────────────────────────
const navigateSpy = vi.fn();
vi.mock('react-router-dom', async (orig) => ({
  ...(await orig()),
  useNavigate: () => navigateSpy,
}));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
// The every-destination empty search's fallback wait (8 s live), shortened so a test can cross it.
vi.mock('./emptySearchFallback', () => ({ EMPTY_SEARCH_FALLBACK_MS: 300 }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
  addFavourite: vi.fn(() => Promise.resolve()),
  removeFavourite: vi.fn(() => Promise.resolve()),
}));
// The content-filter API (admin) is a separate transport from the price cache (fetch). Stubbed
// so these tests exercise the PRICE contract deterministically, with no real axios traffic.
// `facetCalls` records what was asked for, so the payload opt-ins can be asserted, and
// `facetLists` lets a test hand the sidebar real facet rows to render checkboxes from.
const facetCalls = [];
const NO_FACETS = {
  holiday: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [], beachDistance: [], centreDistance: [], review: [],
};
let facetLists = NO_FACETS;
// Extra fields the admin adds to a facets answer (restrictToHotelCodes + hotelCodes for Noord-Cyprus).
let facetExtra = () => ({});
// What a country-wide scope resolves to. Deliberately wider than any one airport serves,
// so narrowing by arrival airport has something to remove.
const COUNTRY_DESTINATIONS = ['AYT', 'DLM', 'FET', 'BJV'];
// Mirrors GET /api/hotel-filters/arrival-airports. DLM really does serve four destinations
// in production (Marmaris, Fethiye, Kas, Kalkan) — the one-airport-many-cities case is
// modelled here because it is where a naive "airport code == destination code" would break.
const ARRIVAL_AIRPORTS = [
  { code: 'AYT', name: 'Antalya, Antalya Airport', countryCode: 'TR', flag: '🇹🇷',
    destinations: ['AYT'], cityNames: ['Antalya'], zoneCodes: [] },
  { code: 'DLM', name: 'Dalaman, Dalaman Airport', countryCode: 'TR', flag: '🇹🇷',
    destinations: ['DLM', 'FET'], cityNames: ['Marmaris', 'Fethiye'], zoneCodes: [] },
  // Antalya's second airport: one city with two arrival airports, the only case the block is for.
  { code: 'GZP', name: 'Gazipasa, Gazipasa Airport', countryCode: 'TR', flag: '🇹🇷',
    destinations: ['AYT'], cityNames: ['Alanya'], zoneCodes: [] },
];
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn((scope, filters, opts = {}) => {
    facetCalls.push({ scope, filters, opts });
    return Promise.resolve({
      scope: { countries: scope.countries ?? [], destinations: scope.destinations ?? [], hotelCount: 0 },
      // A COUNTRY search resolves to the country's cities, exactly as the admin API does —
      // otherwise a countries-only scope prices nothing and any test that narrows a
      // multi-destination search has nothing to narrow.
      matchedDestinations: (scope.destinations?.length ? scope.destinations : null)
        ?? (scope.countries?.length ? COUNTRY_DESTINATIONS : []),
      included: { hotelCodes: Boolean(opts.codes), attributes: Boolean(opts.codes && opts.attrs) },
      ...(opts.codes ? { hotelCodes: [] } : {}),
      facets: facetLists,
      ...facetExtra(scope, opts),
    });
  }),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve([])),
  // The Where filter's ScopePicker resolves zones on mount; a factory that omits an export the
  // tree imports throws at render, not at import, so every test in the file fails at once.
  fetchZones: vi.fn(() => Promise.resolve([])),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  // "Flying to" options, shaped exactly like the admin endpoint's rows. AYT serves one
  // destination, DLM serves two — the many-to-many case is the one worth guarding.
  fetchArrivalAirports: vi.fn(() => Promise.resolve(ARRIVAL_AIRPORTS)),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
  // "Incl. flight" lists complete packages from the admin's package search (packageResults.js).
  fetchPackages: vi.fn((body) => {
    pkgCalls.push(body);
    return Promise.resolve({ hotels: [], hasMore: false, destinationStatus: {}, boardFacets: {} });
  }),
}));
const pkgCalls = [];
const lastPackageDests = () => [...(pkgCalls[pkgCalls.length - 1]?.destinations || [])].sort();

// ── Fixture: hotels as RATE POOLS, not pre-picked winners ─────────────────────
// This is the crux. The real cache stores many rates per hotel and picks the
// cheapest one that MATCHES the active filters. A hotel whose cheapest rate is
// Room-Only can still have an All-Inclusive rate deeper in the pool — which is
// exactly why filtering client-side over already-picked winners is wrong.
//
// Hotels 1-24 are cheap Room-Only. Only hotels 90-93 carry AI rates, and they are
// expensive enough to fall outside the unfiltered first page. So:
//   unfiltered page 1  -> zero AI hotels
//   boards=AI          -> the four AI hotels
// A client-side board filter would return NOTHING here. That's the regression.
const HOTELS = [
  ...Array.from({ length: 24 }, (_, i) => ({
    hotelCode: String(100 + i),
    hotelName: `Cheap Hotel ${i + 1}`,
    rates: [
      { board: 'RO', roomType: 'DBL', classification: 'NOR', amount: 60 + i * 10 },
      { board: 'BB', roomType: 'TWN', classification: 'NRF', amount: 300 + i * 10 },
    ],
  })),
  { hotelCode: '90', hotelName: 'Resort Alpha', rates: [
    { board: 'AI',  roomType: 'DBL', classification: 'NOR', amount: 800 },
    { board: 'RO',  roomType: 'DBL', classification: 'NOR', amount: 700 },
  ]},
  { hotelCode: '91', hotelName: 'Resort Beta', rates: [
    { board: 'AI',  roomType: 'SUI', classification: 'NRP', amount: 900 },
  ]},
  { hotelCode: '92', hotelName: 'Resort Gamma', rates: [
    { board: 'AI',  roomType: 'JSU', classification: 'NOR', amount: 1200 },
    { board: 'HB',  roomType: 'DBL', classification: 'NOR', amount: 1000 },
  ]},
  { hotelCode: '93', hotelName: 'Resort Delta', rates: [
    { board: 'UAI', roomType: 'DBL', classification: 'NRF', amount: 2000 },
  ]},
];

const NON_REFUNDABLE = new Set(['NRF', 'NRP']);
const PAGE = 20;

// Records every request the component made, so tests can assert the exact contract.
let calls = [];
let bulkBodies = [];   // JSON bodies sent to /hotels/bulk
let latency = () => 0;          // per-URL delay (ms), or a Promise the test resolves (a gate), for race-condition tests
// GET /contracts/destinations: every destination with inventory (what the empty search prices).
// More than 8, so the search goes out as a POST, as it does on the live site.
const ALL_DESTINATIONS = ['AGP', 'ALC', 'AYT', 'BCN', 'HRG', 'IST', 'LON', 'LPA', 'PMI', 'RAK', 'ROE', 'TFS'];
let destinationsResponse = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ count: ALL_DESTINATIONS.length, destinations: ALL_DESTINATIONS.map((code) => ({ code })) }) });
let internalSource = () => false;

/**
 * Stand-in for GET /contracts/cheapest. Mirrors the real controller: filter the
 * rate pool, pick each hotel's cheapest surviving rate, sort globally, THEN slice
 * the page (so appended pages stay ordered).
 */
function cheapest(qs) {
  const csv = (k) => (qs.get(k) ? qs.get(k).split(',') : []);
  const boards    = csv('boards');
  const roomTypes = csv('roomTypes');
  const refundable = qs.get('refundable') ?? 'any';
  const minPrice = qs.get('minPrice') ? Number(qs.get('minPrice')) : null;
  const maxPrice = qs.get('maxPrice') ? Number(qs.get('maxPrice')) : null;
  const perPersonBasis = qs.get('priceBasis') === 'perPerson';
  const desc = qs.get('sortBy') === 'price_desc';
  const page = Number(qs.get('page') ?? 1);
  const totalPax = (Number(qs.get('adults')) || 1) + (Number(qs.get('children')) || 0);

  const winners = [];
  for (const h of HOTELS) {
    const ok = h.rates.filter((r) => {
      if (boards.length && !boards.includes(r.board)) return false;
      if (roomTypes.length && !roomTypes.includes(r.roomType)) return false;
      const isRef = !NON_REFUNDABLE.has(r.classification);
      if (refundable === 'yes' && !isRef) return false;
      if (refundable === 'no' && isRef) return false;
      return true;
    });
    if (!ok.length) continue;
    const best = ok.reduce((m, r) => (r.amount < m.amount ? r : m));
    const perPerson = Math.round((best.amount / totalPax) * 100) / 100;
    const basis = perPersonBasis ? perPerson : best.amount;
    if (minPrice != null && basis < minPrice) continue;
    if (maxPrice != null && basis > maxPrice) continue;

    winners.push({
      hotelCode: h.hotelCode,
      hotelName: h.hotelName,
      // Deliberately alternate the field name: the real API returns `boardCode` on
      // external results and `board` on internal ones, and combined mixes both.
      ...(internalSource(h) ? { board: best.board } : { boardCode: best.board }),
      roomType: best.roomType,
      classification: best.classification,
      refundable: !NON_REFUNDABLE.has(best.classification),
      totalAmount: best.amount,
      perPerson,
      currency: 'EUR',
      nightlyBreakdown: [],
    });
  }
  winners.sort((a, b) => (desc ? b.totalAmount - a.totalAmount : a.totalAmount - b.totalAmount));

  // Board facets are what the sidebar's Board Type list is built from: every board present in
  // the SEARCH (not just on this page), with a hotel count. The real controller derives them
  // from the whole rate pool, so they stay stable while the user ticks boards — otherwise
  // filtering to AI would delete every other option and there would be no way back.
  const boardFacets = {};
  for (const h of HOTELS) {
    for (const b of new Set(h.rates.map((r) => r.board))) boardFacets[b] = (boardFacets[b] ?? 0) + 1;
  }

  const start = (page - 1) * PAGE;
  const items = winners.slice(start, start + PAGE);
  return {
    destination: qs.get('destination'), checkIn: qs.get('checkIn'), checkOut: qs.get('checkOut'),
    nights: 3, count: items.length, results: items,
    cheapest: winners[0] ?? null,
    boardFacets,
    total: winners.length,
    page, pageSize: PAGE, hasMore: winners.length > start + PAGE,
    diagnostics: { candidateCount: winners.length, rejectedByCNEM: 0, rejectedByCNES: 0 },
  };
}

beforeEach(() => {
  // Most tests drive the filters; the collapsed start is covered in Results.ui.test.jsx.
  filterDefaults.allOpen = true;
  calls = [];
  bulkBodies = [];
  destinationsResponse = () => Promise.resolve({ ok: true, json: () => Promise.resolve({ count: ALL_DESTINATIONS.length, destinations: ALL_DESTINATIONS.map((code) => ({ code })) }) });
  facetCalls.length = 0;
  facetLists = NO_FACETS;
  facetExtra = () => ({});
  latency = () => 0;
  internalSource = () => false;
  globalThis.fetch = vi.fn((url, opts) => {
    const u = String(url);
    if (u.includes('/hotels/bulk')) {
      bulkBodies.push(JSON.parse(opts?.body || '{}'));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [] }) });
    }
    if (u.endsWith('/contracts/destinations')) return destinationsResponse();
    // A many-destination search is a POST with a JSON body: read it as the same parameters.
    const qs = opts?.method === 'POST'
      ? new URLSearchParams(Object.entries(JSON.parse(opts.body)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]))
      : new URL(u).searchParams;
    calls.push(qs);
    const body = cheapest(qs);
    const delay = latency(qs);
    return new Promise((resolve, reject) => {
      // Honour AbortController so the "stale request" paths are genuinely exercised.
      if (opts?.signal) {
        opts.signal.addEventListener('abort', () => {
          const e = new Error('aborted'); e.name = 'AbortError'; reject(e);
        });
      }
      const answer = () => resolve({ ok: true, json: () => Promise.resolve(body) });
      // A gate holds the answer until the test opens it: "still in flight" without a wall clock.
      if (delay && typeof delay.then === 'function') delay.then(answer);
      else setTimeout(answer, delay);
    });
  });
});

const renderResults = (query = '?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1') =>
  render(<MemoryRouter initialEntries={[`/results${query}`]}><Results /></MemoryRouter>);

const lastCall = () => calls[calls.length - 1];
const cards = () => screen.queryAllByRole('article');
// The sidebar and the mobile drawer both render the same controls; the sidebar is first.
// Facet-driven checkboxes (boards, holiday types, facilities…) carry their hotel count in the
// label — "All inclusive (4)" — while static ones (room types) do not. Accept either so a test
// names the filter, not its current count.
const sidebarCheck = (name) => {
  const exact = screen.queryAllByRole('checkbox', { name });
  if (exact.length) return exact[0];
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return screen.getAllByRole('checkbox', { name: new RegExp(`^${escaped}\\s*\\(\\d+\\)$`) })[0];
};
const sidebarRadio = (name) => screen.getAllByRole('radio', { name })[0];

// The search controls live in the search bar's panels (client mock, 23/11/2026): a field's
// panel has to be opened before its controls exist.
const barField = (label) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
const openBar = (user, label) => user.click(barField(label));


// jsdom cannot drag a range thumb, and userEvent refuses to click an element with
// pointer-events:none (which the overlaid dual-slider inputs deliberately have).
// Setting .value + firing change is the supported way to exercise a range input.
const slider = (label) =>
  screen.getAllByRole('slider').find((s) => s.getAttribute('aria-label') === label);
// The handles move in positions on a price scale (priceScale.js); these tests think in euros,
// so a price is turned into the position that stands for it on the slider's own scale.
const scaleOf = (el) => priceScale(Number(el.dataset.floor), Number(el.dataset.ceiling));
const ceilingOf = (label) => Number(slider(label).dataset.ceiling);
const dragSlider = (label, euros) => {
  const el = slider(label);
  fireEvent.change(el, { target: { value: String(scaleOf(el).toPos(euros)) } });
  return el;
};
const dragSliderTo = (label, position) => {
  const el = slider(label);
  fireEvent.change(el, { target: { value: String(position) } });
  return el;
};

// A search, as opposed to one of the Exact Travel Duration counts. Both hit /contracts/cheapest
// on page 1; the counts ask for pageSize=100 because they only read `total`.
const isDurationCount = (c) => c.get('pageSize') === '100';
const mainSearches = () => calls.filter((c) => c.get('page') === '1' && !isDurationCount(c));

const settled = async () => {
  await waitFor(() => expect(screen.queryByText(/De beste deals zoeken/)).not.toBeInTheDocument());
};

// ══════════════════════════════════════════════════════════════════════════════

describe('initial load', () => {
  it('fetches page 1 and renders the cheapest 20 stays', async () => {
    renderResults();
    await settled();
    expect(cards()).toHaveLength(20);
    // One sentence now (UI-08): the place is inside it, not on a line of its own.
    // The wrapper and the span both carry it, so the exact text is asserted without
    // pinning which element holds it.
    expect(screen.getAllByText((_, el) => el?.textContent?.trim() === '20+ vakanties in Antalya').length).toBeGreaterThan(0);
  });

  it('omits every filter param at defaults, so the cache takes its fast path', async () => {
    renderResults();
    await settled();
    const q = calls[0];
    for (const k of ['boards', 'roomTypes', 'minPrice', 'maxPrice', 'priceBasis', 'refundable']) {
      expect(q.get(k), `${k} should be absent when at its default`).toBeNull();
    }
    // The default order ("Recommended", Ch 1 §2) is the random one with the session seed. Not a
    // filter: with the cache's switch off it is the same cache entry and fast path as before.
    expect(q.get('sortBy')).toBe('random');
    expect(q.get('resultRandomSeed')).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(q.get('page')).toBe('1');
    expect(q.get('source')).toBe('combined');
  });

  it('does not fire a second request from the debounce on mount', async () => {
    renderResults();
    await settled();
    await new Promise((r) => setTimeout(r, 500));   // outlive the 300ms debounce
    expect(mainSearches()).toHaveLength(1);
  });
});

describe('board field regression (boardCode vs board)', () => {
  it('reads boardCode on external results', async () => {
    internalSource = () => false;
    renderResults();
    await settled();
    expect(within(cards()[0]).getByText('Logies')).toBeInTheDocument();
  });

  it('reads board on internal results', async () => {
    internalSource = () => true;    // internal shape: `board`, not `boardCode`
    renderResults();
    await settled();
    expect(within(cards()[0]).getByText('Logies')).toBeInTheDocument();
  });
});

describe('board filter', () => {
  it('sends boards=AI and surfaces AI hotels that are absent from the unfiltered page', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    // Precondition: no All-Inclusive stay appears anywhere in the RESULTS.
    // (Scoped to the cards — "All inclusive" is also the sidebar checkbox label.)
    expect(cards().some((c) => within(c).queryByText('All inclusive'))).toBe(false);

    await user.click(sidebarCheck('All inclusive'));
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));
    await waitFor(() => expect(cards()).toHaveLength(3));   // 90, 91, 92 carry AI

    // The old client-side filter produced zero results here.
    expect(cards().length).toBeGreaterThan(0);
    expect(screen.getByText('Resort Alpha')).toBeInTheDocument();
  });

  it('picks the cheapest MATCHING rate, not the hotel’s overall cheapest', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(sidebarCheck('All inclusive'));
    // Wait for the request FIRST, then for the render. Ticking a filter costs a 300ms debounce
    // plus a round trip; folding both into one waitFor puts them inside a single 1s budget,
    // which is enough on an idle machine and not enough under full-suite load.
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));
    await waitFor(() => expect(cards()).toHaveLength(3));

    // Resort Alpha's cheapest rate overall is RO @700, but its AI rate is 800.
    // Under an AI filter the winning rate must be the AI one. The card headline shows the
    // PER-PERSON fare (2 adults), so AI reads €400 (800/2), never €350 (the RO 700/2).
    const alpha = cards().find((c) => within(c).queryByText('Resort Alpha'));
    expect(within(alpha).getByText(/400/)).toBeInTheDocument();
    expect(within(alpha).queryByText(/350/)).not.toBeInTheDocument();
  });

  it('CSVs multiple boards', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(sidebarCheck('All inclusive'));
    await user.click(sidebarCheck('Halfpension'));
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI,HB'));
  });

  it('unticking removes the param entirely', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(sidebarCheck('All inclusive'));
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));
    await user.click(sidebarCheck('All inclusive'));
    await waitFor(() => expect(lastCall().get('boards')).toBeNull());
  });
});

describe('room type', () => {
  // The Room Type filter was REMOVED (§12B.5 drops "Soort kamer"). A room is chosen on the
  // hotel page, against that hotel's real rates and what each one costs, which is where the
  // choice means something. Filtering the LIST by it hid hotels that DO sell the room, because
  // the cheapest rate the search happened to price was a different one. These lock the removal
  // in: the control is gone, and roomTypes must never reach the cache again.
  it('offers no room type control in the sidebar', async () => {
    renderResults();
    await settled();
    expect(screen.queryByText('Soort kamer')).not.toBeInTheDocument();
    for (const name of ['Suite', 'Junior suite']) {
      expect(screen.queryByRole('checkbox', { name })).not.toBeInTheDocument();
    }
  });

  it('never sends roomTypes to the cache', async () => {
    renderResults();
    await settled();
    expect(lastCall().get('roomTypes')).toBeNull();
  });
});

describe('cancellation', () => {
  // The Cancellation filter was REMOVED: the site no longer states a rate's cancellation
  // terms anywhere (card, sidebar, hotel page), so filtering by them offered a distinction
  // nothing else would show. These two tests lock the removal in — the control is gone, and
  // `refundable` must never reach the cache again.
  it('offers no cancellation control in the sidebar', async () => {
    renderResults();
    await settled();
    expect(screen.queryByText('Cancellation')).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Non-ref.' })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Refundable' })).not.toBeInTheDocument();
  });

  it('never sends refundable to the cache', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    expect(lastCall().get('refundable')).toBeNull();
    // …and it stays absent once another filter has re-fired the request.
    await user.click(sidebarCheck('All inclusive'));
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));
    expect(lastCall().get('refundable')).toBeNull();
  });

  it('does not advertise free cancellation on a card', async () => {
    renderResults();
    await settled();
    expect(screen.queryByText('Free cancellation')).not.toBeInTheDocument();
  });
});

// The arrival airport is not cosmetic like the departure one: each option carries the
// destination codes it serves, and picking it narrows what the cache is asked to price.
// The scope is a COUNTRY search so there is more than one destination to narrow away.
describe('arrival airport ("Flying to")', () => {
  // Levent 23 Oct: the block is a choice within ONE picked city that has two or more arrival
  // airports. A country, or two cities, shows none.
  const oneCity = '?destinations=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1';
  const countryScope = '?countries=TR&destinationLabel=Turkey&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1';
  // The picker lives under the departure airport, which only shows with flights included.
  const openTransport = async (user) => {
    await openBar(user, 'Vervoer');
    await user.click(sidebarRadio('Incl. vlucht'));
  };
  const arrivalBox = (name) => screen.getByRole('checkbox', { name });

  it('one city with two airports: each as its own city and airport name, not the places it serves', async () => {
    // Levent, 27 Oct 2026: "Gazipasa / Gazipasa, Gazipasa Airport / GZP", never "Turkse Riviera".
    const user = userEvent.setup();
    renderResults(oneCity);
    await settled();
    await openTransport(user);
    expect(await screen.findByRole('checkbox', { name: /Gazipasa Airport/ })).toBeInTheDocument();
    expect(arrivalBox(/Antalya Airport|AYT/)).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: /^Alanya$/ })).not.toBeInTheDocument();
    expect(screen.getByText('Kies één of meerdere luchthavens')).toBeInTheDocument();
    // Dalaman serves nothing in an Antalya search.
    expect(screen.queryByRole('checkbox', { name: /Marmaris/ })).not.toBeInTheDocument();
  });

  it('is not shown for a whole country', async () => {
    const user = userEvent.setup();
    renderResults(countryScope);
    await settled();
    await openTransport(user);
    await waitFor(() => expect(screen.queryByText('Aankomstluchthaven')).not.toBeInTheDocument());
  });

  it('is not shown for two cities', async () => {
    const user = userEvent.setup();
    renderResults('?destinations=AYT,FET&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1');
    await settled();
    await openTransport(user);
    await waitFor(() => expect(screen.queryByText('Aankomstluchthaven')).not.toBeInTheDocument());
  });

  it('is not shown when the city has only ONE arrival airport (nothing to choose)', async () => {
    const user = userEvent.setup();
    renderResults('?destinations=FET&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1');
    await settled();
    await openTransport(user);
    await waitFor(() => expect(screen.queryByText('Aankomstluchthaven')).not.toBeInTheDocument());
  });

  it('is absent when the city has no linked airports', async () => {
    const { fetchArrivalAirports } = await import('../../api/filters');
    fetchArrivalAirports.mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderResults(oneCity);
    await settled();
    await openTransport(user);
    await waitFor(() => expect(screen.queryByText('Aankomstluchthaven')).not.toBeInTheDocument());
  });

  it('ticks every airport a shared link arrives with', async () => {
    const user = userEvent.setup();
    renderResults(oneCity + '&arrival=AYT,GZP');
    await settled();
    await openTransport(user);
    expect(await screen.findByRole('checkbox', { name: /Gazipasa Airport/ })).toBeChecked();
    expect(arrivalBox(/Antalya Airport|AYT/)).toBeChecked();
  });

  it('a shared link with an arrival airport on a whole country does not narrow it', async () => {
    renderResults(countryScope + '&transport=package&arrival=DLM');
    await settled();
    // The block is not shown for a country, so its choice is dropped rather than kept hidden.
    await waitFor(() => expect(lastPackageDests().length).toBeGreaterThan(2));
  });
});

// The price box: a slider for "roughly", two boxes for "exactly", and words that describe
// what is actually in the price.
describe('price box', () => {
  const priceField = (name) => screen.getAllByRole('spinbutton', { name })[0];

  it('takes a typed maximum and sends it', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.type(priceField('Maximumprijs'), '900');
    await user.tab();                                   // committed on blur, not per keystroke
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('900'));
  });

  // Mid-word, the "9" of "900" is a real bound. Committing per keystroke would fire a search
  // for it and hand back a page of results nobody asked for.
  it('does not search for a half-typed number', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    const before = mainSearches().length;
    await user.type(priceField('Maximumprijs'), '900');
    expect(mainSearches().length).toBe(before);
    await user.tab();
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('900'));
  });

  it('empties back to no bound', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.type(priceField('Maximumprijs'), '900');
    await user.tab();
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('900'));

    await user.clear(priceField('Maximumprijs'));
    await user.tab();
    await waitFor(() => expect(lastCall().get('maxPrice')).toBeNull());
  });

  it('clears both bounds in one click', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.type(priceField('Maximumprijs'), '900');
    await user.tab();
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('900'));

    await user.click(screen.getAllByRole('button', { name: 'Wis prijsklasse' })[0]);
    await waitFor(() => expect(lastCall().get('maxPrice')).toBeNull());
    expect(lastCall().get('minPrice')).toBeNull();
  });

  // Unified Results §8.1 / T26: the price filter compares the complete total only, so there is
  // no per-person / total switch, with or without a flight.
  it('has no price-basis toggle, hotel only or incl. flight', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    expect(screen.queryByRole('radio', { name: 'Totale verblijfprijs' })).not.toBeInTheDocument();
    await openBar(user, 'Vervoer');
    await user.click(sidebarRadio('Incl. vlucht'));
    expect(screen.queryByRole('radio', { name: 'Per persoon' })).not.toBeInTheDocument();
  });

  // The track's two ends ARE the prices the search returned (cheapest rounded down, dearest
  // rounded up), so they are stated there rather than in a second "available prices" line.
  it('labels the ends of the track with the prices the search returned', async () => {
    renderResults();
    await settled();
    const min = slider('Minimumprijs');
    expect(screen.getAllByText((_, el) => el?.textContent === `€ ${Number(min.dataset.ceiling).toLocaleString('nl-BE')}`)[0]).toBeInTheDocument();
    expect(screen.getAllByText((_, el) => el?.textContent === `€ ${Number(min.dataset.floor).toLocaleString('nl-BE')}`)[0]).toBeInTheDocument();
    expect(screen.queryByText(/Beschikbare prijzen:/)).toBeNull();
  });
});

describe('sort', () => {
  it('sends sortBy=price_desc and reorders', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resultaten sorteren' }), 'price_desc');
    await waitFor(() => expect(lastCall().get('sortBy')).toBe('price_desc'));
    await waitFor(() => expect(within(cards()[0]).getByText('Resort Delta')).toBeInTheDocument());
  });

  it('sorts by name A→Z client-side over the loaded results', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    const before = calls.length;
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resultaten sorteren' }), 'name_asc');
    // Name/star sorts are client-side (the cache orders by price), so no sortBy is sent — the
    // loaded cards just re-order. "Cheap Hotel 1" is alphabetically first.
    await waitFor(() => expect(within(cards()[0]).getByText('Cheap Hotel 1')).toBeInTheDocument());
    expect(calls.slice(before).every((c) => c.get('sortBy') === null)).toBe(true);
  });
});

describe('multiple filters together', () => {
  it('combines board + sort into a single request', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(sidebarCheck('All inclusive'));   // boards=AI
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resultaten sorteren' }), 'price_desc');
    await waitFor(() => {
      const q = lastCall();
      expect(q.get('boards')).toBe('AI');
      expect(q.get('sortBy')).toBe('price_desc');
    });
  });

  it('keeps the Best Value badge on the globally cheapest stay even under high-to-low', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resultaten sorteren' }), 'price_desc');
    await waitFor(() => expect(lastCall().get('sortBy')).toBe('price_desc'));
    await waitFor(() => expect(within(cards()[0]).getByText('Resort Delta')).toBeInTheDocument());
    // The badge must NOT land on the first (most expensive) card.
    expect(within(cards()[0]).queryByText('Best Value')).not.toBeInTheDocument();
    expect(screen.queryByText('Best Value')).not.toBeInTheDocument(); // cheapest (60) is on a later page
  });
});

describe('price range', () => {
  it('omits a max parked at the ceiling, so later pricier pages are not excluded', async () => {
    renderResults();
    await settled();
    expect(calls[0].get('maxPrice')).toBeNull();

    // Explicitly park the max at the ceiling: it must STILL be omitted, otherwise
    // the cap would silently exclude the pricier hotels on pages 2+.
    const max = slider('Maximumprijs');
    dragSliderTo('Maximumprijs', max.max);
    await new Promise((r) => setTimeout(r, 400));
    expect(lastCall().get('maxPrice')).toBeNull();
  });

  it('sends minPrice and filters the results', async () => {
    renderResults();
    await settled();
    dragSlider('Minimumprijs', 200);
    await waitFor(() => expect(lastCall().get('minPrice')).toBe('200'));
    await waitFor(() => {
      // The headline is the PER-PERSON fare (2 adults); the minPrice bound is on the total.
      // Reconstruct the total (×2) before checking it clears the bound.
      const perPerson = cards().map((c) => Number(c.textContent.match(/(?:€|EUR)\s*([\d,.]+)/)[1].replace(/[.,]/g, '')));
      const totals = perPerson.map((p) => p * 2);
      expect(Math.min(...totals)).toBeGreaterThanOrEqual(200);
    });
  });

  it('sends maxPrice below the ceiling and filters the results', async () => {
    renderResults();
    await settled();
    dragSlider('Maximumprijs', 150);
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('150'));
    await waitFor(() => {
      // Headline price renders as "€1,234.56" (symbol) — older cards said "EUR1234.56".
      const prices = cards().map((c) => Number(c.textContent.match(/(?:€|EUR)\s*([\d,.]+)/)[1].replace(/[.,]/g, '')));
      expect(Math.max(...prices)).toBeLessThanOrEqual(150);
    });
  });

  it('never lets the min handle cross the max', async () => {
    renderResults();
    await settled();
    const ceil = ceilingOf('Maximumprijs');

    dragSlider('Maximumprijs', ceil - 100);
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe(String(ceil - 100)));

    // Slam the min handle way past the max.
    dragSlider('Minimumprijs', ceil * 5);
    await waitFor(() => {
      expect(Number(slider('Minimumprijs').value)).toBeLessThan(Number(slider('Maximumprijs').value));
    });
    // And the request must never carry an impossible min > max window.
    await new Promise((r) => setTimeout(r, 400));
    const min = Number(lastCall().get('minPrice') ?? 0);
    const max = Number(lastCall().get('maxPrice') ?? Infinity);
    expect(min).toBeLessThan(max);
  });

  it('never lets the max handle cross the min', async () => {
    renderResults();
    await settled();
    const ceil = ceilingOf('Maximumprijs');

    dragSlider('Minimumprijs', ceil - 100);
    await waitFor(() => expect(lastCall().get('minPrice')).toBe(String(ceil - 100)));

    dragSliderTo('Maximumprijs', 0);
    await waitFor(() => {
      expect(Number(slider('Maximumprijs').value)).toBeGreaterThan(Number(slider('Minimumprijs').value));
    });
  });

  it('clamps a max dragged past the ceiling and treats it as unbounded', async () => {
    renderResults();
    await settled();
    const end = Number(slider('Maximumprijs').max);

    dragSliderTo('Maximumprijs', end * 10);
    await new Promise((r) => setTimeout(r, 400));
    expect(Number(slider('Maximumprijs').value)).toBe(end);
    expect(lastCall().get('maxPrice')).toBeNull();
  });

  it('tracks the ceiling to the real price range rather than a fixed span', async () => {
    renderResults();
    await settled();
    // Page 1 tops out at 250 (cheap hotels 60..250 in 10s), so the track must end there,
    // not at some arbitrary constant that squashes the useful range into a corner.
    expect(ceilingOf('Maximumprijs')).toBe(250);
  });

  // Client remark (26 Nov 2026): the track starts at the cheapest result, not at EUR 0, its two
  // ends are labelled once, and the chosen window appears only once a bound is set.
  it('runs from the cheapest result to the dearest and names the chosen window once', async () => {
    renderResults();
    await settled();
    const min = slider('Minimumprijs');
    const box = () => slider('Minimumprijs').closest('[class*="priceSliderWrap"]');
    expect(Number(min.dataset.floor)).toBeGreaterThan(0);
    expect(box().textContent).not.toMatch(/€\s0(?![\d.,])/);
    expect(box().textContent).not.toMatch(/\+/);
    expect(box().textContent).not.toMatch(/–/);             // no chosen window without a bound
    dragSlider('Maximumprijs', 150);
    await waitFor(() => expect(lastCall().get('maxPrice')).toBe('150'));
    await waitFor(() => expect(within(box()).getByText(/^tot €\s150$/)).toBeInTheDocument());

    // A minimum keeps the track's left end where it was, so the handle can come back down.
    const floorBefore = Number(min.dataset.floor);
    dragSlider('Minimumprijs', 120);
    await waitFor(() => expect(lastCall().get('minPrice')).toBe('120'));
    await waitFor(() => expect(within(box()).getByText(/^€\s120 – €\s150$/)).toBeInTheDocument());
    expect(Number(slider('Minimumprijs').dataset.floor)).toBe(floorBefore);
  });
});

describe('price basis', () => {
  it('never sends a per-person basis: bounds are on the complete total (T26)', async () => {
    renderResults();
    await settled();
    dragSlider('Minimumprijs', 200);
    await waitFor(() => expect(lastCall().get('minPrice')).toBe('200'));
    expect(lastCall().get('priceBasis')).toBeNull();
  });
});

describe('hotel info for the cards', () => {
  it('asks /hotels/bulk for the card view of the hotels on screen', async () => {
    renderResults();
    await settled();
    await waitFor(() => expect(bulkBodies.length).toBeGreaterThan(0));
    for (const b of bulkBodies) {
      expect(b.view).toBe('card');
      expect(b.hotelCodes.length).toBeGreaterThan(0);
    }
  });
});

describe('travel-time counts wait for page 1', () => {
  const durationCounts = () => calls.filter(isDurationCount);

  // Page 1 is held by a gate, not a delay: on a busy machine a 400 ms delay could land before the
  // "still in flight" check ran, and the test then failed on the clock rather than on the code.
  const gated = () => { let open; const gate = new Promise((r) => { open = r; }); return { gate, open }; };

  it('fires no count until the search the user is waiting on has landed', async () => {
    const { gate, open } = gated();
    latency = (qs) => (isDurationCount(qs) ? 0 : gate);
    renderResults();
    await waitFor(() => expect(mainSearches()).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 200));      // page 1 still in flight (held)
    expect(durationCounts()).toHaveLength(0);

    open();
    await settled();
    await waitFor(() => expect(durationCounts().length).toBeGreaterThan(0));
  });

  it('still counts the selected stay length with its own request, after page 1', async () => {
    // Page 1's total is priced to pageSize for a single destination, so it is the short total.
    renderResults();   // 15 → 18 Aug, 3 nights
    await settled();
    await waitFor(() => expect(durationCounts().map((c) => c.get('checkOut'))).toContain('2026-08-18'));
    const page1At = calls.findIndex((c) => !isDurationCount(c));
    const selectedAt = calls.findIndex((c) => isDurationCount(c) && c.get('checkOut') === '2026-08-18');
    expect(selectedAt).toBeGreaterThan(page1At);
  });

  it('re-counts after a filter change only once the new page 1 is back', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await waitFor(() => expect(durationCounts().length).toBeGreaterThan(0));
    const before = calls.length;

    const { gate, open } = gated();
    latency = (qs) => (isDurationCount(qs) ? 0 : gate);
    await user.click(sidebarCheck('All inclusive'));
    const aiCounts = () => calls.slice(before).filter((c) => isDurationCount(c) && c.get('boards') === 'AI');
    await waitFor(() => expect(mainSearches().some((c) => c.get('boards') === 'AI')).toBe(true));
    await new Promise((r) => setTimeout(r, 150));      // the AI search is still in flight (held)
    expect(aiCounts()).toHaveLength(0);
    open();
    await waitFor(() => expect(calls.slice(before).some((c) => isDurationCount(c) && c.get('boards') === 'AI')).toBe(true));
  });
});

describe('debounce + request ordering', () => {
  it('collapses a burst of toggles into one committed request', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    const before = mainSearches().length;

    // Boards offered are exactly those the cache reported for this search, so pick three the
    // fixture actually contains — "Full Board" is not one of them.
    //
    // fireEvent, not user.click: this test measures a WALL-CLOCK debounce, and user-event
    // awaits between clicks. On a loaded machine those awaits can themselves outlast the
    // window, so the three toggles stop being a burst and the test fails on the clock rather
    // than on the debounce. Firing them synchronously makes "a burst" true by construction.
    fireEvent.click(sidebarCheck('All inclusive'));
    fireEvent.click(sidebarCheck('Halfpension'));
    fireEvent.click(sidebarCheck('Ultra all inclusive'));

    await waitFor(() => expect(lastCall().get('boards')).toBe('AI,HB,UAI'));
    await new Promise((r) => setTimeout(r, 400));
    // Three clicks inside the debounce window must not mean three round-trips.
    // Counted as SEARCHES: ticking a board also refreshes the Exact Travel Duration counts,
    // which are one request per offered length and are not what this debounce guards.
    expect(mainSearches().length - before).toBeLessThanOrEqual(2);
  });

  it('ignores a slow stale response that lands after a newer one', async () => {
    const user = userEvent.setup();
    // The AI request is slow; whatever supersedes it is fast. If the stale response
    // were applied, we would end up rendering the AI result set.
    latency = (qs) => (qs.get('boards') === 'AI' ? 400 : 0);

    renderResults();
    await settled();

    await user.click(sidebarCheck('All inclusive'));      // slow, in flight
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));
    await user.click(sidebarCheck('All inclusive'));      // untick -> fast, supersedes
    await waitFor(() => expect(lastCall().get('boards')).toBeNull());

    await new Promise((r) => setTimeout(r, 700));         // let the stale one land

    // Must still show the unfiltered set, not the 3 AI hotels.
    expect(cards()).toHaveLength(20);
    expect(screen.queryByText('Resort Alpha')).not.toBeInTheDocument();
  });
});

describe('show more (+20 per click, no infinite scroll)', () => {
  it('loads page 2 carrying the active filters', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    // A filter that changes the request without shrinking the result set below one page
    // (`boards=AI` matches only four hotels in the mock, leaving no page 2 to assert on).
    // A minimum of €1 changes the request but keeps every hotel, so there is still a page 2.
    // Typed: the slider starts at the cheapest result, so EUR 1 is only reachable in the box.
    await user.type(screen.getAllByRole('spinbutton', { name: 'Minimumprijs' })[0], '1');
    await user.tab();
    await waitFor(() => expect(lastCall().get('minPrice')).toBe('1'));
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));

    await waitFor(() => {
      const p2 = calls.find((c) => c.get('page') === '2');
      expect(p2).toBeTruthy();
      expect(p2.get('minPrice')).toBe('1');   // page 2 must not silently drop the filter
    });
  });

  it('appends page 2 in price order', async () => {
    renderResults();
    await settled();
    expect(cards()).toHaveLength(20);

    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(20));

    const prices = cards().map((c) => {
      const t = c.textContent.match(/(?:€|EUR)\s*([\d,.]+)/);
      return t ? Number(t[1].replace(/[.,]/g, '')) : 0;
    });
    const sorted = [...prices].sort((a, b) => a - b);
    expect(prices).toEqual(sorted);
  });

  it('does not duplicate hotels across pages', async () => {
    renderResults();
    await settled();
    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(20));
    const names = cards().map((c) => within(c).getAllByRole('heading')[0].textContent);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('clear all + empty state', () => {
  it('shows an active-filter count and clears everything', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    await user.click(sidebarCheck('All inclusive'));
    await user.click(sidebarCheck('Halfpension'));
    await waitFor(() => expect(screen.getAllByText('2')[0]).toBeInTheDocument());

    await user.click(screen.getAllByRole('button', { name: /alles wissen/i })[0]);
    await waitFor(() => {
      expect(lastCall().get('boards')).toBeNull();
      expect(lastCall().get('refundable')).toBeNull();
    });
    await waitFor(() => expect(cards()).toHaveLength(20));
  });

  it('offers a way out when a filter combination matches nothing', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    // A board AND a price ceiling: two filter groups, and nothing survives both. The only
    // Ultra all inclusive rate here is €2000. This used to pair the board with a Suite, but
    // §12B.5 removed the room type filter. The number box commits on Enter, not per keystroke,
    // which is why the slider (jsdom cannot drag it) is not the way in.
    await user.click(sidebarCheck('Ultra all inclusive'));
    const maxBox = screen.getAllByLabelText('Maximumprijs')[0];
    await user.clear(maxBox);
    await user.type(maxBox, '100{Enter}');
    await waitFor(() => expect(screen.getByText('Geen resultaten gevonden')).toBeInTheDocument());

    expect(screen.getByText(/Geen verblijven passen bij je filters/)).toBeInTheDocument();
    const escape = screen.getByRole('button', { name: /alle filters wissen/i });
    await user.click(escape);
    await waitFor(() => expect(cards()).toHaveLength(20));
  });
});

describe('search change', () => {
  it('resets the price bounds, so the slider ceiling cannot get stranded', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    dragSlider('Minimumprijs', 200);
    await waitFor(() => expect(lastCall().get('minPrice')).toBe('200'));

    // Add a guest and re-search: a price bound from the old occupancy is meaningless.
    await openBar(user, 'Reizigers & kamers');
    await user.click(screen.getAllByRole('button', { name: 'Meer volwassenen' })[0]);
    await user.click(screen.getAllByRole('button', { name: /wijzigingen opslaan/i })[0]);

    await waitFor(() => expect(lastCall().get('adults')).toBe('3'));
    expect(lastCall().get('minPrice')).toBeNull();
    expect(lastCall().get('maxPrice')).toBeNull();

    // ...and exactly one request went out — no stale-bounds request followed by a clean one.
    const adults3 = mainSearches().filter((c) => c.get('adults') === '3');
    expect(adults3).toHaveLength(1);
  });

  it('keeps non-price filters across a re-search', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(sidebarCheck('All inclusive'));
    await waitFor(() => expect(lastCall().get('boards')).toBe('AI'));

    // A guest is added first because the button only exists while the search HAS changed —
    // pressing it with nothing pending would re-run the identical search for nothing.
    await openBar(user, 'Reizigers & kamers');
    await user.click(screen.getAllByRole('button', { name: 'Meer volwassenen' })[0]);
    await user.click(screen.getAllByRole('button', { name: /wijzigingen opslaan/i })[0]);
    await waitFor(() => expect(lastCall().get('adults')).toBe('3'));
    expect(lastCall().get('boards')).toBe('AI');
  });
});

describe('resilience', () => {
  // A failed price call is SOURCE_ERROR (spec 2.1): "temporarily unavailable" with a retry,
  // never "No results found" or "0 holidays found" — we do not know there is nothing.
  it('a failed search says availability is temporarily unavailable, offers a retry, and claims no count', async () => {
    globalThis.fetch = vi.fn(() => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) }));
    renderResults();
    await waitFor(() => expect(screen.getByText('Beschikbaarheid tijdelijk niet op te halen')).toBeInTheDocument());
    expect(screen.queryByText('Geen resultaten gevonden')).not.toBeInTheDocument();
    expect(screen.queryByText(/vakanties gevonden/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opnieuw controleren' })).toBeInTheDocument();
  });

  it('a failed "Show more" keeps the cards, says so, and the button retries', async () => {
    renderResults();
    await settled();
    expect(cards()).toHaveLength(20);
    const working = globalThis.fetch;
    globalThis.fetch = vi.fn((url, opts) => (String(url).includes('page=2')
      ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) })
      : working(url, opts)));
    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Opnieuw controleren' })).toBeInTheDocument());
    expect(cards()).toHaveLength(20);
    globalThis.fetch = working;
    fireEvent.click(screen.getByRole('button', { name: 'Opnieuw controleren' }));
    await waitFor(() => expect(cards().length).toBeGreaterThan(20));
    expect(screen.queryByRole('button', { name: 'Opnieuw controleren' })).not.toBeInTheDocument();
  });

  // Spec I.1 §2: without a destination, every destination is searched — cheapest first, under
  // "All destinations" — not a curated handful.
  it('an empty search prices every destination with inventory, both sources', async () => {
    renderResults('?');
    await settled();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(lastCall().get('destinations').split(',')).toEqual(ALL_DESTINATIONS);
    expect(lastCall().get('source')).toBe('combined');
    expect(screen.getAllByText('Alle bestemmingen').length).toBeGreaterThan(0);
    expect(cards().length).toBeGreaterThan(0);
  });

  it('an empty search falls back to the popular destinations when the list cannot be loaded', async () => {
    destinationsResponse = () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) });
    renderResults('?');
    await settled();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(lastCall().get('destinations').split(',')).toEqual(['PMI', 'TFS', 'AGP', 'AYT', 'RAK', 'LPA', 'HRG', 'ALC']);
    expect(cards().length).toBeGreaterThan(0);
  });

  // The every-destination search failing (or too slow) must not strand the visitor: the empty
  // search is then priced over the popular destinations, and says so.
  it('the every-destination search fails: the popular destinations are shown instead, no error', async () => {
    const working = globalThis.fetch;
    globalThis.fetch = vi.fn((url, opts) => (opts?.method === 'POST' && String(url).includes('/contracts/cheapest')
      ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) })
      : working(url, opts)));
    renderResults('?');
    await waitFor(() => expect(cards().length).toBeGreaterThan(0));
    expect(lastCall().get('destinations').split(',')).toEqual(['PMI', 'TFS', 'AGP', 'AYT', 'RAK', 'LPA', 'HRG', 'ALC']);
    expect(screen.getAllByText('Populaire bestemmingen').length).toBeGreaterThan(0);
    expect(screen.queryByText('Beschikbaarheid tijdelijk niet op te halen')).not.toBeInTheDocument();
  });

  it('the every-destination search takes too long (8 s live): the popular destinations are shown instead', async () => {
    latency = (qs) => (qs.get('destinations')?.split(',').length > 8 ? 5_000 : 0);
    renderResults('?');
    await waitFor(() => expect(cards().length).toBeGreaterThan(0), { timeout: 3000 });
    expect(lastCall().get('destinations').split(',')).toEqual(['PMI', 'TFS', 'AGP', 'AYT', 'RAK', 'LPA', 'HRG', 'ALC']);
    expect(screen.getAllByText('Populaire bestemmingen').length).toBeGreaterThan(0);
  });

  it('a chosen place that fails is NOT swapped for other destinations: error and retry', async () => {
    const asked = [];
    globalThis.fetch = vi.fn((url) => {
      if (!String(url).includes('/contracts/cheapest')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [] }) });
      asked.push(new URL(String(url)).searchParams.get('destinations') ?? new URL(String(url)).searchParams.get('destination'));
      return Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) });
    });
    renderResults();
    await waitFor(() => expect(screen.getByText('Beschikbaarheid tijdelijk niet op te halen')).toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 200));
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((d) => d === 'AYT')).toBe(true);     // only the chosen place, never the defaults
  });

  it('an empty search prices nothing before its destination list is in (no empty first search)', async () => {
    let release;
    destinationsResponse = () => new Promise((r) => { release = () => r({ ok: true, json: () => Promise.resolve({ destinations: ALL_DESTINATIONS.map((code) => ({ code })) }) }); });
    renderResults('?');
    await new Promise((r) => setTimeout(r, 150));
    expect(calls).toHaveLength(0);
    expect(screen.queryByText('Geen resultaten gevonden')).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(lastCall().get('destinations').split(',')).toEqual(ALL_DESTINATIONS);
  });

  it('keeps the full combined supplier set for a real, place-specific search', async () => {
    renderResults('?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1');
    await settled();
    expect(lastCall().get('source')).toBe('combined');
  });
});

// The content API is asked for the big optional payloads ONLY when the page will use them.
// Getting this wrong is invisible in the UI and costs ~1 MB per request on a country search.
describe('content-facet payload opt-ins', () => {
  // The pricing-scope call (counts=false) carries the ticked filters; the sidebar-counts call
  // that runs beside it does not (facet counts are scope-level).
  const lastFacetCall = () => facetCalls.filter((c) => c.opts.counts === false).at(-1);

  it('asks for neither hotelCodes nor attributes on a plain search', async () => {
    renderResults();
    await settled();
    expect(lastFacetCall().opts).toMatchObject({ codes: false, attrs: false });
  });

  it('asks for hotelCodes once a content facet is selected', async () => {
    // A link carrying a content facet (here the Adults Only theme's rule, adultsOnly).
    renderResults('?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1&adultsOnly=1');
    await settled();
    await waitFor(() => expect(lastFacetCall().opts.codes).toBe(true));
    expect(lastFacetCall().filters.adultsOnly).toBe(true);
  });

  // Levent 19 Nov 2026: the Adults Only THEME is the one filter; the old checkbox only shows while
  // an older link has it ticked, so it can be unticked.
  it('shows the old Adults Only checkbox only while it is ticked', async () => {
    renderResults();
    await settled();
    expect(screen.queryByRole('checkbox', { name: /^adults only/i })).toBeNull();
  });

  it('keeps the old Adults Only checkbox visible and ticked from an older link', async () => {
    renderResults('?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1&adultsOnly=1');
    await settled();
    expect(sidebarCheck('Adults Only')).toBeChecked();
  });

  // An AREA search carries no content facet, so without this the cache would price the whole
  // city and "Side" would silently return every hotel in Antalya.
  it('asks for hotelCodes when the scope is narrowed to an area', async () => {
    renderResults('?destinations=AYT&zones=AYT:15&destinationLabel=Side&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1');
    await settled();
    expect(lastFacetCall().opts.codes).toBe(true);
    expect(lastFacetCall().scope.zones).toEqual(['AYT:15']);
  });

  // Noord-Cyprus (s33): three of its hotels are filed by Hotelbeds under Cyprus (PA). The admin
  // then answers restrictToHotelCodes with the exact list, and the cache must price just those,
  // even though no content facet is ticked (else it would price the whole of PA).
  it('prices only the admin hotel list when it says restrictToHotelCodes', async () => {
    facetExtra = () => ({ restrictToHotelCodes: true, hotelCodes: ['1113568', '1105823', '777'], matchedDestinations: ['NC', 'PA'] });
    renderResults('?destinations=NC&destinationLabel=Noord-Cyprus&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1');
    await settled();
    expect(lastFacetCall().opts.codes).toBe(false);
    await waitFor(() => expect(lastCall().get('hotelCodes')).toBe('1113568,1105823,777'));
  });

  it('leaves the cache unrestricted on a plain search without restrictToHotelCodes', async () => {
    renderResults();
    await settled();
    expect(lastCall().get('hotelCodes')).toBeNull();
  });

  it('asks for attributes only when a distance sort is chosen', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    expect(lastFacetCall().opts.attrs).toBe(false);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resultaten sorteren' }), 'distance_beach');
    await waitFor(() => expect(lastFacetCall().opts.attrs).toBe(true));
  });
});

// ── Guest rating ─────────────────────────────────────────────────────────────
// The bands are THRESHOLDS ("8,0 and better"), counted cumulatively by the admin, which is why
// they are one choice rather than a set of checkboxes. The filter resolves to hotelCodes in the
// admin like every other content facet — it is never applied to the page the cache already sent,
// because the hotels on it are the cheapest twenty, not the best-rated twenty.
describe('guest rating', () => {
  // The pricing-scope call (counts=false) carries the ticked filters; the sidebar-counts call
  // that runs beside it does not (facet counts are scope-level).
  const lastFacetCall = () => facetCalls.filter((c) => c.opts.counts === false).at(-1);
  const RATED = {
    ...NO_FACETS,
    review: [
      { minRating: 9, hotels: 4 },
      { minRating: 8, hotels: 17 },
      { minRating: 7, hotels: 42 },
      { minRating: 6, hotels: 63 },
    ],
  };
  const ratingRadio = (name) => screen.getAllByRole('radio', { name })[0];

  // An admin that predates the facet sends no 'review' key at all. The section must then be
  // absent rather than render as an empty box with a heading and nothing under it.
  it('is not shown at all when the backend sends no bands', async () => {
    facetLists = NO_FACETS;
    renderResults();
    await settled();
    expect(screen.queryByText('Beoordeling')).not.toBeInTheDocument();
  });

  it('lists each band with its score, its word and its count', async () => {
    facetLists = RATED;
    renderResults();
    await settled();
    expect(screen.getAllByText('Beoordeling')[0]).toBeInTheDocument();
    // The word is the one the cards print for that score, so the two can never disagree.
    expect(ratingRadio(/Zeer goed/)).toBeInTheDocument();
    expect(ratingRadio(/8,0.*Zeer goed.*\(17\)/)).toBeInTheDocument();
    expect(ratingRadio(/9,0.*Uitstekend.*\(4\)/)).toBeInTheDocument();
  });

  it('sends the chosen band to the admin, and asks for the hotelCodes it resolves to', async () => {
    const user = userEvent.setup();
    facetLists = RATED;
    renderResults();
    await settled();
    expect(lastFacetCall().filters.minRating).toBe('');
    await user.click(ratingRadio(/8,0/));
    await waitFor(() => expect(lastFacetCall().filters.minRating).toBe(8));
    // Without the codes the cache would price the whole scope and the rating would do nothing.
    expect(lastFacetCall().opts.codes).toBe(true);
  });

  it('only ever sends one band, because a second would just mean the lower one', async () => {
    const user = userEvent.setup();
    facetLists = RATED;
    renderResults();
    await settled();
    await user.click(ratingRadio(/9,0/));
    await waitFor(() => expect(lastFacetCall().filters.minRating).toBe(9));
    await user.click(ratingRadio(/7,0/));
    await waitFor(() => expect(lastFacetCall().filters.minRating).toBe(7));
    expect(screen.getAllByRole('radio', { name: /9,0/ })[0]).not.toBeChecked();
  });

  it('ticks the band a shared link arrives with', async () => {
    facetLists = RATED;
    renderResults('?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1&minRating=8');
    await settled();
    expect(ratingRadio(/8,0/)).toBeChecked();
    expect(lastFacetCall().filters.minRating).toBe(8);
  });

  // A rating nobody can act on must not narrow the search from a control that isn't there.
  it('ignores a nonsense rating in the URL', async () => {
    facetLists = RATED;
    renderResults('?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1&minRating=99');
    await settled();
    expect(lastFacetCall().filters.minRating).toBe('');
    expect(screen.getAllByRole('radio', { name: /8,0/ })[0]).not.toBeChecked();
  });

  // A radio cannot be un-ticked, so the section carries its own way out.
  it('clears back to no preference', async () => {
    const user = userEvent.setup();
    facetLists = RATED;
    renderResults();
    await settled();
    await user.click(ratingRadio(/8,0/));
    await waitFor(() => expect(lastFacetCall().filters.minRating).toBe(8));
    await user.click(screen.getAllByRole('button', { name: 'Wis beoordeling' })[0]);
    await waitFor(() => expect(lastFacetCall().filters.minRating).toBe(''));
    // …and with nothing selected the cache is not restricted to a code list any more.
    expect(lastFacetCall().opts.codes).toBe(false);
  });
});

// The homepage vacation-type cards link into a PRE-FILTERED search. The sidebar checkboxes
// compare their facet id by identity against the filter array, so a value seeded with the wrong
// type narrows the results while its box stays unticked — the traveller sees a short list with
// no visible reason and no way to undo it. Every case below is about that boundary.
describe('URL-seeded filters (vacation-type cards)', () => {
  // These open their sections the way a traveller does, so they start from the real collapsed state.
  beforeEach(() => { filterDefaults.allOpen = false; });
  // The pricing-scope call (counts=false) carries the ticked filters; the sidebar-counts call
  // that runs beside it does not (facet counts are scope-level).
  const lastFacetCall = () => facetCalls.filter((c) => c.opts.counts === false).at(-1);
  const seeded = (extra) =>
    `?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1&${extra}`;

  // Facet rows as the content API returns them: ids are NUMBERS, and an activity row carries the
  // group it came from. 620 appears twice on purpose — the activity groups reuse codes, which is
  // why a card stores "74:620" rather than a bare 620.
  const SEED_FACETS = {
    ...NO_FACETS,
    stars: [{ stars: 5, hotels: 12 }, { stars: 4, hotels: 30 }],
    facilities: [{ code: 574, name: 'Private beach area', hotels: 9 }],
    accommodation: [{ code: 2, name: 'apartment', hotels: 7 }],
    activities: [
      { code: 620, name: 'Spa centre', group: 'Health',        groupCode: 74, hotels: 8 },
      { code: 620, name: 'Waterpark',  group: 'Entertainment', groupCode: 73, hotels: 3 },
      { code: 390, name: 'Golf',       group: 'Sports',        groupCode: 90, hotels: 4 },
    ],
    beachDistance: [{ maxMetres: 500, hotels: 6 }],
  };
  // A section holding a ticked filter already starts open; clicking it would shut it again.
  const openSection = async (user, title) => {
    const head = screen.getAllByText(title)[0];
    if (!head.closest('[class*="filterOpen"]')) await user.click(head);
  };

  it('seeds a star rating as a NUMBER, so its checkbox renders checked', async () => {
    facetLists = SEED_FACETS;
    renderResults(seeded('stars=5'));
    await settled();

    const stars = lastFacetCall().filters.stars;
    expect(stars).toEqual([5]);
    // A string "5" would still filter — and leave the box below unticked.
    expect(stars.map((s) => typeof s)).toEqual(['number']);
    expect(sidebarCheck('5 sterren')).toBeChecked();
    expect(sidebarCheck('4 sterren')).not.toBeChecked();
  });

  it('drops a star value no facet row could ever show', async () => {
    renderResults(seeded('stars=9'));
    await settled();
    expect(lastFacetCall().filters.stars).toEqual([]);
  });

  it('seeds facility and accommodation codes as numbers and ticks their boxes', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('facilities=574&accommodation=2'));
    await settled();

    expect(lastFacetCall().filters.facilities).toEqual([574]);
    expect(lastFacetCall().filters.accommodation).toEqual([2]);

    await openSection(user, 'Faciliteiten');
    expect(sidebarCheck('Private beach area')).toBeChecked();
    await openSection(user, 'Soort accommodatie');
    expect(sidebarCheck('Apartment')).toBeChecked();
  });

  it('keeps a group-qualified activity a string and a bare one a number', async () => {
    renderResults(seeded('activities=74:620,390'));
    await settled();
    expect(lastFacetCall().filters.activities).toEqual(['74:620', 390]);
  });

  it('ticks the sidebar box for a group-qualified activity', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('activities=74:620'));
    await settled();
    await openSection(user, 'Activiteiten');
    expect(sidebarCheck('Spa centre')).toBeChecked();
    expect(sidebarCheck('Golf')).not.toBeChecked();
    // Waterpark shares code 620 with Spa centre. Identity that ignored the group would tick this
    // box for a filter that excludes waterparks — the sidebar claiming a filter that is not on.
    expect(sidebarCheck('Waterpark')).not.toBeChecked();
  });

  it('keeps two activities that share a code independent', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('activities=74:620'));
    await settled();
    await openSection(user, 'Activiteiten');

    // Code-only identity would treat this as "already on" and REMOVE the spa filter the traveller
    // arrived with, from a box they had not ticked.
    await user.click(sidebarCheck('Waterpark'));
    await waitFor(() => expect(lastFacetCall().filters.activities).toEqual(['74:620', '73:620']));
    expect(sidebarCheck('Spa centre')).toBeChecked();

    await user.click(sidebarCheck('Spa centre'));
    await waitFor(() => expect(lastFacetCall().filters.activities).toEqual(['73:620']));
    expect(sidebarCheck('Waterpark')).toBeChecked();
  });

  it('stores the qualified form when an activity is ticked in the sidebar', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults();
    await settled();

    await openSection(user, 'Activiteiten');
    await user.click(sidebarCheck('Golf'));
    // Bare 390 would also match group 73/74; the count beside the box is group 90 only.
    await waitFor(() => expect(lastFacetCall().filters.activities).toEqual(['90:390']));

    await user.click(sidebarCheck('Golf'));
    await waitFor(() => expect(lastFacetCall().filters.activities).toEqual([]));
  });

  it('seeds a max distance as metres, not as a string', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('maxBeach=500'));
    await settled();

    expect(lastFacetCall().filters.maxBeach).toBe(500);
    await openSection(user, 'Afstand');
    expect(sidebarCheck('≤ 500 m')).toBeChecked();
  });

  it('still seeds the board and adults-only params the older cards link with', async () => {
    renderResults(seeded('boards=ai&adultsOnly=yes'));
    await settled();
    expect(lastCall().get('boards')).toBe('AI');
    expect(lastFacetCall().filters.adultsOnly).toBe(true);
  });

  it('names what the card applied and takes exactly those filters back off', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('stars=5&facilities=574&cardLabel=Barefoot%20Luxury&filterLabels=5-star%7CPrivate%20beach'));
    await settled();

    expect(screen.getByText('Barefoot Luxury')).toBeInTheDocument();
    expect(screen.getByText('5-star')).toBeInTheDocument();
    expect(screen.getByText('Private beach')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /deze filters verwijderen/i }));
    await waitFor(() => expect(lastFacetCall().filters.stars).toEqual([]));
    expect(lastFacetCall().filters.facilities).toEqual([]);
    expect(screen.queryByText('Barefoot Luxury')).not.toBeInTheDocument();
  });

  it('falls back to the facet names when the link carries no labels', async () => {
    facetLists = SEED_FACETS;
    renderResults(seeded('facilities=574'));
    await settled();
    await waitFor(() => expect(screen.getByText('Private beach area')).toBeInTheDocument());
  });

  it('withdraws the summary once the filters it names are gone', async () => {
    const user = userEvent.setup();
    facetLists = SEED_FACETS;
    renderResults(seeded('stars=5&cardLabel=Five%20Star'));
    await settled();

    expect(screen.getByText('Five Star')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /alles wissen/i })[0]);
    await waitFor(() => expect(screen.queryByText('Five Star')).not.toBeInTheDocument());
  });

  it('leaves the results untouched when the URL carries no filters', async () => {
    renderResults();
    await settled();
    expect(screen.queryByRole('button', { name: /deze filters verwijderen/i })).not.toBeInTheDocument();
    expect(lastCall().get('boards')).toBeNull();
  });
});

// Hotel only, "Recommended" = the stable random order (Ch 1 §2, Levent 9 Oct 2026): the page asks
// it with the session seed; when the cache answers in random order (switched on), its total is
// exact and later pages are cut from page 1's snapshot.
describe('random order (Hotel only)', () => {
  const hotelsFrom = (from, n) => Array.from({ length: n }, (_, i) => ({
    hotelCode: String(from + i), boardCode: 'AI', roomType: 'DBL', classification: 'NOR', refundable: true,
    totalAmount: 300 + i, perPerson: 150, currency: 'EUR', nightlyBreakdown: [],
  }));
  const answer = (qs) => {
    const page = Number(qs.get('page') || 1);
    if (qs.get('sortBy') !== 'random') return { nights: 3, count: 20, total: 20, results: hotelsFrom(1, 20), cheapest: null, hasMore: true, boardFacets: {} };
    return { nights: 3, count: 20, total: 57, results: hotelsFrom(page * 100, 20), cheapest: hotelsFrom(100, 1)[0], hasMore: page < 3, boardFacets: {}, randomOrder: true, searchQueryId: 'snap-1', resultRandomSeed: qs.get('resultRandomSeed') };
  };
  beforeEach(() => {
    globalThis.fetch = vi.fn((url, opts) => {
      const u = String(url);
      if (u.includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [] }) });
      if (u.endsWith('/contracts/destinations')) return destinationsResponse();
      const qs = opts?.method === 'POST'
        ? new URLSearchParams(Object.entries(JSON.parse(opts.body)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : String(v)]))
        : new URL(u).searchParams;
      calls.push(qs);
      return Promise.resolve({ ok: true, json: () => Promise.resolve(answer(qs)) });
    });
  });

  it('asks the random order with the session seed; the exact total has no "+"; Show more keeps the snapshot', async () => {
    renderResults();
    await settled();
    const p1 = mainSearches().at(-1);
    expect(p1.get('sortBy')).toBe('random');
    expect(p1.get('resultRandomSeed')).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(p1.get('searchQueryId')).toBeNull();
    // The wrapper and the span both carry it, so the exact text is asserted without
    // pinning which element holds it.
    expect(screen.getAllByText((_, el) => el?.textContent?.trim() === '57 vakanties in Antalya').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));
    await waitFor(() => expect(calls.some((c) => c.get('page') === '2')).toBe(true));
    const p2 = calls.find((c) => c.get('page') === '2');
    expect(p2.get('searchQueryId')).toBe('snap-1');
    expect(p2.get('resultRandomSeed')).toBe(p1.get('resultRandomSeed'));
    // The Travel-time counts ask the same order (same cache entries as the warmer).
    await waitFor(() => expect(calls.some(isDurationCount)).toBe(true));
    expect(calls.filter(isDurationCount).every((c) => c.get('sortBy') === 'random')).toBe(true);
  });

  it('an explicit price sort sends no random order and no seed', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.selectOptions(screen.getAllByRole('combobox', { name: 'Resultaten sorteren' })[0], 'price_desc');
    await waitFor(() => expect(lastCall().get('sortBy')).toBe('price_desc'));
    expect(lastCall().get('resultRandomSeed')).toBeNull();
  });
});
