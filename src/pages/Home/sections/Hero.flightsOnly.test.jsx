// 03H.6 /vliegtickets: the homepage hero opened on its Flights Only search, under the page's own
// heading, without the Package tab, and with a button that says it searches flights.
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Hero from './Hero';

vi.mock('../../../api', () => ({
  // The homepage's own button text ("Toon vakanties") must not reach the flights page.
  useHomepageConfig: () => ({ data: { hero: { searchButtonText: 'Toon vakanties' } } }),
  useCountries: () => ({ data: [], loading: false, error: null }),
  searchAirports: vi.fn(() => Promise.resolve([])),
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
