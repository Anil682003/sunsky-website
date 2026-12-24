// The acceptance points of 23 Dec 2026 on the results page (Levent, 04C-D.06, 17, 19, 20).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import Results from './Results';
import { chooseIn, sortMenu } from '../../test/selectMenu';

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
const answers = { byDest: {} };   // destination → { hotels, status }
const pkg = (code, dest, total, extra = {}) => ({
  hotelCode: code, destination: dest, sunskyPayableTotal: total, sunskyPayableTotalRounded: Math.ceil(total), pricePerPerson: Math.ceil(Math.ceil(total) / 2),
  currency: 'EUR', board: 'AI', room: 'DBL', stay: { checkin: '2026-11-04', checkout: '2026-11-10', nights: 6 }, departureAirport: 'BRU',
  components: { flight: 400, hotel: total - 400 },
  flight: { stops: 0, travelDays: 8, outbound: { departureLocal: '2026-11-03T19:00' }, inbound: { departureLocal: '2026-11-10T10:30' } },
  ...extra,
});
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn((scope) => Promise.resolve({
    scope: { countries: scope.countries ?? [], destinations: scope.destinations ?? [], hotelCount: 0 },
    matchedDestinations: answers.matched ?? (scope.destinations?.length ? scope.destinations : ['AYT', 'IST', 'ADB', 'DLM', 'BJV']),
    included: { hotelCodes: false, attributes: false },
    facets: EMPTY_FACETS,
  })),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve(answers.cities || [])),
  fetchZones: vi.fn(() => Promise.resolve([])),
  // The week an undated Hotel Only search prices (null = keep the default week, which is
  // what every test here asserts against).
  fetchUndatedStay: vi.fn(() => Promise.resolve(null)),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  fetchArrivalAirports: vi.fn(() => Promise.resolve([])),
  fetchDepartureAirports: vi.fn(() => Promise.resolve({ airports: [], filtered: null, cacheHasData: false })),
  fetchHotelOrder: vi.fn((codes) => Promise.resolve(answers.order.filter((c) => codes.includes(c)))),
  fetchPackages: vi.fn((body) => {
    // A group holding a destination in answers.hang never answers at all: the state UI-25
    // is about, where one destination is still being calculated while another has replied.
    if (body.destinations.some((d) => answers.hang?.includes(d))) return new Promise(() => {});
    // A group holding a destination listed in answers.fail does not answer (a timeout).
    if (body.destinations.some((d) => answers.fail?.includes(d))) {
      return Promise.reject(Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' }));
    }
    const hotels = body.destinations.flatMap((d) => answers.byDest[d]?.hotels || [])
      .filter((h) => !body.hotelCodes || body.hotelCodes.includes(h.hotelCode))
      .sort((a, b) => a.sunskyPayableTotal - b.sunskyPayableTotal);
    const page = body.page || 1;
    const size = body.hotelCodes ? 100 : 2;
    return Promise.resolve({
      hotels: hotels.slice((page - 1) * size, page * size), hasMore: hotels.length > page * size,
      destinationStatus: Object.fromEntries(body.destinations.map((d) => [d, { status: answers.byDest[d]?.status || 'NOT_FEASIBLE', ...(answers.byDest[d]?.reason ? { reason: answers.byDest[d].reason } : {}) }])),
      boardFacets: {},
      ...(page === 1 ? { resultHotelCodes: hotels.map((h) => h.hotelCode), priceRange: { min: Math.min(...hotels.map((h) => h.sunskyPayableTotal)), max: Math.max(...hotels.map((h) => h.sunskyPayableTotal)) } } : {}),
      ...(answers.entryApplied ? { entryApplied: answers.entryApplied } : {}),
    });
  }),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));

const info = {};
beforeEach(async () => {
  answers.byDest = {};
  answers.order = [];
  answers.cities = undefined;
  globalThis.fetch = vi.fn((url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(String(url).includes('/hotels/bulk')
      ? { data: Object.entries(info).map(([hotelCode, h]) => ({ hotelCode, images: [], facilities: [], ...h })) }
      : { data: [], results: [], hasMore: false }),
  }));
  const api = await import('../../api/filters');
  api.fetchPackages.mockClear();
  api.fetchHotelOrder.mockClear();
});
afterEach(() => { for (const k of Object.keys(info)) delete info[k]; });
const api = () => import('../../api/filters');
const cards = () => screen.queryAllByRole('article');
const codesOnScreen = () => cards().map((c) => /\/hotel\/(\w+)/.exec(within(c).getAllByRole('link').map((a) => a.getAttribute('href')).join(' '))?.[1]);
const renderAt = (q, props) => render(<MemoryRouter initialEntries={[`/results${q}`]}><Results {...props} /></MemoryRouter>);
const DATED = '?destination=AYT&destinationLabel=Antalya&checkIn=2027-05-03&checkOut=2027-05-10&adults=2&children=0&rooms=1&transport=package';
const HOTELS = ['11', '12', '13', '14', '15'].map((c, i) => pkg(c, 'AYT', 1000 + i * 100));

describe('04C-D.17: name, star and distance sorts cover the whole search', () => {
  it('"Stars: 5 to 1" opens with the five-star hotel that was on a later page', async () => {
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    answers.order = ['15', '13', '11', '12', '14'];
    const user = userEvent.setup();
    renderAt(DATED);
    await waitFor(() => expect(cards()).toHaveLength(2));   // the first page holds the two cheapest
    await chooseIn(user, sortMenu(), 'stars_desc');
    await waitFor(() => expect(codesOnScreen()).toEqual(['15', '13', '11', '12', '14']));
    const { fetchHotelOrder, fetchPackages } = await api();
    expect(fetchHotelOrder.mock.calls[0].slice(0, 2)).toEqual([['11', '12', '13', '14', '15'], 'stars_desc']);
    // Only the hotels not loaded yet are asked for.
    expect(fetchPackages.mock.calls.at(-1)[0].hotelCodes).toEqual(['15', '13', '14']);
  });

  it('without that order (an older admin) the loaded hotels show as before', async () => {
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    const { fetchHotelOrder } = await api();
    fetchHotelOrder.mockImplementationOnce(() => Promise.reject(new Error('404')));
    const user = userEvent.setup();
    renderAt(DATED);
    await waitFor(() => expect(cards()).toHaveLength(2));
    await chooseIn(user, sortMenu(), 'stars_desc');
    await waitFor(() => expect(fetchHotelOrder).toHaveBeenCalled());
    await waitFor(() => expect(codesOnScreen().sort()).toEqual(['11', '12']));
  });
});

describe('04C-D.06: a refresh or Back keeps the search as it was left', () => {
  it('the sort and the departure airports return', async () => {
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    const user = userEvent.setup();
    const first = renderAt(DATED);
    await waitFor(() => expect(cards()).toHaveLength(2));
    await chooseIn(user, sortMenu(), 'price_desc');
    await waitFor(async () => expect((await api()).fetchPackages.mock.calls.at(-1)[0].sortBy).toBe('price_desc'));
    first.unmount();
    (await api()).fetchPackages.mockClear();
    renderAt(DATED);                       // the same history entry, loaded again
    await waitFor(() => expect(cards()).toHaveLength(2));
    const asked = (await api()).fetchPackages.mock.calls.map((c) => c[0].sortBy);
    expect(asked).toEqual(['price_desc']);
  });

  it('the dates and the party return; dates now past do not', async () => {
    const fetchParams = { checkIn: '2027-06-01', checkOut: '2027-06-08', adults: '3', children: '1', rooms: '1', childAges: '7', childDobs: '', occupancy: '' };
    const { readSearchState, writeSearchState } = await import('./searchState');
    writeSearchState({ fetchParams, filters: { sortBy: 'price_asc', transport: 'package', origins: ['BRU', 'DUS'] }, band: null, undated: false });
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    renderAt(DATED);
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect((await api()).fetchPackages.mock.calls[0][0]).toMatchObject({ from: '2027-06-01', travelDays: '8', adults: '3', children: '1', childAges: '7', origins: 'BRU,DUS' });
    expect(readSearchState('2027-06-02')).toBeNull();
  });
});

describe('04C-D.19: a budget outside the prices of the search', () => {
  it('stays in the box with the permitted range, and changes no results', async () => {
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    const user = userEvent.setup();
    renderAt(DATED);
    await waitFor(() => expect(cards()).toHaveLength(2));
    const before = (await api()).fetchPackages.mock.calls.length;
    const max = screen.getAllByLabelText('Maximumprijs').find((el) => el.type === 'number');
    await user.type(max, '200{Enter}');
    const said = await screen.findByText(/Geen reizen voor dit budget/);
    expect(said.textContent).toMatch(/1\.000/);
    expect(max.value).toBe('200');
    await new Promise((r) => setTimeout(r, 700));
    expect((await api()).fetchPackages.mock.calls).toHaveLength(before);
    await user.clear(max);
    await user.type(max, '1250{Enter}');
    await waitFor(() => expect(screen.queryByText(/Geen reizen voor dit budget/)).toBeNull());
    await waitFor(async () => expect((await api()).fetchPackages.mock.calls.at(-1)[0].maxPrice).toBe(1250));
  });
});

describe('04C-D.20 / 04C-D.07: the words of a departure airport page', () => {
  const seo = { authored: true, h1: 'Vakanties vanaf Maastricht', intro: 'Vergelijk pakketreizen vanaf Maastricht.', content: '', breadcrumbs: [{ label: 'Home', path: '/' }, { label: 'Vakanties vanaf Maastricht' }] };
  const page = { baseQuery: 'transport=package&origin=MST&destination=AYT', seo };
  afterEach(() => i18n.changeLanguage('nl'));

  it('show for its own airport, and make way when the visitor flies from another one', async () => {
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    const first = renderAt('', page);
    expect(await screen.findByRole('heading', { level: 1, name: 'Vakanties vanaf Maastricht' })).toBeInTheDocument();
    first.unmount();
    const { writeSearchState } = await import('./searchState');
    const kept = window.history.state.sunskyResults;
    writeSearchState({ ...kept, filters: { ...kept.filters, origins: ['DUS'] } });
    renderAt('', page);
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1.textContent).toMatch(/vanaf D.sseldorf$/);
    expect(screen.queryByText(/Maastricht/)).toBeNull();
  });

  it('an English visitor gets the standard English heading', async () => {
    await i18n.changeLanguage('en');
    answers.byDest.AYT = { status: 'FEASIBLE', hotels: HOTELS };
    renderAt('', page);
    const h1 = await screen.findByRole('heading', { level: 1 });
    expect(h1.textContent).toMatch(/^Discover our holidays.* from Maastricht$/);
    expect(screen.queryByText(/pakketreizen/)).toBeNull();
  });
});
