import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// Hotel Detail Page V1.1, HD-05: which dates a hotel page opens on. Levent's case: the hotel had a
// priced package in April, and opening it by name showed an unpriced 29 January with nothing selected.
const post = vi.fn();
const get = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: (...a) => get(...a) }, SUPPLIER_TIMEOUT: 25000,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
}));

const plus = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const TODAY = new Date().toISOString().slice(0, 10);
const DEFAULT = plus(TODAY, 30);
const BEST = plus(TODAY, 100);
const leg = (from, to, day) => ({ from, to, airline: 'XQ', flightNumber: 'XQ141', departure: `${day}T10:00:00`, arrival: `${day}T14:00:00`, duration: 240 });
const flightOf = (dep, nights, from = 'BRU') => ({
  price: 600, travelDays: nights + 1,
  outbound: { departureDate: dep, legs: [leg(from, 'AYT', dep)] }, inbound: { departureDate: plus(dep, nights), legs: [leg('AYT', from, plus(dep, nights))] },
});
const cell = (dep, nights, total) => ({
  date: dep, state: 'AVAILABLE', offerValidation: 'INDICATIVE', sunskyPayableTotal: total, pricePerPerson: total / 2, currency: 'EUR',
  travelDays: nights + 1, stay: { checkin: dep, checkout: plus(dep, nights), nights }, departureAirport: 'BRU', arrivalAirport: 'AYT', room: 'DBL', board: 'AI',
  flight: flightOf(dep, nights), cheapest: false,
});
let PACKAGES; let STAY; let CELLS; let HOTEL;
const pkg = (dep, nights) => ({ hotelCode: '7', departureAirport: 'BRU', arrivalAirport: 'AYT', stay: { checkin: dep, checkout: plus(dep, nights), nights }, flight: flightOf(dep, nights) });

beforeEach(() => {
  post.mockReset(); get.mockReset(); HOTEL = {};
  PACKAGES = { success: true, complete: true, hotels: [pkg(BEST, 5)] };
  STAY = { success: true, state: 'found', stay: { checkIn: BEST, checkOut: plus(BEST, 5), nights: 5, days: 6 } };
  CELLS = (date) => (date >= plus(BEST, -3) ? [cell(BEST, 5, 1000), cell(plus(BEST, 1), 5, 1200)] : []);
  get.mockImplementation((url, o) => {
    if (String(url).includes('package-matrix')) return Promise.resolve({ data: { success: true, status: 'AVAILABLE', cells: CELLS(o.params.date), prev: null, next: null } });
    if (String(url).includes('hotel-cheapest-stay')) return STAY instanceof Error ? Promise.reject(STAY) : Promise.resolve({ data: STAY });
    return Promise.resolve({ data: {} });
  });
  post.mockImplementation((url) => (String(url).endsWith('/packages')
    ? (PACKAGES instanceof Error ? Promise.reject(PACKAGES) : Promise.resolve({ data: PACKAGES })) : Promise.resolve({ data: {} })));
  globalThis.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) {
      const ci = new URL(u).searchParams.get('checkIn');
      const near = ci >= plus(BEST, -10);
      return Promise.resolve({ ok: true, json: async () => ({ calendar: Array.from({ length: 7 }, (_, i) => ({ date: plus(ci, i - 3), price: near ? 400 + i : null, currency: 'EUR' })) }) });
    }
    if (u.includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: async () => ({ data: [{ hotelCode: '7', name: 'Delphin Diva', destinationCode: 'AYT', images: [], facilities: [], ...HOTEL }] }) });
    return Promise.resolve({ ok: true, json: async () => ({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const open = (query) => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[`/hotel/7${query ? `?${query}` : ''}`]}>
      <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
    </MemoryRouter>
  </Provider>,
).container;
const NAMED = `checkIn=${DEFAULT}&checkOut=${plus(DEFAULT, 7)}&nights=7&destination=AYT&name=Delphin+Diva`;
const selected = (c) => c.querySelector('.fc-col.sel');
const asked = (part) => [...post.mock.calls, ...get.mock.calls].filter(([u]) => String(u).includes(part));
const supplierCalls = () => post.mock.calls.filter(([u]) => /hotel-availability|\/search|confirm/.test(String(u)));
const button = () => screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i });

describe('Flight + Hotel opened by name', () => {
  it('selects the cheapest package of the year on the strip, and asks no supplier', async () => {
    const c = open(`${NAMED}&auto=1`);
    await waitFor(() => expect(selected(c)?.getAttribute('aria-label')).toMatch(/€\s500.*6 dagen/));
    expect((await button()).disabled).toBe(false);
    expect(supplierCalls()).toHaveLength(0);
    expect(asked('/packages')).toHaveLength(1);
    expect(asked('hotel-cheapest-stay')).toHaveLength(0);
  });

  it('a bare link, without any dates, opens on them too', async () => {
    const c = open('');
    await waitFor(() => expect(selected(c)?.getAttribute('aria-label')).toMatch(/€\s500/));
  });

  it('keeps the airports and the duration chosen in the search', async () => {
    const c = open(`${NAMED}&auto=1&origins=BRU,CGN&duration=11-16+days`);
    await waitFor(() => expect(selected(c)).toBeTruthy());
    const body = asked('/packages')[0][1];
    expect(body.origins).toBe('BRU,CGN');
    expect(body.nights).toBe('10,11,12,13,14,15');
    expect(body.hotelCodes).toEqual(['7']);
  });

  it('dates of the traveller\'s own are opened and selected, never replaced', async () => {
    const own = plus(BEST, 1);
    const c = open(`checkIn=${own}&checkOut=${plus(own, 5)}&nights=5&destination=AYT&transport=package&auto=day`);
    await waitFor(() => expect(selected(c)?.getAttribute('aria-label')).toMatch(/€\s600/));
    expect(asked('/packages')).toHaveLength(0);
    expect(supplierCalls()).toHaveLength(0);
  });

  it('own dates without a package: said, and nothing else is selected', async () => {
    const own = plus(BEST, 2);
    const c = open(`checkIn=${own}&checkOut=${plus(own, 5)}&nights=5&destination=AYT&transport=package&auto=day`);
    expect(await screen.findByText(/geen vakantie met vlucht op/i)).toBeInTheDocument();
    expect(selected(c)).toBeNull();
    expect((await button()).disabled).toBe(true);
  });

  it('a lookup that failed is not called "no package"', async () => {
    PACKAGES = Object.assign(new Error('500'), { response: { status: 500 } });
    open(`${NAMED}&auto=1`);
    expect(await screen.findByRole('button', { name: /toon goedkoopste vakantie met vlucht/i })).toBeInTheDocument();
    expect(screen.queryByText(/geen pakketreis met vlucht/i)).toBeNull();
  });
});

describe('Hotel Only opened by name', () => {
  it('opens on the cheapest hotel stay, without asking for a flight, airport or supplier', async () => {
    const c = open(`${NAMED}&auto=1&transport=hotel_only&origins=BRU`);
    await waitFor(() => expect(selected(c)?.getAttribute('aria-label')).toMatch(/€/));
    const [[, { params }]] = asked('hotel-cheapest-stay');
    expect(params).toEqual({ hotelCode: '7', destination: 'AYT', adults: '2', children: '0', rooms: '1' });
    const strip = new URL(globalThis.fetch.mock.calls.map(([u]) => String(u)).filter((u) => u.includes('hotel-price-calendar')).pop()).searchParams;
    expect(plus(strip.get('checkIn'), 5)).toBe(strip.get('checkOut'));
    expect(strip.get('checkIn') >= plus(BEST, -3) && strip.get('checkIn') <= plus(BEST, 3)).toBe(true);
    expect(asked('/packages')).toHaveLength(0);
    expect(asked('package-matrix')).toHaveLength(0);
    expect(supplierCalls()).toHaveLength(0);
    expect((await button()).disabled).toBe(false);
  });

  it.each([['none stored', () => { STAY = { success: true, state: 'none', stay: null }; }], ['the lookup failed', () => { STAY = new Error('down'); }]])(
    'no cheapest stay (%s): no arbitrary date is selected, and it is said', async (_n, set) => {
      set();
      const c = open(`${NAMED}&auto=1&transport=hotel_only`);
      expect(await screen.findByText(/vooraf geen laagste prijs/i)).toBeInTheDocument();
      expect(selected(c)).toBeNull();
      expect(supplierCalls()).toHaveLength(0);
    });

  it('dates of a results card are never replaced', async () => {
    const c = open(NAMED.replace('&name', '&transport=hotel_only&name'));
    await waitFor(() => expect(selected(c)).toBeTruthy());
    expect(asked('hotel-cheapest-stay')).toHaveLength(0);
  });
});

describe('the overview before the first check (HD-09.1)', () => {
  it('shows the date\'s own from price as indicative, and no total or price details', async () => {
    const c = open(`${NAMED}&auto=1`);
    await waitFor(() => expect(selected(c)).not.toBeNull());
    await waitFor(() => expect(c.querySelector('.overview-from').textContent).toMatch(/Vanaf €\s500 p\.p\./));
    expect(c.querySelector('.overview-from').textContent).toMatch(/Indicatief\. Controleer de actuele prijs/);
    expect(c.querySelector('.overview-total')).toBeNull();
    expect(supplierCalls()).toHaveLength(0);
  });
});

describe('hotel information and facilities (HD-10)', () => {
  it('lists the facts as label and value, and opens a facility category from its row', async () => {
    HOTEL = { stars: 5, categoryCode: '5EST', description: 'Aan zee.',
      facilities: [['Sports', 'Tennis'], ['Sports', 'Gym'], ['Sports', 'Football'], ['Catering', 'Restaurant'], ['Catering', 'Bar'], ['Catering', 'Café']]
        .map(([facilityGroupName, facilityName]) => ({ facilityGroupName, facilityName })),
      checkTimes: { checkIn: { from: '14:00' }, checkOut: { to: '12:00' } } };
    const c = open(`${NAMED}&auto=1`);
    await waitFor(() => expect(c.querySelector('.hf-card-head')).not.toBeNull());
    const head = c.querySelector('.hf-card-head');
    const list = document.getElementById(head.getAttribute('aria-controls'));
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(list.hidden).toBe(true);
    const calls = post.mock.calls.length;
    fireEvent.click(head);
    expect(head).toHaveAttribute('aria-expanded', 'true');
    expect(list.hidden).toBe(false);
    expect(list.querySelectorAll('li')).toHaveLength(Number(head.querySelector('.hf-card-count').textContent));
    expect(post.mock.calls).toHaveLength(calls);
    c.querySelectorAll('.hi-fact').forEach((f) => { expect(f.querySelector('dt').textContent).not.toBe(''); expect(f.querySelector('dd').textContent).not.toBe(''); });
  });
});
