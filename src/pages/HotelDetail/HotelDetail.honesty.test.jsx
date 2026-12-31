import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// The detail page must never invent a price, a room, a flight or a discount.
//
// It used to. When the price-calendar call failed — OR the hotel was genuinely full, OR the
// page was opened without dates — the fare strip silently rendered PRICE_DAYS: seven
// hardcoded March 2026 fares with invented "was" prices, drawn with the same bars, the same
// "from €X" and the same gold "Lowest price" flag as real data. An outage and a sold-out
// hotel were indistinguishable from seven bookable days. Those demo entries carried no `iso`,
// so clicking one priced `baseCheckIn` instead: the day you clicked was not the day quoted.
//
// The flight list and the room list did the same. Before any live search they printed two
// hardcoded TUI fly / Transavia itineraries under "We have selected the cheapest flight for
// you", and four invented room types carrying fabricated scarcity ("Only 1 room available!").
// Both fed the checkout hand-off, so a traveller who never ran a check could reach the
// payment summary looking at a flight number and a room that had never been searched.
//
// These tests pin the honest behaviour: live data or a truthful empty state, and no route to
// checkout without a rate the supplier actually quoted.

const post = vi.fn();
const showToast = vi.fn();
vi.mock('../../services/axiosInstance', () => ({
  default: { post: (...a) => post(...a), get: vi.fn(() => Promise.resolve({ data: {} })) },
  // The live-supplier endpoints pass this as a per-request override; a mock without it
  // throws on property access the moment a search runs.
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

const RATES = [
  { roomName: 'Sea View Double', roomCode: 'DBL.SV', boardName: 'ALL INCLUSIVE', boardCode: 'AI', sellingRate: 1180, currency: 'EUR', rateKey: 'k1', cancellationPolicies: [] },
];
// The strip CENTRES the searched day (three days either side, like pickDay), so the priced
// week the mock serves runs from CHECK_IN − 3.
const CALENDAR = Array.from({ length: 7 }, (_, i) => ({
  date: iso(27 + i), price: 260 + i * 12, currency: 'EUR', isLowest: i === 0,
}));

// `calendar` controls what the price service returns: an array, [] for a full hotel, or
// the string 'fail' to reject, or 'http500' to answer with an error status.
let calendarMode = CALENDAR;

beforeEach(() => {
  post.mockReset();
  showToast.mockReset();
  calendarMode = CALENDAR;
  post.mockImplementation((url) => {
    if (String(url).includes('hotel-availability')) {
      return Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES } } } });
    }
    return Promise.resolve({ data: {} });
  });
  global.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) {
      if (calendarMode === 'fail') return Promise.reject(new TypeError('Failed to fetch'));
      if (calendarMode === 'http500') return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({}) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar: calendarMode }) });
    }
    if (u.includes('/hotels/bulk')) {
      return Promise.resolve({ ok: true, json: () => Promise.resolve([{ hotelCode: '300984', name: 'Test Hotel', stars: 4, images: [], facilities: [] }]) });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const makeStore = () => configureStore({ reducer: { auth: auth.reducer } });

const renderPage = ({ withDates = true } = {}) => {
  const qs = withDates
    ? `?checkIn=${CHECK_IN}&checkOut=${iso(37)}&adults=2&children=0&rooms=1&nights=7&destination=AYT&name=Test+Hotel`
    : '?name=Test+Hotel';
  return render(
    <Provider store={makeStore()}>
      <MemoryRouter initialEntries={[`/hotel/300984${qs}`]}>
        <Routes>
          <Route path="/hotel/:hotelCode" element={<HotelDetail />} />
          <Route path="/checkout" element={<div data-testid="checkout">CHECKOUT</div>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );
};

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

describe('a sold-out day replaces the check button with the grey card', () => {
  // The supplier was asked and returned nothing. The card under the strip says so in the
  // client's grey design (Nov 2026), the check button is not offered for a day that has
  // nothing, and it comes back the moment they choose a different day in the strip.
  const emptyAvailability = () => post.mockImplementation((url) => (
    String(url).includes('hotel-availability')
      ? Promise.resolve({ data: { results: { hotelbeds: { rooms: [] } } } })
      : Promise.resolve({ data: {} })
  ));

  it('shows "This trip is not available" and withdraws the check button', async () => {
    const user = userEvent.setup();
    emptyAvailability();
    const { container } = renderPage();
    await runCheck(user);

    await screen.findByText(/deze reis is niet beschikbaar/i);
    expect(container.querySelector('.fc-pop-unavail')).toBeTruthy();
    // The live "check" affordance must not still be offered for a day that has nothing.
    expect(screen.queryByRole('button', { name: /prijs & beschikbaarheid controleren/i })).not.toBeInTheDocument();
  });

  it('offers the check button again when another day is picked', async () => {
    const user = userEvent.setup();
    emptyAvailability();
    const { container } = renderPage();
    await runCheck(user);
    await screen.findByText(/deze reis is niet beschikbaar/i);

    // A different day in the matrix is a different question, so the button is live again.
    const days = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    await user.click(days[1]);

    expect(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i })).toBeEnabled();
    expect(screen.queryByText(/deze reis is niet beschikbaar/i)).not.toBeInTheDocument();
    expect(container.querySelector('.fc-pop-unavail')).toBeNull();
  });
});

describe('the fare strip never invents a week', () => {
  it('asks for dates instead of quoting a demo week when the search carries none', async () => {
    renderPage({ withDates: false });
    expect(await screen.findByText(/kies je data om live prijzen te zien/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /vanaf €\s[\d.]+/i })).not.toBeInTheDocument();
  });

  it('reports an outage as an outage, and offers a retry', async () => {
    calendarMode = 'fail';
    renderPage();
    expect(await screen.findByText(/we konden geen live prijzen laden/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /opnieuw proberen/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /vanaf €\s[\d.]+/i })).not.toBeInTheDocument();
  });

  // A 5xx that answers with an HTML error page used to land in .catch() looking exactly like
  // an empty calendar, i.e. "no availability" — the opposite of what happened.
  it('treats an error status as a failure, not as a sold-out hotel', async () => {
    calendarMode = 'http500';
    renderPage();
    expect(await screen.findByText(/we konden geen live prijzen laden/i)).toBeInTheDocument();
    expect(screen.queryByText(/geen beschikbaarheid voor deze data/i)).not.toBeInTheDocument();
  });

  it('says a full hotel is full, with no retry to offer', async () => {
    calendarMode = [];
    renderPage();
    // The shared wording since UI-11; this page no longer phrases it its own way.
    // The strip settles on "nothing in this period" only after its own lookups, and redraws that
    // block on the way (the first node found can be replaced): look it up afresh until it stays.
    await waitFor(() => expect(screen.getByText(/geen beschikbaar verblijf gevonden binnen de huidige zoekperiode/i)).toBeInTheDocument(), { timeout: 5000 });
    expect(screen.queryByRole('button', { name: /opnieuw proberen/i })).not.toBeInTheDocument();
  });

  it('renders the live fares it was given', async () => {
    renderPage();
    const days = await waitFor(() => {
      const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
      expect(found.length).toBe(7);
      return found;
    });
    // The figure the cache gave for this day, PER PERSON: the endpoint prices a whole stay
    // for the whole party (€260 for the two adults searched), and the strip divides it so a
    // family is not comparing a party total against the per-person prices quoted everywhere
    // else. Still the supplier's own number — nothing here is invented.
    expect(days[0]).toHaveAccessibleName(/vanaf €\s130 per persoon/i);
  });
});

describe('flights and rooms are live-only', () => {
  it('does not claim to have picked a cheapest flight before one is searched', async () => {
    renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(screen.queryByText(/selected the cheapest flight for you/i)).not.toBeInTheDocument();
    // the demo itineraries' flight numbers must appear nowhere
    expect(screen.queryByText(/TB\s?1742|HV\s?6035/)).not.toBeInTheDocument();
  });

  it('never shows invented scarcity for rooms nobody has searched', async () => {
    renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(screen.queryByText(/only \d+ (rooms? )?available/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/double room design room/i)).not.toBeInTheDocument();
  });

  it('shows the rooms the supplier really returned once a date is checked', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);
    // In the room LIST specifically: the availability recap names the chosen room too now,
    // so a page-wide match would pass on the recap without a single room having rendered.
    await waitFor(() => {
      const rooms = [...container.querySelectorAll('.room-section .room-group-name')];
      expect(rooms.some((r) => /sea view double/i.test(r.textContent))).toBe(true);
    });
  });
});

// axios describes its own internals — "timeout of 15000ms exceeded", "Network Error" — and
// those strings were printed verbatim under "Choose your room". A shopper can do nothing with
// a millisecond count; they need to know whether to retry.
describe('supplier failures are reported in words a traveller can use', () => {
  it('translates a timeout instead of printing the axios message', async () => {
    const user = userEvent.setup();
    const timeout = Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' });
    post.mockImplementation((url) => (String(url).includes('hotel-availability')
      ? Promise.reject(timeout)
      : Promise.resolve({ data: {} })));

    const { container } = renderPage();
    await runCheck(user);

    expect(await screen.findByText(/live roomprijzen.*niet laden/i)).toBeInTheDocument();
    expect(screen.queryByText(/timeout of \d+ms exceeded/i)).not.toBeInTheDocument();
    // "Suppliers" is our word, not a traveller's — the message must never name our plumbing.
    expect(screen.queryByText(/supplier/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /opnieuw proberen/i }).length).toBeGreaterThan(0);
  });

  it('offers a retry that re-runs the search', async () => {
    const user = userEvent.setup();
    const timeout = Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' });
    let attempt = 0;
    post.mockImplementation((url) => {
      if (!String(url).includes('hotel-availability')) return Promise.resolve({ data: {} });
      attempt += 1;
      return attempt === 1
        ? Promise.reject(timeout)
        : Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES } } } });
    });

    const { container } = renderPage();
    await runCheck(user);
    await screen.findByText(/live roomprijzen.*niet laden/i);

    // Scoped to the ROOM block deliberately. The flight search in this test answers with an
    // empty body, and the page now reports an answer it cannot read as an outage of its own,
    // with its own retry, instead of as "no flights from Brussels" — so a page-wide query
    // matches two buttons and would click the flight one.
    const retry = container.querySelector('.room-section .live-retry');
    await user.click(retry);

    // In the room LIST specifically: the availability recap names the chosen room too now,
    // so a page-wide match would pass on the recap without a single room having rendered.
    await waitFor(() => {
      const rooms = [...container.querySelectorAll('.room-section .room-group-name')];
      expect(rooms.some((r) => /sea view double/i.test(r.textContent))).toBe(true);
    });
  });
});

describe('checkout is only reachable with a real quote', () => {
  it('sends an unpriced booking to the availability check instead of to payment', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });

    // Both the overview card and the sticky sidebar carry the button; either must refuse.
    const [book] = await screen.findAllByRole('button', { name: /^beschikbaarheid controleren$/i });
    await user.click(book);

    expect(screen.queryByTestId('checkout')).not.toBeInTheDocument();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/beschikbaarheid.*zodat we je verblijf kunnen prijzen/i), 'info');
  });

  it('lets a checked booking through to payment', async () => {
    // A checked PACKAGE is a priced room AND a priced flight. The default mock answers the flight
    // search with an empty body, which the page reads (rightly) as a flight check that failed,
    // and a failed check claims no bookable price (spec 2.1). So this one serves a real fare.
    const leg = (from, to, day, hh) => ({
      from, to, airline: 'TK', flightNumber: `${hh}`, departure: `${day}T${hh}:00:00`, arrival: `${day}T${hh + 4}:00:00`, duration: 240,
    });
    const fare = {
      totalPrice: 620, currency: 'EUR', flightKeys: ['f1'],
      outbound: { legs: [leg('BRU', 'AYT', iso(27), 9)] },
      inbound: { legs: [leg('AYT', 'BRU', iso(34), 14)] },
    };
    post.mockImplementation((url) => {
      const u = String(url);
      if (u.includes('hotel-availability')) return Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES } } } });
      if (u.includes('flight-availability')) return Promise.resolve({ data: { results: { airtuerk: { flights: [fare] } } } });
      return Promise.resolve({ data: {} });
    });
    const user = userEvent.setup();
    const { container } = renderPage();
    await runCheck(user);

    const book = await waitFor(() => screen.getByRole('button', { name: /doorgaan naar afrekenen/i }));
    expect(book).toBeEnabled();
    await user.click(book);
    expect(await screen.findByTestId('checkout')).toBeInTheDocument();
  });

  it('quotes no total until the stay has been priced', async () => {
    renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    // the old card printed a flat "4 × €361 p.p." / "€1,424" for every unpriced hotel
    expect(screen.queryByText(/1\.?444|1\.?424|€\s361/)).not.toBeInTheDocument();
    // Before the check: the date's "from" price, said to be indicative; no total and no price details.
    expect(screen.getByText(/indicatief\. controleer de actuele prijs/i)).toBeInTheDocument();
    expect(document.querySelector('.overview-total, .overview-body:not(.overview-trip)')).toBeNull();
  });
});
