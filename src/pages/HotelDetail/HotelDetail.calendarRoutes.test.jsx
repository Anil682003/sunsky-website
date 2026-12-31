// Levent, 24 Dec 2026: "Flight + Hotel calendar availability must remain consistent when opening a
// hotel directly or switching from Hotel Only."
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

const get = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: () => Promise.resolve({ data: {} }), get: (...a) => get(...a) },
  SUPPLIER_TIMEOUT: 25000,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
}));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
// A weekly destination: one departure a week, 8-day trips only, from here to a year ahead.
const FLY = Array.from({ length: 50 }, (_, i) => iso(10 + i * 7));
const feasibility = ({ from, to, travelDays }) => {
  const asked = travelDays ? String(travelDays).split(',').map(Number) : null;
  const fits = !asked || asked.includes(8);
  return {
    success: true, origins: ['DUS'], arrivals: { AOK: { status: 'FEASIBLE', trips: 3 } },
    departureDates: fits ? FLY.filter((d) => d >= from && d <= to).map((date) => ({ date, travelDays: [8], nights: [7] })) : [],
    durations: [{ travelDays: 8, nights: [7] }],
  };
};

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url, cfg) => Promise.resolve({ data: String(url).endsWith('/feasibility') ? feasibility(cfg.params) : {} }));
  globalThis.fetch = vi.fn((url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(String(url).includes('/hotels/bulk')
      ? { data: [{ hotelCode: '416858', name: 'Karpathos Test', destinationCode: 'AOK', stars: 3, images: [], facilities: [] }] }
      : {}),
  }));
});
afterEach(cleanup);

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const open = (qs = '') => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[`/hotel/416858${qs}`]}>
      <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
    </MemoryRouter>
  </Provider>
);

const dateField = () => screen.getByRole('button', { name: /vertrekdatum/i });
const TARGET = FLY[24];                                   // about half a year ahead
const monthName = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('nl-BE', { month: 'long', year: 'numeric' });

/** Opens the calendar, walks to the month of TARGET and returns its selectable days. */
const daysOfTargetMonth = async (user) => {
  await user.click(dateField());
  const dialog = await screen.findByRole('dialog', { name: /vertrekdatum/i });
  // The whole horizon has been asked: the last window ends about a year ahead.
  await waitFor(() => expect(get.mock.calls.some(([u, c]) => String(u).endsWith('/feasibility') && c.params.to > iso(330))).toBe(true), { timeout: 5000 });
  for (let i = 0; i < 14 && !dialog.textContent.toLowerCase().includes(monthName(TARGET)); i += 1) {
    await user.click(within(dialog).getByRole('button', { name: /volgende/i }));
  }
  expect(dialog.textContent.toLowerCase()).toContain(monthName(TARGET));
  return within(dialog).getAllByRole('button')
    .filter((b) => /^\d{1,2}$/.test(b.textContent.trim()) && !b.disabled && b.getAttribute('aria-disabled') !== 'true')
    .map((b) => Number(b.textContent));
};
const expected = FLY.filter((d) => d.slice(0, 7) === TARGET.slice(0, 7)).map((d) => Number(d.slice(8)));
const search = (checkIn, transport) => `?checkIn=${checkIn}&checkOut=${iso(FLY.indexOf(checkIn) * 7 + 17)}&adults=2&children=0&rooms=1&nights=7&destination=AOK&transport=${transport}`;

describe('the Flight + Hotel calendar offers the same days however the hotel was opened', () => {
  it('directly, without a search', async () => {
    const user = userEvent.setup();
    open();
    await waitFor(() => expect(get.mock.calls.some(([u, c]) => String(u).endsWith('/feasibility') && c.params.destinations === 'AOK')).toBe(true));
    expect(await daysOfTargetMonth(user)).toEqual(expected);
  });

  it('from a search close to today', async () => {
    const user = userEvent.setup();
    open(search(FLY[0], 'package'));
    expect(await daysOfTargetMonth(user)).toEqual(expected);
  });

  it('switched from Hotel Only', async () => {
    const user = userEvent.setup();
    open(search(FLY[0], 'hotel_only'));
    await user.click(await screen.findByRole('button', { name: /^vervoer/i }));
    await user.click(screen.getByRole('radio', { name: /incl\. vlucht/i }));
    await user.keyboard('{Escape}');
    expect(await daysOfTargetMonth(user)).toEqual(expected);
  });

  it('a day picked with no trip length chosen takes the length that flies', async () => {
    const user = userEvent.setup();
    open();
    await waitFor(() => expect(get).toHaveBeenCalled());
    await daysOfTargetMonth(user);
    const dialog = screen.getByRole('dialog', { name: /vertrekdatum/i });
    await user.click(within(dialog).getAllByRole('button').find((b) => b.textContent.trim() === String(Number(TARGET.slice(8)))));
    // The package question for that day is asked for 8 days, not the page's own 7.
    await waitFor(() => expect(get.mock.calls.some(([u, c]) => String(u).includes('package-matrix')
      && Object.values(c?.params || {}).map(String).includes('8'))).toBe(true));
    expect(dateField()).toHaveFocus();
  });
});
