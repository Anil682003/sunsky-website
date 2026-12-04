import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import Checkout from './Checkout';

// Levent, 3 Dec 2026: "Revalidate the selected flight and hotel dates in checkout." The flight's
// own times give the hotel stay (check-in = the outbound's local landing date, check-out = the
// return's local departure date, the day before when it leaves before 04:00); a booking whose
// hotel dates are another stay is not paid for.

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => {
  const instance = vi.fn(() => Promise.resolve({ data: {} }));
  instance.post = (...a) => post(...a);
  instance.get = vi.fn(() => Promise.resolve({ data: {} }));
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

// Out 5 Apr 23:45 via SAW, landing 6 Apr 01:30; home 13 Apr 02:50: the stay is 6 → 12 April.
const LEGS = [
  { from: 'CGN', to: 'SAW', departure: '2027-04-05T12:05:00', arrival: '2027-04-05T16:15:00', airline: 'VF', flightNumber: '1' },
  { from: 'SAW', to: 'HRG', departure: '2027-04-05T23:45:00', arrival: '2027-04-06T01:30:00', airline: 'VF', flightNumber: '2' },
  { from: 'HRG', to: 'SAW', departure: '2027-04-13T02:50:00', arrival: '2027-04-13T06:45:00', airline: 'VF', flightNumber: '3' },
  { from: 'SAW', to: 'CGN', departure: '2027-04-13T08:30:00', arrival: '2027-04-13T11:05:00', airline: 'VF', flightNumber: '4' },
];

const bookingFor = (checkin, checkout, nights) => ({
  hotelCode: '492081', hotelName: 'Jasmine Palace Resort', stars: 5, loc: 'Hurghada', img: '',
  board: 'All inclusive', nights, adults: 2, currency: '€',
  ppPrice: 800, dateLabel: '5 apr — 13 apr', room: 'Double Room', roomExtra: 0,
  trip: { from: '2027-04-05', to: '2027-04-13', days: 9 },
  search: {
    destination: 'HRG', origin: 'CGN', transport: 'package',
    checkin, checkout, adults: 2, children: 0, rooms: 1,
  },
  api: {
    hotel: { hotelCode: '492081', checkin, checkout, nights, rateKey: 'R1', price: 600, currency: '€' },
    flight: {
      from: 'CGN', to: 'HRG', depdate: '2027-04-05', retdate: '2027-04-13', price: 1000, tripType: 'roundtrip',
      legs: LEGS, outCount: 2,
    },
  },
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false, user: null }, reducers: {} });
const renderCheckout = (booking) => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[{ pathname: '/checkout', state: { booking } }]}>
      <Routes><Route path="/checkout" element={<Checkout />} /></Routes>
    </MemoryRouter>
  </Provider>
);

beforeEach(() => {
  post.mockReset();
  post.mockImplementation(() => Promise.resolve({ data: {} }));
});

describe('the checkout checks the flight against the hotel dates again', () => {
  it('flight and hotel dates match (6 → 12 April): nothing to say, the way forward is open', () => {
    renderCheckout(bookingFor('2027-04-06', '2027-04-12', 6));
    expect(screen.queryByText(/vluchttijden passen niet bij de hoteldata/i)).toBeNull();
    expect(screen.getByRole('button', { name: /doorgaan naar extra's/i })).not.toBeDisabled();
  });

  it('a hotel check-in a day before the flight lands (5 April): said, and nothing can be paid', () => {
    renderCheckout(bookingFor('2027-04-05', '2027-04-12', 7));
    expect(screen.getByRole('alert')).toHaveTextContent(/vluchttijden passen niet bij de hoteldata/i);
    expect(screen.getByRole('button', { name: /doorgaan naar extra's/i })).toBeDisabled();
  });

  it('a hotel check-out on the day of a 02:50 return (13 April): that night is spent at the airport, so not booked', () => {
    renderCheckout(bookingFor('2027-04-06', '2027-04-13', 7));
    expect(screen.getByRole('alert')).toHaveTextContent(/vluchttijden passen niet bij de hoteldata/i);
  });
});
