import { describe, it, expect } from 'vitest';
import { withBaseQuery, queryOfResultsLink, landingTypeSlug, landingBaseQuery, RESULTS_PAGE_TYPES } from './landingQuery';
import { allInclusiveOnly } from './entryRules';
import { groupLinkLanding } from './cmsDestinations';

describe('withBaseQuery', () => {
  it('keeps the base and lets each key of the address replace it', () => {
    const p = withBaseQuery('countries=TR&themes=1&transport=package', new URLSearchParams('checkIn=2027-01-05&transport=hotel_only'));
    expect(p.get('countries')).toBe('TR');
    expect(p.get('themes')).toBe('1');
    expect(p.get('checkIn')).toBe('2027-01-05');
    expect(p.getAll('transport')).toEqual(['hotel_only']);
  });
  it('without a base it is the address itself', () => {
    const url = new URLSearchParams('a=1');
    expect(withBaseQuery(null, url)).toBe(url);
  });
});

describe('queryOfResultsLink', () => {
  it('reads a /results link only', () => {
    expect(queryOfResultsLink('/results?countries=TR')).toBe('countries=TR');
    expect(queryOfResultsLink('/zonvakanties')).toBe('');
  });
});

describe('landing pages', () => {
  const crumbs = (...labels) => labels.map((label) => ({ label, path: '/' }));
  const linkFor = (d) => `/results?${new URLSearchParams({ [d.type === 'country' ? 'countries' : 'destinations']: d.code, destinationLabel: d.countryName ? `${d.name}, ${d.countryName}` : d.name, themes: '1', transport: 'package' })}`;

  it('are the results page for a place, not for a guide, hotel or holiday type', () => {
    for (const t of ['COUNTRY', 'DESTINATION', 'ZONE', 'LAST_MINUTE', 'CHEAP_HOLIDAY']) expect(RESULTS_PAGE_TYPES.has(t)).toBe(true);
    for (const t of ['HOLIDAY_TYPE', 'TRAVEL_GUIDE', 'HOTEL', 'THEME']) expect(RESULTS_PAGE_TYPES.has(t)).toBe(false);
  });

  it('search by the first segment as holiday type; a cheap-holiday page by none', () => {
    expect(landingTypeSlug({ pageType: 'COUNTRY', canonicalPath: '/zonvakanties/turkije' })).toBe('zonvakanties');
    expect(landingTypeSlug({ pageType: 'LAST_MINUTE', canonicalPath: '/last-minute/turkije' })).toBe('last-minute');
    expect(landingTypeSlug({ pageType: 'CHEAP_HOLIDAY', canonicalPath: '/goedkope-vakanties/turkije' })).toBeNull();
  });

  it('a country page searches what the holiday type\'s card for that country links to', () => {
    const q = new URLSearchParams(landingBaseQuery({ search: { countryCode: 'TR', countryName: 'Turkije' }, breadcrumbs: crumbs('Home', 'Zonvakanties', 'Turkije') }, linkFor));
    expect(q.get('countries')).toBe('TR');
    expect(q.get('themes')).toBe('1');
    expect(q.get('destinationLabel')).toBe('Turkije');
  });

  it('a destination page searches its destination, named from the trail when the resolver has no names', () => {
    const q = new URLSearchParams(landingBaseQuery({ search: { countryCode: 'TR', destinationCode: 'AYT' }, breadcrumbs: crumbs('Home', 'Zonvakanties', 'Turkije', 'Antalya') }, linkFor));
    expect(q.get('destinations')).toBe('AYT');
    expect(q.get('countries')).toBeNull();
    expect(q.get('destinationLabel')).toBe('Antalya, Turkije');
  });

  it('a combined destination page (Sardinië) searches all its destination codes at once', () => {
    const q = new URLSearchParams(landingBaseQuery({ search: { countryCode: 'IT', countryName: 'Italië', destinationCode: 'NSR', destinationName: 'Sardinië', combinedDestinationCodes: ['NSR', 'SSR'] } }, linkFor));
    expect(q.get('destinations')).toBe('NSR,SSR');
    expect(q.get('themes')).toBe('1');
    expect(q.get('destinationLabel')).toBe('Sardinië, Italië');
  });

  it('a zone page narrows its destination to the zone', () => {
    const q = new URLSearchParams(landingBaseQuery({ search: { countryCode: 'TR', destinationCode: 'AYT', zoneCode: '12', zoneName: 'Side' }, breadcrumbs: crumbs('Home', 'Zonvakanties', 'Turkije', 'Antalya', 'Side') }, linkFor));
    expect(q.get('destinations')).toBe('AYT');
    expect(q.get('zones')).toBe('AYT:12');
    expect(q.get('destinationLabel')).toBe('Side');
  });

  it('without a holiday type: a plain place search; without a place: null', () => {
    const q = new URLSearchParams(landingBaseQuery({ search: { countryCode: 'TR', countryName: 'Turkije' } }));
    expect(q.get('countries')).toBe('TR');
    expect(q.get('themes')).toBeNull();
    expect(q.get('transport')).toBe('package');
    expect(landingBaseQuery({ search: {} })).toBeNull();
  });

  it('the Cheap Holiday page without a country: Flight + Hotel for every destination (Levent, 16 Dec 2026)', () => {
    expect(landingBaseQuery({ pageType: 'CHEAP_HOLIDAY', search: {} })).toBe('transport=package');
    const q = new URLSearchParams(landingBaseQuery({ pageType: 'CHEAP_HOLIDAY', search: { countryCode: 'TR', countryName: 'Turkije' } }));
    expect(q.get('countries')).toBe('TR');
  });
});

describe('allInclusiveOnly', () => {
  it('is the All Inclusive family or its variants only', () => {
    expect(allInclusiveOnly(['AI', 'UAI', 'AS', 'TI'])).toBe(true);
    expect(allInclusiveOnly(['ai'])).toBe(true);
    expect(allInclusiveOnly(['AI+', 'LIGHT AI', 'ALL INCLUSIVE'])).toBe(true);
    expect(allInclusiveOnly(['AI', 'HB'])).toBe(false);
    expect(allInclusiveOnly([])).toBe(false);
    expect(allInclusiveOnly(null)).toBe(false);
  });
});

describe('groupLinkLanding', () => {
  const types = [{ id: 1, slug: 'zonvakanties' }, { id: 12, slug: 'last-minute' }, { id: 13, slug: 'all-inclusive' }];
  const landingFor = (slug, d) => (d.code === 'TR' ? `/${slug}/turkije` : null);
  it('one holiday type + one place, no board: its landing page', () => {
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 1 }, types, landingFor)).toBe('/zonvakanties/turkije');
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 12 }, types, landingFor)).toBe('/last-minute/turkije');
  });
  it('All Inclusive type + the All Inclusive board: its landing page (the board adds nothing)', () => {
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 13, boardCode: 'AI' }, types, landingFor)).toBe('/all-inclusive/turkije');
    // Any other board, or the AI board on another type, still narrows: the link keeps its search.
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 13, boardCode: 'UAI' }, types, landingFor)).toBeNull();
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 1, boardCode: 'AI' }, types, landingFor)).toBeNull();
  });
  it('a board, no type, no place, or no known path: none (the link keeps its search)', () => {
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' }, holidayTypeId: 12, boardCode: 'AI' }, types, landingFor)).toBeNull();
    expect(groupLinkLanding({ dest: { type: 'country', code: 'TR' } }, types, landingFor)).toBeNull();
    expect(groupLinkLanding({ holidayTypeId: 1 }, types, landingFor)).toBeNull();
    expect(groupLinkLanding({ dest: { type: 'country', code: 'ES' }, holidayTypeId: 1 }, types, landingFor)).toBeNull();
  });
});
