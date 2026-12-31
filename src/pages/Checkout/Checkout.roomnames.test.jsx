import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import Checkout from './Checkout';
import i18n from '../../i18n';

// The trip summary names the room in the language of the site (client, 25 Dec 2026).
const BOOKING = {
  hotelCode: '300984', hotelName: 'Test Hotel', stars: 4, loc: 'Alanya, Türkiye', img: '',
  board: 'All inclusive', nights: 7, adults: 2, currency: '€',
  ppPrice: 192, dateLabel: '7 Sep - 14 Sep', flight: null, roomExtra: 0, meal: 'All inclusive',
  room: 'DOUBLE LAND VIEW', roomNl: 'Tweepersoonskamer met landzicht',
  api: { hotel: { hotelCode: '300984', price: 384, currency: '€', room: 'DOUBLE LAND VIEW' } },
};

const TWO = { hotel: { ...BOOKING.api.hotel, rooms: 2 } };

// The default export is CALLED as a function by useApi (an axios instance is callable) as
// well as used as an object, so the mock has to be both — otherwise the checkout's config
// fetch throws an unhandled rejection that has nothing to do with the test.
vi.mock('../../services/axiosInstance', () => {
  const instance = vi.fn(() => Promise.resolve({ data: {} }));
  instance.post = vi.fn(() => Promise.resolve({ data: {} }));
  instance.get = vi.fn(() => Promise.resolve({ data: {} }));
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false, user: null }, reducers: {} });
const makeStore = () => configureStore({ reducer: { auth: auth.reducer } });

const renderCheckout = (booking) => render(
  <Provider store={makeStore()}>
    <MemoryRouter initialEntries={[{ pathname: '/checkout', state: { booking } }]}>
      <Routes><Route path="/checkout" element={<Checkout />} /></Routes>
    </MemoryRouter>
  </Provider>
);
// The cart's rooms, without the section's own heading. Names are shown as a sentence (SC-01).
const room = () => [...document.querySelectorAll('.ck-sum-room .ck-cart-roomname')].map((e) => e.textContent).join(' ');

afterEach(async () => { await act(async () => { await i18n.changeLanguage('nl'); }); });

describe('the room name at the checkout', () => {
  it('Dutch shows the Dutch name, English the supplier\'s', async () => {
    renderCheckout(BOOKING);
    await waitFor(() => expect(room()).toMatch(/^Tweepersoonskamer met landzicht/));
    await act(async () => { await i18n.changeLanguage('en'); });
    await waitFor(() => expect(room()).toMatch(/^Double land view/));
  });

  it('a short name stands with its complete name, per room when there are several', async () => {
    const { unmount } = renderCheckout({ ...BOOKING, roomNl: 'Kamer met landzicht', roomFullNl: 'Tweepersoonskamer met landzicht' });
    await waitFor(() => expect(room()).toMatch(/^Kamer met landzichtTweepersoonskamer met landzicht/));
    await act(async () => { await i18n.changeLanguage('en'); });
    await waitFor(() => expect(room()).toMatch(/^Double land view/));
    expect(document.querySelector('.ck-room-full')).toBeNull();
    await act(async () => { await i18n.changeLanguage('nl'); });
    unmount();
    renderCheckout({ ...BOOKING, api: TWO, roomNames: ['A ROOM', 'B ROOM'], roomNamesNl: ['Kort A', 'Kamer B'], roomFullNamesNl: ['Lang A', 'Kamer B'] });
    await waitFor(() => expect([...document.querySelectorAll('.ck-sum-room .ck-room-full')].map((e) => e.textContent)).toEqual(['Lang A']));
  });

  it('several rooms are listed under their Dutch names; a booking without them keeps its own', async () => {
    const { unmount } = renderCheckout({ ...BOOKING, api: TWO, roomNames: ['A ROOM', 'B ROOM'], roomNamesNl: ['Kamer A', 'Kamer B'] });
    await waitFor(() => expect(room()).toMatch(/Kamer A.*Kamer B/));
    unmount();
    renderCheckout({ ...BOOKING, roomNl: undefined });
    await waitFor(() => expect(room()).toMatch(/^Double land view/));
  });

  it('each room says who sleeps in it as it was priced, and nothing when that is not known', async () => {
    const parts = [{ rooms: 1, adults: 2, children: 1 }, { rooms: 1, adults: 2, children: 0 }];
    const search = { adults: 4, children: 1, childAges: '8', rooms: 2 };
    const lines = () => [...document.querySelectorAll('.ck-cart-room')].map((e) => e.textContent);
    const { unmount } = renderCheckout({ ...BOOKING, search, api: { hotel: { ...TWO.hotel, parts } }, roomNames: ['A ROOM', 'B ROOM'], roomNamesNl: ['Kamer A', 'Kamer B'] });
    await waitFor(() => expect(lines()).toHaveLength(2));
    expect(lines()[0]).toMatch(/^Kamer 12 volwassenen · 1 kindKamer A/);
    expect(lines()[1]).toMatch(/^Kamer 22 volwassenenKamer B/);
    unmount();
    renderCheckout({ ...BOOKING, search, api: TWO, roomNames: ['A ROOM', 'B ROOM'], roomNamesNl: ['Kamer A', 'Kamer B'] });
    await waitFor(() => expect(lines()).toHaveLength(2));
    expect(lines().join(' ')).not.toMatch(/volwassen|kind/);
  });

  it('without parts from the supplier, the split the price was asked with', async () => {
    renderCheckout({ ...BOOKING, search: { adults: 4, children: 2, childAges: '6,9', rooms: 2, occupancy: '1-2,3-0' }, api: { hotel: { ...TWO.hotel, occupancy: '1-2,3-0' } }, roomNames: ['A ROOM', 'B ROOM'], roomNamesNl: ['Kamer A', 'Kamer B'] });
    const lines = () => [...document.querySelectorAll('.ck-cart-room')].map((e) => e.textContent);
    await waitFor(() => expect(lines()).toHaveLength(2));
    expect(lines()[0]).toMatch(/1 volwassene · 2 kinderen/);
    expect(lines()[1]).toMatch(/3 volwassenen/);
  });
});
