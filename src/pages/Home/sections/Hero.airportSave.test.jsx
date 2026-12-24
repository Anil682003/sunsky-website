// Levent, 24 Dec 2026: "Closing the airport selection without saving must preserve the previously
// saved selection."
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Hero from './Hero';

const AIRPORTS = [
  { code: 'BRU', name: 'Brussels Airport', label: 'Brussels', city: 'Brussel' },
  { code: 'DUS', name: 'Düsseldorf Airport', label: 'Düsseldorf', city: 'Düsseldorf' },
  { code: 'CRL', name: 'Brussels South Charleroi', label: 'Charleroi', city: 'Charleroi' },
];
vi.mock('../../../api', () => ({
  useHomepageConfig: () => ({ data: {} }),
  useCountries: () => ({ data: [], loading: false, error: null }),
  searchAirports: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../../../hooks/useDepartureAirports', () => ({ useDepartureAirports: () => ({ airports: AIRPORTS }) }));
vi.mock('../../../utils/searchStore', () => ({
  loadSearch: () => ({ mode: 'package', countries: [], places: [], origins: ['BRU', 'DUS'], transport: 'package', date: '', flexDays: 0, duration: '' }),
  saveSearch: vi.fn(),
}));
vi.mock('../../../utils/paxStore', () => ({ loadPax: () => null, savePax: vi.fn(), occupancyOf: () => '', roomsFromOccupancy: () => null }));
vi.mock('../../../services/axiosInstance', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(() => Promise.resolve({ data: {} })) },
  SUPPLIER_TIMEOUT: 25000,
}));

const setup = () => {
  const user = userEvent.setup();
  const { container } = render(<MemoryRouter><Hero /></MemoryRouter>);
  const field = () => container.querySelector('[data-field="transport"]');
  const panel = () => container.querySelector('[data-panel]');
  const untick = async (code) => user.click(within(panel()).getAllByRole('checkbox').find((b) => b.textContent.includes(code)));
  return { user, field, panel, untick };
};

describe('the airport panel keeps the saved airports unless Save is pressed', () => {
  it.each([
    ['Escape', async ({ user }) => user.keyboard('{Escape}')],
    ['the close cross', async ({ user, panel }) => user.click(within(panel()).getByRole('button', { name: 'Sluiten' }))],
    ['a click elsewhere', async ({ user }) => user.click(document.body)],
    ['the field itself', async ({ user, field }) => user.click(field())],
  ])('closed with %s', async (_, close) => {
    const s = setup();
    const saved = s.field().textContent;
    expect(saved).toMatch(/2 luchthavens/);
    s.field().focus();
    await s.user.keyboard('{Enter}');
    await s.untick('DUS');
    expect(s.field().textContent).not.toBe(saved);
    await close(s);
    expect(s.panel()).toBeNull();
    expect(s.field().textContent).toBe(saved);
  });

  it('Save keeps the change, and focus returns to the field', async () => {
    const s = setup();
    const saved = s.field().textContent;
    expect(saved).toMatch(/2 luchthavens/);
    s.field().focus();
    await s.user.keyboard('{Enter}');
    expect(s.panel()).toHaveFocus();
    await s.untick('DUS');
    await s.user.click(within(s.panel()).getByRole('button', { name: 'Opslaan' }));
    expect(s.panel()).toBeNull();
    expect(s.field()).toHaveFocus();
    expect(s.field().textContent).not.toBe(saved);
  });

  it('Clear all without Save changes nothing either', async () => {
    const s = setup();
    const saved = s.field().textContent;
    expect(saved).toMatch(/2 luchthavens/);
    await s.user.click(s.field());
    await s.user.click(within(s.panel()).getByRole('button', { name: /wissen/i }));
    await s.user.keyboard('{Escape}');
    expect(s.field().textContent).toBe(saved);
  });
});
