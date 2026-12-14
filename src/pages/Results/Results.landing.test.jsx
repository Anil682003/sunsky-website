// An SEO landing page (/zonvakanties/turkije) IS the results page (Levent, 10 Dec 2026): the
// search comes from `baseQuery`, the published SEO H1 / intro / main content sit in the header
// under the search bar, and the trail is links. And an All Inclusive search opens the hotel page
// with its All Inclusive meal plan chosen (board=AI).
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within, fireEvent } from '@testing-library/react';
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
const pkgs = { current: [] };
const pkg = (code, board = 'AI') => ({
  hotelCode: code, destination: 'AYT', sunskyPayableTotal: 900, sunskyPayableTotalRounded: 900, pricePerPerson: 450, currency: 'EUR',
  board, room: 'DBL', stay: { checkin: '2026-11-03', checkout: '2026-11-10', nights: 7 }, departureAirport: 'BRU',
  components: { flight: 400, hotel: 500 },
  flight: { stops: 0, travelDays: 8, outbound: { departureLocal: '2026-11-03T08:00' }, inbound: { departureLocal: '2026-11-10T14:00' } },
});
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn(() => Promise.resolve({
    scope: { countries: [], destinations: ['AYT'], hotelCount: 0 },
    matchedDestinations: ['AYT'],
    included: { hotelCodes: false, attributes: false },
    facets: EMPTY_FACETS,
  })),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve([])),
  fetchZones: vi.fn(() => Promise.resolve([])),
  // The week an undated Hotel Only search prices (null = keep the default week, which is
  // what every test here asserts against).
  fetchUndatedStay: vi.fn(() => Promise.resolve(null)),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  fetchArrivalAirports: vi.fn(() => Promise.resolve([])),
  fetchDepartureAirports: vi.fn(() => Promise.resolve({ airports: [], filtered: null, cacheHasData: false })),
  fetchPackages: vi.fn(() => Promise.resolve({ hotels: pkgs.current, hasMore: false, destinationStatus: { AYT: { status: pkgs.current.length ? 'FEASIBLE' : 'NOT_FEASIBLE' } }, boardFacets: { AI: pkgs.current.length } })),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));

beforeEach(async () => {
  globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [] }) }));
  const { fetchPackages } = await import('../../api/filters');
  fetchPackages.mockClear();
  pkgs.current = [];
});

const BASE = 'destination=AYT&destinationLabel=Antalya&checkIn=2026-11-03&checkOut=2026-11-10&adults=2&children=0&rooms=1&transport=package';
const crumbs = [{ label: 'Home', path: '/' }, { label: 'Zonvakanties', path: '/zonvakanties' }, { label: 'Turkije', path: '/zonvakanties/turkije' }];
const lastPackageCall = async () => {
  const { fetchPackages } = await import('../../api/filters');
  return fetchPackages.mock.calls.at(-1)?.[0];
};

describe('Results as an SEO landing page', () => {
  it('searches the base query and shows the published H1, intro, main content and trail', async () => {
    const seo = { authored: true, h1: 'Zonvakanties naar Turkije', intro: 'Ontdek Turkije.', content: '## Waarom Turkije\n\nZon en zee.', breadcrumbs: crumbs };
    render(<MemoryRouter initialEntries={['/zonvakanties/turkije']}><Results baseQuery={BASE} seo={seo} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Zonvakanties naar Turkije');
    expect(screen.getByText('Ontdek Turkije.')).toBeTruthy();
    // The main content: closed under Read more, all of it in the page.
    expect(screen.queryByRole('heading', { level: 2, name: 'Waarom Turkije' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /lees meer|read more/i }));
    expect(screen.getByRole('heading', { level: 2, name: 'Waarom Turkije' })).toBeTruthy();
    expect(screen.getByText('Zon en zee.')).toBeTruthy();
    const trail = screen.getByRole('navigation', { name: /breadcrumb|kruimel/i });
    expect(within(trail).getByRole('link', { name: 'Zonvakanties' }).getAttribute('href')).toBe('/zonvakanties');
    expect(within(trail).queryByRole('link', { name: 'Turkije' })).toBeNull();   // the page itself
    await waitFor(async () => expect((await lastPackageCall())?.from).toBe('2026-11-03'));
  });

  it('the address wins over the base query, key by key', async () => {
    render(<MemoryRouter initialEntries={['/zonvakanties/turkije?checkIn=2026-11-05&checkOut=2026-11-12']}><Results baseQuery={BASE} seo={{ breadcrumbs: crumbs }} /></MemoryRouter>);
    await waitFor(async () => expect((await lastPackageCall())?.from).toBe('2026-11-05'));
  });

  it('without published text: the results page\'s own H1 and no SEO text', () => {
    render(<MemoryRouter initialEntries={['/zonvakanties/turkije']}><Results baseQuery={BASE} seo={{ authored: false, h1: 'Automatisch', intro: null, content: null, breadcrumbs: crumbs }} /></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe('Automatisch');
    expect(screen.queryByRole('button', { name: /lees meer|read more/i })).toBeNull();
  });
});

describe('All Inclusive search → hotel page with the All Inclusive meal plan', () => {
  const hotelLink = (container) => container.querySelector('a[href*="/hotel/300"]')?.getAttribute('href') || '';

  it('boards of the All Inclusive family carry board=AI', async () => {
    pkgs.current = [pkg('300')];
    const { container } = render(<MemoryRouter initialEntries={[`/results?${BASE}&boards=AI,UAI,AS,TI`]}><Results /></MemoryRouter>);
    await waitFor(() => expect(hotelLink(container)).toContain('/hotel/300'));
    expect(new URLSearchParams(hotelLink(container).split('?')[1]).get('board')).toBe('AI');
  });

  it('another board, or none, carries no board', async () => {
    pkgs.current = [pkg('300', 'HB')];
    const { container } = render(<MemoryRouter initialEntries={[`/results?${BASE}&boards=HB`]}><Results /></MemoryRouter>);
    await waitFor(() => expect(hotelLink(container)).toContain('/hotel/300'));
    expect(new URLSearchParams(hotelLink(container).split('?')[1]).get('board')).toBeNull();
  });
  it('the All Inclusive door in the search carries board=AI, as on /all-inclusive/turkije', async () => {
    // The All Inclusive theme ticked beside the door already narrows to All Inclusive, so the
    // server reports no door default of its own (no entryApplied).
    pkgs.current = [pkg('300')];
    const { container } = render(<MemoryRouter initialEntries={['/x']}><Results baseQuery={`${BASE}&entry=all_inclusive&hthemes=13`} /></MemoryRouter>);
    await waitFor(() => expect(hotelLink(container)).toContain('/hotel/300'));
    expect(new URLSearchParams(hotelLink(container).split('?')[1]).get('board')).toBe('AI');
  });

  it('a board the traveller picks wins over the door', async () => {
    pkgs.current = [pkg('300', 'HB')];
    const { container } = render(<MemoryRouter initialEntries={[`/results?${BASE}&entry=all_inclusive&boards=HB`]}><Results /></MemoryRouter>);
    await waitFor(() => expect(hotelLink(container)).toContain('/hotel/300'));
    expect(new URLSearchParams(hotelLink(container).split('?')[1]).get('board')).toBeNull();
  });
});
