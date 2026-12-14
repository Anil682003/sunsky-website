// Offers on the results page (Levent, 12 Nov 2026): Early Booking and Child Discount, as a label on
// a card only when the cache says the discount is inside that card's price, and as a sidebar filter
// with the cache's counts, sent on as `offers`. Both products.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';
import { filterDefaults } from './filterDefaults';

vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => vi.fn() }));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
// The page's CMS config (the heading) goes through axios. Answered empty here: unanswered, it
// fails as a network error after the test has finished and is reported against the file.
const axiosPost = vi.fn(() => Promise.resolve({ data: {} }));
vi.mock('../../services/axiosInstance', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: (...a) => axiosPost(...a) },
}));
vi.mock('../../api', () => ({
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
  addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));
vi.mock('../../api/unpricedHotels', () => ({ fetchUnpricedHotels: vi.fn(() => Promise.resolve([])) }));
const EMPTY_FACETS = {
  holiday: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [], beachDistance: [], centreDistance: [],
};
const answers = { packages: [], offerFacets: {} };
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
  fetchPackages: vi.fn((body) => Promise.resolve({
    hotels: answers.packages, hasMore: false,
    destinationStatus: Object.fromEntries(body.destinations.map((d) => [d, { status: 'FEASIBLE' }])),
    boardFacets: {},
    offerFacets: answers.offerFacets,
  })),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));

const row = (code, totalAmount, extra = {}) => ({
  hotelCode: code, totalAmount, totalAmountUnrounded: totalAmount, perPerson: totalAmount / 2,
  boardCode: 'RO', roomType: 'DBL', classification: 'NOR', refundable: true, currency: 'EUR', nightlyBreakdown: [], ...extra,
});
const pkg = (code, total, extra = {}) => ({
  hotelCode: code, destination: 'AYT', sunskyPayableTotal: total, sunskyPayableTotalRounded: Math.ceil(total),
  pricePerPerson: Math.ceil(Math.ceil(total) / 2), currency: 'EUR', board: 'AI', room: 'DBL',
  stay: { checkin: '2026-11-04', checkout: '2026-11-10', nights: 6 }, departureAirport: 'BRU',
  components: { flight: 400, hotel: total - 400 },
  flight: { stops: 0, travelDays: 8, outbound: { departureLocal: '2026-11-03T19:00' }, inbound: { departureLocal: '2026-11-10T10:30' } },
  ...extra,
});
let ROWS;
let FACETS;
beforeEach(() => {
  filterDefaults.allOpen = true;   // these tests drive the filters, not the collapsed start
  ROWS = [];
  answers.packages = [];
  answers.offerFacets = {};
  FACETS = {};
  globalThis.fetch = vi.fn((url, opts) => {
    const u = String(url);
    if (u.includes('/hotels/bulk')) {
      const codes = JSON.parse(opts?.body || '{}').hotelCodes || [];
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: codes.map((c) => ({ hotelCode: c, name: `Hotel ${c}`, images: [] })) }) });
    }
    if (u.endsWith('/contracts/destinations')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ count: 1, destinations: [{ code: 'AYT' }] }) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ nights: 7, count: ROWS.length, total: ROWS.length, results: ROWS, cheapest: ROWS[0] ?? null, hasMore: false, boardFacets: {}, offerFacets: FACETS }) });
  });
});

const HOTEL_ONLY = '/results?destination=AYT&destinationLabel=Antalya&checkIn=2026-12-15&checkOut=2026-12-22&adults=2&children=0&rooms=1&transport=hotel_only';
const PACKAGE = '/results?destination=AYT&destinationLabel=Antalya&checkIn=2026-11-03&checkOut=2026-11-10&adults=2&children=0&rooms=1&transport=package';
const renderAt = (url) => render(<MemoryRouter initialEntries={[url]}><Results /></MemoryRouter>);
const cardOf = async (code) => (await screen.findAllByRole('article'))
  .find((a) => a.querySelector(`a[href*="/hotel/${code}"]`));
const cacheUrls = () => globalThis.fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('/contracts/cheapest'));

describe('labels: only on a card whose price carries the offer', () => {
  it('Hotel only: Vroegboekkorting on the Early Booking card, nothing on the other', async () => {
    ROWS = [row('201', 500, { offers: ['EARLY_BOOKING'] }), row('202', 520)];
    renderAt(HOTEL_ONLY);
    expect((await cardOf('201')).textContent).toMatch(/Vroegboekkorting/);
    expect((await cardOf('202')).textContent).not.toMatch(/Vroegboekkorting|Kinderkorting/);
  });

  it("Flight + Hotel: Kinderkorting from the package's hotel price", async () => {
    answers.packages = [pkg('301', 1100, { offers: ['CHILD_DISCOUNT'] }), pkg('302', 1200)];
    renderAt(PACKAGE);
    expect((await cardOf('301')).textContent).toMatch(/Kinderkorting/);
    expect((await cardOf('302')).textContent).not.toMatch(/Kinderkorting|Vroegboekkorting/);
  });

  it('Extra inbegrepen with the extra itself, both products; no text without the offer', async () => {
    const name = 'Return Speedboat transfer included in the room rate';
    ROWS = [row('211', 900, { offers: ['VALUE_ADDED'], extras: [name] }), row('212', 950, { extras: [name] })];
    const { unmount } = renderAt(HOTEL_ONLY);
    const card = await cardOf('211');
    expect(card.textContent).toMatch(/Extra inbegrepen/);
    expect(card.textContent).toContain(name);
    expect((await cardOf('212')).textContent).not.toContain(name);    // no VALUE_ADDED: never shown
    unmount();
    answers.packages = [pkg('311', 1500, { offers: ['VALUE_ADDED'], extras: ['Free Wifi'] })];
    renderAt(PACKAGE);
    expect((await cardOf('311')).textContent).toMatch(/Extra inbegrepen.*Free Wifi/);
  });
});

describe('the Aanbiedingen filter', () => {
  it("shown with the cache's counts; ticking it asks the cache for offers=EARLY_BOOKING", async () => {
    ROWS = [row('201', 500, { offers: ['EARLY_BOOKING'] })];
    FACETS = { EARLY_BOOKING: 3 };
    renderAt(HOTEL_ONLY);
    const box = await screen.findByLabelText('Vroegboekkorting (3)');
    expect(screen.queryByLabelText(/Kinderkorting/)).toBeNull();   // none in this search
    fireEvent.click(box);
    await waitFor(() => expect(cacheUrls().some((u) => /[?&]offers=EARLY_BOOKING(&|$)/.test(u))).toBe(true));
  });

  it('no offers in the search: no section', async () => {
    ROWS = [row('202', 520)];
    renderAt(HOTEL_ONLY);
    await cardOf('202');
    expect(screen.queryByText('Aanbiedingen')).toBeNull();
  });

  it('?promos= in the link: Flight + Hotel asks the admin with offers', async () => {
    const { fetchPackages } = await import('../../api/filters');
    answers.packages = [pkg('301', 1100, { offers: ['CHILD_DISCOUNT'] })];
    answers.offerFacets = { CHILD_DISCOUNT: 1 };
    renderAt(`${PACKAGE}&promos=CHILD_DISCOUNT,LAST_MINUTE`);
    await cardOf('301');
    expect(fetchPackages.mock.calls.at(-1)[0].offers).toBe('CHILD_DISCOUNT');
    expect((await screen.findByLabelText('Kinderkorting (1)')).checked).toBe(true);
  });
});

describe('room facilities from a theme link (?roomFeatures=)', () => {
  it('Hotel only: the cache is asked for the pool room, every card says so, and it can be unticked', async () => {
    ROWS = [row('221', 1400, { roomType: 'VIL', characteristic: 'PP' })];
    renderAt(`${HOTEL_ONLY}&roomFeatures=PRIVATE_POOL,SWIM_UP`);
    expect((await cardOf('221')).textContent).toMatch(/Privézwembad/);
    const posts = globalThis.fetch.mock.calls.filter(([u]) => String(u).includes('/contracts/cheapest'));
    const bodies = posts.map(([, o]) => (o?.body ? JSON.parse(o.body) : null)).filter(Boolean);
    const sent = bodies.some((b) => JSON.stringify(b.roomFeatures) === '["PRIVATE_POOL"]')
      || cacheUrls().some((u) => /[?&]roomFeatures=PRIVATE_POOL(&|$)/.test(u));
    expect(sent).toBe(true);
    const box = await screen.findByLabelText('Privézwembad');
    expect(box.checked).toBe(true);
  });

  it('Flight + Hotel: the admin is asked with roomFeatures; no label without it', async () => {
    const { fetchPackages } = await import('../../api/filters');
    answers.packages = [pkg('321', 1900)];
    const { unmount } = renderAt(`${PACKAGE}&roomFeatures=HOT_TUB`);
    expect((await cardOf('321')).textContent).toMatch(/Hot tub op de kamer/);
    expect(fetchPackages.mock.calls.at(-1)[0].roomFeatures).toBe('HOT_TUB');
    unmount();
    renderAt(PACKAGE);
    expect((await cardOf('321')).textContent).not.toMatch(/Hot tub op de kamer|Privézwembad/);
  });
});

describe('informational amenities from a theme link (?show=, doc §3 / §9)', () => {
  const withFacilities = () => {
    const base = globalThis.fetch;
    globalThis.fetch = vi.fn((url, opts) => {
      if (String(url).includes('/hotels/bulk')) {
        const codes = JSON.parse(opts?.body || '{}').hotelCodes || [];
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: codes.map((c) => ({
          hotelCode: c, name: `Hotel ${c}`, images: [],
          facilities: c === '231' ? [{ facilityGroupCode: 70, facilityCode: 574, facilityName: 'Sauna' }] : [],
        })) }) });
      }
      return base(url, opts);
    });
  };
  it('names the amenity on a hotel that has it; the other hotel is still shown, without the line', async () => {
    ROWS = [row('231', 900), row('232', 950)];
    withFacilities();
    renderAt(`${HOTEL_ONLY}&show=70:574`);
    await waitFor(async () => expect((await cardOf('231')).textContent).toMatch(/Ook aanwezig: Sauna/));
    expect((await cardOf('232')).textContent).not.toMatch(/Ook aanwezig/);
  });
  it('§9: the price search is the same with and without the amenity', async () => {
    ROWS = [row('231', 900)];
    withFacilities();
    const { unmount } = renderAt(HOTEL_ONLY);
    await cardOf('231');
    const plain = cacheUrls().concat(globalThis.fetch.mock.calls.filter(([u]) => String(u).includes('/contracts/cheapest')).map(([, o]) => o?.body ?? ''));
    unmount();
    withFacilities();
    renderAt(`${HOTEL_ONLY}&show=70:574`);
    await cardOf('231');
    const shown = cacheUrls().concat(globalThis.fetch.mock.calls.filter(([u]) => String(u).includes('/contracts/cheapest')).map(([, o]) => o?.body ?? ''));
    expect(shown).toEqual(plain);
    expect(shown.join(' ')).not.toMatch(/574|show/);
  });
});

describe('Hotel only asks the cache for the selling price (Margin Menu, 16 Nov 2026)', () => {
  it('hotel only: sell=hotel on the cache request; Flight + Hotel never (its margin is the admin\'s)', async () => {
    ROWS = [row('241', 600)];
    const { unmount } = renderAt(HOTEL_ONLY);
    await cardOf('241');
    expect(cacheUrls().length).toBeGreaterThan(0);
    expect(cacheUrls().every((u) => /[?&]sell=hotel(&|$)/.test(u))).toBe(true);
    unmount();
    globalThis.fetch.mockClear();
    answers.packages = [pkg('341', 1100)];
    renderAt(PACKAGE);
    await cardOf('341');
    expect(cacheUrls().some((u) => /sell=hotel/.test(u))).toBe(false);
  });
});
