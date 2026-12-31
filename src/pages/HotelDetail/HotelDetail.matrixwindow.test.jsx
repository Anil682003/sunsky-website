import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

/**
 * "Please verify" (backlog), the hotel page's package matrix and the window around the date:
 *
 *   Ch1 §7               clicking a cell moves the window with it and keeps the flexibility mode.
 *                        The contract's example: 25 Oct ±3, click 30 Oct, the window becomes
 *                        27 Oct to 2 Nov;
 *   Unified Results T29  a date outside the flexibility window is an alternative, and leaves the
 *                        SearchContext unchanged until it is clicked.
 *
 * The matrix stub answers seven dates centred on whatever date it is asked for, as the admin's
 * /package-matrix does where the calendar allows, so "the window moved" can be read straight off
 * the strip and off the question that produced it.
 */

const post = vi.fn();
const get = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: (...a) => get(...a) },
  SUPPLIER_TIMEOUT: 25000,
}));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }),
  useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn(),
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
}));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
const offsetOf = (date) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${iso(0)}T00:00:00Z`)) / 86400000);
const addDays = (date, n) => iso(offsetOf(date) + n);

// Every date its own price (so a bar can be told apart by what it prints) and, on odd days, its
// own airport: with several airports competing (UI-03) neighbouring dates leave from different
// ones, which is exactly the case where picking a date adopts something besides the date. Some
// dates' packages also stay a night less (the flight times decide the stay), the other thing a
// pick takes with it.
const ppOn = (date) => 500 + offsetOf(date) * 10;
const fromOn = (date) => (offsetOf(date) % 2 ? 'DUS' : 'FRA');
const nightsOn = (date) => (offsetOf(date) % 5 === 2 ? 6 : 7);
const legs = (from, to, at) => [{ from, to, airline: 'XQ', flightNumber: `XQ${100 + offsetOf(at.slice(0, 10))}`, departure: at, arrival: at, duration: 200 }];
const cellOn = (date) => {
  const checkout = addDays(date, nightsOn(date));
  return {
    date, state: 'AVAILABLE', offerValidation: 'INDICATIVE',
    sunskyPayableTotal: ppOn(date) * 2, pricePerPerson: ppOn(date), currency: 'EUR', travelDays: nightsOn(date) + 1,
    stay: { checkin: date, checkout, nights: nightsOn(date) }, departureAirport: fromOn(date), arrivalAirport: 'AYT', room: 'DBL', board: 'RO',
    flight: {
      price: 400,
      outbound: { departureDate: date, legs: legs(fromOn(date), 'AYT', `${date}T08:00:00`) },
      inbound: { departureDate: checkout, legs: legs('AYT', fromOn(date), `${checkout}T12:00:00`) },
    },
    cheapest: false,
  };
};
/** /package-matrix: seven dates, three either side of the one asked. */
const matrixAround = (date) => ({
  success: true, status: 'AVAILABLE', prev: addDays(date, -7), next: addDays(date, 7),
  cells: [-3, -2, -1, 0, 1, 2, 3].map((d) => cellOn(addDays(date, d))),
});

const START = iso(30);           // the searched departure (a day flight: departure = check-in)
const NIGHTS = 7;
const matrixCalls = () => get.mock.calls.filter(([u]) => String(u).includes('package-matrix')).map(([, o]) => o.params);
const flightSearches = () => post.mock.calls.filter(([u]) => String(u).includes('flight-availability/search')).map(([, b]) => b);
const confirms = () => post.mock.calls.filter(([u]) => String(u).includes('cached-search/confirm')).map(([, b]) => b);
const liveChecks = () => post.mock.calls.filter(([u]) => String(u).includes('hotel-availability'));

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  window.history.replaceState(null, '', '/');
  get.mockImplementation((url, opts) => (String(url).includes('package-matrix')
    ? Promise.resolve({ data: matrixAround(opts.params.date) })
    : Promise.resolve({ data: {} })));
  post.mockImplementation((url, body) => {
    const u = String(url);
    if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: [{ roomName: 'Double Room', roomCode: 'DBL', boardName: 'ROOM ONLY', boardCode: 'RO', sellingRate: 600, currency: 'EUR', rateKey: 'r1', cancellationPolicies: [] }] } } } });
    // The confirm finds the package's own flight, whichever airport it leaves from.
    if (u.includes('cached-search/confirm')) {
      const out = body.outbound.legs[0];
      const back = body.inbound.legs[0];
      const leg = (l, from, to) => ({ from, to, airline: l.airline, flightNumber: `XQ${l.flightNumber}`, departure: `${l.departure}:00`, arrival: `${l.departure}:00`, duration: 200 });
      return Promise.resolve({ data: { success: true, status: 'CONFIRMED', flight: {
        totalPrice: 400, currency: 'EUR', flightKeys: ['k'], baggage: { checkedKg: 20, checkedPieces: 0, handKg: 8 },
        outbound: { legs: [leg(out, body.from, body.to)] }, inbound: { legs: [leg(back, body.to, body.from)] },
      } } });
    }
    return Promise.resolve({ data: {} });
  });
  globalThis.fetch = vi.fn((url) => {
    if (String(url).includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [{ hotelCode: '592205', name: 'Royal Test', stars: 5, images: [], facilities: [] }] }) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

// What a results card hands over for a ±2-day Flight + Hotel search with two airports ticked and
// non-stop only: the stay and airport of the card's package, and the package itself.
const pkgOf = (date) => {
  const c = cellOn(date);
  return [
    `pkgOut=XQ%7C${100 + offsetOf(date)}%7C${encodeURIComponent(`${date}T08:00`)}`,
    `pkgBack=XQ%7C${100 + offsetOf(c.stay.checkout)}%7C${encodeURIComponent(`${c.stay.checkout}T12:00`)}`,
    `pkgDep=${date}`, `pkgRet=${c.stay.checkout}`, `pkgFrom=${fromOn(date)}`, 'pkgTo=AYT', 'pkgFlight=400', 'pkgDays=8',
  ].join('&');
};
const ENTRY = `/hotel/592205?checkIn=${START}&checkOut=${addDays(START, NIGHTS)}&adults=2&children=1&childAges=8&rooms=1&nights=${NIGHTS}`
  + `&destination=AYT&name=Royal+Test&origin=FRA&origins=FRA,DUS&routing=nonstop&flex=2&transport=package&total=${ppOn(START) * 2}&${pkgOf(START)}`;

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
// The page writes its context back into the REAL address bar (window.location, not the router's
// memory), so the address bar starts where a browser would have it: on the link that was opened.
const renderPage = (extra = '') => (window.history.replaceState(null, '', ENTRY + extra), render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[ENTRY + extra]}>
      <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
    </MemoryRouter>
  </Provider>
));

/** The strip's dates in order, read back from the per-person price each bar prints. */
const stripDates = () => screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i })
  .map((b) => iso((Number(/vanaf €\s([\d.]+)/i.exec(b.getAttribute('aria-label'))[1]) - 500) / 10));
const barOn = (date) => screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i })
  .find((b) => new RegExp(`vanaf €\\s${ppOn(date)}\\b`).test(b.getAttribute('aria-label')));
const pressed = () => {
  const b = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i }).find((x) => x.getAttribute('aria-pressed') === 'true');
  return b ? iso((Number(/vanaf €\s([\d.]+)/i.exec(b.getAttribute('aria-label'))[1]) - 500) / 10) : null;
};
const around = (date) => [-3, -2, -1, 0, 1, 2, 3].map((d) => addDays(date, d));

describe('an alternative date leaves the SearchContext alone until it is clicked (Unified Results T29)', () => {
  it('seven dates on screen, four of them outside ±2: nothing is selected, asked or rewritten for them', async () => {
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    // Let anything that might react to the answer have its turn.
    await new Promise((r) => setTimeout(r, 300));

    // The searched date is the one selected; START+3 and START-3 (outside ±2) are only shown.
    expect(pressed()).toBe(START);
    // One question, about the searched date. A date on screen is not a date asked about.
    expect(matrixCalls()).toHaveLength(1);
    expect(matrixCalls()[0]).toMatchObject({ date: START, origins: 'DUS,FRA', routing: 'nonstop' });
    // No live call for any of them, and the address bar (the SearchContext's serialized form)
    // still says what the results card sent.
    expect(liveChecks()).toHaveLength(0);
    expect(window.location.pathname + window.location.search).toBe(ENTRY);
  });

  it('clicked, an alternative becomes the selected date', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    const alt = addDays(START, 3);

    await user.click(barOn(alt));
    await waitFor(() => expect(pressed()).toBe(alt));
    expect(matrixCalls().at(-1).date).toBe(alt);
    // Picking is not checking: still no supplier call until the traveller asks for one.
    expect(liveChecks()).toHaveLength(0);
  });
});

describe('clicking a matrix date moves the window with it and keeps the mode (Ch1 §7)', () => {
  it('the window re-centres on the clicked date: three before it, three after', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));

    const alt = addDays(START, 3);
    await user.click(barOn(alt));
    await waitFor(() => expect(stripDates()).toEqual(around(alt)));
    expect(pressed()).toBe(alt);

    // And again from there: the window follows every pick, not only the first.
    const further = addDays(alt, 3);
    await user.click(barOn(further));
    await waitFor(() => expect(stripDates()).toEqual(around(further)));
    expect(pressed()).toBe(further);
  });

  it('only the date moves: trip length, airports, routing and party stay what was searched', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    const before = matrixCalls()[0];

    // START+3 is a DUS date while the card came from FRA, so the pick adopts that date's
    // airport for the OFFER (UI-03). It must not narrow what the strip compares.
    const alt = addDays(START, 3);
    await user.click(barOn(alt));
    await waitFor(() => expect(matrixCalls().at(-1).date).toBe(alt));
    const after = matrixCalls().at(-1);
    expect(after).toEqual({ ...before, date: alt });
  });

  // HD-01 (Levent, 30 Dec 2026): with several airports ticked, the date's own winner is the offer and
  // the ticked ones stay. Replaces, for that case only, the held card airport of 26 Nov 2026.
  it('a picked date won by another ticked airport: that airport is the offer, and every tick stays', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    // The week leaves from two airports, so each column names its own (UI-03), in its
    // aria-label as well, since that replaces the button's inner text for a screen reader.
    const airportsOnStrip = () => screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i })
      .map((b) => (/vertrek vanaf ([A-Z]{3})/.exec(b.getAttribute('aria-label')) || [])[1] || null);
    await waitFor(() => expect(airportsOnStrip()).toEqual(around(START).map(fromOn)));

    const alt = addDays(START, 3);                 // a DUS date; the card's package left from FRA
    expect(fromOn(alt)).toBe('DUS');
    await user.click(barOn(alt));
    await waitFor(() => expect(pressed()).toBe(alt));
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(flightSearches().length).toBeGreaterThan(0));

    // That date's own package, from DUS, is what is searched and confirmed.
    expect(flightSearches()[0]).toMatchObject({ from: 'DUS', depdate: alt });
    await waitFor(() => expect(confirms().some((x) => x?.from === 'DUS')).toBe(true));
    // The set is untouched, on screen and in the link.
    expect(screen.getByRole('button', { name: /2 luchthavens geselecteerd/i })).toBeTruthy();
    expect(screen.getByText(/Actief aanbod: .*\(DUS\)/)).toBeTruthy();
    const q = new URLSearchParams(window.location.search);
    expect([q.get('origins'), q.get('origin'), q.get('fromCard')]).toEqual(['FRA,DUS', 'DUS', null]);
    expect(matrixCalls().every((m) => m.origins === 'DUS,FRA')).toBe(true);
  });

  it('after the click the SearchContext names the clicked trip, with the flexibility it was searched with', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));

    // START+2: a 6-night package (the card's was 7), so the pick changes the stay as well.
    const alt = addDays(START, 2);
    expect(nightsOn(alt)).toBe(6);
    await user.click(barOn(alt));
    await waitFor(() => expect(pressed()).toBe(alt));
    await waitFor(() => expect(new URLSearchParams(window.location.search).get('checkIn')).not.toBe(START));

    // The address bar is what a refresh re-opens. It used to keep the OLD date with the new
    // stay length: a refresh then priced a trip that was neither the one searched nor the one
    // clicked. The card's package belongs to the card's date and leaves with it.
    const q = new URLSearchParams(window.location.search);
    expect([q.get('checkIn'), q.get('checkOut'), q.get('nights')]).toEqual([alt, addDays(alt, 6), '6']);
    expect(q.get('pkgDep')).toBeNull();
    expect(q.get('total')).toBeNull();
    // Everything not about the date is the search's, untouched: the ± days included.
    expect(q.get('flex')).toBe('2');
    expect(q.get('origins')).toBe('FRA,DUS');
    expect(q.get('routing')).toBe('nonstop');
    expect([q.get('adults'), q.get('children'), q.get('childAges'), q.get('rooms')]).toEqual(['2', '1', '8', '1']);
  });
});

describe('departure airports as a set (HD-01)', () => {
  const field = () => screen.getByRole('button', { name: /^Vervoer/ });
  const tick = (code) => screen.getByRole('checkbox', { name: new RegExp(`\\(${code}\\)`) });
  const ticks = () => screen.getAllByRole('checkbox').filter((x) => x.getAttribute('aria-checked') === 'true').map((x) => /\((\w{3})\)/.exec(x.textContent)?.[1] || 'any');
  const ready = async () => { renderPage(); await waitFor(() => expect(stripDates()).toEqual(around(START))); };

  it('opens on the ticked airports with the card\'s own as the active offer; Cancel keeps them', async () => {
    const user = userEvent.setup();
    await ready();
    expect(screen.getByText(/Actief aanbod: .*\(FRA\)/)).toBeTruthy();
    await user.click(field());
    expect(ticks().sort()).toEqual(['DUS', 'FRA']);
    await user.click(tick('AMS'));
    expect(screen.getByText('Gekozen: FRA, DUS, AMS')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Annuleren' }));
    expect(screen.queryByRole('checkbox')).toBeNull();
    await user.click(field());
    expect(ticks().sort()).toEqual(['DUS', 'FRA']);
    expect(matrixCalls()).toHaveLength(1);
  });

  it('Apply prices every date again from exactly the new set, without a live call, and survives a refresh', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(field());
    await user.click(tick('FRA'));
    await user.click(tick('AMS'));
    await user.click(screen.getByRole('button', { name: 'Toepassen' }));
    await waitFor(() => expect(matrixCalls().at(-1)).toMatchObject({ origins: 'AMS,DUS', date: START }));
    expect(liveChecks()).toHaveLength(0);
    expect(flightSearches()).toHaveLength(0);
    const q = new URLSearchParams(window.location.search);
    expect(q.get('origins').split(',').sort()).toEqual(['AMS', 'DUS']);
    // The card's package left from an airport that is no longer ticked: it is not in the link.
    expect([q.get('pkgFrom'), q.get('pkgDep'), q.get('origin')]).toEqual([null, null, 'DUS']);
  });

  it('"No preference" lets every airport compete again', async () => {
    const user = userEvent.setup();
    await ready();
    await user.click(field());
    await user.click(screen.getByRole('checkbox', { name: 'Geen voorkeur' }));
    await user.click(screen.getByRole('button', { name: 'Toepassen' }));
    await waitFor(() => expect(matrixCalls().at(-1).origins).toBe(''));
    expect(new URLSearchParams(window.location.search).get('origins')).toBeNull();
  });

  it('an airport taken by hand counts for its own date: the ticks stay, the next date shows its own winner', async () => {
    const user = userEvent.setup();
    renderPage('&pickedFrom=AMS');
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    expect(screen.getByText(/Actief aanbod: .*\(AMS\)/)).toBeTruthy();
    expect(matrixCalls()[0].origins).toBe('DUS,FRA');
    await user.click(barOn(addDays(START, 1)));                 // a DUS date
    await waitFor(() => expect(screen.getByText(/Actief aanbod: .*\(DUS\)/)).toBeTruthy());
    const q = new URLSearchParams(window.location.search);
    expect([q.get('origins'), q.get('origin'), q.get('pickedFrom')]).toEqual(['FRA,DUS', 'DUS', null]);
    expect(liveChecks()).toHaveLength(0);
  });

  // HD-04: after the first successful check.
  const flightsFor = (b) => ({ data: { results: { airtuerk: { available: true, flights: [{
    totalPrice: 400, currency: 'EUR', flightKeys: ['k'], baggage: { checkedKg: 20, checkedPieces: 0, handKg: 8 },
    outbound: { legs: [{ from: b.from, to: b.to, airline: 'XQ', flightNumber: 'XQ1', departure: `${b.depdate}T08:00:00`, arrival: `${b.depdate}T12:00:00`, duration: 200 }] },
    inbound: { legs: [{ from: b.to, to: b.from, airline: 'XQ', flightNumber: 'XQ2', departure: `${b.retdate}T12:00:00`, arrival: `${b.retdate}T16:00:00`, duration: 200 }] },
  }] } } } });
  const checked = async (user, c) => {
    const base = post.getMockImplementation();
    post.mockImplementation((u, b) => (String(u).includes('flight-availability/search') ? Promise.resolve(flightsFor(b)) : base(u, b)));
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await done(c);
  };
  const done = (c) => waitFor(() => expect(c.querySelector('.overview-total-val').textContent).toMatch(/\d/));
  const trips = () => flightSearches().map((f) => `${f.from} ${f.depdate}`);

  it('after a check, other airports are checked once by themselves, for the winner of the same date', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    await checked(user, c);
    expect(trips()).toEqual([`FRA ${START}`]);
    await user.click(field());
    await user.click(tick('FRA'));
    await user.click(tick('AMS'));
    await new Promise((r) => setTimeout(r, 600));
    expect(trips()).toHaveLength(1);                       // ticking alone asks nothing
    // Without Frankfurt every date is won by Düsseldorf.
    get.mockImplementation((url, opts) => {
      if (!String(url).includes('package-matrix')) return Promise.resolve({ data: {} });
      const m = JSON.parse(JSON.stringify(matrixAround(opts.params.date)).replaceAll('"FRA"', '"DUS"'));
      return Promise.resolve({ data: m });
    });
    await user.click(screen.getByRole('button', { name: 'Toepassen' }));
    expect(screen.queryByRole('button', { name: /prijs & beschikbaarheid controleren/i })).toBeNull();
    await waitFor(() => expect(trips()).toHaveLength(2));
    expect(matrixCalls().at(-1)).toMatchObject({ origins: 'AMS,DUS', date: START });
    await done(c);
    await new Promise((r) => setTimeout(r, 600));
    expect(trips()).toHaveLength(2);
  });

  it('after a check, another trip length is checked once by itself on the same departure', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await waitFor(() => expect(stripDates()).toEqual(around(START)));
    await checked(user, c);
    const n = matrixCalls().length;
    // The packages of the new length have six hotel nights (their flights decide that).
    get.mockImplementation((url, opts) => {
      if (!String(url).includes('package-matrix')) return Promise.resolve({ data: {} });
      const m = matrixAround(opts.params.date);
      m.cells.forEach((x) => { x.stay = { ...x.stay, checkout: addDays(x.date, 6), nights: 6 }; x.flight.inbound = { departureDate: addDays(x.date, 6), legs: legs('AYT', x.departureAirport, `${addDays(x.date, 6)}T12:00:00`) }; });
      return Promise.resolve({ data: m });
    });
    await user.click(screen.getByRole('button', { name: /^9 dagen/ }));
    await waitFor(() => expect(matrixCalls().length).toBeGreaterThan(n));
    const stays = () => liveChecks().filter(([u]) => String(u).includes('/search')).map(([, b]) => `${b.checkin} ${b.checkout}`);
    await waitFor(() => expect(stays()).toHaveLength(2));
    await done(c);
    await new Promise((r) => setTimeout(r, 600));
    expect(stays()).toEqual([`${START} ${addDays(START, 7)}`, `${START} ${addDays(START, 6)}`]);
    expect(c.querySelector('.fc-col.sel').getAttribute('aria-label')).toMatch(/live prijs/);
  });
});
