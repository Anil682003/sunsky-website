// 04B.6.13 (Levent, 24 Dec 2026): a search for one country or one destination shows that place's
// general SEO record ("Alle vakanties"); several places, a theme or no record: the standard heading.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../i18n';
import axiosInstance from '../../services/axiosInstance';
import Results from './Results';
import { __resetGeneralSeo } from './useGeneralSeo';
import { __resetPlacePaths } from '../../utils/seoPlacePaths';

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
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkije' }, { code: 'KR', name: 'Zuid-Korea' }])),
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

const record = (path, h1, extra = {}) => ({
  status: 'OK', authored: true, canonicalPath: path, h1, intro: `Intro ${h1}.`, content: `## Over ${h1}\n\nTekst ${h1}.`, robots: 'index,follow', ...extra,
});
let records;
let asked;
let seoDown;
beforeEach(() => {
  __resetGeneralSeo();
  __resetPlacePaths();
  globalThis.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [] }) }));
  asked = [];
  seoDown = false;
  records = {
    '/alle-vakanties/turkije': record('/alle-vakanties/turkije', 'Vakantie naar Turkije boeken'),
    '/alle-vakanties/egypte': record('/alle-vakanties/egypte', 'Welke vakantieregio in Egypte past bij jou?'),
    '/alle-vakanties/turkije/antalya': record('/alle-vakanties/turkije/antalya', 'Vakantie Antalya'),
    '/alle-vakanties/zuid-korea': { status: 'OK', authored: false, canonicalPath: '/alle-vakanties/zuid-korea', h1: null },
  };
  vi.spyOn(axiosInstance, 'get').mockImplementation((url) => {
    const u = String(url);
    if (u.includes('/website/seo/')) asked.push(decodeURIComponent(u));
    if (u.includes('/website/seo/') && seoDown) return Promise.reject(new Error('Network Error'));
    if (u.includes('/seo/place-paths')) {
      return Promise.resolve({ data: { data: { countries: { TR: 'turkije', EG: 'egypte', KR: 'zuid-korea' }, destinations: { AYT: 'turkije/antalya', BJV: 'turkije/bodrum' }, combined: {} } } });
    }
    if (u.includes('/seo/resolve')) {
      const page = records[decodeURIComponent(u.split('path=')[1])];
      return page ? Promise.resolve({ data: { success: true, data: page } }) : Promise.reject(Object.assign(new Error('404'), { response: { status: 404 } }));
    }
    return Promise.resolve({ data: { success: true, data: [] } });
  });
});
afterEach(async () => { vi.restoreAllMocks(); await i18n.changeLanguage('nl'); });

const STAY = 'checkIn=2027-05-03&checkOut=2027-05-10&adults=2&children=0&rooms=1&transport=package';
const show = (q, props) => render(<MemoryRouter initialEntries={[`/results?${q}&${STAY}`]}><Results {...props} /></MemoryRouter>);
const h1 = () => screen.getByRole('heading', { level: 1 }).textContent;
const settled = () => new Promise((r) => { setTimeout(r, 300); });
const more = () => screen.queryByRole('button', { name: 'Lees meer' });

describe('general SEO text on the results page', () => {
  it('one country: its H1, intro and the main text under "Lees meer"', async () => {
    show('countries=TR');
    await waitFor(() => expect(h1()).toBe('Vakantie naar Turkije boeken'));
    expect(screen.getByText('Intro Vakantie naar Turkije boeken.')).toBeTruthy();
    expect(screen.queryByRole('heading', { level: 2, name: /^Over/ })).toBeNull();
    fireEvent.click(more());
    expect(screen.getByRole('heading', { level: 2, name: 'Over Vakantie naar Turkije boeken' })).toBeTruthy();
  });

  // Levent, 25 Dec 2026: Turkey and Egypt searched from the homepage kept the general heading.
  it.each([
    ['TR', 'Turkije', 'Vakantie naar Turkije boeken'],
    ['EG', 'Egypte', 'Welke vakantieregio in Egypte past bij jou?'],
  ])('the homepage search, which names the country twice (%s)', async (code, label, title) => {
    show(`destination=${code}&destinationLabel=${label}&countries=${code}`);
    await waitFor(() => expect(h1()).toBe(title));
    expect(screen.getByText(`Intro ${title}.`)).toBeTruthy();
    expect(more()).toBeTruthy();
  });

  it('two countries from the homepage: no text of either', async () => {
    show('destination=TR&destinationLabel=2%20landen&countries=TR,EG');
    await settled();
    expect(h1()).toBe('Ontdek onze vakanties');
    expect(more()).toBeNull();
  });

  it('one destination: its own text, not its country\'s', async () => {
    show('destinations=AYT&destinationLabel=Antalya');
    await waitFor(() => expect(h1()).toBe('Vakantie Antalya'));
    expect(screen.queryByText(/Turkije boeken/)).toBeNull();
  });

  it('several destinations: no text of either', async () => {
    show('destinations=AYT,BJV');
    await settled();
    expect(h1()).toBe('Ontdek onze vakanties');
    expect(more()).toBeNull();
    expect(asked).toEqual([]);
  });

  it('no published record: a heading that names the place', async () => {
    show('countries=KR');
    await waitFor(() => expect(asked.some((u) => u.includes('zuid-korea'))).toBe(true));
    await settled();
    expect(h1()).toBe('Ontdek onze vakanties in Zuid-Korea');
    expect(more()).toBeNull();
  });

  it('a holiday type keeps its own heading; "Alle vakanties" is the general one', async () => {
    const { unmount } = show('holidayType=zonvakanties&destinationLabel=Zonvakanties&countries=TR');
    await settled();
    expect(h1()).toBe('Ontdek onze zonvakanties in Turkije');
    expect(asked.some((u) => u.includes('resolve'))).toBe(false);
    unmount();
    show('holidayType=alle-vakanties&destinationLabel=Alle%20vakanties&countries=TR');
    await waitFor(() => expect(h1()).toBe('Vakantie naar Turkije boeken'));
  });

  it('a landing page keeps its own published text', async () => {
    show('countries=TR', { baseQuery: `countries=TR&${STAY}`, seo: record('/zonvakanties/turkije', 'Zonvakanties Turkije') });
    await settled();
    expect(h1()).toBe('Zonvakanties Turkije');
    expect(asked.some((u) => u.includes('resolve'))).toBe(false);
  });

  it('English: the standard English heading, as the records are Dutch', async () => {
    await i18n.changeLanguage('en');
    show('countries=TR');
    await settled();
    expect(h1()).toMatch(/^Discover our holidays in /);
    expect(asked.some((u) => u.includes('resolve'))).toBe(false);
  });

  it('the text service is down: the page works with the standard heading', async () => {
    seoDown = true;
    show('countries=TR');
    await waitFor(() => expect(asked.length).toBeGreaterThan(0));
    await settled();
    expect(h1()).toBe('Ontdek onze vakanties in Turkije');
  });
});
