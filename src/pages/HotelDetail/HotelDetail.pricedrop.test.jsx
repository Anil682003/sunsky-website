import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';

// The strip quotes a CACHED estimate per day; the check then asks the supplier what that day
// really costs. Either answer is stated outright — the estimate stays on screen struck through
// and the difference is named — because a saving nobody was told about is a saving they did not
// get, and an increase discovered at the checkout is worse than one shown here.
//
// THE RULE THIS FILE EXISTS TO GUARD IS BASIS. The strip is priced PER PERSON; the card quotes
// the party TOTAL. Striking one against the other reports a change of exactly the party size.
// Each surface compares against its own basis, and the subtraction is done on the rounded
// figures actually printed, so the arithmetic adds up on screen.
//
// The second rule is colour: amber for a rise, green for a drop, and never red — red on this
// page means a day with no rooms, and a holiday available at a higher price is not an error.

const LIVE_TOTAL = 384;   // 2 adults → €192 p.p.
const RATES = [
  { roomName: 'Double Room Sea View', roomCode: 'DBL.SV', boardName: 'All Inclusive', boardCode: 'AI', sellingRate: LIVE_TOTAL, currency: 'EUR', rateKey: 'k1', cancellationPolicies: [] },
];

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => ({ default: { post: (...a) => post(...a), get: vi.fn(() => Promise.resolve({ data: {} })) }, SUPPLIER_TIMEOUT: 25000 }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({ useHomepageConfig: () => ({ data: null }), useFavourites: () => ({ data: [], loading: false }), addFavourite: vi.fn(), removeFavourite: vi.fn() }));

const iso = (plusDays) => {
  const d = new Date();
  d.setDate(d.getDate() + plusDays);
  return d.toISOString().slice(0, 10);
};
const CHECK_IN = iso(30);
const NIGHTS = 7;
const RETURN_ON = iso(30 + NIGHTS);

// The first day is the one every test picks, so its price is the "was" figure under test.
const calendarStartingAt = (firstDayTotal) => Array.from({ length: 7 }, (_, i) => ({
  date: iso(30 + i), price: i === 0 ? firstDayTotal : 600 + i * 9, currency: 'EUR', isLowest: false,
}));

let calendar = calendarStartingAt(430);

beforeEach(() => {
  calendar = calendarStartingAt(430);
  post.mockReset();
  post.mockImplementation((url) => {
    if (String(url).includes('hotel-availability')) {
      return Promise.resolve({ data: { results: { hotelbeds: { rooms: RATES } } } });
    }
    return Promise.resolve({ data: {} });
  });
  global.fetch = vi.fn((url) => {
    const u = String(url);
    if (u.includes('hotel-price-calendar')) return Promise.resolve({ ok: true, json: () => Promise.resolve({ calendar }) });
    if (u.includes('/hotels/bulk')) return Promise.resolve({ ok: true, json: () => Promise.resolve([{ hotelCode: '300984', name: 'Test Hotel', stars: 4, images: [], facilities: [] }]) });
    return Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
  });
});

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false }, reducers: {} });
const makeStore = () => configureStore({ reducer: { auth: auth.reducer } });

const renderPage = () => render(
  <Provider store={makeStore()}>
    <MemoryRouter initialEntries={[`/hotel/300984?checkIn=${CHECK_IN}&checkOut=${RETURN_ON}&adults=2&children=0&rooms=1&nights=${NIGHTS}&destination=AYT&name=Test+Hotel&origin=BRU`]}>
      <Routes><Route path="/hotel/:hotelCode" element={<HotelDetail />} /></Routes>
    </MemoryRouter>
  </Provider>
);

const checkFirstDay = async (user) => {
  const days = await waitFor(() => {
    const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(found.length).toBeGreaterThan(0);
    return found;
  });
  await user.click(days[0]);
  await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
  await waitFor(() => expect(post).toHaveBeenCalled());
};

const priced = async (container) => waitFor(() => {
  const el = container.querySelector('.avail-price-val');
  expect(el?.textContent).toContain('€');
  return el;
});

describe('the matrix is priced per person', () => {
  it('divides the cached party total by the party and says so on the bar', async () => {
    renderPage();
    const days = await waitFor(() => {
      const found = screen.getAllByRole('button', { name: /vanaf €\s[\d.]+/i });
      expect(found.length).toBeGreaterThan(0);
      return found;
    });
    // Day 1 of the mock is a €430 party total for 2 adults → €215 each; day 2 is €609 → €305
    // (304.5, rounded). Whole euros on the strip: a bar is a few characters wide.
    expect(days[0]).toHaveAccessibleName(/vanaf €\s215 per persoon/i);
    expect(days[1]).toHaveAccessibleName(/vanaf €\s305 per persoon/i);
  });

  it('states the basis under the cards', async () => {
    renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    // The client's wording (HD-03.1, Jan 2027): stored prices, checked live with the button.
    const note = screen.getByText(/vanafprijzen per persoon/i).closest('.fc-estimate');
    expect(note).toHaveTextContent(/de getoonde prijzen zijn gebaseerd op eerder opgeslagen tarieven en kunnen wijzigen/i);
    expect(note).toHaveTextContent(/om de actuele beschikbaarheid en definitieve totaalprijs van je vakantie te zien/i);
  });

  it('names the states of the cards, and nothing else (Hotel Detail V1.1, HD-02.1)', async () => {
    const { container } = renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    const labels = [...container.querySelectorAll('.fc-legend-item')].map((el) => el.textContent.trim());
    expect(labels).toEqual(['Vanaf', 'Prijs controleren', 'Laagste prijs', 'Geselecteerd', 'Niet beschikbaar']);
    expect(container.querySelector('.fc-legend-title')).toBeNull();
  });

  it('a day with no cached price asks for the check instead of quoting one (client design, Nov 2026)', async () => {
    calendar = calendarStartingAt(0);
    const { container } = renderPage();
    const bar = await waitFor(() => {
      const el = container.querySelector('.fc-col.fc-nopr');
      expect(el).toBeTruthy();
      return el;
    });
    // The mark, the words and the trip length; no figure and no "from" on it.
    expect(bar.querySelector('.fc-nopr-ico svg')).toBeTruthy();
    expect(bar).toHaveTextContent(/controleer beschikbaarheid/i);
    expect(bar).toHaveTextContent('8 dagen');
    expect(bar.textContent).not.toMatch(/€|vanaf/i);
  });
});

describe('the live price came back LOWER', () => {
  it('keeps the estimate struck through and quotes the live total', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    // €384 for 2 adults → €192 each, the figure the card leads with.
    expect(container.querySelector('.avail-price-val').textContent).toBe('€\u00A0192p.p.');
    expect(container.querySelector('.av-price-total').textContent).toContain(`€\u00A0${LIVE_TOTAL},00`);
    expect(container.querySelector('.avail-price-old').textContent).toBe('€\u00A0430,00');
  });

  it('names the difference in green, and the arithmetic adds up on screen', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    const move = container.querySelector('.avail-move');
    expect(move).toBeTruthy();
    expect(move.className).toContain('down');
    expect(move.className).not.toContain('up');
    // Stated on the card's own basis: €215 each was estimated, €192 each came back.
    expect(move.textContent).toMatch(/€\s23 p\.p\. lager na live controle/i);
  });

  it('shows one traveller\'s share of the LIVE total, not of the estimate', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    expect(container.querySelector('.avail-price-val').textContent).toContain('192');
    expect(container.querySelector('.avail-forpax').textContent).toMatch(/voor 2 volwassenen/i);
  });
});

describe('the live price came back HIGHER', () => {
  beforeEach(() => { calendar = calendarStartingAt(346); });   // live 384 is €38 dearer

  it('still quotes the live total, with the estimate struck through', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    expect(container.querySelector('.avail-price-val').textContent).toBe('€\u00A0192p.p.');
    expect(container.querySelector('.av-price-total').textContent).toContain(`€\u00A0${LIVE_TOTAL},00`);
    expect(container.querySelector('.avail-price-old').textContent).toBe('€\u00A0346,00');
  });

  it('reports the rise in AMBER, never red', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    const move = container.querySelector('.avail-move');
    expect(move.className).toContain('up');
    // €173 each estimated, €192 each live: the card reports its own basis, not the €38
    // difference between the party totals.
    expect(move.textContent).toMatch(/€\s19 p\.p\. hoger na live controle/i);
    // The amber treatment is the `up` modifier; nothing here may borrow the page's
    // unavailable-day styling.
    expect(move.className).not.toMatch(/danger|error|red|unavail/i);
  });

  it('keeps the day green, because the holiday is still available', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    // fc-ok is the green "rooms really came back" state on the selected column.
    expect(container.querySelector('.fc-col.sel.fc-ok')).toBeTruthy();
    expect(container.querySelector('.fc-col.sel.fc-empty')).toBeNull();
    await screen.findByText(/je vakantie is beschikbaar/i);
  });

  it('flags that the price moved, without calling it a failure', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    // A rise is stated in amber and named, while the card goes on saying the holiday is
    // available and the check is confirmed: the price moved, nothing failed.
    const move = container.querySelector('.avail-move');
    expect(move.className).toContain('up');
    expect(move.textContent).toMatch(/hoger na live controle/i);
    expect(container.querySelector('.avail-text').textContent).toMatch(/je vakantie is beschikbaar/i);
    const confirm = container.querySelector('.av-confirm');
    expect(confirm.textContent).toMatch(/live beschikbaarheid en prijs bevestigd/i);
    expect(confirm.className).not.toContain('warn');
  });
});

describe('basis is never crossed', () => {
  it('compares per-person against per-person on the strip', async () => {
    // €430 party total → €215 p.p.; live €384 → €192 p.p.; the bar must report €23, the
    // per-person difference, and never €46, which is the difference between the totals.
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    const tag = await waitFor(() => {
      const el = container.querySelector('.fc-movetag');
      expect(el).toBeTruthy();
      return el;
    });
    expect(tag.textContent).toMatch(/€\s23 lager/i);
    expect(tag.textContent).not.toMatch(/46/);

    // And the bar itself carries the two per-person figures, not the totals.
    expect(container.querySelector('.fc-was').textContent).toBe('€\u00A0215');
    expect(container.querySelector('.fc-amt-live').textContent).toBe('€\u00A0192');
  });

  it('compares per-person against per-person on the card too', async () => {
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    // The card now leads with the per-person figure, so its move is the per-person one:
    // €215 each → €192 each, €23. Quoting €46 beside a €192 headline would be the same
    // basis-crossing bug in the other direction.
    expect(container.querySelector('.avail-price-val').textContent).toContain('192');
    expect(container.querySelector('.avail-move').textContent).toMatch(/€\s23/);
    expect(container.querySelector('.avail-move').textContent).not.toMatch(/€\s46/);

    // The party total is still on the card, in words, with the estimate it replaced.
    expect(container.querySelector('.av-price-total').textContent).toMatch(/€\s384/);
    expect(container.querySelector('.avail-price-old').textContent).toBe('€\u00A0430,00');
  });
});

describe('no invented "was" price', () => {
  it('strikes nothing through when the two prices are the same', async () => {
    calendar = calendarStartingAt(LIVE_TOTAL);
    const user = userEvent.setup();
    const { container } = renderPage();
    await checkFirstDay(user);
    await priced(container);

    expect(container.querySelector('.avail-price-old')).toBeNull();
    expect(container.querySelector('.avail-move')).toBeNull();
    expect(container.querySelector('.fc-movetag')).toBeNull();
  });

  it('strikes nothing through on a day the cache never costed', async () => {
    // price 0 is this page's word for "no estimate" — there is no earlier figure to have
    // moved from, so a difference here would be pure invention.
    calendar = calendarStartingAt(0);
    const user = userEvent.setup();
    const { container } = renderPage();
    const days = await waitFor(() => {
      const found = container.querySelectorAll('.fc-col');
      expect(found.length).toBeGreaterThan(0);
      return found;
    });
    await user.click(days[0]);
    await user.click(await screen.findByRole('button', { name: /prijs & beschikbaarheid controleren/i }));
    await waitFor(() => expect(post).toHaveBeenCalled());
    await priced(container);

    expect(container.querySelector('.avail-price-old')).toBeNull();
    expect(container.querySelector('.avail-move')).toBeNull();
  });
});
