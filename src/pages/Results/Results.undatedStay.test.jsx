// HOTEL ONLY WITHOUT A DATE prices the destination's season, not the default week.
//
// Flight + Hotel asks the admin, which answers an undated search from its 12-month search and so
// finds the season by itself. Hotel Only goes straight to the price cache for one named week, and
// in winter that week is the two or three hotels a summer destination keeps open: Bodrum All
// Inclusive showed ONE hotel in December and twenty-eight for the same party in June (Levent,
// 14 Dec 2026). The admin names the week (api/filters fetchUndatedStay); the page prices it
// while still saying "Any date", because the traveller picked no dates.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';

vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => vi.fn() }));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
  addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));
const EMPTY_FACETS = {
  holiday: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [], beachDistance: [], centreDistance: [],
};
// What the admin names as the week to price. A test sets it before rendering.
const season = { current: null };
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn(() => Promise.resolve({
    scope: { countries: [], destinations: ['BJV'], hotelCount: 0 },
    matchedDestinations: ['BJV'],
    included: { hotelCodes: false, attributes: false },
    facets: EMPTY_FACETS,
  })),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve([])),
  fetchZones: vi.fn(() => Promise.resolve([])),
  fetchUndatedStay: vi.fn(() => Promise.resolve(season.current)),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  fetchArrivalAirports: vi.fn(() => Promise.resolve([])),
  fetchDepartureAirports: vi.fn(() => Promise.resolve({ airports: [], filtered: null, cacheHasData: false })),
  fetchPackages: vi.fn(() => Promise.resolve({ hotels: [], hasMore: false, destinationStatus: {}, boardFacets: {} })),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));

// Every cache request, so both the week asked for and the NUMBER of searches can be asserted.
let calls = [];
beforeEach(async () => {
  calls = [];
  season.current = null;
  globalThis.fetch = vi.fn((url) => {
    calls.push(String(url));
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ results: [], total: 0, data: [] }) });
  });
  const api = await import('../../api/filters');
  api.fetchUndatedStay.mockClear();
});

const cheapest = () => calls.filter((u) => u.includes('/contracts/cheapest'));
const datesOf = (url) => {
  const q = new URL(url, 'http://x').searchParams;
  return `${q.get('checkIn')}→${q.get('checkOut')}`;
};
const page1 = async () => {
  await waitFor(() => expect(cheapest().length).toBeGreaterThan(0));
  return datesOf(cheapest()[0]);
};
// Hotel Only, no dates in the address: exactly the search Levent reported.
const HOTEL_ONLY = '/results?destinations=BJV&destinationLabel=Bodrum&adults=2&children=1&childAges=8&rooms=1&boards=AI,UAI,AS,TI';
const show = (url) => render(<MemoryRouter initialEntries={[url]}><Results /></MemoryRouter>);

describe('Hotel Only without a date', () => {
  it('prices the week the admin names, and asks for it with the searched destinations', async () => {
    season.current = { checkIn: '2027-05-18', checkOut: '2027-05-25' };
    show(HOTEL_ONLY);

    expect(await page1()).toBe('2027-05-18→2027-05-25');
    const { fetchUndatedStay } = await import('../../api/filters');
    expect(fetchUndatedStay).toHaveBeenCalledWith(['BJV']);
  });

  it('still says "Any date": the week is the request, not the traveller\'s choice', async () => {
    season.current = { checkIn: '2027-05-18', checkOut: '2027-05-25' };
    show(HOTEL_ONLY);

    await page1();
    // The search bar and the trip chips both read "Elke datum" (the site is Dutch).
    expect((await screen.findAllByText('Elke datum')).length).toBeGreaterThan(0);
    // And no chosen week leaks into the chips.
    expect(screen.queryByText(/18\/05\/2027/)).toBeNull();
  });

  it('searches ONCE: it waits for the week instead of pricing the default first', async () => {
    season.current = { checkIn: '2027-05-18', checkOut: '2027-05-25' };
    show(HOTEL_ONLY);

    await page1();
    // Give a second search every chance to appear before counting.
    await new Promise((r) => setTimeout(r, 50));
    // One page-1 search (the travel-time counts are the other requests, and they follow the
    // same week), and not one request on the default week.
    expect(cheapest().filter((u) => u.includes('facetHotels=1'))).toHaveLength(1);
    expect(cheapest().every((u) => datesOf(u).startsWith('2027-05-18'))).toBe(true);
  });

  it('keeps the default week when the admin names none (a year-round destination)', async () => {
    season.current = null;
    show(HOTEL_ONLY);

    const stay = await page1();
    expect(stay).not.toContain('2027-05-18');
    // 30 days out, a week: the page's own default (utils/searchDefaults).
    const [checkIn, checkOut] = stay.split('→');
    const days = (Date.parse(checkOut) - Date.parse(checkIn)) / 86_400_000;
    expect(days).toBe(7);
    expect(Date.parse(checkIn) - Date.now()).toBeLessThan(31 * 86_400_000);
  });
});

describe('When the season is not asked for at all', () => {
  it('Hotel Only WITH dates prices exactly those dates', async () => {
    season.current = { checkIn: '2027-05-18', checkOut: '2027-05-25' };
    show(`${HOTEL_ONLY}&checkIn=2027-01-13&checkOut=2027-01-20`);

    expect(await page1()).toBe('2027-01-13→2027-01-20');
    const { fetchUndatedStay } = await import('../../api/filters');
    expect(fetchUndatedStay).not.toHaveBeenCalled();
  });

  it('Flight + Hotel is answered from the admin\'s own 12-month search', async () => {
    season.current = { checkIn: '2027-05-18', checkOut: '2027-05-25' };
    show(`${HOTEL_ONLY}&transport=package`);

    const { fetchPackages, fetchUndatedStay } = await import('../../api/filters');
    await waitFor(() => expect(fetchPackages).toHaveBeenCalled());
    expect(fetchUndatedStay).not.toHaveBeenCalled();
  });
});
