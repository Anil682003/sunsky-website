import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';
import { onAskedDates } from './flightTestDates';

// HD-04 (Levent, 31 Dec 2026): nothing is asked live before the traveller's first successful check;
// after it every committed change is checked once, by itself, and only the newest answer counts.

const post = vi.fn();
const get = vi.fn();
const showToast = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: (...a) => get(...a) },
  SUPPLIER_TIMEOUT: 25000,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
const CHECK_IN = iso(30);
const NIGHTS = 7;
const RETURN_ON = iso(30 + NIGHTS);

// The strip centres the searched day, so the priced week runs from CHECK_IN − 3.
const CALENDAR = Array.from({ length: 7 }, (_, i) => ({
  date: iso(27 + i), price: 260 + i * 12, currency: 'EUR', isLowest: i === 0,
}));

// The dashboard's master list of departure airports. Charleroi is NOT on it: the team switched
// it off, and the seed still lists it as a popular airport.
const MASTER = [
  { code: 'BRU', name: 'Brussels Airport', city: 'Brussels', popular: true, sortOrder: 1 },
  { code: 'AMS', name: 'Amsterdam Schiphol', city: 'Amsterdam', popular: true, sortOrder: 2 },
  { code: 'EIN', name: 'Eindhoven', city: 'Eindhoven', popular: true, sortOrder: 3 },
  { code: 'OST', name: 'Ostend-Bruges', city: 'Ostend', popular: false, sortOrder: 4 },
];

const PRICED_ROOM = {
  roomName: 'Sea View Double', roomCode: 'DBL.SV', boardName: 'ALL INCLUSIVE', boardCode: 'AI',
  sellingRate: 1180, currency: 'EUR', rateKey: 'k1', cancellationPolicies: [],
};
const leg = (o) => ({
  from: 'BRU', to: 'AYT', airline: 'XQ', flightNumber: '1653',
  departure: `${CHECK_IN}T17:40:00`, arrival: `${CHECK_IN}T22:00:00`, duration: 260, ...o,
});
const RET = leg({ from: 'AYT', to: 'BRU', flightNumber: '1652', departure: `${RETURN_ON}T11:25:00`, arrival: `${RETURN_ON}T14:05:00` });
const BAGS = { checkedKg: 20, checkedPieces: 0, handKg: 0 };
// The cheapest fare, direct: the page's own default.
const DIRECT = { totalPrice: 1112, currency: 'EUR', flightKeys: ['d'], outbound: { legs: [leg({})] }, inbound: { legs: [RET] }, baggage: BAGS };
const flightAnswer = (flights) => ({ data: { results: { airtuerk: { available: flights.length > 0, flights } } } });
const hotelAnswer = (rooms) => ({ data: { results: { hotelbeds: { rooms } } } });

/** Answer the hotel and flight searches. Either may be a function (called per request). */
let hotelReply;
let flightReply;
beforeEach(() => {
  post.mockReset();
  get.mockReset();
  showToast.mockReset();
  hotelReply = () => Promise.resolve(hotelAnswer([PRICED_ROOM]));
  flightReply = () => Promise.resolve(flightAnswer([DIRECT]));
  post.mockImplementation((url, body) => {
    const u = String(url);
    if (u.includes('hotel-availability')) return hotelReply(body);
    // On the dates asked: the page offers only flights that make the stay it prices.
    if (u.includes('flight-availability')) return Promise.resolve(flightReply(body)).then((r) => onAskedDates(r, CHECK_IN, body));
    return Promise.resolve({ data: {} });
  });
  get.mockImplementation((url) => (String(url).includes('departure-airports')
    ? Promise.resolve({ data: { airports: MASTER } })
    : Promise.resolve({ data: {} })));
  globalThis.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar: CALENDAR }) });
    }
    if (u.includes('/hotels/bulk')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([{ hotelCode: '300984', name: 'Test Hotel', stars: 4, images: [], facilities: [] }]) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});
afterEach(() => { vi.restoreAllMocks(); });

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const makeStore = () => configureStore({ reducer: { auth: auth.reducer } });

const renderPage = ({ transport = 'package', rooms = 1 } = {}) => render(
  <Provider store={makeStore()}>
    <MemoryRouter initialEntries={[
      `/hotel/300984?checkIn=${CHECK_IN}&checkOut=${RETURN_ON}&adults=2&children=0&rooms=${rooms}`
      + `&nights=${NIGHTS}&destination=AYT&name=Test+Hotel&transport=${transport}&origin=BRU`,
    ]}>
      <Routes>
        <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
        <Route path="/checkout" element={<div data-testid="checkout">CHECKOUT</div>} />
      </Routes>
    </MemoryRouter>
  </Provider>,
);

/** Pick the first priced day in the strip and run the live check. */
const runCheck = async (user) => {
  const days = await waitFor(() => {
    const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(found.length).toBeGreaterThan(0);
    return found;
  });
  await user.click(days[0]);
  await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
  await waitFor(() => expect(post).toHaveBeenCalled());
};

const ROOMS = [PRICED_ROOM, { ...PRICED_ROOM, roomName: 'Family Room', roomCode: 'FAM.ST', sellingRate: 1390, rateKey: 'k2' }];
const MANUAL = /prijs & beschikbaarheid controleren/i;
const manual = () => screen.queryByRole('button', { name: MANUAL });
const hotelCalls = () => post.mock.calls.filter(([u]) => String(u).includes('hotel-availability/search')).map(([, b]) => b);
const flightCalls = () => post.mock.calls.filter(([u]) => String(u).includes('flight-availability/search')).map(([, b]) => b);
const total = (c) => c.querySelector('.overview-total-val')?.textContent.replace(/[^\d,]/g, '');
const book = (c) => c.querySelector('.overview-book-btn');
const days = () => screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
const quiet = () => new Promise((r) => { setTimeout(r, 700); });   // longer than the pause before a check
const priced = async (c, sum) => waitFor(() => expect(total(c)).toBe(sum));
const roomOption = (c, name) => [...c.querySelectorAll('.room-group')].find((g) => g.textContent.includes(name)).querySelector('.room-option');

describe('HD-04: automatic recheck', () => {
  it('Hotel Only: stepping the strip on while its prices load does not hold up the next check', async () => {
    const user = userEvent.setup();
    const answer = globalThis.fetch.getMockImplementation();
    const waiting = [];
    globalThis.fetch.mockImplementation((url) => (String(url).includes('hotel-price-calendar')
      ? new Promise((go) => { waiting.push(() => go(answer(url))); }) : answer(url)));
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await waitFor(() => expect(waiting.length).toBeGreaterThan(0));
    await user.click([...c.querySelectorAll('.fc-arrow')].at(-1));
    globalThis.fetch.mockImplementation(answer);
    waiting.forEach((go) => go());
    await waitFor(() => expect(days().length).toBeGreaterThan(1));
    await quiet();                                 // the weeks around it are read as well
    expect(c.querySelector('.overview-from').textContent).toMatch(/voor het hele verblijf/);
    await user.click(await screen.findByRole('button', { name: MANUAL }));
    await priced(c, '1180,00');
    await user.click(days().at(-1));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    await priced(c, '1180,00');
  }, 30000);

  it('one click, then one check per changed date; the button does not come back and the same date asks nothing', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await waitFor(() => expect(days().length).toBeGreaterThan(1));
    await quiet();
    expect(hotelCalls()).toHaveLength(0);
    await runCheck(user);
    await priced(c, '1180,00');
    expect(manual()).toBeNull();
    expect(hotelCalls()).toHaveLength(1);
    expect(screen.getByText(/dan controleren we de prijs automatisch opnieuw/i)).toBeTruthy();

    // The date already checked, clicked again.
    await user.click(c.querySelector('.fc-col.sel'));
    await quiet();
    expect(hotelCalls()).toHaveLength(1);

    let release;
    hotelReply = () => new Promise((r) => { release = () => r(hotelAnswer([{ ...PRICED_ROOM, sellingRate: 1300 }])); });
    await user.click(days().at(-1));
    expect(manual()).toBeNull();
    expect(book(c)).toBeDisabled();
    expect(book(c)).toHaveTextContent('Prijs wordt gecontroleerd');
    expect(total(c)).toBe('');
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    release();
    await priced(c, '1300,00');
    expect(book(c)).toBeEnabled();
    await quiet();
    expect(hotelCalls()).toHaveLength(2);
  }, 30000);

  it('A, then B, with the answer to A last: B stays; quick clicks make one question', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await priced(c, '1180,00');
    const answers = {};
    hotelReply = (b) => new Promise((r) => { answers[b.checkin] = (p) => r(hotelAnswer([{ ...PRICED_ROOM, sellingRate: p }])); });
    await user.click(days().at(-1));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    const a = hotelCalls()[1].checkin;
    await user.click(days().at(-1));
    await waitFor(() => expect(hotelCalls()).toHaveLength(3));
    const b = hotelCalls()[2].checkin;
    expect(b).not.toBe(a);
    answers[b](1500);
    await priced(c, '1500,00');
    answers[a](900);
    await quiet();
    expect(total(c)).toBe('1500,00');

    // Two dates within the pause: only the last is asked, and only when it was not answered before.
    const known = hotelCalls().map((x) => x.checkin);
    await user.click(days().at(-2));
    await user.click(days().at(-3));
    await quiet();
    const asked = hotelCalls().slice(3).map((x) => x.checkin);
    expect(asked.length).toBeLessThanOrEqual(1);
    asked.forEach((d) => expect(known).not.toContain(d));
  }, 30000);

  it('a first check that failed is not a success: the next date waits for the traveller', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.reject(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
    renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await screen.findByRole('button', { name: /opnieuw controleren/i });
    await user.click(days().at(-1));
    expect(await screen.findByRole('button', { name: MANUAL })).toBeEnabled();
    await quiet();
    expect(hotelCalls()).toHaveLength(1);
  }, 30000);

  it('a recheck that fails shows no old price, is not booked and offers a retry', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await priced(c, '1180,00');
    hotelReply = () => Promise.reject(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
    await user.click(days().at(-1));
    const retry = await screen.findByRole('button', { name: /opnieuw controleren/i });
    expect(total(c)).toBe('');
    await quiet();
    expect(hotelCalls()).toHaveLength(2);          // it does not keep trying by itself
    hotelReply = () => Promise.resolve(hotelAnswer([PRICED_ROOM]));
    await user.click(retry);
    await priced(c, '1180,00');
  }, 30000);

  it('travellers: nothing while editing or on Cancel, one check on Save, on the same date', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await priced(c, '1180,00');
    const field = () => c.querySelector('[data-stay-field=pax]');
    const more = () => within(screen.getByRole('dialog')).getAllByRole('button').find((x) => /meer|more|\+/i.test(`${x.getAttribute('aria-label')}${x.textContent}`));
    await user.click(field());
    await user.click(more());
    await quiet();
    expect(hotelCalls()).toHaveLength(1);
    await user.keyboard('{Escape}');
    await quiet();
    expect(hotelCalls()).toHaveLength(1);
    await user.click(field());
    await user.click(more());
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: /opslaan|toepassen/i }));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    expect(hotelCalls()[1]).toMatchObject({ adults: 3, checkin: hotelCalls()[0].checkin });
    await quiet();
    expect(hotelCalls()).toHaveLength(2);
  }, 30000);

  it('keeps the chosen room on another date; a room that is gone must be chosen again', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.resolve(hotelAnswer(ROOMS));
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await priced(c, '1180,00');
    await user.click(roomOption(c, 'Family Room'));
    await priced(c, '1390,00');
    await quiet();
    expect(hotelCalls()).toHaveLength(1);          // its price is from the same live answer
    await user.click(days().at(-1));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    await priced(c, '1390,00');

    hotelReply = () => Promise.resolve(hotelAnswer([PRICED_ROOM]));
    await user.click(days().at(-2));               // a date not asked before
    await waitFor(() => expect(book(c)).toHaveTextContent('Kies een kamer'));
    expect(total(c)).toBe('');
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/gekozen kamer is niet beschikbaar/i), 'error');
    await user.click(roomOption(c, 'Sea View Double'));
    await priced(c, '1180,00');
  }, 30000);

  it('a room chosen from prices older than five minutes is checked again', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.resolve(hotelAnswer(ROOMS));
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await priced(c, '1180,00');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => now + 6 * 60 * 1000);
    await user.click(roomOption(c, 'Family Room'));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    await priced(c, '1390,00');
  }, 30000);

  it('flight off and on again: each is checked by itself, an identical flight question is not asked twice', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await runCheck(user);
    await priced(c, '2292,00');
    expect(flightCalls()).toHaveLength(1);
    await user.click(c.querySelector('[data-stay-field=origin]'));
    await user.click(screen.getByRole('radio', { name: 'Alleen hotel' }));
    await waitFor(() => expect(hotelCalls()).toHaveLength(2));
    expect(hotelCalls()[1].productType).toBe('HOTEL_ONLY');
    await priced(c, '1180,00');
    await user.click(await screen.findByRole('button', { name: /voeg vluchten toe vanaf/i }));
    await priced(c, '2292,00');
    expect(manual()).toBeNull();
    expect(hotelCalls()).toHaveLength(2);          // the package's rooms were answered a moment ago
    expect(flightCalls()).toHaveLength(1);
  }, 30000);
});
