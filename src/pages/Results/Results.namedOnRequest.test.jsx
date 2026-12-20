// A hotel searched by name keeps a "Price on request" card when nothing could price it.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';


vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => vi.fn() }));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
// The page's CMS config (the heading) goes through axios. Answered empty here: unanswered, it
// fails as a network error after the test has finished and is reported against the file.
vi.mock('../../services/axiosInstance', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(() => Promise.resolve({ data: {} })) },
}));
vi.mock('../../api', () => ({
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
  addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));
const EMPTY_FACETS = {
  holiday: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [], beachDistance: [], centreDistance: [],
};
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn(() => Promise.resolve({
    scope: { countries: [], destinations: ['AYT'], hotelCount: 0 },
    matchedDestinations: ['AYT'],
    included: { hotelCodes: false, attributes: false },
    facets: EMPTY_FACETS,
  })),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve([])),
  // A factory that omits an export the tree imports throws at render, not at import.
  fetchZones: vi.fn(() => Promise.resolve([])),
  // The week an undated Hotel Only search prices (null = keep the default week, which is
  // what every test here asserts against).
  fetchUndatedStay: vi.fn(() => Promise.resolve(null)),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  fetchArrivalAirports: vi.fn(() => Promise.resolve([])),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));
// The World2Meet sweep. Recorded, so a test can tell "asked and dropped" from "never asked".
const unpricedCalls = [];
vi.mock('../../api/unpricedHotels', () => ({
  fetchUnpricedHotels: vi.fn((q) => {
    unpricedCalls.push(q);
    return Promise.resolve([]);
  }),
}));

// The price cache has nothing for these dates: the hotel's only price was blocked (20 Dec 2026).
let cacheCalls;
beforeEach(() => {
  unpricedCalls.length = 0;
  cacheCalls = [];
  globalThis.fetch = vi.fn((url, opts) => {
    const u = String(url);
    if (u.includes('/hotels/bulk')) {
      const codes = JSON.parse(opts?.body || '{}').hotelCodes || [];
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: codes.map((c) => ({ hotelCode: c, name: `Hotel name ${c}`, images: [] })) }) });
    }
    if (u.endsWith('/contracts/destinations')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ count: 1, destinations: [{ code: 'AYT' }] }) });
    cacheCalls.push(u);
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ nights: 7, count: 0, total: 0, results: [], cheapest: null, hasMore: false, boardFacets: {} }) });
  });
});

const renderAt = (qs) => render(
  <MemoryRouter initialEntries={[`/results?${qs}&checkIn=2027-03-13&checkOut=2027-03-20&adults=2&children=0&rooms=1`]}>
    <Results />
  </MemoryRouter>
);

describe('a hotel searched by name that nothing could price (price protection, 20 Dec 2026)', () => {
  it('keeps its card, "Price on request", with the live check behind it', async () => {
    renderAt('hotelCode=202858&destinations=AYT&destination=AYT&destinationLabel=Mirage%20Park%20Resort&transport=hotel_only');
    await waitFor(() => expect(screen.getAllByRole('article')).toHaveLength(1));
    const card = screen.getByRole('article');
    expect(card.textContent).toMatch(/Prijs op aanvraag/);
    expect(card.textContent).not.toMatch(/Geen resultaten/);
    const href = card.querySelector('a[href*="/hotel/"]')?.getAttribute('href') || '';
    expect(href).toMatch(/live=1/);
    // The count above the list counts it: never "0 holidays" over a card.
    const counts = screen.getAllByText((_, el) => el?.tagName === 'SPAN' && /^\d+\+? vakanties? in /.test(el.textContent || ''));
    expect(counts[0].textContent).toMatch(/^1 vakantie in Mirage Park Resort/);
  });

  it('a destination search is unchanged: no card for a hotel nobody asked for', async () => {
    renderAt('destination=AYT&destinationLabel=Antalya&transport=hotel_only');
    await waitFor(() => expect(cacheCalls.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByText(/Geen resultaten/i)).toBeTruthy());
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });
});
