import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import Checkout from './Checkout';
import { fareMix, flightSearchOf } from './flightRecheck';
import { setDob } from '../../test/checkoutForm';

// Levent, 23 Dec 2026, point 23: a Flight Only fare for two adults, the second traveller's date of
// birth changed to 01/12/2018, went on to payment without the fare being checked again.
const leg = (from, to, day) => ({ from, to, airline: 'SN', flightNumber: '2901', departure: `${day}T08:00:00`, arrival: `${day}T12:45:00` });
const OUT = leg('BRU', 'AYT', '2027-04-04');
const BACK = leg('AYT', 'BRU', '2027-04-10');
const BOOKING = {
  kind: 'flight', hotelName: 'Brussels → Antalya', stars: 0, currency: '€', nights: 6, adults: 2, ppPrice: 250,
  route: 'Brussels → Antalya', dateLabel: '4 Apr — 10 Apr', flight: { outDep: '08:00', outArr: '12:45', outFrom: 'Brussels', outTo: 'Antalya', outAirline: 'SN', outDate: '4 Apr', retDep: '08:00', retArr: '12:45', retFrom: 'Antalya', retTo: 'Brussels', retAirline: 'SN', retDate: '10 Apr' },
  flightSearch: {
    adults: 2, children: 0, infants: 0,
    parts: [{ from: 'BRU', to: 'AYT', depISO: '2027-04-04', retISO: '2027-04-10', tripType: 'roundtrip', totalPrice: 500, bag: true,
      confirm: { outbound: { legs: [OUT] }, inbound: { legs: [BACK] }, legs: null } }],
  },
  api: { flight: { from: 'BRU', to: 'AYT', depdate: '2027-04-04', retdate: '2027-04-10', price: 500, flightKeys: ['OLD'], baggage: { checkedKg: 20 }, legs: [OUT, BACK] } },
};

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => {
  const instance = vi.fn(() => Promise.resolve({ data: {} }));
  instance.post = (...a) => post(...a);
  instance.get = vi.fn(() => Promise.resolve({ data: {} }));
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const live = (totalPrice, kg = 20) => ({ data: { status: 'PRICE_CHANGED', livePrice: totalPrice, flight: {
  totalPrice, flightKeys: ['NEW1', 'NEW2'], legs: [OUT, BACK], outbound: { legs: [OUT] }, inbound: { legs: [BACK] }, baggage: { checkedKg: kg },
} } });
const confirmCalls = () => post.mock.calls.filter(([u]) => u === '/flight-availability/cached-search/confirm');
const store = () => configureStore({ reducer: { auth: createSlice({ name: 'auth', initialState: { isAuthenticated: false, user: null }, reducers: {} }).reducer } });
const open = () => render(
  <Provider store={store()}><MemoryRouter initialEntries={[{ pathname: '/checkout', state: { booking: structuredClone(BOOKING) } }]}>
    <Routes><Route path="/checkout" element={<Checkout />} /></Routes>
  </MemoryRouter></Provider>,
);

const dob = (i, iso) => setDob(document.querySelectorAll('.ck-trav')[i], iso);

beforeEach(() => { sessionStorage.clear(); localStorage.clear(); post.mockReset(); post.mockResolvedValue({ data: {} }); });

describe('fare types of the party', () => {
  it('counts on the day of departure, 12 and older an adult, and waits for every date', () => {
    expect(fareMix([{ dateOfBirth: '1990-01-01' }, { dateOfBirth: '2018-12-01' }], '2027-04-04')).toEqual({ adults: 1, children: 1, infants: 0 });
    expect(fareMix([{ dateOfBirth: '1990-01-01' }, { dateOfBirth: '2015-04-04' }], '2027-04-04')).toEqual({ adults: 2, children: 0, infants: 0 });
    expect(fareMix([{ dateOfBirth: '1990-01-01' }, { dateOfBirth: '' }], '2027-04-04')).toBeNull();
  });
  it('keeps every flight of a multi-city trip to ask for again', () => {
    const f = (a, b) => ({ out: { fromCode: a, toCode: b, depDateISO: '2027-04-04' }, confirm: {}, totalPrice: 100 });
    const s = flightSearchOf({ parts: [f('BRU', 'AYT'), f('AYT', 'IST')] }, { adults: 1 });
    expect(s.parts.map((p) => `${p.from}${p.to}${p.tripType}`)).toEqual(['BRUAYToneway', 'AYTISToneway']);
  });
});

describe('a traveller of another fare type in the checkout', () => {
  it('asks nothing while the travellers are the ones the fare was priced for', async () => {
    open();
    dob(0, '1990-01-01'); dob(1, '1992-01-01');
    await new Promise((r) => { setTimeout(r, 900); });
    expect(confirmCalls()).toHaveLength(0);
  });

  it('checks the fare again, holds the booking and takes the new price only when accepted', async () => {
    post.mockImplementation((u) => Promise.resolve(u.endsWith('/confirm') ? live(420) : { data: {} }));
    open();
    dob(0, '1990-01-01'); dob(1, '2018-12-01');
    const accept = await screen.findByRole('button', { name: /accept the new price|nieuwe prijs accepteren/i }, { timeout: 5000 });
    expect(confirmCalls()[0][1]).toMatchObject({ adults: 1, children: 1, infants: 0, sell: 'flight', checkedBag: true, depdate: '2027-04-04', retdate: '2027-04-10' });
    expect(document.querySelector('.ck-next-btn')).toBeDisabled();
    accept.click();
    await waitFor(() => expect(document.querySelector('.ck-next-btn')).not.toBeDisabled());
    expect(document.body.textContent).toMatch(/420,00/);
    // Back to two adults: back to the fare of two adults, without another question.
    dob(1, '1992-01-01');
    await waitFor(() => expect(document.querySelector('.ck-rp')).toBeNull());
    expect(document.body.textContent).toMatch(/500,00/);
  });

  it('less baggage at the same price is a changed condition too', async () => {
    post.mockImplementation((u) => Promise.resolve(u.endsWith('/confirm') ? live(500, 0) : { data: {} }));
    open();
    dob(0, '1990-01-01'); dob(1, '2018-12-01');
    await screen.findByText(/does not include checked baggage|bevat geen ruimbagage/i, {}, { timeout: 5000 });
    expect(document.querySelector('.ck-next-btn')).toBeDisabled();
  });

  it('a failed check never lets the old price through', async () => {
    post.mockImplementation((u) => (u.endsWith('/confirm') ? Promise.reject(new Error('502')) : Promise.resolve({ data: {} })));
    open();
    dob(0, '1990-01-01'); dob(1, '2018-12-01');
    await screen.findByRole('button', { name: /try again|opnieuw proberen/i }, { timeout: 5000 });
    expect(document.querySelector('.ck-next-btn')).toBeDisabled();
  });
});
