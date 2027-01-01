import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// BE-018 Rev 1.2 on the page: with the server's room groups a card shows one leading offer per board
// and the rest under "Andere aanbiedingen"; a refundable room leads within the cap; the supplier's net
// price is never shown. Without groups the page is the one it was.
const rate = (more) => ({ roomName: 'Standard Double', roomCode: 'DBL.ST', boardName: 'HALF BOARD', boardCode: 'HB', currency: 'EUR', cancellationPolicies: [], ...more });
const RATES = [
  rate({ sellingRate: 1000, rateKey: 'nr', rateClass: 'NRF' }),
  rate({ sellingRate: 1016, rateKey: 'rf', rateClass: 'NOR' }),
  rate({ sellingRate: null, net: 444, rateKey: 'net', roomName: 'Attic', roomCode: 'ATT' }),
];
const grp = (index, refundable) => ({ id: `G${index}`, refundable, benefits: [], freeCancellationUntil: refundable ? '2099-01-01' : null, offers: [{ supplier: 'hotelbeds', index, price: 1 }] });
const GROUPS = {
  roomGroups: [{ id: 'R1', name: 'Standard Double', boards: [{ id: 'R1B1', boardCode: 'HB', groups: [grp(0, false), grp(1, true)] }] }],
  refundPreference: { percent: 2, maxPerRoom: 50 },
};
let extra = GROUPS;

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => ({ default: { post: (...a) => post(...a), get: vi.fn(() => Promise.resolve({ data: {} })) }, SUPPLIER_TIMEOUT: 25000 }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }), useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn() }));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
const CHECK_IN = iso(30);

// A 7-day calendar with real, varying prices so days are pickable.
const CALENDAR = Array.from({ length: 7 }, (_, i) => ({
  date: iso(30 + i), price: 260 + i * 12, currency: 'EUR', isLowest: i === 0,
}));

beforeEach(() => {
  extra = GROUPS;
  post.mockReset();
  post.mockImplementation((url) => {
    if (String(url).includes('hotel-availability')) {
      return Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES }, ...extra } } });
    }
    return Promise.resolve({ data: {} });
  });
  global.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar: CALENDAR }) });
    }
    if (u.includes('/hotels/bulk')) {
      // `boards: []` is what the live cache actually returns — the reason the list cannot
      // be built from hotel content.
      return Promise.resolve({ ok: true, json: () => Promise.resolve([{ hotelCode: '300984', name: 'Test Hotel', stars: 4, boards: [], images: [], facilities: [] }]) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const makeStore = () => configureStore({ reducer: { auth: auth.reducer } });

const renderPage = () => render(
  <Provider store={makeStore()}>
    <MemoryRouter initialEntries={[`/hotel/300984?checkIn=${CHECK_IN}&checkOut=${iso(37)}&adults=2&children=0&rooms=1&nights=7&destination=AYT&name=Test+Hotel`]}>
      <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
    </MemoryRouter>
  </Provider>
);

const check = async (user) => {
  const days = await waitFor(() => {
    const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(found.length).toBeGreaterThan(0);
    return found;
  });
  await user.click(days[0]);
  await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
  await waitFor(() => expect(document.querySelectorAll('.room-group .room-option').length).toBeGreaterThan(0));
};
const card = () => document.querySelector('.room-group');
const rows = () => card().querySelectorAll('.room-option');

describe('room offers with the server\'s groups', () => {
  it('the refundable room within the cap leads; the cheaper one is one click away and can be chosen', async () => {
    const user = userEvent.setup();
    renderPage();
    await check(user);
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveClass('selected');
    expect(document.body).toHaveTextContent(/1\.016/);
    // It is not the cheapest, so nothing says it is.
    expect(rows()[0]).not.toHaveClass('cheapest');
    expect(document.querySelector('.room-best-note')).toBeNull();

    const more = within(card()).getByRole('button', { name: /andere aanbiedingen \(1\)/i });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await user.click(more);
    expect(rows()).toHaveLength(2);
    await user.click(rows()[1]);
    expect(rows()[1]).toHaveClass('selected');
    expect(rows()[0]).not.toHaveClass('selected');
    expect(document.querySelector('.room-group.has-sel')).not.toBeNull();
    expect(document.body).toHaveTextContent(/1\.000/);
  });

  it('no refund wording on the cards', async () => {
    const user = userEvent.setup();
    renderPage();
    await check(user);
    expect(document.querySelector('.room-section')).not.toHaveTextContent(/restitu|annuler|refundable/i);
  });

  it('a room with only a net price asks to check the price and never shows it', async () => {
    const user = userEvent.setup();
    renderPage();
    await check(user);
    expect(document.body).not.toHaveTextContent('444');
    expect(document.querySelector('.room-section')).toHaveTextContent(/prijs controleren/i);
  });

  it('without groups: both offers as rows of their own, the cheapest first, no "other offers"', async () => {
    extra = {};
    const user = userEvent.setup();
    renderPage();
    await check(user);
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveClass('selected', 'cheapest');
    expect(screen.queryByRole('button', { name: /andere aanbiedingen/i })).toBeNull();
  });
});
