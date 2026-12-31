import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';
import { onAskedDates } from './flightTestDates';

// WHAT THE TRAVELLER CHOSE STAYS CHOSEN, AND WHAT NOBODY PRICED IS NEVER BOOKABLE.
//
// Spec 2.1, 2.7, 3.6 and 3.10, from the side of the traveller's own choices:
//
//   - A flight they picked in the list is theirs. A filter that excludes it, or a fresh answer
//     that no longer has it, leaves it on screen as their choice, says so, and makes them choose
//     again. It is never swapped for another flight behind their back. The page's OWN default is
//     a different thing and simply follows the filters.
//   - A room the supplier returned without a rate is listed as "Check price": there, but not an
//     offer. Never selectable, never the cheapest, never a number.
//   - A failed check claims no bookable price, and a confirmed "no" is never checked again.
//   - The airports asked about and offered are the dashboard's active list, not the seed.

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
// Dearer, one stop via Istanbul: the one the traveller picks by hand.
const VIA_IST = {
  totalPrice: 1240, currency: 'EUR', flightKeys: ['s'],
  outbound: { legs: [
    leg({ to: 'IST', airline: 'TK', flightNumber: '1940', departure: `${CHECK_IN}T09:00:00`, arrival: `${CHECK_IN}T13:00:00` }),
    leg({ from: 'IST', airline: 'TK', flightNumber: '2312', departure: `${CHECK_IN}T15:00:00`, arrival: `${CHECK_IN}T16:10:00` }),
  ] },
  inbound: { legs: [RET] }, baggage: BAGS,
};
const flightAnswer = (flights) => ({ data: { results: { airtuerk: { available: flights.length > 0, flights } } } });
const hotelAnswer = (rooms) => ({ data: { results: { hotelbeds: { rooms } } } });
const timeout = () => Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' });

/** Answer the hotel and flight searches. Either may be a function (called per request). */
let hotelReply;
let flightReply;
beforeEach(() => {
  post.mockReset();
  get.mockReset();
  showToast.mockReset();
  hotelReply = () => Promise.resolve(hotelAnswer([PRICED_ROOM]));
  flightReply = () => Promise.resolve(flightAnswer([DIRECT, VIA_IST]));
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

const renderPage = ({ transport = 'package' } = {}) => render(
  <Provider store={makeStore()}>
    <MemoryRouter initialEntries={[
      `/hotel/300984?checkIn=${CHECK_IN}&checkOut=${RETURN_ON}&adults=2&children=0&rooms=1`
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


// "Save flight" checks the flight, the stay and the total live before it applies the choice
// (Levent, 17 Dec 2026 §3): a failed check keeps the flight they had, a change needs their yes.
const pageCard = (c) => c.querySelector('.flight-section .flight-card');
const dialogOpen = (c) => !!c.querySelector('.modal-overlay.show');
const foot = (c) => c.querySelector('.modal-foot-note').textContent;
const alertBox = (c) => c.querySelector('.modal-save-check');
const total = (c) => c.querySelector('.mbp').textContent.replace(/[^\d,]/g, '');
const withFare = (f, over) => ({ ...f, ...over });
const searches = (path) => post.mock.calls.filter(([u]) => String(u).includes(path)).map(([, b]) => b);

/** Checked, the dialog open and the Istanbul flight armed. The answers can then be changed. */
const armIstanbul = async (user, c) => {
  await runCheck(user);
  await waitFor(() => expect(pageCard(c)?.textContent).toContain('XQ 1653'));
  // Every other airport the page probes has nothing.
  await user.click(await screen.findByRole('button', { name: /andere vlucht/i }));
  const card = await waitFor(() => {
    const found = [...c.querySelectorAll('.modal-flights .flight-card')].find((el) => el.textContent.includes('TK 1940'));
    expect(found).toBeTruthy();
    return found;
  });
  await user.click(card.querySelector('.fc-pick'));
  post.mockClear();
};
const save = (user) => user.click(screen.getByRole('button', { name: /vlucht opslaan/i }));

describe('Save flight checks the choice live first', () => {
  it('asks for this flight and this stay, holds the old flight meanwhile, then applies it', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    let release;
    const held = new Promise((r) => { release = r; });
    flightReply = () => held.then(() => flightAnswer([DIRECT, VIA_IST]));
    await save(user);

    expect(foot(container)).toMatch(/controleren de vlucht, het hotel en de prijs live/i);
    expect(container.querySelector('.modal-foot-save')).toBeDisabled();
    expect(pageCard(container).textContent).toContain('XQ 1653');
    expect(searches('flight-availability/search')).toHaveLength(1);
    expect(searches('flight-availability/search')[0]).toMatchObject({ from: 'BRU', to: 'AYT', adults: 2, package: true });
    expect(searches('hotel-availability/search')).toHaveLength(1);
    expect(searches('hotel-availability/search')[0]).toMatchObject({ hotelCode: '300984', productType: 'FLIGHT_HOTEL' });

    release();
    await waitFor(() => expect(dialogOpen(container)).toBe(false));
    expect(pageCard(container).textContent).toContain('TK 1940');
    // 1180 room + 1240 flight
    expect(total(container)).toContain('2420');
  }, 30000);

  // DUS-SUF EW 9852/9853, 31 Dec 2026: one Airtürk account sells the flight with 23 kg, the other
  // without. With the chosen fare's account silent, the other one's fare came back as a price change.
  it('asks only the account the fare came from, and its silence never becomes the other fare', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    const other = withFare(VIA_IST, { totalPrice: 1424, flightKeys: ['other-account'], baggage: { checkedKg: 23, checkedPieces: 0, handKg: 0 } });
    flightReply = (body) => (body.fareKey === 's'
      ? Promise.resolve({ data: { results: { airtuerk: { available: false, flights: [], error: 'no answer' } } } })
      : Promise.resolve(flightAnswer([other])));
    await save(user);
    await waitFor(() => expect(foot(container)).toMatch(/konden deze vlucht/i));
    expect(alertBox(container)).toBeNull();
    expect(searches('flight-availability/search').every((b) => b.fareKey === 's')).toBe(true);
    expect(searches('cached-search/confirm').map((b) => b.fareKey)).toEqual(['s']);
    expect(pageCard(container).textContent).toContain('XQ 1653');
  }, 30000);

  it('a changed price is shown and applied only on an explicit yes', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    flightReply = () => Promise.resolve(flightAnswer([DIRECT, withFare(VIA_IST, { totalPrice: 1300, flightKeys: ['fresh'] })]));
    await save(user);

    await waitFor(() => expect(alertBox(container)).toBeTruthy());
    expect(alertBox(container).textContent).toMatch(/De prijs is gewijzigd/);
    expect(alertBox(container).textContent.replace(/\./g, '')).toMatch(/2420.*2480/);
    expect(pageCard(container).textContent).toContain('XQ 1653');

    await user.click(screen.getByRole('button', { name: /akkoord en opslaan/i }));
    await waitFor(() => expect(dialogOpen(container)).toBe(false));
    expect(pageCard(container).textContent).toContain('TK 1940');
    expect(total(container)).toContain('2480');
  }, 30000);

  it('refusing the change keeps the flight they had, at its price', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    flightReply = () => Promise.resolve(flightAnswer([DIRECT, withFare(VIA_IST, { totalPrice: 1300 })]));
    await save(user);
    await waitFor(() => expect(alertBox(container)).toBeTruthy());
    await user.click(screen.getByRole('button', { name: /huidige vlucht houden/i }));
    expect(dialogOpen(container)).toBe(false);
    expect(pageCard(container).textContent).toContain('XQ 1653');
    expect(total(container)).toContain('2292');
  }, 30000);

  it('lost baggage and stricter cancellation are changes too, at the same price', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    flightReply = () => Promise.resolve(flightAnswer([DIRECT, withFare(VIA_IST, { baggage: { checkedKg: 0, checkedPieces: 0, handKg: 8 } })]));
    hotelReply = () => Promise.resolve(hotelAnswer([{ ...PRICED_ROOM, rateKey: 'k2', rateClass: 'NRF' }]));
    await save(user);
    await waitFor(() => expect(alertBox(container)).toBeTruthy());
    expect(alertBox(container).textContent).toMatch(/Deze vlucht heeft minder ruimbagage/);
    expect(alertBox(container).textContent).toMatch(/Ruimbagage: 20 kg → niet inbegrepen/);
    expect(alertBox(container).textContent).toMatch(/Hotel annuleren: .* → niet terugbetaalbaar/);
    expect(pageCard(container).textContent).toContain('XQ 1653');
  }, 30000);

  it('a cheaper flight without the baggage they have now is applied only on their yes', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    const NO_BAG = { checkedKg: 0, checkedPieces: 0, handKg: 8 };
    // As it was in the list from the start: nothing changes between the list and the live check.
    flightReply = () => Promise.resolve(flightAnswer([{ ...DIRECT, totalPrice: 1112 }, withFare(VIA_IST, { totalPrice: 1018, baggage: NO_BAG })]));
    await runCheck(user);
    // The page itself now leads with the cheapest, so the traveller holds the direct first.
    await waitFor(() => expect(pageCard(container)?.textContent).toMatch(/XQ 1653|TK 1940/));
    const pickCard = async (code) => {
      await user.click(await screen.findByRole('button', { name: /andere vlucht/i }));
      const el = [...container.querySelectorAll('.modal-flights .flight-card')].find((x) => x.textContent.includes(code));
      if (!el) { await user.click(screen.getByRole('button', { name: /^annuleren$/i })); return; }
      await user.click(el.querySelector('.fc-pick'));
      await save(user);
    };
    if (!pageCard(container).textContent.includes('XQ 1653')) {
      await pickCard('XQ 1653');
      await waitFor(() => expect(dialogOpen(container)).toBe(false));   // more baggage: nothing to ask
    }
    expect(total(container)).toContain('2292');

    await pickCard('TK 1940');
    await waitFor(() => expect(alertBox(container)).toBeTruthy());
    expect(alertBox(container).textContent).toMatch(/Deze vlucht heeft minder ruimbagage/);
    expect(alertBox(container).textContent).toMatch(/Ruimbagage: 20 kg → niet inbegrepen/);
    expect(alertBox(container).textContent.replace(/\./g, '')).toMatch(/2292.*2198/);
    expect(pageCard(container).textContent).toContain('XQ 1653');

    await user.click(screen.getByRole('button', { name: /akkoord en opslaan/i }));
    await waitFor(() => expect(dialogOpen(container)).toBe(false));
    expect(pageCard(container).textContent).toContain('TK 1940');
    expect(total(container)).toContain('2198');
  }, 40000);

  it('a room that became dearer is part of the new total', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    hotelReply = () => Promise.resolve(hotelAnswer([{ ...PRICED_ROOM, sellingRate: 1200, rateKey: 'k2' }]));
    await save(user);
    await waitFor(() => expect(alertBox(container)).toBeTruthy());
    expect(alertBox(container).textContent.replace(/\./g, '')).toMatch(/2420.*2440/);
  }, 30000);

  it('a flight or a room no longer sold keeps the old flight and says which one is gone', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    post.mockImplementation((url, body) => {
      const u = String(url);
      if (u.includes('hotel-availability')) return hotelReply(body);
      if (u.includes('cached-search/confirm')) return Promise.resolve({ data: { success: true, status: 'NOT_AVAILABLE' } });
      if (u.includes('flight-availability')) return Promise.resolve(onAskedDates(flightAnswer([DIRECT]), CHECK_IN, body));
      return Promise.resolve({ data: {} });
    });
    await save(user);
    await waitFor(() => expect(foot(container)).toMatch(/vlucht is niet meer beschikbaar\. Je huidige vlucht blijft staan/i));
    // Its own Airtürk account first; "no longer sold" is said only after every account was asked.
    expect(searches('cached-search/confirm').map((b) => b.fareKey)).toEqual(['s', undefined]);
    expect(container.querySelector('.modal-foot-save')).toBeDisabled();
    expect(pageCard(container).textContent).toContain('XQ 1653');

    // Opening the list again starts clean; now it is the room that is gone.
    await user.click(screen.getByRole('button', { name: /^annuleren$/i }));
    await user.click(await screen.findByRole('button', { name: /andere vlucht/i }));
    expect(foot(container)).toMatch(/kies een vlucht om je keuze/i);
    const via = [...container.querySelectorAll('.modal-flights .flight-card')].find((el) => el.textContent.includes('TK 1940'));
    await user.click(via.querySelector('.fc-pick'));
    expect(foot(container)).toMatch(/nieuwe vlucht geselecteerd/i);
    post.mockImplementation((url, body) => (String(url).includes('hotel-availability')
      ? Promise.resolve(hotelAnswer([])) : Promise.resolve(onAskedDates(flightAnswer([DIRECT, VIA_IST]), CHECK_IN, body))));
    await save(user);
    await waitFor(() => expect(foot(container)).toMatch(/kamer is niet meer beschikbaar/i));
    expect(pageCard(container).textContent).toContain('XQ 1653');
  }, 30000);

  it('a check that fails is not "gone": the old flight stays and Save can be tried again', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    flightReply = () => Promise.reject(timeout());
    await save(user);
    await waitFor(() => expect(foot(container)).toMatch(/konden deze vlucht nu niet controleren/i));
    expect(pageCard(container).textContent).toContain('XQ 1653');

    flightReply = () => Promise.resolve(flightAnswer([DIRECT, VIA_IST]));
    await save(user);
    await waitFor(() => expect(dialogOpen(container)).toBe(false));
    expect(pageCard(container).textContent).toContain('TK 1940');
  }, 30000);

  it('closing the dialog during the check drops its answer', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await armIstanbul(user, container);
    let release;
    const held = new Promise((r) => { release = r; });
    flightReply = () => held.then(() => flightAnswer([DIRECT, VIA_IST]));
    await save(user);
    await user.click(screen.getByRole('button', { name: /^annuleren$/i }));
    release();
    await new Promise((r) => { setTimeout(r, 50); });
    expect(dialogOpen(container)).toBe(false);
    expect(pageCard(container).textContent).toContain('XQ 1653');
    expect(total(container)).toContain('2292');
  }, 30000);

  it('a filter never drops the baggage by itself; asking for flights without it does', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    const NO_BAG = { checkedKg: 0, checkedPieces: 0, handKg: 8 };
    flightReply = () => Promise.resolve(flightAnswer([DIRECT, withFare(VIA_IST, { baggage: NO_BAG })]));
    await runCheck(user);
    await waitFor(() => expect(pageCard(container)?.textContent).toContain('XQ 1653'));
    await user.click(await screen.findByRole('button', { name: /andere vlucht/i }));

    // Only the Istanbul flight, without checked baggage, is left by the airline filter.
    await user.click(await screen.findByRole('checkbox', { name: /turkish/i }));
    await waitFor(() => expect(container.querySelector('.modal-flights').textContent).toMatch(/past niet meer bij je filters/i));
    expect(pageCard(container).textContent).toContain('XQ 1653');
    expect(screen.queryByRole('button', { name: /doorgaan naar afrekenen/i })).not.toBeInTheDocument();
    // Choosing it asks first.
    await user.click(container.querySelector('.modal-flights .fc-pick'));
    await save(user);
    await waitFor(() => expect(alertBox(container)?.textContent).toMatch(/minder ruimbagage/));
    await user.click(screen.getByRole('button', { name: /huidige vlucht houden/i }));
    expect(pageCard(container).textContent).toContain('XQ 1653');

    // "Zonder ruimbagage" is the traveller's own request: the page follows it, as before.
    await user.click(await screen.findByRole('button', { name: /andere vlucht/i }));
    await user.click(screen.getByRole('button', { name: /alle filters resetten/i }));
    await user.click(await screen.findByRole('checkbox', { name: /zonder ruimbagage/i }));
    await waitFor(() => expect(pageCard(container).textContent).toContain('TK 1940'));
  }, 40000);
});
