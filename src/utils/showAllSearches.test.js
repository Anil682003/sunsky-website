import { describe, it, expect } from 'vitest';
import { destinationTabs, tabCountryCode, tabShowAllUrl, showAllSearchUrls } from './showAllSearches';

/**
 * "Show all destinations" on a country tab (Levent, 14 Dec 2026).
 *
 * The cards on a tab are the places the dashboard chose to PICTURE, and they were also deciding
 * what the button searched: Portugal has four destinations and three cards, so the Azores could
 * not be reached from it at all. The button now searches the country, which the results page
 * expands to every active destination in it and leaves individually tickable.
 */

const city = (code, name, countryCode, countryName) => ({ type: 'city', code, name, countryCode, countryName });
const qs = (url) => new URL(url, 'https://example.test').searchParams;

// Portugal as the dashboard has it: Algarve, Madeira and Lisbon carded. The Azores (PDL) has no
// card and no SEO page, and must still be in the search.
const PORTUGAL = {
  tab: 'Portugal',
  cards: [
    { name: 'Algarve', dest: city('FAO', 'Algarve', 'PT', 'Portugal') },
    { name: 'Madeira', dest: city('FNC', 'Madeira', 'PT', 'Portugal') },
    { name: 'Lissabon', dest: city('LIS', 'Lissabon', 'PT', 'Portugal') },
  ],
};

describe('tabCountryCode', () => {
  it('is the one country every carded city sits in', () => {
    expect(tabCountryCode(PORTUGAL.cards.map((c) => c.dest))).toBe('PT');
    expect(tabCountryCode([city('FAO', 'Algarve', 'pt ', 'Portugal')])).toBe('PT');
  });

  it('is null when the cards do not agree on one country', () => {
    expect(tabCountryCode([])).toBe(null);
    expect(tabCountryCode(null)).toBe(null);
    // Two countries on one tab: searching either would be wrong.
    expect(tabCountryCode([city('FAO', 'Algarve', 'PT'), city('PMI', 'Mallorca', 'ES')])).toBe(null);
    // A card saved before the dashboard filled the country in.
    expect(tabCountryCode([city('FAO', 'Algarve', 'PT'), { type: 'city', code: 'LIS', name: 'Lissabon' }])).toBe(null);
    // A card that already IS a country: the cards are the scope, nothing to widen.
    expect(tabCountryCode([{ type: 'country', code: 'PT', name: 'Portugal' }])).toBe(null);
  });
});

describe('tabShowAllUrl', () => {
  it('searches the whole country, not the carded cities', () => {
    const url = tabShowAllUrl(PORTUGAL.cards.map((c) => c.dest), 'Portugal');
    expect(qs(url).get('countries')).toBe('PT');
    expect(qs(url).get('destinations')).toBe(null);          // no city list to restrict it
    expect(qs(url).get('destinationLabel')).toBe('Portugal');
    expect(qs(url).get('transport')).toBe('package');
  });

  it('keeps a door (All Inclusive, Last Minute) on the country search', () => {
    const url = tabShowAllUrl(PORTUGAL.cards.map((c) => c.dest), 'Portugal', 'all_inclusive');
    expect(qs(url).get('countries')).toBe('PT');
    expect(qs(url).get('entry')).toBe('all_inclusive');
  });

  it('falls back to the cards when they name no single country', () => {
    const mixed = [city('FAO', 'Algarve', 'PT'), city('PMI', 'Mallorca', 'ES')];
    expect(qs(tabShowAllUrl(mixed, 'Zon')).get('destinations')).toBe('FAO,PMI');
    expect(qs(tabShowAllUrl(mixed, 'Zon')).get('countries')).toBe(null);
    expect(tabShowAllUrl([], 'Leeg')).toBe(null);
  });
});

describe('destinationTabs', () => {
  const cms = {
    destinationTabs: [
      PORTUGAL,
      { tab: 'Spanje', cards: [{ name: 'Tenerife', dest: city('TFS', 'Tenerife', 'ES', 'Spanje') }] },
      // Not linked to any place yet.
      { tab: 'Kroatie', cards: [{ name: 'Split' }] },
    ],
  };

  it('gives each tab its country and a country-wide "Show all"', () => {
    const tabs = destinationTabs(cms);
    expect(tabs.map((t) => t.countryCode)).toEqual(['PT', 'ES', null]);
    expect(qs(tabs[0].showAllUrl).get('countries')).toBe('PT');
    expect(qs(tabs[1].showAllUrl).get('countries')).toBe('ES');
    expect(tabs[2].showAllUrl).toBe(null);
    // The cards themselves are untouched: presentation is still the dashboard's.
    expect(tabs[0].cards.map((c) => c.dest.code)).toEqual(['FAO', 'FNC', 'LIS']);
  });

  it('is null without tabs, and the warmer warms the country searches', () => {
    expect(destinationTabs({})).toBe(null);
    const urls = showAllSearchUrls(cms);
    expect(urls.some((u) => qs(u).get('countries') === 'PT')).toBe(true);
    expect(urls.some((u) => qs(u).get('destinations') === 'FAO,FNC,LIS')).toBe(false);
  });
});
