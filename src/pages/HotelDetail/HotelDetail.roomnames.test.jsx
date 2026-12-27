import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';
import i18n from '../../i18n';

/**
 * Room names follow the site language (client, 25 Dec 2026: "its not showing the translated room
 * name"). The admin sends the Dutch name beside the supplier's; the Dutch page shows it, and the
 * booking keeps the supplier's own name.
 */

const RATES = [
  { roomName: 'DOUBLE LAND VIEW', roomNameNl: 'Tweepersoonskamer met landzicht', roomNames: ['DOUBLE LAND VIEW', 'DOUBLE LAND VIEW'], roomNamesNl: ['Tweepersoonskamer met landzicht', 'Tweepersoonskamer met landzicht'], roomCode: 'DBL.LV', boardName: 'ROOM ONLY', boardCode: 'RO', sellingRate: 800, currency: 'EUR', rateKey: 'r-ro', cancellationPolicies: [] },
  { roomName: 'LAGOON PAVILION', roomCode: 'DBL.X', boardName: 'HALF BOARD', boardCode: 'HB', sellingRate: 1100, currency: 'EUR', rateKey: 'r-hb', cancellationPolicies: [] },
];

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => ({ default: { post: (...a) => post(...a), get: vi.fn(() => Promise.resolve({ data: {} })) }, SUPPLIER_TIMEOUT: 25000 }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
}));

const iso = (d) => { const x = new Date(); x.setDate(x.getDate() + d); return x.toISOString().slice(0, 10); };
const CHECK_IN = iso(30);
const CALENDAR = Array.from({ length: 7 }, (_, i) => ({ date: iso(27 + i), price: 800 + i * 9, currency: 'EUR', isLowest: false }));

beforeEach(() => {
  post.mockReset();
  post.mockImplementation((url) => (String(url).includes('hotel-availability')
    ? Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES } } } })
    : Promise.resolve({ data: {} })));
  global.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar: CALENDAR }) });
    if (u.includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve([{ hotelCode: '165406', name: 'Test Hotel', stars: 5, images: [], facilities: [] }]) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const seen = vi.fn();
function CheckoutStub() {
  const booking = useLocation().state?.booking || null;
  useEffect(() => { seen(booking); }, [booking]);
  return <div data-testid="checkout">CHECKOUT</div>;
}
// Two rooms, two adults in each, own transport.
const renderPage = () => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[`/hotel/165406?checkIn=${CHECK_IN}&checkOut=${iso(37)}&adults=4&children=0&rooms=2&nights=7&destination=BJV&name=Test+Hotel&transport=hotel_only`]}>
      <Routes>
        <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
        <Route path="/checkout" element={<CheckoutStub />} />
      </Routes>
    </MemoryRouter>
  </Provider>
);

const checkFirstDay = async (user) => {
  const days = await waitFor(() => {
    const f = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(f.length).toBeGreaterThan(0);
    return f;
  });
  await user.click(days[0]);
  await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
  await waitFor(() => expect(post).toHaveBeenCalled());
};
const headings = (c) => [...c.querySelectorAll('.room-group-name')].map((e) => e.textContent);
const book = async (user) => {
  const btn = await waitFor(() => {
    const b = screen.getAllByRole('button').find((x) => /doorgaan naar afrekenen|continue to checkout|nu boeken|boek nu|book now/i.test(x.textContent) && !x.disabled);
    expect(b).toBeTruthy();
    return b;
  });
  await user.click(btn);
  await screen.findByTestId('checkout');
  return seen.mock.calls.at(-1)[0];
};

afterEach(async () => { await act(async () => { await i18n.changeLanguage('nl'); }); });

describe('room names in the language of the site', () => {
  it('Dutch: list and trip summary show the Dutch name, the booking keeps the supplier\'s', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await waitFor(() => expect(headings(container)).toEqual(['Tweepersoonskamer met landzicht', 'LAGOON PAVILION']));
    expect([...container.querySelectorAll('.overview-trip-room')].map((e) => e.textContent).join(' ')).toMatch(/Tweepersoonskamer met landzicht.*Tweepersoonskamer met landzicht/);

    const booking = await book(user);
    expect(booking).toMatchObject({ room: 'DOUBLE LAND VIEW', roomNl: 'Tweepersoonskamer met landzicht', roomNamesNl: ['Tweepersoonskamer met landzicht', 'Tweepersoonskamer met landzicht'] });
    expect(booking.api.hotel).toMatchObject({ room: 'DOUBLE LAND VIEW', rateKey: 'r-ro' });
  });

  it('a short name stands with its complete name; rooms that share one stay apart', async () => {
    const short = { ...RATES[0], roomNameNl: 'Kamer met landzicht', roomNamesNl: ['Kamer met landzicht', 'Kamer met landzicht'], roomFullNameNl: 'Tweepersoonskamer met landzicht', roomFullNamesNl: ['Tweepersoonskamer met landzicht', 'Tweepersoonskamer met landzicht'] };
    const other = { ...RATES[1], roomName: 'ROOM LAND VIEW', roomNameNl: 'Kamer met landzicht' };
    post.mockImplementation((url) => (String(url).includes('hotel-availability')
      ? Promise.resolve({ data: { results: { hotelbeds: { rooms: [short, other] } } } })
      : Promise.resolve({ data: {} })));
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await waitFor(() => expect(headings(container)).toEqual(['Kamer met landzicht', 'Kamer met landzicht']));
    expect([...container.querySelectorAll('.room-group-full')].map((e) => e.textContent)).toEqual(['Tweepersoonskamer met landzicht']);
    expect(container.querySelectorAll('.overview-trip-full')).toHaveLength(2);
    const booking = await book(user);
    expect(booking).toMatchObject({ room: 'DOUBLE LAND VIEW', roomNl: 'Kamer met landzicht', roomFullNl: 'Tweepersoonskamer met landzicht' });
    expect(booking.api.hotel).toMatchObject({ room: 'DOUBLE LAND VIEW', roomCode: 'DBL.LV', rateKey: 'r-ro' });
  });

  it('switching to English on the page shows the supplier\'s names, with no new search', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await waitFor(() => expect(headings(container)[0]).toBe('Tweepersoonskamer met landzicht'));
    const searches = () => post.mock.calls.filter(([u]) => String(u).includes('hotel-availability/search')).length;
    const before = searches();
    await act(async () => { await i18n.changeLanguage('en'); });
    await waitFor(() => expect(headings(container)).toEqual(['DOUBLE LAND VIEW', 'LAGOON PAVILION']));
    expect(searches()).toBe(before);
  });
});
