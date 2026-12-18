import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

// The hero is the homepage's own search; here only what it is given matters.
vi.mock('../Home/sections/Hero', () => ({
  default: (props) => (
    <div data-testid="hero" data-flights={String(!!props.flightsOnly)}>
      <h1>{props.heading}</h1>
      <p>{props.intro}</p>
    </div>
  ),
}));

// The results page is the existing one; here only the search and SEO page it is given matter.
vi.mock('../Results/Results', () => ({
  default: (props) => <div data-testid="results" data-query={props.baseQuery} data-h1={props.seo?.h1} />,
}));

const { default: CampaignPage } = await import('./CampaignPage');
const { campaignHotelQuery, campaignLastMinuteAiQuery, campaignFlightHotelQuery } = await import('../../utils/landingQuery');

const page = (themeCode) => ({
  status: 'OK', pageType: 'CUSTOM_LANDING_PAGE', h1: 'Goedkope vliegtickets',
  intro: 'Vlieg vanuit België naar de zon.', content: '## Waarom SUNSKY\nAlle vluchten op één plek.',
  search: { themeCode },
});

describe('campaign page (03H.6 /vliegtickets)', () => {
  it('"Flights only": the hero on its flight search, with the page heading and intro, then the text', () => {
    render(<CampaignPage page={page('FLIGHTS')} />);
    const hero = screen.getByTestId('hero');
    expect(hero.dataset.flights).toBe('true');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Goedkope vliegtickets');
    expect(screen.getByText('Vlieg vanuit België naar de zon.')).toBeTruthy();
    expect(screen.getByText('Waarom SUNSKY')).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('no search form: the page text alone, no search', () => {
    render(<CampaignPage page={page(null)} />);
    expect(screen.queryByTestId('hero')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Goedkope vliegtickets');
    expect(screen.getByText('Alle vluchten op één plek.')).toBeTruthy();
  });

  it('"Hotel only" (04B.6): the results page on Hotel Only, with the page itself as its SEO text', async () => {
    render(<CampaignPage page={{ ...page('HOTELS'), h1: 'Goedkope hotels in Turkije', search: { themeCode: 'HOTELS', countryCode: 'TR', countryName: 'Turkije' } }} />);
    const results = await screen.findByTestId('results');
    expect(screen.queryByTestId('hero')).toBeNull();
    expect(results.dataset.h1).toBe('Goedkope hotels in Turkije');
    const q = new URLSearchParams(results.dataset.query);
    expect(q.get('transport')).toBe('hotel_only');
    expect(q.get('countries')).toBe('TR');
    expect(q.get('destinationLabel')).toBe('Turkije');
  });
});

describe('Last Minute All Inclusive (Levent, 16 Dec 2026: /last-minute-all-inclusive)', () => {
  const q = (search) => Object.fromEntries(new URLSearchParams(campaignLastMinuteAiQuery({ search })));

  it('the results page with the Last Minute door and the All Inclusive filter, the page as its SEO text', async () => {
    render(<CampaignPage page={{ ...page('LAST_MINUTE_AI'), h1: 'Last minute all inclusive', search: { themeCode: 'LAST_MINUTE_AI' } }} />);
    const results = await screen.findByTestId('results');
    expect(results.dataset.h1).toBe('Last minute all inclusive');
    const p = new URLSearchParams(results.dataset.query);
    expect(p.get('entry')).toBe('last_minute');
    expect(p.get('hthemes')).toBe('13');
    expect(p.get('transport')).toBe('package');
  });

  it('a door, not fixed dates: no dates, no window, no place, no airport, so all stay open', () => {
    const all = q({ themeCode: 'LAST_MINUTE_AI' });
    for (const k of ['checkIn', 'checkOut', 'startFrom', 'startTo', 'countries', 'destinations', 'origin', 'origins', 'boards']) {
      expect(all[k]).toBeUndefined();
    }
  });

  it('a country or destination the page names narrows it, as on a Hotel Only page', () => {
    expect(q({ countryCode: 'TR', countryName: 'Turkije' })).toMatchObject({ countries: 'TR', destinationLabel: 'Turkije', entry: 'last_minute', hthemes: '13', transport: 'package' });
    expect(q({ countryCode: 'TR', destinationCode: 'AYT', destinationName: 'Antalya' })).toMatchObject({ destinations: 'AYT', entry: 'last_minute' });
  });
});

describe('campaignHotelQuery', () => {
  const q = (search) => Object.fromEntries(new URLSearchParams(campaignHotelQuery({ search })));
  it('a destination wins over its country; no place = every destination; always Hotel Only', () => {
    expect(q({ countryCode: 'TR', countryName: 'Turkije', destinationCode: 'AYT', destinationName: 'Antalya' }))
      .toMatchObject({ destinations: 'AYT', transport: 'hotel_only' });
    expect(q({ countryCode: 'TR', countryName: 'Turkije', destinationCode: 'AYT', destinationName: 'Antalya' }).countries).toBeUndefined();
    expect(q({ countryCode: 'ES', countryName: 'Spanje' })).toMatchObject({ countries: 'ES', destinationLabel: 'Spanje', transport: 'hotel_only' });
    expect(q({ themeCode: 'HOTELS' })).toEqual({ transport: 'hotel_only' });
  });
});

describe('Flight + Hotel with departure airports (06R.07, Levent 17 Dec 2026)', () => {
  const q = (search) => Object.fromEntries(new URLSearchParams(campaignFlightHotelQuery({ search })));

  it('the results page on Flight + Hotel, with the page itself as its SEO text', async () => {
    render(<CampaignPage page={{ ...page('FLIGHT_HOTEL'), h1: 'Vakanties vanaf Duitsland', search: { themeCode: 'FLIGHT_HOTEL', departureAirports: ['DUS', 'CGN', 'FMO', 'NRN', 'PAD'] } }} />);
    const results = await screen.findByTestId('results');
    expect(screen.queryByTestId('hero')).toBeNull();
    expect(results.dataset.h1).toBe('Vakanties vanaf Duitsland');
    const p = new URLSearchParams(results.dataset.query);
    expect(p.get('transport')).toBe('package');
    expect(p.get('origin')).toBe('DUS');
    expect(p.get('origins')).toBe('DUS,CGN,FMO,NRN,PAD');
  });

  it('one airport: origin only, as the home search bar sends it', () => {
    expect(q({ departureAirports: ['dus'] })).toEqual({ transport: 'package', origin: 'DUS' });
  });

  it('no airports: every departure airport, nothing else fixed (no dates, no place)', () => {
    expect(q({ themeCode: 'FLIGHT_HOTEL' })).toEqual({ transport: 'package' });
    expect(q({ departureAirports: null })).toEqual({ transport: 'package' });
  });

  it('a comma list (Excel shape) works too; duplicates and junk are dropped', () => {
    expect(q({ departureAirports: 'DUS, cgn,DUS,,x1' })).toEqual({ transport: 'package', origin: 'DUS', origins: 'DUS,CGN' });
  });

  it('a country or destination the page names narrows it, as on a Hotel Only page', () => {
    expect(q({ countryCode: 'TR', countryName: 'Turkije', departureAirports: ['DUS'] })).toMatchObject({ countries: 'TR', destinationLabel: 'Turkije', transport: 'package', origin: 'DUS' });
    expect(q({ countryCode: 'TR', destinationCode: 'AYT', destinationName: 'Antalya' })).toMatchObject({ destinations: 'AYT', transport: 'package' });
  });
});
