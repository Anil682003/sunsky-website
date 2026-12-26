import { it, expect, beforeEach, vi } from 'vitest';
import { useEffect } from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// Hotel Only + Add Flight (V2.1 REV D §4.3, H01–H07): the hotel dates, room and board the traveller
// has stay as they are. Offered are only flights that leave and land on the check-in date and leave
// on the check-out date; home may be a day later.

const post = vi.fn();
const get = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: (...a) => get(...a) },
  SUPPLIER_TIMEOUT: 25000,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));

const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const EVE = iso(29);
const CHECK_IN = iso(30);
const CHECK_OUT = iso(37);
const HOME = iso(38);

const leg = (from, to, flightNumber, departure, arrival) => ({ from, to, airline: 'XQ', flightNumber, departure, arrival, duration: 220 });
const fare = (totalPrice, out, back, key) => ({
  totalPrice, currency: 'EUR', outbound: { legs: [out] }, inbound: { legs: [back] }, flightKeys: [key],
  baggage: { checkedKg: 20, checkedPieces: 0, handKg: 8 },
});
const BACK = leg('AYT', 'FRA', '20', `${CHECK_OUT}T22:30:00`, `${HOME}T01:40:00`);
const FITS = fare(900, leg('FRA', 'AYT', '10', `${CHECK_IN}T08:00:00`, `${CHECK_IN}T13:00:00`), BACK, 'k-fits');
const LANDS_LATE = fare(500, leg('FRA', 'AYT', '11', `${CHECK_IN}T22:00:00`, `${iso(31)}T02:30:00`), BACK, 'k-late');
const LEAVES_LATE = fare(550, FITS.outbound.legs[0], leg('AYT', 'FRA', '21', `${HOME}T02:00:00`, `${HOME}T05:00:00`), 'k-next-day');

// The strip's cheapest package around the date leaves the EVENING BEFORE and has other nights.
const NIGHT_PACKAGE = {
  date: EVE, state: 'AVAILABLE', sunskyPayableTotal: 1200, pricePerPerson: 600, currency: 'EUR', travelDays: 8,
  stay: { checkin: CHECK_IN, checkout: iso(36), nights: 6 }, departureAirport: 'FRA', arrivalAirport: 'AYT',
  flight: {
    price: 700,
    outbound: { departureDate: EVE, legs: [leg('FRA', 'AYT', '12', `${EVE}T23:00:00`, `${CHECK_IN}T03:30:00`)] },
    inbound: { departureDate: iso(36), arrivalDate: iso(36), legs: [leg('AYT', 'FRA', '22', `${iso(36)}T10:00:00`, `${iso(36)}T13:00:00`)] },
  },
  cheapest: true,
};
const room = (roomName, roomCode, sellingRate, rateKey) => ({ roomName, roomCode, boardName: 'ROOM ONLY', boardCode: 'RO', sellingRate, currency: 'EUR', rateKey, cancellationPolicies: [] });
const ROOMS = [room('Double Room', 'DBL.ST', 500, 'r1'), room('Suite', 'SUI.ST', 800, 'r2')];

beforeEach(() => {
  post.mockReset(); get.mockReset();
  get.mockImplementation((url) => Promise.resolve({ data: String(url).includes('package-matrix')
    ? { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [NIGHT_PACKAGE] } : {} }));
  post.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: ROOMS } } } });
    if (u.includes('flight-availability/search')) return Promise.resolve({ data: { results: { airtuerk: { flights: [LANDS_LATE, LEAVES_LATE, FITS] } } } });
    return Promise.resolve({ data: {} });
  });
  globalThis.fetch = vi.fn((url) => {
    const u = String(url);
    const body = u.includes('hotel-price-calendar')
      ? { calendar: Array.from({ length: 7 }, (_, i) => ({ date: iso(27 + i), price: 300 + i * 10, currency: 'EUR' })) }
      : u.includes('/hotels/bulk') ? { data: [{ hotelCode: '592205', name: 'Royal Test', stars: 5, images: [], facilities: [] }] } : {};
    return Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const seen = vi.fn();
function CheckoutStub() {
  const booking = useLocation().state?.booking || null;
  useEffect(() => { seen(booking); }, [booking]);
  return <div data-testid="checkout">CHECKOUT</div>;
}
const checkButton = () => screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i });

it('the added flight keeps the hotel dates, the room and the board; landing home the next day adds no day to the trip', async () => {
  const user = userEvent.setup();
  const { container } = render(
    <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
      <MemoryRouter initialEntries={[`/hotel/592205?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}&adults=2&children=0&rooms=1&nights=7&destination=TRAYT&name=Royal+Test&origin=FRA&transport=hotel_only`]}>
        <Routes>
          <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
          <Route path="/checkout" element={<CheckoutStub />} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
  await user.click(await checkButton());
  await user.click(await waitFor(() => {
    const b = [...container.querySelectorAll('.room-group')]
      .find((g) => /suite/i.test(g.querySelector('.room-group-name')?.textContent || ''))?.querySelector('.room-option');
    expect(b).toBeTruthy();
    return b;
  }));
  await user.click(await screen.findByRole('button', { name: /voeg vluchten toe vanaf/i }));

  // No new date to pick: the stay is the one they had.
  await user.click(await checkButton());
  const asked = await waitFor(() => {
    const c = post.mock.calls.find(([u]) => String(u).includes('flight-availability/search'));
    expect(c).toBeTruthy();
    return c[1];
  });
  expect(asked).toMatchObject({ from: 'FRA', depdate: CHECK_IN, retdate: CHECK_OUT });   // H01, H02, H05
  const stays = post.mock.calls.filter(([u]) => String(u).includes('hotel-availability/search')).map(([, b]) => [b.checkin, b.checkout]);
  expect(stays).toEqual([[CHECK_IN, CHECK_OUT], [CHECK_IN, CHECK_OUT]]);
  // The dearer flight that fits, not the cheaper ones landing or leaving a day later (H03, H05).
  await waitFor(() => expect(container.querySelector('.overview-total-val')?.textContent).toBe('€\u00A01.700,00'));   // Suite 800 + 900
  await user.click(container.querySelector('.overview-book-btn'));
  await screen.findByTestId('checkout');
  const b = seen.mock.calls.at(-1)[0];
  expect(b.api.hotel).toMatchObject({ checkin: CHECK_IN, checkout: CHECK_OUT, rateKey: 'r2' });   // H07
  expect(b.board).toBe('ROOM ONLY');
  expect(b.api.flight.flightKeys).toEqual(['k-fits']);
  expect(b.trip).toEqual({ from: CHECK_IN, to: CHECK_OUT, days: 8 });   // H04, H06
}, 30000);
