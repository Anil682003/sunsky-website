import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../../i18n';
import Destinations from './Destinations';

// The holiday types and the places' landing pages (utils/seoPlacePaths): Antalya has one.
vi.mock('../../../api', async (importOriginal) => ({
  ...(await importOriginal()),
  useHolidayTypes: () => ({ data: [{ id: 1, slug: 'zonvakanties', name: 'Zonvakanties' }] }),
}));
vi.mock('../../../utils/seoPlacePaths', () => ({
  useLandingPaths: () => (slug, d) => (d.code === 'AYT' ? `/${slug}/turkije/antalya` : null),
}));

/**
 * The sun-destinations section: country tabs over photo cards. Its "Show all" searches every
 * place in the open tab at once, so it has to follow the tab the reader is looking at.
 */

const city = (code, name, countryName) => ({ type: 'city', code, name, countryName });
// A card as the dashboard stores it since 14 Dec 2026: with the country it sits in.
const cityIn = (code, name, countryCode, countryName) => ({ type: 'city', code, name, countryCode, countryName });

const cms = {
  destinationTabs: [
    {
      tab: 'Spanje',
      cards: [
        { name: 'Tenerife', dest: city('TFS', 'Tenerife', 'Spain') },
        { name: 'Gran Canaria', dest: city('LPA', 'Gran Canaria', 'Spain') },
        { name: 'Mallorca', dest: city('PMI', 'Mallorca', 'Spain') },
      ],
    },
    {
      tab: 'Turkije',
      cards: [
        { name: 'Antalya', dest: city('AYT', 'Antalya', 'Turkey') },
        { name: 'Bodrum', dest: city('BJV', 'Bodrum', 'Turkey'), holidayTypeId: 1 },   // no landing page
        { name: 'Antalya zon', dest: city('AYT', 'Antalya', 'Turkey'), holidayTypeId: 1 },
      ],
    },
    // A tab the dashboard has not linked to any place yet.
    { tab: 'Portugal', cards: [{ name: 'Algarve' }] },
  ],
};

const renderSection = () => render(
  <MemoryRouter>
    <Destinations cms={cms} />
  </MemoryRouter>
);
const showAll = () => screen.queryByRole('link', { name: /bekijk alle bestemmingen/i });
const query = (link) => new URL(link.getAttribute('href'), 'https://example.test').searchParams;

beforeAll(() => i18n.changeLanguage('nl'));

describe('Destinations "Show all"', () => {
  it("searches every place in the open tab, under the tab's name", () => {
    renderSection();
    const link = showAll();
    expect(link).toBeInTheDocument();
    expect(link.getAttribute('href').startsWith('/results?')).toBe(true);
    expect(query(link).get('destinations')).toBe('TFS,LPA,PMI');
    expect(query(link).get('destinationLabel')).toBe('Spanje');
  });

  it('follows the tab the reader picks', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Turkije' }));
    expect(query(showAll()).get('destinations')).toBe('AYT,BJV');
    expect(query(showAll()).get('destinationLabel')).toBe('Turkije');
  });

  it('shows no button for a tab with no linked places', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Portugal' }));
    expect(showAll()).toBeNull();
  });
});

/** Levent, 11 Dec 2026: an optional holiday type on a card, as on the Popular Destination Groups. */
describe('a destination card with a holiday type', () => {
  const hrefOf = (name) => screen.getAllByRole('link').find((a) => a.textContent.includes(name))?.getAttribute('href');
  it('opens its SEO landing page; without a type, or without a page, the normal search', async () => {
    const user = userEvent.setup();
    renderSection();
    await user.click(screen.getByRole('button', { name: 'Turkije' }));
    expect(hrefOf('Antalya zon')).toBe('/zonvakanties/turkije/antalya');
    expect(hrefOf('Bodrum')).toMatch(/^\/results\?destinations=BJV/);
    // The same place without a type keeps its normal search.
    const hrefs = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(hrefs.filter((h) => /^\/results\?destinations=AYT&/.test(h))).toHaveLength(1);
  });
});

/**
 * Levent, 14 Dec 2026: "Show all destinations" was searching the carded cities, so Portugal's
 * fourth destination (the Azores, which has no card) could not be reached from the button. It
 * searches the country now, and the results page opens every active destination in it.
 */
describe('"Show all destinations" on a country tab', () => {
  const cms2 = {
    destinationTabs: [
      {
        tab: 'Portugal',
        cards: [
          { name: 'Algarve', dest: cityIn('FAO', 'Algarve', 'PT', 'Portugal') },
          { name: 'Madeira', dest: cityIn('FNC', 'Madeira', 'PT', 'Portugal') },
          { name: 'Lissabon', dest: cityIn('LIS', 'Lissabon', 'PT', 'Portugal') },
        ],
      },
      { tab: 'Spanje', cards: [{ name: 'Tenerife', dest: cityIn('TFS', 'Tenerife', 'ES', 'Spanje') }] },
    ],
  };
  const renderIt = () => render(
    <MemoryRouter>
      <Destinations cms={cms2} />
    </MemoryRouter>
  );

  it('searches the whole country, and still follows the open tab', async () => {
    const user = userEvent.setup();
    renderIt();
    expect(query(showAll()).get('countries')).toBe('PT');
    expect(query(showAll()).get('destinations')).toBe(null);
    expect(query(showAll()).get('destinationLabel')).toBe('Portugal');
    await user.click(screen.getByRole('button', { name: 'Spanje' }));
    expect(query(showAll()).get('countries')).toBe('ES');
  });

  it('leaves the cards themselves pointing at their own place', () => {
    renderIt();
    const hrefs = screen.getAllByRole('link').map((l) => l.getAttribute('href'));
    expect(hrefs.some((h) => /^\/results\?destinations=FAO&/.test(h))).toBe(true);
  });
});
