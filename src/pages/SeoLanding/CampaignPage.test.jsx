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

const { default: CampaignPage } = await import('./CampaignPage');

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
});
