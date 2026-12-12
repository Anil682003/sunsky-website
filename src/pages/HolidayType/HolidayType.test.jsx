import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import i18n from '../../i18n';
import HolidayType from './HolidayType';

// A card is a button that navigates rather than a link, so where it goes is only observable by
// clicking it. The router itself stays real; only the navigate call is captured.
const navigated = [];
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, useNavigate: () => (to) => navigated.push(to) };
});

/**
 * A holiday type page (/holidays/zonvakanties): a grid of places, each searching its own. Its
 * "Show all" searches every place on the page at once, whichever of the two sources filled the
 * grid: the dashboard's picks for this type, or the countries linked to it.
 */

let typeData;
let cms;
let allCountries;
let cityRows;
let scopeData;
// The canonical landing pages of the cards' places (utils/seoPlacePaths): none known by default.
let landingPaths = {};
vi.mock('../../utils/seoPlacePaths', () => ({
  useLandingPaths: () => (slug, d) => (landingPaths[d.code] ? `/${slug}/${landingPaths[d.code]}` : null),
}));
vi.mock('../../api', () => ({
  useHolidayTypeCountries: () => ({ execute: vi.fn(), data: typeData, loading: false, error: null }),
  useHolidayTypeScope: () => ({ execute: vi.fn(), data: scopeData, loading: false, error: null }),
  useHomepageConfig: () => ({ data: cms }),
  useCountries: () => ({ data: allCountries }),
  fetchCityImages: vi.fn(() => Promise.resolve(cityRows)),
}));

const renderPage = (slug = 'zonvakanties') => render(
  <MemoryRouter initialEntries={[`/holidays/${slug}`]}>
    <Routes>
      <Route path="/holidays/:slug" element={<HolidayType />} />
    </Routes>
  </MemoryRouter>
);
const showAll = () => screen.queryByRole('link', { name: /zoek in alle bestemmingen/i });
const query = (link) => new URL(link.getAttribute('href'), 'https://example.test').searchParams;

beforeAll(() => i18n.changeLanguage('nl'));
beforeEach(() => {
  typeData = {
    holidayType: { id: 1, name: 'Zonvakanties', slug: 'zonvakanties' },
    countries: [
      { id: 7, code: 'TR', isoCode: 'TR', name: 'Turkije' },   // Geo Data's own name
      { id: 9, code: 'NY', isoCode: 'CY', name: 'Cyprus' },
    ],
  };
  cms = null;
  allCountries = [];
  cityRows = [];
  // No scope by default, so the existing cases keep asserting the countries fallback.
  scopeData = null;
  navigated.length = 0;
  landingPaths = {};
});

describe('HolidayType city cards', () => {
  // The Stedentrips page: cities the dashboard picked, each with a photo uploaded in Geo Data.
  beforeEach(() => {
    cms = {
      featuredHolidayTypes: [{
        holidayTypeId: 1,
        title: 'Zonvakanties',
        destinations: [
          { type: 'city', code: 'BCN', name: 'Barcelona', countryName: 'Spanje' },
          { type: 'city', code: 'ROE', name: 'Rome', countryName: 'Italië' },
        ],
      }],
    };
    allCountries = [
      { id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje', flagUrl: 'https://flagcdn.com/es.svg' },
      { id: 2, code: 'IT', isoCode: 'IT', name: 'Italië', flagUrl: 'https://flagcdn.com/it.svg' },
    ];
    cityRows = [{ code: 'BCN', name: 'Barcelona', imageUrl: 'https://assets.test/geo/bcn.png' }];
  });

  it("shows the photo uploaded for the city in Geo Data", async () => {
    renderPage();
    const photo = await screen.findByRole('img', { name: 'Barcelona' });
    expect(photo).toHaveAttribute('src', 'https://assets.test/geo/bcn.png');
  });

  it("never shows a city with its country's flag, photo or not", async () => {
    const { container } = renderPage();
    await screen.findByRole('img', { name: 'Barcelona' });
    // Rome has no photo: it gets the plain drawn card, not Italy's flag.
    expect(container.querySelectorAll('img[src*="flagcdn"]')).toHaveLength(0);
  });
});

describe('HolidayType "Show all"', () => {
  it('falls back to every linked country, by its Hotelbeds code, when the type resolves to nowhere', () => {
    scopeData = { destinations: [], zones: [], hotelCodes: [] };
    renderPage();
    const link = showAll();
    expect(link).toBeInTheDocument();
    // Cyprus is NY to the results page, not its ISO code.
    expect(query(link).get('countries')).toBe('NY,TR');
    // Places only: the holiday type does not travel as a filter.
    expect(query(link).has('themes')).toBe(false);
  });

  it("searches the dashboard's picks when the type has them", () => {
    cms = {
      featuredHolidayTypes: [{
        holidayTypeId: 1,
        title: 'Zonvakanties',
        destinations: [
          { type: 'city', code: 'TFS', name: 'Tenerife', countryName: 'Spain' },
          { type: 'country', code: 'GR', name: 'Greece' },
        ],
      }],
    };
    scopeData = { destinations: [], zones: [], hotelCodes: [] };
    renderPage();
    expect(query(showAll()).get('destinations')).toBe('TFS');
    expect(query(showAll()).get('countries')).toBe('GR');
  });

  it('shows no button when the page has no places', () => {
    typeData = { holidayType: { id: 1, name: 'Zonvakanties' }, countries: [] };
    renderPage();
    expect(showAll()).toBeNull();
  });
});

/**
 * "Show all" searches the type's SCOPE, not the countries on the page (UI-19, Ch1 §12B.1).
 *
 * The grid lists countries, and a country is listed when any destination inside it carries the
 * type. So the old link searched Turkey entire for a category that might be two Turkish resorts.
 */
describe('HolidayType "Show all" uses the type scope', () => {
  it('searches the type by name (the results page looks its places up), not the countries on the page', () => {
    scopeData = { destinations: ['AYT', 'BJV'], zones: [], hotelCodes: [] };
    renderPage();
    const p = query(showAll());
    expect(p.get('holidayType')).toBeTruthy();
    // No places in the link, so nothing opens ticked in the Where filter (Levent 23 Oct).
    expect(p.get('destinations')).toBeNull();
    // Turkey and Cyprus are the country cards. Searching those is the wider question.
    expect(p.get('countries')).toBeNull();
  });

  it('carries the category as geography, never as a themes filter', () => {
    // A type linked at country or destination level sits on no hotel, so themes= intersects
    // to nothing and the results page comes back empty.
    scopeData = { destinations: ['AYT'], zones: [], hotelCodes: [] };
    renderPage();
    const p = query(showAll());
    expect(p.get('themes')).toBeNull();
    expect(p.get('transport')).toBe('package');
  });

  it('a type linked only at zone level still gets a Show all by name', () => {
    scopeData = { destinations: [], zones: [{ destination: 'AYT', zone: 'BEL' }], hotelCodes: [] };
    renderPage();
    expect(query(showAll()).get('holidayType')).toBeTruthy();
    expect(query(showAll()).get('zones')).toBeNull();
  });

  it('links by type before the scope has answered, never with countries preselected (Levent 23 Oct)', () => {
    scopeData = null;
    renderPage();
    const p = query(showAll());
    expect(p.get('holidayType')).toBeTruthy();
    expect(p.get('countries')).toBeNull();
  });

  it('falls back when the type resolves to nowhere', () => {
    scopeData = { destinations: [], zones: [], hotelCodes: [] };
    renderPage();
    expect(query(showAll()).get('countries')).toBe('NY,TR');
  });
});

/**
 * The cards on the page, and what each one searches (UI-19, Ch1 §12B.1, §12B.4).
 *
 * A card is a geographic choice: it keeps the category and adds that place. How the category
 * travels depends on what the category IS. A type the dashboard links to countries is a filter
 * the catalogue can answer, so it travels as `themes=`, and countries=ES with themes=2 is
 * Spain's city trips rather than Spain entire. Last Minute and All Inclusive are not that: they
 * are a departure window and a board, linked to no country, and `themes=` for them matches no
 * hotel at all. They travel as the door they are.
 */
describe('HolidayType cards: a place, with the category still applied', () => {
  // A card is a real link (crawlable, SEO §13): where it goes is its href.
  const cards = () => screen.queryAllByRole('link').filter((b) => b.querySelector('h3'));
  const cardNamed = (name) => cards().find((b) => b.querySelector('h3').textContent === name);
  let opened = null;
  const openCard = (name) => { opened = cardNamed(name).getAttribute('href'); };
  const went = () => new URL(opened, 'https://example.test').searchParams;

  it('keeps the category on a country card, so Spain is not searched entire', () => {
    typeData = {
      holidayType: { id: 2, name: 'Stedentrips', slug: 'stedentrips' },
      countries: [{ id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' }],
    };
    renderPage('stedentrips');
    openCard('Spanje');
    // themes= resolves through the countries and destinations the type is linked to, so this is
    // Spain's city-trip destinations rather than all 8,000 Spanish hotels.
    expect(went().get('countries')).toBe('ES');
    expect(went().get('themes')).toBe('2');
    expect(went().get('transport')).toBe('package');
  });

  it('lists every active country for a door, instead of dead-ending', () => {
    // All Inclusive is linked to no country by design: it is a board, not a place.
    typeData = { holidayType: { id: 13, name: 'All Inclusive', slug: 'all-inclusive' }, countries: [] };
    allCountries = [
      { id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' },
      { id: 2, code: 'TR', isoCode: 'TR', name: 'Turkije' },
    ];
    renderPage('all-inclusive');
    expect(cards().map((b) => b.querySelector('h3').textContent)).toEqual(['Spanje', 'Turkije']);
    expect(screen.queryByText(/nog geen bestemmingen/i)).toBeNull();
  });

  it('a type that is neither a door nor linked to a country still says so plainly', () => {
    // Adults only is a hotel attribute. Nothing the page could link to would be that category,
    // so an honest empty state beats a grid of countries that are not it.
    typeData = { holidayType: { id: 30, name: 'Adults Only', slug: 'adults-only' }, countries: [] };
    allCountries = [{ id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' }];
    renderPage('adults-only');
    expect(cards()).toHaveLength(0);
    expect(screen.getByText('Nog geen bestemmingen')).toBeInTheDocument();
  });

  it('a theme with a feature rule and no places lists every country, searched by the rule', () => {
    // Family (Levent 10 Nov): no countries linked; the rule set in GeoData → Holiday Types is the theme.
    const search = { criteria: [{ filterKey: 'kids', value: 340 }, { filterKey: 'kids', value: 385 }], match: 'any', excludeAdultsOnly: true };
    typeData = { holidayType: { id: 11, name: 'Familievakanties', slug: 'familievakanties', search }, countries: [] };
    scopeData = { destinations: [], zones: [], hotelCodes: [] };
    allCountries = [{ id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' }, { id: 2, code: 'TR', isoCode: 'TR', name: 'Turkije' }];
    renderPage('familievakanties');
    expect(cards().map((b) => b.querySelector('h3').textContent)).toEqual(['Spanje', 'Turkije']);
    openCard('Turkije');
    expect(went().get('countries')).toBe('TR');
    expect(went().get('any')).toBe('kids:340;kids:385');
    expect(went().get('excludeAdultsOnly')).toBe('1');
    expect(went().get('themes')).toBeNull();
    const all = query(showAll());
    expect(all.get('any')).toBe('kids:340;kids:385');
    expect(all.get('holidayType')).toBeNull();
    expect(all.get('countries')).toBeNull();
  });

  it('a type with places and a rule keeps its places and adds the rule', () => {
    typeData.holidayType.search = { criteria: [{ filterKey: 'segments', value: 81 }], match: 'all' };
    renderPage();
    openCard('Turkije');
    expect(went().get('countries')).toBe('TR');
    expect(went().get('themes')).toBe('1');
    expect(went().get('segments')).toBe('81');
  });

  it("a door's card carries the door, never a themes filter that matches no hotel", () => {
    typeData = { holidayType: { id: 13, name: 'All Inclusive', slug: 'all-inclusive' }, countries: [] };
    allCountries = [{ id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' }];
    renderPage('all-inclusive');
    openCard('Spanje');
    expect(went().get('countries')).toBe('ES');
    expect(went().get('entry')).toBe('all_inclusive');
    // themes=13 matches no hotel at all, so sending it here would empty the search.
    expect(went().get('themes')).toBeNull();
  });

  it("carries the door on \"Toon alles\" too, for a type with no geography of its own", () => {
    typeData = { holidayType: { id: 12, name: 'Last Minute', slug: 'last-minute' }, countries: [] };
    allCountries = [{ id: 1, code: 'ES', isoCode: 'ES', name: 'Spanje' }];
    renderPage('last-minute');
    const p = query(showAll());
    // By type, never a preselected country list; the results page searches everywhere.
    expect(p.get('holidayType')).toBe('last-minute');
    expect(p.get('countries')).toBeNull();
    expect(p.get('entry')).toBe('last_minute');
    expect(p.get('themes')).toBeNull();
  });

  it('shows the grid rather than the empty state while the countries are still coming', () => {
    typeData = { holidayType: { id: 12, name: 'Last Minute', slug: 'last-minute' }, countries: [] };
    allCountries = null;   // the request has not landed
    renderPage('last-minute');
    expect(screen.queryByText(/nog geen bestemmingen/i)).toBeNull();
    expect(cards()).toHaveLength(0);
  });
});

/** §12B.1: these pages navigate. They never price. */
describe('HolidayType prices and dates', () => {
  it('shows no price anywhere, because a category has no one price', () => {
    const { container } = renderPage();
    expect(container.textContent).not.toMatch(/€/);
    expect(container.textContent).not.toMatch(/\bvanaf\b/i);
  });

  it('puts no date in a link, however the type is named', () => {
    // "Zonvakanties 2027" is a title, not a departure window: a year in it must not quietly
    // become a date on the search.
    typeData = {
      holidayType: { id: 1, name: 'Zonvakanties 2027', slug: 'zonvakanties' },
      countries: [{ id: 7, code: 'TR', isoCode: 'TR', name: 'Turkije' }],
    };
    renderPage();
    const p = query(showAll());
    expect(p.get('checkIn')).toBeNull();
    expect(p.get('checkOut')).toBeNull();
    expect([...p.keys()].some((k) => /date|month|year/i.test(k))).toBe(false);
    // The title travels as the label, which may say 2027; nothing else in the link does.
    p.delete('destinationLabel');
    expect(p.toString()).not.toMatch(/2027/);
  });
});

/**
 * The landing page at /zonvakanties (Levent, 9 Dec 2026): SeoLanding renders this page with the
 * resolved SEO page. A published SEO page leads the banner with its H1 and intro and puts its
 * main content below the cards; an automatic one (no published row) changes nothing.
 */
describe('as the holiday type landing page', () => {
  const renderLanding = (seo) => render(
    <MemoryRouter initialEntries={['/zonvakanties']}>
      <Routes>
        <Route path="/:a" element={<HolidayType slug="zonvakanties" seo={seo} />} />
      </Routes>
    </MemoryRouter>
  );

  it('shows the published H1, intro and main content, the content after the cards', () => {
    renderLanding({
      authored: true,
      h1: 'Ontdek de mooiste zonvakanties',
      intro: 'Geniet van zon, zee en ontspanning.',
      content: '## Populaire bestemmingen\n\nTurkije biedt prachtige stranden.',
    });
    expect(screen.getByRole('heading', { level: 1, name: 'Ontdek de mooiste zonvakanties' })).toBeInTheDocument();
    expect(screen.getByText('Geniet van zon, zee en ontspanning.')).toBeInTheDocument();
    const h2 = screen.getByRole('heading', { level: 2, name: 'Populaire bestemmingen' });
    expect(screen.getByText('Turkije biedt prachtige stranden.').tagName).toBe('P');
    const card = screen.getByRole('link', { name: /Turkije/ });
    // The content comes after the destination cards in the page.
    expect(card.compareDocumentPosition(h2) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps its own heading and shows no SEO text when no published SEO page is behind it', () => {
    renderLanding({ authored: false, h1: 'Zonvakanties', intro: null, content: null });
    expect(screen.queryByRole('heading', { level: 1, name: 'Zonvakanties' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
  });

  it('works without the SEO page at all (the old route param)', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });
});

/** Levent, 10 Dec 2026: a card whose place has an SEO landing page links to that page. */
describe('HolidayType cards → the canonical landing page', () => {
  it('links a card to /<type>/<place> when the place has one, else to its search', () => {
    landingPaths = { TR: 'turkije' };
    renderPage();
    const hrefOf = (name) => screen.queryAllByRole('link').find((a) => a.querySelector('h3')?.textContent === name)?.getAttribute('href');
    expect(hrefOf('Turkije')).toBe('/zonvakanties/turkije');
    expect(hrefOf('Cyprus')).toMatch(/^\/results\?/);
  });
});

/** Levent, 11-12 Dec 2026: six cards, twelve after "Toon meer", the rest as text links; all in the page. */
describe('HolidayType: six cards, then Toon meer', () => {
  const nine = Array.from({ length: 9 }, (_, i) => ({ id: i + 1, code: `C${i}`, isoCode: `C${i}`, name: `Land ${i + 1}` }));
  const visibleNames = () => screen.queryAllByRole('link').map((a) => a.querySelector('h3')?.textContent).filter(Boolean);

  it('shows the first six in order; the rest stay in the page as links, hidden', () => {
    typeData = { holidayType: { id: 1, name: 'Zonvakanties', slug: 'zonvakanties' }, countries: nine };
    const { container } = renderPage();
    expect(visibleNames()).toEqual(['Land 1', 'Land 2', 'Land 3', 'Land 4', 'Land 5', 'Land 6']);
    const hidden = [...container.querySelectorAll('a[hidden]')];
    expect(hidden.map((a) => a.querySelector('h3').textContent)).toEqual(['Land 7', 'Land 8', 'Land 9']);
    expect(hidden.every((a) => a.getAttribute('href'))).toBe(true);
  });

  it('opens and closes the rest on the page; the search-all link stays at the top', () => {
    typeData = { holidayType: { id: 1, name: 'Zonvakanties', slug: 'zonvakanties' }, countries: nine };
    renderPage();
    const more = screen.getByRole('button', { name: 'Toon meer' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(visibleNames()).toHaveLength(9);
    expect(screen.getByRole('button', { name: 'Toon minder' }).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Toon minder' }));
    expect(visibleNames()).toHaveLength(6);
    expect(showAll()).toBeTruthy();
  });

  it('twelve cards at most; every other place a text link to the same page, in the page from the start', () => {
    const fifteen = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, code: `C${i}`, isoCode: `C${i}`, name: `Land ${String(i + 1).padStart(2, '0')}` }));   // A–Z = this order
    typeData = { holidayType: { id: 1, name: 'Zonvakanties', slug: 'zonvakanties' }, countries: fifteen };
    const { container } = renderPage();
    const cardsInPage = [...container.querySelectorAll('a h3')].map((h) => h.textContent);
    expect(cardsInPage).toEqual(fifteen.slice(0, 12).map((c) => c.name));
    const list = container.querySelector('ul[aria-label="Meer bestemmingen"]');
    expect(list.hidden).toBe(true);
    const textLinks = [...list.querySelectorAll('a')];
    expect(textLinks.map((a) => a.textContent)).toEqual(['Land 13', 'Land 14', 'Land 15']);
    expect(textLinks.every((a) => a.getAttribute('href'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Toon meer' }));
    expect(visibleNames()).toHaveLength(12);
    expect(list.hidden).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Toon minder' }));
    expect(visibleNames()).toHaveLength(6);
    expect(list.hidden).toBe(true);
  });

  it('no button with six cards or fewer', () => {
    typeData = { holidayType: { id: 1, name: 'Zonvakanties', slug: 'zonvakanties' }, countries: nine.slice(0, 6) };
    renderPage();
    expect(screen.queryByRole('button', { name: /toon meer/i })).toBeNull();
  });
});

/** Levent, 11 Dec 2026: Geo Data's Popular order first, then the rest A–Z (e.g. /vroegboekvakanties). */
describe('HolidayType: country cards in Popular order', () => {
  const visibleNames = () => screen.queryAllByRole('link').map((a) => a.querySelector('h3')?.textContent).filter(Boolean);
  const linked = [
    { id: 1, code: 'NY', isoCode: 'CY', name: 'Cyprus' },
    { id: 2, code: 'EG', isoCode: 'EG', name: 'Egypte' },
    { id: 3, code: 'GR', isoCode: 'GR', name: 'Griekenland' },
    { id: 4, code: 'IT', isoCode: 'IT', name: 'Italië' },
    { id: 5, code: 'PT', isoCode: 'PT', name: 'Portugal' },
    { id: 6, code: 'ES', isoCode: 'ES', name: 'Spanje' },
    { id: 7, code: 'TN', isoCode: 'TN', name: 'Tunesië' },
    { id: 8, code: 'TR', isoCode: 'TR', name: 'Turkije' },
  ];
  const geo = [
    { code: 'TR', isoCode: 'TR', name: 'Turkije', popular: true, popularOrder: 1 },
    { code: 'ES', isoCode: 'ES', name: 'Spanje', popular: true, popularOrder: 2 },
    { code: 'GR', isoCode: 'GR', name: 'Griekenland', popular: true, popularOrder: 3 },
    { code: 'PT', isoCode: 'PT', name: 'Portugal', popular: true, popularOrder: 4 },
    { code: 'EG', isoCode: 'EG', name: 'Egypte', popular: true, popularOrder: 5 },
    { code: 'IT', isoCode: 'IT', name: 'Italië', popular: true, popularOrder: 5 },
    { code: 'NY', isoCode: 'CY', name: 'Cyprus', popular: false, popularOrder: null },
    { code: 'TN', isoCode: 'TN', name: 'Tunesië', popular: false, popularOrder: null },
  ];

  it('orders the linked countries by Popular order, then the others alphabetically', () => {
    typeData = { holidayType: { id: 9, name: 'Vroegboekvakanties', slug: 'vroegboekvakanties' }, countries: linked };
    allCountries = geo;
    const { container } = renderPage('vroegboekvakanties');
    expect(visibleNames()).toEqual(['Turkije', 'Spanje', 'Griekenland', 'Portugal', 'Egypte', 'Italië']);
    expect([...container.querySelectorAll('a[hidden]')].map((a) => a.querySelector('h3').textContent))
      .toEqual(['Cyprus', 'Tunesië']);
  });

  it('keeps the CMS-picked order where the dashboard chose the destinations', () => {
    allCountries = geo;
    cms = {
      featuredHolidayTypes: [{
        holidayTypeId: 1,
        title: 'Zonvakanties',
        destinations: [
          { type: 'country', code: 'ES', name: 'Spanje' },
          { type: 'country', code: 'TR', name: 'Turkije' },
        ],
      }],
    };
    renderPage();
    expect(visibleNames()).toEqual(['Spanje', 'Turkije']);
  });
});
