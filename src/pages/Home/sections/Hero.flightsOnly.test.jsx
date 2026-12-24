// 03H.6 /vliegtickets: the homepage hero opened on its Flights Only search, under the page's own
// heading, without the Package tab, and with a button that says it searches flights.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Hero from './Hero';

vi.mock('../../../api', () => ({
  // The homepage's own button text ("Toon vakanties") must not reach the flights page.
  useHomepageConfig: () => ({ data: { hero: { searchButtonText: 'Toon vakanties' } } }),
  useCountries: () => ({ data: [], loading: false, error: null }),
  searchAirports: vi.fn((q) => Promise.resolve(/ant/i.test(q || '') ? [{ code: 'AYT', name: 'Antalya Airport', city: 'Antalya', country: 'Turkije' }] : [])),
}));
vi.mock('../../../hooks/useDepartureAirports', () => ({ useDepartureAirports: () => ({ airports: [] }) }));
vi.mock('../../../utils/searchStore', () => ({ loadSearch: () => null, saveSearch: vi.fn() }));
vi.mock('../../../utils/paxStore', () => ({ loadPax: () => null, savePax: vi.fn(), occupancyOf: () => '', roomsFromOccupancy: () => null }));
vi.mock('../../../services/axiosInstance', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(() => Promise.resolve({ data: {} })) },
  SUPPLIER_TIMEOUT: 25000,
}));

describe('Hero flightsOnly (03H.6 /vliegtickets)', () => {
  it('opens on the flight search, without the Package tab, under the page heading', () => {
    render(<MemoryRouter><Hero flightsOnly heading="Vliegtickets boeken" intro="Alleen een vlucht nodig?" /></MemoryRouter>);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Vliegtickets boeken']);
    expect(screen.getByText('Alleen een vlucht nodig?')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(package|pakketreis)$/i })).toBeNull();
    expect(screen.getByRole('button', { name: /search flights|zoek vluchten/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /toon vakanties/i })).toBeNull();
  });
});

// Levent, 23 Dec 2026 (04C-D.18): one-way Brussels–Antalya, swapped, then Multi-city showed
// Brussels–Brussels as the first flight.
describe('switching to Multi-city keeps a valid first flight', () => {
  const field = (label, n = 0) => screen.getAllByText(label).map((el) => el.closest('div[class*="sf"]')?.parentElement?.closest('div[class*="sf"]') || el.closest('div[class*="sf"]')).at(n);
  const pickAirport = async (user, label, typed, option, n) => {
    await user.click(field(label, n));
    await user.type(screen.getByRole('textbox', { name: label }), typed);
    await user.click((await screen.findAllByText(option)).at(-1));
  };

  it('a swapped route goes along as it is: Antalya to Brussels', async () => {
    const user = userEvent.setup();
    const { container } = render(<MemoryRouter><Hero flightsOnly heading="x" /></MemoryRouter>);
    await user.click(screen.getByRole('tab', { name: /enkel|one.?way/i }));
    await pickAirport(user, 'Naar', 'Antalya', /Antalya Airport|^Antalya$/);
    await user.keyboard('{Escape}');
    await user.click(container.querySelector('button[class*="flightSwapBtn"]'));
    await user.click(screen.getByRole('tab', { name: /multi|meerdere/i }));
    const row = container.querySelector('[class*="legRow"]');
    const values = [...row.querySelectorAll('[class*="sfValue"]')].map((el) => el.textContent);
    expect(values[0]).toMatch(/Antalya|AYT/);
    expect(values[1]).toMatch(/Bruss|Brussel|BRU/);
  });
});
