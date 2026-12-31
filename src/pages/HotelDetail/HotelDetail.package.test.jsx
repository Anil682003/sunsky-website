import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { useEffect } from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// The hotel page of a Flight + Hotel package (7 Oct 2026): the strip is the package matrix, the
// live check asks about the package the results card priced (its flight dates, arrival airport
// and exact flights), and the board shown is the room's own.

const post = vi.fn();
const get = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: (...a) => get(...a) },
  SUPPLIER_TIMEOUT: 25000,
}));
const showToast = vi.fn();
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
}));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
// An overnight package: the flight leaves the evening before check-in.
const DEP = iso(29);
const CHECK_IN = iso(30);
const CHECK_OUT = iso(37);

const PKG_OUT = { from: 'FRA', to: 'AYT', airline: 'XQ', flightNumber: 'XQ141', departure: `${DEP}T23:35:00`, arrival: `${CHECK_IN}T04:10:00`, duration: 215 };
const PKG_BACK = { from: 'AYT', to: 'FRA', airline: 'XQ', flightNumber: 'XQ140', departure: `${CHECK_OUT}T09:15:00`, arrival: `${CHECK_OUT}T12:05:00`, duration: 230 };
const TK_OUT = { from: 'FRA', to: 'AYT', airline: 'TK', flightNumber: 'TK1590', departure: `${DEP}T06:00:00`, arrival: `${DEP}T12:00:00`, duration: 300 };
const TK_BACK = { from: 'AYT', to: 'FRA', airline: 'TK', flightNumber: 'TK1591', departure: `${CHECK_OUT}T13:00:00`, arrival: `${CHECK_OUT}T17:00:00`, duration: 300 };
const fare = (totalPrice, out, back, key) => ({
  totalPrice, currency: 'EUR', outbound: { legs: [out] }, inbound: { legs: [back] }, flightKeys: [key],
  baggage: { checkedKg: 20, checkedPieces: 0, handKg: 8 },
});
// The admin's stored flights for the stay (/package-flights): where the other airports come from.
const storedFlights = (...fares) => ({ success: true, status: fares.length ? 'FEASIBLE' : 'NOT_FEASIBLE',
  flights: fares.map((f) => ({ departureAirport: f.outbound.legs[0].from, arrivalAirport: 'AYT', price: f.totalPrice, currency: 'EUR', outbound: f.outbound, inbound: f.inbound })) });
const PKG_FARE = fare(1000, PKG_OUT, PKG_BACK, 'k-pkg');
const TK_FARE = fare(900, TK_OUT, TK_BACK, 'k-tk');
// The same other flight when it costs MORE than the package's: the package flight is then still
// the cheapest and is held (Levent, 24 Nov 2026: with no choice made, the cheapest is held).
const TK_DEAR = fare(1100, TK_OUT, TK_BACK, 'k-tk');
// Another flight for the SAME stay: it lands on the check-in day and flies home on the check-out
// day. TK_FARE / TK_DEAR land the day before the check-in, so they never match this stay and are
// not offered (Levent, 3 Dec 2026).
const TK_NIGHT = fare(900, { ...TK_OUT, departure: `${DEP}T22:00:00`, arrival: `${CHECK_IN}T02:00:00` }, TK_BACK, 'k-tk');

const ROOMS = [{ roomName: 'Double Room', roomCode: 'DBL', boardName: 'ROOM ONLY', boardCode: 'RO', sellingRate: 500, currency: 'EUR', rateKey: 'r1', cancellationPolicies: [] }];

// The matrix: the package's own date, and one more.
const cell = (date, checkin, total, legsOut, legsBack) => ({
  date, state: 'AVAILABLE', offerValidation: 'INDICATIVE', sunskyPayableTotal: total, pricePerPerson: Math.ceil(total / 2), currency: 'EUR',
  travelDays: 9, stay: { checkin, checkout: CHECK_OUT, nights: 7 }, departureAirport: 'FRA', arrivalAirport: 'AYT', room: 'DBL', board: 'RO',
  flight: { price: total - 500, outbound: { departureDate: date, legs: legsOut }, inbound: { departureDate: CHECK_OUT, legs: legsBack } },
  cheapest: false,
});
let MATRIX;
let LIVE_ROOMS;       // the live check's rates
let SEARCH;           // the live search's flights
let CONFIRM;          // { status, data } of the confirm endpoint
let CAL;              // the hotel calendar's days (null: a priced week)

const PKG_QS = [
  'pkgOut=XQ%7C141%7C' + encodeURIComponent(`${DEP}T23:35`),
  'pkgBack=XQ%7C140%7C' + encodeURIComponent(`${CHECK_OUT}T09:15`),
  `pkgDep=${DEP}`, `pkgRet=${CHECK_OUT}`, 'pkgFrom=FRA', 'pkgTo=AYT', 'pkgFlight=1000', 'pkgDays=9',
].join('&');

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [
    { ...cell(DEP, CHECK_IN, 1400, [PKG_OUT], [PKG_BACK]), cheapest: true },
    cell(iso(31), iso(31), 1600, [{ ...TK_OUT, departure: `${iso(31)}T06:00:00` }], [TK_BACK]),
  ] };
  SEARCH = [PKG_FARE, TK_DEAR];
  LIVE_ROOMS = ROOMS;
  CONFIRM = { status: 200, data: { success: true, status: 'CONFIRMED', flight: PKG_FARE } };
  CAL = null;
  get.mockImplementation((url) => (String(url).includes('package-matrix')
    ? Promise.resolve({ data: MATRIX })
    : Promise.resolve({ data: {} })));
  post.mockImplementation((url) => {
    const u = String(url);
    if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: LIVE_ROOMS } } } });
    if (u.includes('cached-search/confirm')) {
      return CONFIRM.status === 200
        ? Promise.resolve({ data: CONFIRM.data })
        : Promise.reject(Object.assign(new Error(`HTTP ${CONFIRM.status}`), { response: { status: CONFIRM.status, data: CONFIRM.data } }));
    }
    if (u.includes('flight-availability/search')) return Promise.resolve({ data: { results: { airtuerk: { flights: SEARCH } } } });
    return Promise.resolve({ data: {} });
  });
  globalThis.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) {
      const calendar = CAL || Array.from({ length: 7 }, (_, i) => ({ date: iso(27 + i), price: 300 + i * 10, currency: 'EUR' }));
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar }) });
    }
    if (u.includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [{ hotelCode: '592205', name: 'Royal Test', stars: 5, images: [], facilities: [] }] }) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const seen = vi.fn();
let handedOver = null;
function CheckoutStub() {
  const booking = useLocation().state?.booking || null;
  useEffect(() => { seen(booking); }, [booking]);
  return <div data-testid="checkout">CHECKOUT</div>;
}
const renderPage = (extra = `&${PKG_QS}`, transport = 'package', party = 'adults=2&children=0') => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[`/hotel/592205?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}&${party}&rooms=1&nights=7&destination=TRAYT&name=Royal+Test&origin=FRA&transport=${transport}${extra}`]}>
      <Routes>
        <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
        <Route path="/checkout" element={<CheckoutStub />} />
      </Routes>
    </MemoryRouter>
  </Provider>
);

const flightSearches = () => post.mock.calls.filter(([u]) => String(u).includes('flight-availability/search'));
const confirms = () => post.mock.calls.filter(([u]) => String(u).includes('cached-search/confirm'));
const priceDays = async () => waitFor(() => {
  const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
  expect(found.length).toBeGreaterThan(0);
  return found;
});
// A traveller must PICK a departure date on the strip before the check (Levent, 17 Nov 2026):
// the first priced date is the package's own.
const runCheck = async (user) => {
  const days = await priceDays();
  await user.click(days[0]);
  await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
  await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));
};

describe('the strip of a Flight + Hotel package is the package matrix', () => {
  it('asks the matrix for this hotel from the package departure date, not the hotel calendar', async () => {
    renderPage();
    const days = await priceDays();
    expect(get).toHaveBeenCalledWith('/flight-availability/package-matrix', expect.objectContaining({
      // The card's airport (FRA) is shown in the bar, so the strip prices from it too (Levent,
      // 28 Nov 2026: the bar said Münster while a date showed a Cologne price). Ticked airports
      // from Results, or "No preference", still compare several.
      params: expect.objectContaining({ hotelCode: '592205', destination: 'TRAYT', date: DEP, travelDays: '9', origins: 'FRA', adults: '2' }),
    }));
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('hotel-price-calendar'))).toBe(false);
    // Per person, flight + hotel: €1,400 for two is €700 p.p.
    expect(days[0].getAttribute('aria-label')).toMatch(/€\s700/);
    // No hotel-only note on a package strip.
    expect(screen.queryByText(/dit zijn hotelprijzen/i)).toBeNull();
  });

  it('a matrix that cannot answer leaves the hotel calendar, marked as hotel prices, so a date can still be checked', async () => {
    get.mockImplementation(() => Promise.reject(Object.assign(new Error('HTTP 500'), { response: { status: 500, data: {} } })));
    renderPage();
    await priceDays();
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('hotel-price-calendar'))).toBe(true);
    expect(screen.getByText(/dit zijn hotelprijzen/i)).toBeInTheDocument();
  });

  it('a matrix with no package date around this one: no hotel-price strip, the cheapest holiday offered', async () => {
    // Incl. flight never offers days with no flight as holidays (Levent, 25 Oct 2026).
    MATRIX = { success: true, status: 'NO_FLIGHT_DATE', cells: [], prev: null, next: null };
    renderPage();
    expect(await screen.findByText(/geen vakantie met vlucht rond deze data/i)).toBeInTheDocument();
    expect(screen.queryByText(/dit zijn hotelprijzen/i)).toBeNull();
    expect(screen.getByRole('button', { name: /toon goedkoopste vakantie met vlucht/i })).toBeInTheDocument();
  });

  it('a date with flights and no room is not pickable', async () => {
    MATRIX.cells.push({ date: iso(33), state: 'NO_VALID_COMBINATION', flights: 2 });
    const { container } = renderPage();
    await priceDays();
    // Seven columns always (Levent, 4 Nov 2026): a short list is topped up with "Not available"
    // calendar days, so several columns are empty; every one is unpickable.
    const empty = container.querySelectorAll('.fc-col.fc-empty');
    expect(container.querySelectorAll('.fc-col')).toHaveLength(7);
    expect(empty.length).toBeGreaterThanOrEqual(1);
    for (const b of empty) expect(b.disabled).toBe(true);
    expect(screen.getByRole('button', { name: /niet beschikbaar voor jouw selectie/i }).disabled).toBe(true);
  });

  it('Hotel only keeps the hotel calendar and never asks the matrix', async () => {
    renderPage(`&${PKG_QS}`, 'hotel_only');
    await priceDays();
    expect(get.mock.calls.some(([u]) => String(u).includes('package-matrix'))).toBe(false);
    expect(globalThis.fetch.mock.calls.some(([u]) => String(u).includes('hotel-price-calendar'))).toBe(true);
  });
});

describe('the live check asks about the package the card priced', () => {
  it('searches the package flight dates and arrival airport, and confirms its exact flights', async () => {
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    expect(flightSearches()[0][1]).toMatchObject({ from: 'FRA', to: 'AYT', depdate: DEP, retdate: CHECK_OUT, package: true });
    await waitFor(() => expect(confirms()).toHaveLength(1));
    expect(confirms()[0][1]).toMatchObject({
      from: 'FRA', to: 'AYT', depdate: DEP, retdate: CHECK_OUT, adults: 2, children: 0, infants: 0, totalPrice: 1000,
      outbound: { legs: [{ airline: 'XQ', flightNumber: '141', departure: `${DEP}T23:35` }] },
      inbound: { legs: [{ airline: 'XQ', flightNumber: '140', departure: `${CHECK_OUT}T09:15` }] },
    });
  });

  it('"No booking fees" appears only once the live check has priced it; no hand-luggage line, no local-charges note (Levent, batch 4)', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await priceDays();
    expect(container.querySelector('.overview-extras')?.textContent || '').not.toMatch(/geen boekingskosten/i);
    expect(container.textContent).not.toMatch(/lokale belastingen en kosten/i);
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-extras').textContent).toMatch(/geen boekingskosten/i));
    // The baggage is spelled out under the trip ("8 kg inbegrepen"); a separate "Hand luggage
    // included" line said it twice, and the general local-charges note is gone (Levent, batch 4).
    expect(container.querySelector('.overview-extras').textContent).not.toMatch(/handbagage inbegrepen/i);
    expect(container.querySelector('.overview-note')).toBeNull();
    expect(container.textContent).not.toMatch(/verplicht ter plaatse/i);
    expect(container.querySelector('[data-local-costs]')).toBeNull();
  });

  it('a baby is in the total and in the number of travellers, never in a price per person (Levent, 31 Dec 2026)', async () => {
    const user = userEvent.setup();
    const { container } = renderPage(`&${PKG_QS}`, 'package', 'adults=2&children=1&childAges=1');
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toMatch(/€/));
    const cents = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'));
    const total = cents(container.querySelector('.overview-total-val').textContent);
    expect(total).toBeGreaterThan(0);
    const avg = container.querySelector('[data-testid="average-per-person"] .overview-row-val').textContent;
    expect(cents(avg.replace('p.p.', ''))).toBeCloseTo(total / 2, 2);
    expect(container.querySelector('.overview-body:not(.overview-trip)')).toHaveTextContent(/aantal reizigers\s*3/i);
  });

  it('spells the package out on the overview: flights, rooms and baggage, then the price per head and in total (client design, Nov 2026)', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));

    const row = (label) => [...container.querySelectorAll('.overview-trip-row')]
      .find((el) => el.querySelector('.overview-trip-k')?.textContent.trim().toLowerCase() === label);
    expect(row('vluchten')).toHaveTextContent('Frankfurt (FRA) – Antalya (AYT)');
    expect(row('vluchten')).toHaveTextContent(/heen- en terugvlucht/i);
    expect(row('kamers')).toHaveTextContent('Kamer 1');
    expect(row('kamers')).toHaveTextContent('Double Room');
    // Every line is the fare's own allowance: 20 kg in the hold, an 8 kg cabin bag, and the
    // personal item on the same baseline the flight-details table prints it on.
    expect(row('bagage')).toHaveTextContent(/persoonlijk item: inbegrepen/i);
    expect(row('bagage')).toHaveTextContent(/handbagage: 8 kg/i);
    expect(row('bagage')).toHaveTextContent(/ruimbagage: 20 kg/i);
    // The ticket's cancellation term is in the conditions, not repeated here (Levent, 25 Dec 2026).
    expect(row('annulering van de vlucht')).toBeUndefined();

    // Price details: the party and the trip price; the total band naming the party; and the
    // average per person DIRECTLY UNDER the total (Price Display brief, 26 Nov 2026).
    const body = container.querySelector('.overview-body:not(.overview-trip)');
    expect(body).not.toHaveTextContent(/reisprijs per persoon/i);
    expect(body).toHaveTextContent(/aantal reizigers\s*2/i);
    expect(container.querySelector('.overview-total')).toHaveTextContent(/voor 2 volwassenen/i);
    const avg = container.querySelector('[data-testid="average-per-person"]');
    expect(avg).toHaveTextContent(/gemiddeld per persoon/i);
    expect(avg).toHaveTextContent('€ 750,00 p.p.');
    expect(container.querySelector('.overview-total').nextElementSibling.contains(avg)).toBe(true);
    // No deposit rule in the config: no split is invented.
    expect(container.textContent).not.toMatch(/voorschot|resterend saldo/i);

    // The baggage tile under the green card says the same three things, each "Inbegrepen".
    const bags = container.querySelector('.fc-facts .fcu-bags');
    expect(bags).toHaveTextContent(/ruimbagage: 20 kg/i);
    expect(bags).toHaveTextContent(/handbagage: 8 kg/i);
    expect(bags).toHaveTextContent(/persoonlijk item/i);
    expect(bags.querySelectorAll('.fcu-bag-ok')).toHaveLength(3);
    // And the green card captions the total for what it is: flight and hotel, live.
    expect(container.querySelector('.av-price-total')).toHaveTextContent(/totale live pakketprijs voor 2 volwassenen/i);
  });

  it('previews the deposit and the balance when the dashboard splits the payment', async () => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('checkout-config')) {
        return Promise.resolve({ data: { success: true, data: { deposit: { enabled: true, percent: 40, balanceDueDaysBeforeDeparture: 10, minAmount: 0 } } } });
      }
      return Promise.resolve({ data: {} });
    });
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));

    // 40% of €1,500 under the checkout's own arithmetic; what is left is the balance.
    const pay = await waitFor(() => {
      const el = container.querySelector('.overview-pay:not(.overview-pay-avg)');
      expect(el).toBeTruthy();
      return el;
    });
    expect(pay).toHaveTextContent(/voorschot/i);
    expect(pay).toHaveTextContent('€ 600');
    expect(pay).toHaveTextContent(/resterend saldo aan sunsky/i);
    expect(pay).toHaveTextContent('€ 900');
  });

  it('holds the package flight while it is still the cheapest: room €500 + flight €1,000', async () => {
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    await waitFor(() => expect(screen.getAllByText(/€\s1\.500/).length).toBeGreaterThan(0));
    expect(screen.queryAllByText(/€\s1\.?400/).length).toBeGreaterThan(0);  // the estimate, struck through
    expect(screen.queryByText(/niet meer te koop/i)).toBeNull();
  });

  it('a flight cheaper than the package\'s since the night is the one held (Levent, 24 Nov 2026)', async () => {
    SEARCH = [TK_NIGHT, PKG_FARE];
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.400,00'));   // 500 + 900
    expect(screen.queryByText(/meer dan de goedkoopste/i)).toBeNull();
  });

  it('a cheaper flight landing the day BEFORE the check-in is not held: the package flight is (Levent, 3 Dec 2026)', async () => {
    // TK lands at 12:00 on the departure day; the stay starts the next day. Held, it left a night
    // with no hotel and a cart shorter than the trip (Jasmine Palace, Pegasus 01:50 -> 09:15).
    SEARCH = [TK_FARE, PKG_FARE];
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));   // 500 + 1000
    const book = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen/i.test(b.textContent) && !b.disabled);
    await user.click(book);
    await screen.findByTestId('checkout');
    const handed = seen.mock.calls.at(-1)[0];
    expect(handed.api.flight.flightKeys).toEqual(['k-pkg']);
    // The cart is told the trip as picked: departure -> return date, 9 days, not the 7 hotel nights.
    expect(handed.trip).toEqual({ from: DEP, to: CHECK_OUT, days: 9 });
    expect(handed.api.hotel).toMatchObject({ checkin: CHECK_IN, checkout: CHECK_OUT, nights: 7 });
  });

  it('a package flight beyond the capped list is added from the confirm and held', async () => {
    SEARCH = [TK_DEAR];
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    await waitFor(() => expect(screen.getAllByText(/€\s1\.500/).length).toBeGreaterThan(0));
  });

  it('the search failed but the confirm found the flight: still a package to book', async () => {
    post.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: ROOMS } } } });
      if (u.includes('cached-search/confirm')) return Promise.resolve({ data: CONFIRM.data });
      if (u.includes('flight-availability/search')) return Promise.reject(Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }));
      return Promise.resolve({ data: {} });
    });
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    await waitFor(() => expect(screen.getAllByText(/€\s1\.500/).length).toBeGreaterThan(0));
  });

  it('gone: the best alternative is held at its live price, and the page says why', async () => {
    SEARCH = [TK_NIGHT];
    CONFIRM = { status: 200, data: { success: true, status: 'NOT_AVAILABLE', reason: 'OUTBOUND_NOT_FOUND' } };
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    expect(await screen.findByText(/niet meer te koop/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText(/€\s1\.400/).length).toBeGreaterThan(0));     // 500 + 900
  });

  it('gone, and the only other flight lands the day before the check-in: nothing is offered, and the page says why', async () => {
    SEARCH = [TK_FARE];
    CONFIRM = { status: 200, data: { success: true, status: 'NOT_AVAILABLE', reason: 'OUTBOUND_NOT_FOUND' } };
    // The stored flights answered: no other airport has one for this stay.
    const base = get.getMockImplementation();
    get.mockImplementation((url) => (String(url).includes('/package-flights') ? Promise.resolve({ data: storedFlights() }) : base(url)));
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    // The card's airport: its offer is gone; and no airport has a flight that makes this stay.
    expect(await screen.findByText(/het aanbod vanaf frankfurt is niet meer beschikbaar/i)).toBeInTheDocument();
    expect(await screen.findByText(/geen van onze vertrekluchthavens heeft een vlucht die past bij de data van dit hotelverblijf/i)).toBeInTheDocument();
    expect(container.querySelector('.overview-total-val').textContent).not.toMatch(/\d/);
    expect(seen).not.toHaveBeenCalled();
  });

  it('a confirm that failed is never "sold out"', async () => {
    SEARCH = [TK_NIGHT];
    CONFIRM = { status: 502, data: { success: false, status: 'SOURCE_ERROR', message: 'supplier down' } };
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    expect(await screen.findByText(/konden de vlucht van deze pakketreis nu niet controleren/i)).toBeInTheDocument();
    expect(screen.queryByText(/niet meer te koop/i)).toBeNull();
  });

  it('a stay that is not the package\'s asks its own dates, and confirms nothing', async () => {
    const user = userEvent.setup();
    renderPage();
    const days = await priceDays();
    await user.click(days[1]);                                          // the other matrix date: its own package
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));
    // That date's package is a day flight leaving on its check-in day.
    expect(flightSearches()[0][1]).toMatchObject({ depdate: iso(31), retdate: CHECK_OUT, to: 'AYT' });
    // Its stay is 6 nights, not the 7 on screen before: the room is priced for that stay.
    const roomCheck = post.mock.calls.find(([u]) => String(u).includes('hotel-availability'));
    expect(roomCheck[1]).toMatchObject({ checkin: iso(31), checkout: CHECK_OUT });
    // Picking a date re-centres the strip on it (Levent, 27 Oct 2026): one matrix request around
    // that departure date, with the same trip length.
    const mx = get.mock.calls.filter(([u]) => String(u).includes('package-matrix'));
    expect(mx).toHaveLength(2);
    expect(mx[1][1].params).toMatchObject({ date: iso(31), travelDays: mx[0][1].params.travelDays });
  });

  it('the arrows page the matrix by its own flight dates', async () => {
    MATRIX.next = iso(45);
    const user = userEvent.setup();
    renderPage();
    await priceDays();
    expect(screen.getByRole('button', { name: /eerdere data tonen/i }).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: /latere data tonen/i }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('/flight-availability/package-matrix', expect.objectContaining({
      params: expect.objectContaining({ date: iso(45) }),
    })));
  });

  it('a link without a package (a bookmark, a share) asks the stay dates as before', async () => {
    const user = userEvent.setup();
    // The matrix could not answer (an outage, not "no packages"): the hotel calendar stays.
    MATRIX = { success: false };
    renderPage('');
    await priceDays();
    await user.click(screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i }).find((b) => b.getAttribute('aria-pressed') === 'true')
      || screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i })[0]);
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));
    expect(flightSearches()[0][1].to).toBe('TRAYT');
    expect(confirms()).toHaveLength(0);
  });

  it('an overnight flight: the action card and overview show the trip from its departure day', async () => {
    // The package flies out on DEP and checks in a day later (Bali: out Wed 6 Jan, hotel Thu
    // 7 Jan). The strip selects the departure, so every date on the page starts there too
    // (Levent, 28 Oct 2026), and the trip ends on the return flight's day.
    const user = userEvent.setup();
    renderPage();
    await user.click((await priceDays())[0]);                    // the traveller picks the date
    const dayOf = (isoDate) => String(Number(isoDate.slice(8, 10)));
    const act = await waitFor(() => { const el = document.querySelector('.fc-act-date'); expect(el).toBeTruthy(); return el; });
    const [from, to] = act.textContent.split('–').map((x) => x.trim());
    expect(from.split(' ')[1]).toBe(dayOf(DEP));
    expect(to.split(' ')[1]).toBe(dayOf(CHECK_OUT));
    const overview = document.querySelector('.overview-dates').textContent.split('–')[0];
    expect(overview.match(/\d+/)[0]).toBe(dayOf(DEP));          // not the check-in day after it
  });

  it('checkout gets the flight\'s own dates and arrival airport, and the base price without SGR', async () => {
    const user = userEvent.setup();
    renderPage();
    await runCheck(user);
    await waitFor(() => expect(screen.getAllByText(/€\s1\.500/).length).toBeGreaterThan(0));
    // The sticky sidebar card (and its 'Book now') is gone; the overview block's
    // 'Continue to checkout' is the one desktop CTA now.
    const book = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen|continue to checkout|nu boeken|boek nu|book now/i.test(b.textContent) && !b.disabled);
    await user.click(book);
    await screen.findByTestId('checkout');
    handedOver = seen.mock.calls.at(-1)[0];
    expect(handedOver.api.flight).toMatchObject({ from: 'FRA', to: 'AYT', depdate: DEP, retdate: CHECK_OUT, price: 1000, flightKeys: ['k-pkg'] });
    expect(handedOver.search).toMatchObject({ checkin: CHECK_IN, checkout: CHECK_OUT, flightTo: 'AYT', flightDepdate: DEP, flightRetdate: CHECK_OUT });
    // €1,500 for two: €750 p.p.
    expect(handedOver.ppPrice).toBe(750);
    expect(handedOver.board).toBe('ROOM ONLY');
  });
});

describe('mandatory local costs after the live check (UI-09)', () => {
  // Hotelbeds' own shape: one tax payable at the hotel, one already in the rate.
  const TAXED = [{ ...ROOMS[0], taxes: { allIncluded: false, taxes: [
    { included: false, amount: '12.40', currency: 'EUR', clientAmount: '12.40', clientCurrency: 'EUR', type: 'TAXESANDFEES' },
    { included: true, amount: '30.00', currency: 'EUR', clientAmount: '30.00', clientCurrency: 'EUR', type: 'TAX' },
  ] } }];
  const hotelChecks = () => post.mock.calls.filter(([u]) => String(u).includes('hotel-availability'));

  it('a known €12.40 shows as € 12,40 under the live price and above the button; the total stays €1,500', async () => {
    LIVE_ROOMS = TAXED;
    const user = userEvent.setup();
    const { container } = renderPage();
    await priceDays();
    // Before the click: cache data only, so nothing about local costs and no live call.
    expect(hotelChecks()).toHaveLength(0);
    expect(container.querySelector('[data-local-costs]')).toBeNull();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.av-local-costs')).not.toBeNull());
    expect(container.querySelector('.av-local-costs').textContent.replace(/\u00A0/g, ' ')).toBe('Verplicht ter plaatse te betalen: € 12,40');
    // In the overview a row like the others: the label left, the amount right (26 Nov 2026).
    const ov = container.querySelector('.overview-local-row');
    expect(ov.querySelector('.overview-row-label').textContent).toMatch(/^Verplicht ter plaatse te betalen/);
    expect(ov.querySelector('.overview-row-val').textContent.replace(/\u00A0/g, ' ')).toBe('€ 12,40');
    // Under the figure, before the button.
    expect(container.querySelector('.overview-total').compareDocumentPosition(ov) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ov.compareDocumentPosition(container.querySelector('.overview-book-btn')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Not added: room €500 + flight €1,000.
    expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00');
    expect(container.textContent).not.toMatch(/1\.512|1\.512|€\s1\.513/);
    // The general note is not back beside the real amount.
    expect(container.textContent).not.toMatch(/lokale belastingen en kosten/i);

    const book = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen/i.test(b.textContent) && !b.disabled);
    await user.click(book);
    await screen.findByTestId('checkout');
    const handed = seen.mock.calls.at(-1)[0];
    expect(handed.localCost).toEqual({ kind: 'known', amount: 12.4, currency: 'EUR' });
    // The price the checkout charges from is untouched, and the local cost never enters `api`.
    expect(handed.ppPrice).toBe(750);
    expect(handed.api.hotel.price).toBe(500);
    expect(JSON.stringify(handed.api)).not.toMatch(/localCost|12\.4/);
  });

  // A rate with no `taxes` at all (Diana, W2M, most Hotelbeds rates) is the "No booking fees" test
  // above: nothing shown.
  it('a Hotelbeds rate whose taxes are all included: nothing, never € 0', async () => {
    LIVE_ROOMS = [{ ...ROOMS[0], taxes: { allIncluded: true, taxes: [{ included: true, amount: '12.40', currency: 'EUR' }] } }];
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));
    expect(container.querySelector('[data-local-costs]')).toBeNull();
    expect(container.textContent).not.toMatch(/verplicht ter plaatse|€ 0,00/i);
  });

  it('Hotel only: the live rate\'s local tax shows the same way', async () => {
    LIVE_ROOMS = TAXED;
    const user = userEvent.setup();
    const { container } = renderPage(`&${PKG_QS}`, 'hotel_only');
    await priceDays();
    expect(container.querySelector('[data-local-costs]')).toBeNull();
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(container.querySelector('.overview-local-row')).not.toBeNull());
    // One availability search. The selected Hotelbeds rate is also rate-checked once, for its
    // remarks (Levent, 20 Nov 2026), even though its local tax was already known.
    expect(hotelChecks().filter(([u]) => String(u).includes('/search'))).toHaveLength(1);
    await waitFor(() => expect(hotelChecks().filter(([u]) => String(u).includes('/checkrate'))).toHaveLength(1));
    expect(container.querySelector('.overview-local-row .overview-row-val').textContent.replace(/\u00A0/g, ' ')).toBe('€ 12,40');
    expect(container.querySelector('.av-local-costs').textContent.replace(/\u00A0/g, ' ')).toBe('Verplicht ter plaatse te betalen: € 12,40');
    expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A0500,00');
  });
});

describe('the hotel remarks of the checked rate (Levent, 20 Nov 2026)', () => {
  const REMARKS = 'Minimum check-in age 18.\nDeposit on arrival.\n\nCancellations follow the conditions of this rate.';
  const withCheckrate = (answer) => {
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('/checkrate')
      ? Promise.resolve({ data: { success: true, available: true, localCosts: null, ...answer(body) } })
      : base(url, body)));
  };

  // Levent, 27 Nov 2026: the supplier's original remarks are internal; the page never shows them.
  // The rate check still runs (it brings the local charges for the information box).
  // Hotelbeds rate comments of the checked rate are shown, after the information box (certification
  // 3.9; Levent, 28 Nov 2026), in English as received.
  // Levent, 5 Dec 2026: no longer between the price details and the total, but in the "Read
  // more" dialog of the Information section, with the room they belong to.
  it('a Hotelbeds rate has its rate comments in the "Read more" dialog after the live check', async () => {
    withCheckrate(() => ({ rateComments: REMARKS }));
    const user = userEvent.setup();
    const { container } = renderPage(`&${PKG_QS}`, 'hotel_only');
    await priceDays();
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(post.mock.calls.some(([u]) => String(u).includes('/checkrate'))).toBe(true));
    await waitFor(() => expect(container.querySelector('.overview-total')).not.toBeNull());
    expect(container.querySelector('[data-testid="supplier-remarks"]')).toBeNull();
    await user.click(await screen.findByRole('button', { name: /meer lezen/i }));
    const dialog = await screen.findByRole('dialog', { name: /over /i });
    const box = dialog.querySelector('[data-testid="supplier-remarks"]');
    expect(box).not.toBeNull();
    expect(box.textContent).toContain('Deposit on arrival.');
    expect(box.textContent).toMatch(/specifieke voorwaarden van het geselecteerde tarief/i);
    expect(dialog.textContent).toMatch(/voor je gekozen kamer/i);
  });

  it('are not there at all when the supplier sent none', async () => {
    withCheckrate(() => ({ rateComments: null }));
    const user = userEvent.setup();
    const { container } = renderPage(`&${PKG_QS}`, 'hotel_only');
    await priceDays();
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(post.mock.calls.some(([u]) => String(u).includes('/checkrate'))).toBe(true));
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A0500,00'));
    expect(document.querySelector('[data-testid="supplier-remarks"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/specifieke voorwaarden van het geselecteerde tarief/i);
  });
});

describe('the board on the page is the room\'s own', () => {
  it('names no board before a check, and the room\'s board after it — never an invented "All inclusive"', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await priceDays();
    const chips = () => [...container.querySelectorAll('.sd-chip')].map((c) => c.textContent);
    expect(chips().some((c) => /all inclusive/i.test(c))).toBe(false);
    await runCheck(user);
    await waitFor(() => expect(chips().some((c) => /logies|room only/i.test(c))).toBe(true));
    expect(chips().some((c) => /all inclusive/i.test(c))).toBe(false);
  });
});

describe('the strip scales on the price it prints', () => {
  it('seven days that all print € 112 stand level, with no "Lowest price"', async () => {
    // Stay totals of 111.20 and 111.54 both print € 112 (whole euros, rounded up).
    CAL = Array.from({ length: 7 }, (_, i) => ({ date: iso(27 + i), price: i === 6 ? 111.2 : 111.54, currency: 'EUR' }));
    const { container } = renderPage('', 'hotel_only');
    const days = await priceDays();
    expect(days.every((b) => /€\s112/.test(b.getAttribute('aria-label')))).toBe(true);
    expect(container.querySelector('.fc-strip.fc-flat')).not.toBeNull();
    expect(container.querySelector('.fc-lowtag')).toBeNull();
  });

  it('a real difference in the printed price still draws a profile and flags the cheapest', async () => {
    CAL = Array.from({ length: 7 }, (_, i) => ({ date: iso(27 + i), price: i === 2 ? 90 : 120, currency: 'EUR' }));
    const { container } = renderPage('', 'hotel_only');
    await priceDays();
    expect(container.querySelector('.fc-strip.fc-flat')).toBeNull();
    const low = container.querySelector('.fc-lowtag');
    expect(low).not.toBeNull();
    expect(low.closest('.fc-col').getAttribute('aria-label')).toMatch(/€\s90 totaal/);
  });
});

describe('a package’s live price waits for its flight', () => {
  it('while the flight is checked, the room alone is never shown as the live price', async () => {
    // The flight answers only when released; the room answers at once.
    let release;
    const held = new Promise((r) => { release = r; });
    post.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: ROOMS } } } });
      if (u.includes('cached-search/confirm')) return held.then(() => ({ data: CONFIRM.data }));
      if (u.includes('flight-availability/search')) return held.then(() => ({ data: { results: { airtuerk: { flights: SEARCH } } } }));
      return Promise.resolve({ data: {} });
    });
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    // The room (€500) is in; the flight is not. No €250 p.p. or €500 total as a live price anywhere.
    await waitFor(() => expect(post.mock.calls.some(([u]) => String(u).includes('hotel-availability'))).toBe(true));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryAllByText(/€\s500/).length).toBe(0);
    expect(container.querySelector('.fc-amt-live')).toBeNull();
    release();
    await waitFor(() => expect(screen.getAllByText(/€\s1\.500/).length).toBeGreaterThan(0));
  });

  it('Hotel only still shows the room’s live price as soon as it is in', async () => {
    const user = userEvent.setup();
    renderPage('', 'hotel_only');
    await priceDays();
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(screen.getAllByText(/€\s500/).length).toBeGreaterThan(0));
    expect(flightSearches()).toHaveLength(0);
  });
});

// Levent, 26 Nov 2026 (Taksim Maxwell, card from CRL, live check moved to CGN): once a results
// card is opened, ITS airport is the offer. A cheaper airport is offered with the saving against
// the confirmed fare, and taken only when the traveller picks it; an airport that no longer
// flies is said so and the traveller chooses. Without a card (no package in the link), the
// cheapest airport is still taken (24 Nov 2026).
describe('the results card\'s airport is kept for the live check (Levent, 26 Nov 2026)', () => {
  const AMS_FARE = fare(700, { ...PKG_OUT, from: 'AMS', airline: 'PC', flightNumber: 'PC1' }, { ...PKG_BACK, to: 'AMS', airline: 'PC', flightNumber: 'PC2' }, 'k-ams');
  const amsLive = () => Promise.resolve({ data: { results: { airtuerk: { flights: [AMS_FARE] } } } });
  const withAms = (live = amsLive) => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/feasibility')) return Promise.resolve({ data: { success: true, origins: ['FRA', 'AMS'], arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } } } });
      if (u.includes('/package-flights')) return Promise.resolve({ data: storedFlights(AMS_FARE) });
      return Promise.resolve({ data: {} });
    });
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('flight-availability/search') && body?.from === 'AMS'
      ? live(body)
      : base(url, body)));
  };
  const total = (c) => c.querySelector('.overview-total-val')?.textContent;
  const amsChip = (c) => [...c.querySelectorAll('.alt-chip')].find((b) => /AMS/.test(b.textContent));

  it('the card\'s FRA €1,000, AMS €700: FRA stays, AMS is offered at −€ 150 p.p., taken only when picked', async () => {
    withAms();
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(total(container)).toBe('€\u00A01.500,00'));   // 500 + the card's 1000
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    expect(amsChip(container).textContent).toMatch(/−€\u00A0150 p\.p\./);    // (700 − 1000) / 2
    await new Promise((r) => setTimeout(r, 100));
    expect(total(container)).toBe('€\u00A01.500,00');                        // never switched on its own
    await user.click(amsChip(container));
    await waitFor(() => expect(total(container)).toBe('€\u00A01.200,00'));   // the traveller's pick
  });

  // Levent, 25 Dec 2026, V2.1 REV D §2.3, §3.4 and §8.4: the live check is for the selected package
  // alone; another airport is checked live only when the traveller clicks it.
  const froms = () => flightSearches().map(([, b]) => b.from);
  const roomChecks = () => post.mock.calls.filter(([u]) => String(u).includes('hotel-availability/search')).length;

  it('checking the selected package asks no supplier about another airport; the click asks that one only', async () => {
    withAms();
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    expect(new Set(froms())).toEqual(new Set(['FRA']));
    expect(roomChecks()).toBe(1);
    const [, { params }] = get.mock.calls.find(([u]) => String(u).includes('/package-flights'));
    expect(params).toMatchObject({ hotelCode: '592205', destination: 'TRAYT', checkIn: CHECK_IN, checkOut: CHECK_OUT, adults: 2 });
    expect(params.origins.split(',')).not.toContain('FRA');
    await user.click(amsChip(container));
    await waitFor(() => expect(total(container)).toBe('€\u00A01.200,00'));
    expect(new Set(froms())).toEqual(new Set(['FRA', 'AMS']));
    expect(roomChecks()).toBe(2);   // the room for the same stay, with it
    // The airport they came from can be chosen again.
    expect([...container.querySelectorAll('.alt-chip-code')].map((e) => e.textContent)).toContain('FRA');
  });

  it('an airport whose stored flight leaves on another day than the trip on screen is not offered (REV D D03)', async () => {
    const DAY = fare(700, { ...PKG_OUT, from: 'AMS', departure: `${CHECK_IN}T06:00:00`, arrival: `${CHECK_IN}T11:00:00` }, { ...PKG_BACK, to: 'AMS' }, 'k-day');
    withAms();
    const base = get.getMockImplementation();
    get.mockImplementation((url) => (String(url).includes('/package-flights') ? Promise.resolve({ data: storedFlights(DAY) }) : base(url)));
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(total(container)).toBe('€\u00A01.500,00'));
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).includes('/package-flights'))).toBe(true));
    await new Promise((r) => setTimeout(r, 100));
    expect(amsChip(container)).toBeFalsy();
  });

  it('without a room price there is no package to compare: "Check price", never a fare difference (REV D §2.3)', async () => {
    withAms();
    LIVE_ROOMS = [];
    const user = userEvent.setup();
    const { container } = renderPage();
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('hotel-availability') ? Promise.reject(new Error('timeout')) : base(url, body)));
    await runCheck(user);
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    expect(amsChip(container).textContent).toMatch(/controleer prijs|prijs controleren|prijs checken|check price/i);
    expect(amsChip(container).textContent).not.toMatch(/€/);
  });

  it.each([
    ['the supplier fails', () => Promise.reject(new Error('timeout')), true],
    ['the flight is gone', () => Promise.resolve({ data: { results: { airtuerk: { flights: [] } } } }), false],
  ])('%s on the clicked airport: the package they had stays, and it is said', async (_, live, stillOffered) => {
    withAms(live);
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    showToast.mockClear();
    await user.click(amsChip(container));
    await waitFor(() => expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/niets gewijzigd aan je reis/), 'error'));
    expect(total(container)).toBe('€\u00A01.500,00');
    // A check that failed is not "no flight": only a confirmed one takes the airport away.
    expect(!!amsChip(container)).toBe(stillOffered);
    expect(showToast.mock.calls[0][0]).toMatch(stillOffered ? /nu niet controleren/ : /geen vlucht meer/);
  });

  it('the card\'s FRA has no flight any more: says so, keeps FRA, offers AMS to choose', async () => {
    withAms();
    SEARCH = [];
    CONFIRM = { status: 200, data: { success: true, status: 'NOT_FOUND' } };
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(document.body.textContent).toMatch(/Het aanbod vanaf .+ is niet meer beschikbaar voor deze data/));
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    // The holiday p.p. from AMS (500 + 700) / 2, not the flight's € 350.
    await waitFor(() => expect(amsChip(container).textContent).toMatch(/€\u00A0600 p\.p\./));
    await new Promise((r) => setTimeout(r, 100));
    expect(total(container)).not.toBe('€\u00A01.200,00');
    await user.click(amsChip(container));
    await waitFor(() => expect(total(container)).toBe('€\u00A01.200,00'));
  });

  it('another date whose cheapest package leaves from AMS: the live check still asks the card\'s FRA', async () => {
    withAms();
    MATRIX.cells[1] = { ...MATRIX.cells[1], departureAirport: 'AMS' };
    const user = userEvent.setup();
    renderPage();
    const days = await priceDays();
    await user.click(days[1]);
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));
    expect(flightSearches()[0][1].from).toBe('FRA');
    await new Promise((r) => setTimeout(r, 150));
    expect(document.body.textContent).toMatch(/Live tarieven vanaf .*Frankfurt|vanaf Frankfurt/i);
  });

  // Levent, 3 Dec 2026: the live check keeps the airport the dated offer shows; a cheaper one is
  // listed below and the airport changes only when the customer picks it.
  it('without a card (no package in the link), a cheaper airport is offered, never taken by itself', async () => {
    withAms();
    const user = userEvent.setup();
    const { container } = renderPage('');
    await runCheck(user);
    await waitFor(() => expect(amsChip(container)).toBeTruthy());
    await new Promise((r) => setTimeout(r, 150));
    expect(total(container)).toBe('€ 1.500,00');   // 500 + FRA's 1000, still
    await user.click(amsChip(container));
    await waitFor(() => expect(total(container)).toBe('€ 1.200,00'));   // 500 + 700
  });

  // Levent, 3 Dec 2026, rule 1: with "No preference", the eligible airport with the lowest
  // complete package price, compared on the same hotel stay with only flights that make it.
  const withAirport = (code, flight) => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/feasibility')) return Promise.resolve({ data: { success: true, origins: ['FRA', code], arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } } } });
      if (u.includes('/package-flights')) return Promise.resolve({ data: storedFlights(flight) });
      return Promise.resolve({ data: {} });
    });
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('flight-availability/search') && body?.from === code
      ? Promise.resolve({ data: { results: { airtuerk: { flights: [flight] } } } })
      : base(url, body)));
  };

  it('No preference: an airport that is not one of the popular ones is compared too, and offered when cheaper', async () => {
    // Liège is not a popular airport; it has a package to this hotel, so it is eligible.
    withAirport('LGG', fare(700, { ...PKG_OUT, from: 'LGG' }, { ...PKG_BACK, to: 'LGG' }, 'k-lgg'));
    const lggChip = (c) => [...c.querySelectorAll('.alt-chip')].find((b) => /LGG/.test(b.textContent));
    const user = userEvent.setup();
    const { container } = renderPage('');
    await runCheck(user);
    await waitFor(() => expect(lggChip(container)).toBeTruthy());
    expect(flightSearches().some(([, b]) => b.from === 'LGG')).toBe(false);   // from the stored flights
    await new Promise((r) => setTimeout(r, 150));
    expect(total(container)).toBe('€ 1.500,00');   // FRA kept
    await user.click(lggChip(container));
    await waitFor(() => expect(total(container)).toBe('€ 1.200,00'));   // 500 + 700
  });

  it('No preference: a cheaper airport whose flight lands the day before the check-in is not eligible', async () => {
    // €700 from AMS, landing a day early: another stay, so not compared, not offered.
    withAirport('AMS', fare(700, { ...TK_OUT, from: 'AMS' }, { ...TK_BACK, to: 'AMS' }, 'k-ams-early'));
    const user = userEvent.setup();
    const { container } = renderPage('');
    await runCheck(user);
    await waitFor(() => expect(total(container)).toBe('€ 1.500,00'));   // 500 + FRA's 1000
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).includes('/package-flights'))).toBe(true));
    await new Promise((r) => setTimeout(r, 150));
    expect(total(container)).toBe('€ 1.500,00');
    expect(amsChip(container)).toBeFalsy();
  });

  it('an airport the traveller chose is kept, cheaper airports are only shown', async () => {
    const AMS_CHEAP = fare(700, { ...PKG_OUT, from: 'AMS' }, { ...PKG_BACK, to: 'AMS' }, 'k-ams');
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('flight-availability/search') && body?.from === 'AMS'
      ? Promise.resolve({ data: { results: { airtuerk: { flights: [AMS_CHEAP] } } } })
      : base(url, body)));
    const user = userEvent.setup();
    const { container } = renderPage(`&${PKG_QS}&origins=FRA`);
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));
  });
});

describe('whole-euro rules (Levent, 26 Nov 2026), switched on', () => {
  afterEach(async () => { (await import('../../utils/partyRounding')).setPartyRoundingForTest(null); });

  it('500 + 1000,50 = 1501 for 2 becomes 1502: trip price, total, average and the green box agree', async () => {
    (await import('../../utils/partyRounding')).setPartyRoundingForTest(true);
    const ODD = fare(1000.5, PKG_OUT, PKG_BACK, 'k-pkg');
    SEARCH = [ODD, TK_DEAR];
    CONFIRM = { status: 200, data: { success: true, status: 'CONFIRMED', flight: ODD } };
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€ 1.502,00'));
    const text = container.textContent.replace(/ /g, ' ');
    expect(text).toMatch(/€ 751,00 p\.p\./);                  // the average: 1502 / 2
    expect(text).not.toMatch(/1\.501/);                       // the unrounded total is nowhere
    expect(container.querySelector('.av-price-total-amt b').textContent).toBe('€ 1.502,00');
  });
});

describe('the hotel page offers only departure airports with a package to this hotel', () => {
  it('asks for this hotel and its dates; the live check asks only the airport on screen', async () => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/feasibility')) return Promise.resolve({ data: { success: true, origins: ['FRA', 'DUS'], arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } } } });
      return Promise.resolve({ data: {} });
    });
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).includes('/feasibility'))).toBe(true));
    const [, { params }] = get.mock.calls.find(([u]) => String(u).includes('/feasibility'));
    expect(params).toMatchObject({ destinations: 'TRAYT', hotelCode: '592205', travelDays: '9', adults: '2' });
    await runCheck(user);
    await new Promise((r) => setTimeout(r, 300));
    expect([...new Set(flightSearches().map(([, body]) => body.from))]).toEqual(['FRA']);
  });

  it('a departure airport that no longer makes a package stays chosen and says so', async () => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/feasibility')) return Promise.resolve({ data: { success: true, origins: ['DUS'], arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } } } });
      return Promise.resolve({ data: {} });
    });
    renderPage();
    // (the suite renders in Dutch)
    await waitFor(() => expect(document.body.textContent).toMatch(/\(FRA\)[^·]*· (Niet beschikbaar|Not available)/));
    // Never swapped for DUS on its own. The chip above still reads FRA, and the strip prices
    // from FRA, as the bar shows (Levent, 28 Nov 2026).
    const matrixCalls = get.mock.calls.filter(([u]) => String(u).includes('package-matrix'));
    expect(matrixCalls.at(-1)[1].params.origins).toBe('FRA');
  });

  it('the airports the traveller ticked on Results are the ones the strip prices from', async () => {
    // The other half of UI-03: a real choice DOES narrow it, and survives the hand-off.
    renderPage(`&${PKG_QS}&origins=FRA,DUS`);
    await priceDays();
    const matrixCalls = get.mock.calls.filter(([u]) => String(u).includes('package-matrix'));
    expect(matrixCalls.at(-1)[1].params.origins).toBe('DUS,FRA');
  });

  it('unknown (the check failed) is never "not available"', async () => {
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/feasibility')) return Promise.reject(new Error('down'));
      return Promise.resolve({ data: {} });
    });
    renderPage();
    await waitFor(() => expect(get.mock.calls.some(([u]) => String(u).includes('/feasibility'))).toBe(true));
    await new Promise((r) => setTimeout(r, 300));
    expect(document.body.textContent).not.toMatch(/\(FRA\)[^·]*· (Niet beschikbaar|Not available)/);
  });
});

/**
 * UI-11 (Ch 1 §11). One vocabulary for the states, so the strip stops saying two words for
 * three different things.
 *
 * The distinction that matters: SOURCE_ERROR means we failed to ASK. Calling that "not
 * available" tells a traveller a holiday is gone when nobody ever looked, and it is the one
 * mistake the shared vocabulary exists to prevent.
 */
describe('the strip says which kind of "no price" this is', () => {
  const priced = () => ({ ...cell(DEP, CHECK_IN, 1400, [PKG_OUT], [PKG_BACK]), cheapest: true });

  it('a date the cache could not price says the price is unavailable, never "not available"', async () => {
    MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [
      priced(),
      { date: iso(31), state: 'SOURCE_ERROR', flights: 2 },
    ] };
    renderPage();
    await priceDays();

    const failed = await screen.findByRole('button', { name: /prijs tijdelijk niet beschikbaar/i });
    expect(failed).toBeInTheDocument();
    // Not the confirmed negative, and not an invitation to check something we already failed to read.
    expect(failed.textContent).not.toMatch(/^niet beschikbaar$/i);
    expect(failed.textContent).toMatch(/prijs niet beschikbaar/i);
  });

  it('flights valid, no cached hotel price (Numa Bay, addendum 29 Oct §4): "Check availability", pickable, live-checks that trip', async () => {
    const user = userEvent.setup();
    const d = iso(31);
    MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [
      priced(),
      { date: d, state: 'PRICE_UNKNOWN', flights: 2, currency: 'EUR', travelDays: 7,
        stay: { checkin: d, checkout: CHECK_OUT, nights: 6 }, departureAirport: 'FRA', arrivalAirport: 'AYT',
        flight: { price: 450, outbound: { departureDate: d, legs: [{ ...TK_OUT, departure: `${d}T06:00:00` }] }, inbound: { departureDate: CHECK_OUT, legs: [TK_BACK] } } },
    ] };
    const { container } = renderPage();
    await priceDays();

    // The amber cell (client design, Nov 2026): the mark, "Check availability" and the trip
    // length, and the full sentence on the button's label for a screen reader.
    const bar = [...container.querySelectorAll('.fc-col')].find((b) => /controleer beschikbaarheid/i.test(b.textContent));
    expect(bar).toBeTruthy();
    expect(bar.disabled).toBe(false);
    expect(bar.className).toMatch(/fc-nopr/);
    expect(bar.className).not.toMatch(/fc-empty/);
    expect(bar.textContent).not.toMatch(/niet beschikbaar/i);
    expect(bar.textContent).toMatch(/7 dagen/);
    expect(bar.querySelector('.fc-nopr-ico svg')).toBeTruthy();
    expect(bar.getAttribute('aria-label')).toMatch(/prijs & beschikbaarheid controleren/i);
    // No amount of any kind on it, and no "from".
    expect(bar.textContent).not.toMatch(/€|vanaf/i);

    // Picking it, then the card's button: no live request before the explicit click.
    await user.click(bar);
    expect(flightSearches()).toHaveLength(0);
    const cardButton = (await screen.findAllByRole('button', { name: /prijs & beschikbaarheid controleren/i }))
      .find((b) => !b.classList.contains('fc-col'));
    await user.click(cardButton);
    await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));
    expect(flightSearches()[0][1]).toMatchObject({ from: 'FRA', to: 'AYT', depdate: d, retdate: CHECK_OUT, package: true });
  });

  it('flights exist but nothing pairs with them: not available FOR YOUR SELECTION', async () => {
    MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [
      priced(),
      { date: iso(31), state: 'NO_VALID_COMBINATION', flights: 3 },
    ] };
    renderPage();
    await priceDays();

    expect(await screen.findByRole('button', { name: /niet beschikbaar voor jouw selectie/i })).toBeInTheDocument();
  });

  it('nothing in the period uses the shared wording, not the page\'s own', async () => {
    MATRIX = { success: true, status: 'NO_PRICED_DATE', cells: [], prev: null, next: null };
    CAL = { success: true, calendar: [] };
    renderPage();
    await waitFor(() => expect(
      screen.getByText(/geen beschikbaar verblijf gevonden binnen de huidige zoekperiode/i)
    ).toBeInTheDocument());
  });
});

// Levent, 16 Nov 2026 (Delphin Diva, 1 Jul 2027): the strip said "7 days", the live check came
// back with 8. The page opened with 6 nights from the check-in in its link; the date's 7-day
// package is an overnight flight with 5 nights. The selected date was never picked by a click,
// so the page kept its own 6 nights and live-checked (and would have booked) an 8-day trip.
describe('the date on screen is checked as ITS package, also when it was never clicked', () => {
  const OUT5 = iso(35);   // the 7-day package's hotel check-out and return flight date
  const overnight7 = () => ({
    date: DEP, state: 'AVAILABLE', offerValidation: 'INDICATIVE', sunskyPayableTotal: 1300, pricePerPerson: 650, currency: 'EUR',
    travelDays: 7, stay: { checkin: CHECK_IN, checkout: OUT5, nights: 5 }, departureAirport: 'FRA', arrivalAirport: 'AYT', room: 'DBL', board: 'RO',
    flight: { price: 800, outbound: { departureDate: DEP, legs: [PKG_OUT] }, inbound: { departureDate: OUT5, legs: [{ ...PKG_BACK, departure: `${OUT5}T09:15:00`, arrival: `${OUT5}T12:05:00` }] } },
    cheapest: true,
  });
  const renderSixNights = () => render(
    <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
      <MemoryRouter initialEntries={[`/hotel/592205?checkIn=${CHECK_IN}&checkOut=${iso(36)}&adults=2&children=0&rooms=1&nights=6&destination=TRAYT&name=Royal+Test&origin=FRA&transport=package`]}>
        <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
      </MemoryRouter>
    </Provider>
  );

  it('live-checks the 5-night stay and the return flight of the 7-day package, and says 7 days', async () => {
    MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [overnight7()] };
    // The 7-day package's own flight: home on OUT5, the day the 5-night stay ends.
    SEARCH = [fare(800, PKG_OUT, { ...PKG_BACK, departure: `${OUT5}T09:15:00`, arrival: `${OUT5}T12:05:00` }, 'k-7')];
    const user = userEvent.setup();
    const { container } = renderSixNights();
    await runCheck(user);
    const roomCheck = post.mock.calls.find(([u]) => String(u).includes('hotel-availability'));
    expect(roomCheck[1]).toMatchObject({ checkin: CHECK_IN, checkout: OUT5 });
    expect(flightSearches()[0][1]).toMatchObject({ depdate: DEP, retdate: OUT5 });
    const tile = await waitFor(() => {
      const el = [...container.querySelectorAll('.fc-facts .fcu-item')].find((it) => /aantal dagen/i.test(it.querySelector('.fcu-k')?.textContent || ''));
      expect(el).toBeTruthy();
      return el;
    });
    expect(tile.textContent).toContain('7 dagen');
    // and the matrix is not asked again for another length
    const mx = get.mock.calls.filter(([u]) => String(u).includes('package-matrix'));
    expect(new Set(mx.map(([, c]) => c.params.travelDays))).toEqual(new Set(['7']));
    // The length chip lit is the TRIP's, 7 days — not nights + 1 = 6 (Levent, 17 Nov 2026).
    const lit = screen.getAllByRole('button', { pressed: true }).filter((b) => /^\d+ dagen$/.test(b.textContent.trim()));
    expect(lit.map((b) => b.textContent)).toEqual(['7 dagen']);
  });

  it('no date picked on the strip: the check cannot run; after picking one it does (Levent, 17 Nov 2026)', async () => {
    MATRIX = { success: true, status: 'AVAILABLE', prev: null, next: null, cells: [overnight7()] };
    const user = userEvent.setup();
    const { container } = renderSixNights();
    const days = await priceDays();
    const btn = await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i });
    expect(btn).toBeDisabled();
    expect(container.querySelector('.fc-act-date').textContent).toMatch(/kies eerst een vertrekdatum/i);
    expect(post.mock.calls.some(([u]) => String(u).includes('hotel-availability'))).toBe(false);
    await user.click(days[0]);
    expect(screen.getByRole('button', { name: /prijs & beschikbaarheid controleren/i })).not.toBeDisabled();
  });
});

// The Margin Menu on live prices (Levent, 16 Nov 2026). Room €500 + flight €1,000 at purchase
// price; the package margin is €50 + 6% of €1,500 = €140 (above the €100 minimum).
describe('package margin on the live check (Margin Menu → Dynamic Package)', () => {
  const MARGINS = { apply: true, dynamicPackage: { enabled: true, baseMargin: 50, variablePercent: 6, minMargin: 100 } };
  beforeEach(async () => {
    const { _resetMarginsCache } = await import('../../utils/margins');
    _resetMarginsCache();
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/website/margins')) return Promise.resolve({ data: { success: true, data: MARGINS } });
      return Promise.resolve({ data: {} });
    });
  });
  afterEach(async () => { (await import('../../utils/margins'))._resetMarginsCache(); });

  it('quotes €1,640 (€820 p.p.) and hands the checkout the hotel line WITH the margin, the flight at its fare', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.640,00'));
    const book = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen/i.test(b.textContent) && !b.disabled);
    await user.click(book);
    await screen.findByTestId('checkout');
    const handed = seen.mock.calls.at(-1)[0];
    // The server re-checks: flight €1,000 (its fare), hotel €500 net + €140 = €640.
    expect(handed.api.flight.price).toBe(1000);
    expect(handed.api.hotel.price).toBe(640);
    expect(handed.ppPrice).toBe(820);
  });

  it('another flight\'s difference is what the final price moves by, margin included (Levent, 23 Dec 2026)', async () => {
    // Held: 500 + 1000 + 140 = 1640. The other flight: 500 + 1200 + (50 + 6% of 1700 = 152) = 1852.
    // The difference is 212, € 106 p.p., not the fares' 200 (€ 100 p.p.).
    const DEARER = fare(1200, { ...PKG_OUT, flightNumber: '9901' }, { ...PKG_BACK, flightNumber: '9902' }, 'k-dearer');
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('flight-availability/search')
      ? Promise.resolve({ data: { results: { airtuerk: { flights: [...SEARCH, DEARER] } } } })
      : base(url, body)));
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.640,00'));
    const card = () => [...container.querySelectorAll('.modal-flights .flight-card')].find((c) => /€\s106/.test(c.textContent));
    await waitFor(() => expect(card()).toBeTruthy());
    expect(card().querySelector('.fc-swing').textContent).toMatch(/^\+€\s106$/);
    await user.click(card().querySelector('.fc-pick'));
    await user.click(container.querySelector('.modal-foot-save'));
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.852,00'));
  });

  it('another airport\'s saving is the package price difference, margin included (Levent, 26 Nov 2026)', async () => {
    // FRA: 500 + 1000 + margin (50 + 6% of 1500 = 140) = 1640. AMS: 500 + 700 + (50 + 6% of
    // 1200 = 122) = 1322. The saving is 318, € 159 p.p., not the fares' 300 (€ 150 p.p.).
    const AMS_FARE = fare(700, { ...PKG_OUT, from: 'AMS' }, { ...PKG_BACK, to: 'AMS' }, 'k-ams');
    get.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('package-matrix')) return Promise.resolve({ data: MATRIX });
      if (u.includes('/website/margins')) return Promise.resolve({ data: { success: true, data: MARGINS } });
      if (u.includes('/feasibility')) return Promise.resolve({ data: { success: true, origins: ['FRA', 'AMS'], arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } } } });
      if (u.includes('/package-flights')) return Promise.resolve({ data: storedFlights(AMS_FARE) });
      return Promise.resolve({ data: {} });
    });
    const base = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('flight-availability/search') && body?.from === 'AMS'
      ? Promise.resolve({ data: { results: { airtuerk: { flights: [AMS_FARE] } } } })
      : base(url, body)));
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.640,00'));
    const chip = () => [...container.querySelectorAll('.alt-chip')].find((b) => /AMS/.test(b.textContent));
    await waitFor(() => expect(chip()).toBeTruthy());
    expect(chip().textContent).toMatch(/−€\u00A0159 p\.p\./);
    await user.click(chip());
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.322,00'));
  });
});

// Promotions & Discounts (spec v1.2 §5): an automatic promotion is ONE extra line in the
// overview, under its own name; the trip price stays, the total (and the deposit) follow it.
describe('an automatic promotion on the hotel page', () => {
  const withQuote = (answer) => {
    const prev = post.getMockImplementation();
    post.mockImplementation((url, body) => (String(url).includes('/promotions/quote')
      ? Promise.resolve({ data: { success: true, data: answer(body) } })
      : prev(url, body)));
  };
  const quotes = () => post.mock.calls.filter(([u]) => String(u).includes('/promotions/quote'));

  it('shows the line once the live price is known, and the total follows it', async () => {
    withQuote((b) => ({ applied: { promotionId: 1, name: 'Zomeractie 2027', code: null, amount: Math.round(b.eligiblePrice * 10) / 100 }, code: null }));
    const user = userEvent.setup();
    const { container } = renderPage();
    // No live price yet: nothing is asked, nothing is shown.
    await priceDays();
    expect(quotes()).toHaveLength(0);
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('[data-testid="promotion-line"]')).not.toBeNull());
    const line = container.querySelector('[data-testid="promotion-line"]');
    expect(line.textContent).toMatch(/Zomeractie 2027/);
    expect(line.textContent).toMatch(/−€\s150,00/);
    expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.350,00');
    // Asked with the package's travel price and its cost (supplier prices before any margin).
    const [, body] = quotes().at(-1);
    expect(body).toMatchObject({ product: 'package', hotelCode: '592205', eligiblePrice: 1500, eligibleCost: 1500, travellers: 2 });
  });

  it('shows nothing extra when no promotion applies', async () => {
    withQuote(() => ({ applied: null, code: null }));
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));
    await waitFor(() => expect(quotes().length).toBeGreaterThan(0));
    expect(container.querySelector('[data-testid="promotion-line"]')).toBeNull();
  });
});

// Levent, 3 Dec 2026: "When I select a room and travel dates on the hotel detail page, proceed to
// checkout, and then return to the detail page, my previous selection is lost." The page keeps
// its selection in its own history entry (selectionRestore.js); Back opens on it.
describe('back from the checkout, the page opens on the selection it handed over', () => {
  it('same day, room, flight and price, with no new supplier call; booking again hands over the same', async () => {
    window.history.replaceState({ usr: null, key: 'hotel', idx: 0 }, '');
    const user = userEvent.setup();
    const first = renderPage();
    await runCheck(user);
    await waitFor(() => expect(first.container.querySelector('.overview-total-val').textContent).toBe('€\u00A01.500,00'));
    const bookFirst = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen/i.test(b.textContent) && !b.disabled);
    await user.click(bookFirst);
    await screen.findByTestId('checkout');
    const before = seen.mock.calls.at(-1)[0];
    const kept = window.history.state?.usr?.hdRestore;
    expect(kept).toBeTruthy();
    cleanup();

    // Back: the router hands the page its entry's state again.
    const supplierCalls = post.mock.calls.length;
    const search = `?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}&adults=2&children=0&rooms=1&nights=7&destination=TRAYT&name=Royal+Test&origin=FRA&transport=package&${PKG_QS}`;
    const again = render(
      <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
        <MemoryRouter initialEntries={[{ pathname: '/hotel/592205', search, state: { hdRestore: kept } }]}>
          <Routes>
            <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
            <Route path="/checkout" element={<CheckoutStub />} />
          </Routes>
        </MemoryRouter>
      </Provider>
    );
    await waitFor(() => expect(again.container.querySelector('.overview-total-val')?.textContent).toBe('€\u00A01.500,00'));
    expect(screen.queryByText(/kies eerst een vertrekdatum/i)).toBeNull();
    const asked = post.mock.calls.slice(supplierCalls).map(([u]) => String(u));
    expect(asked.filter((u) => u.includes('hotel-availability/search') || u.includes('flight-availability/search'))).toEqual([]);
    // Read once: the entry no longer carries it, so a reload opens what the address bar says.
    expect(window.history.state?.usr?.hdRestore).toBeUndefined();
    const bookAgain = screen.getAllByRole('button').find((b) => /doorgaan naar afrekenen/i.test(b.textContent) && !b.disabled);
    await user.click(bookAgain);
    await screen.findByTestId('checkout');
    const after = seen.mock.calls.at(-1)[0];
    expect(after.api.hotel).toEqual(before.api.hotel);
    expect(after.api.flight.flightKeys).toEqual(before.api.flight.flightKeys);
    expect(after.ppPrice).toBe(before.ppPrice);
    expect(after.trip).toEqual(before.trip);
  });

  it('a kept selection of ANOTHER hotel is ignored: the page opens fresh', async () => {
    render(
      <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
        <MemoryRouter initialEntries={[{ pathname: '/hotel/592205', search: `?checkIn=${CHECK_IN}&checkOut=${CHECK_OUT}&adults=2&children=0&rooms=1&nights=7&destination=TRAYT&origin=FRA&transport=package&${PKG_QS}`, state: { hdRestore: { v: 1, hotel: '111', at: Date.now(), selectedISO: CHECK_IN, live: { rooms: { rooms: [] } } } } }]}>
          <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
        </MemoryRouter>
      </Provider>
    );
    expect(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i })).toBeInTheDocument();
    // No live price on screen and no live check asked: nothing of the other hotel was taken.
    expect(document.querySelector('.overview-total-val')?.textContent || '').not.toMatch(/\d/);
    expect(post.mock.calls.some(([u]) => String(u).includes('hotel-availability'))).toBe(false);
  });
});
