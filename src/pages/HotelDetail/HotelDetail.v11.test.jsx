import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import HotelDetail from './HotelDetail';
import { onAskedDates } from './flightTestDates';
import { _resetMarginsCache } from '../../utils/margins';
import { readableRoomName } from '../../utils/roomLabel';

// Hotel Detail V1.1 (Levent, 30 Dec 2026): the legend sits under the date cards, the room
// heading asks for a choice only when one is needed, and the price bar shows on a wide screen
// from the first confirmed price on, never with an old one.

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
const bar = (c) => c.querySelector('.mbar');
const roomHeading = (c) => c.querySelector('.room-section .section-title')?.textContent || '';
const before = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('Hotel Detail V1.1', () => {
  it('reads cards, check, legend, note (HD-03.1); nothing about prices stands above the cards', async () => {
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    const order = ['.fc-week', '.fc-act-date', '.fc-cta', '.fc-legend', '.fc-estimate'].map((q) => c.querySelector(q));
    order.forEach((el) => expect(el).toBeTruthy());
    for (let i = 1; i < order.length; i += 1) expect(before(order[i - 1], order[i])).toBe(true);
    expect(c.querySelectorAll('.fc-legend, .fc-estimate')).toHaveLength(2);
    expect(c.querySelectorAll('.fc-cta')).toHaveLength(1);
    expect(c.querySelector('.fc-week .fc-cta')).toBeNull();
    expect(c.querySelector('.fc-act-date').textContent).toMatch(/ – .+ · \d+ dagen$/);
    // Hotel Only cards show the stay for everyone together, so its heading says that.
    expect(c.querySelector('.fc-estimate')).toHaveTextContent(/^Vanafprijzen voor het hele verblijf/);
  });

  it('uses the approved price text on a package', async () => {
    const { container: c } = renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect([...c.querySelectorAll('.fc-estimate')].pop()).toHaveTextContent('Vanafprijzen per persoon De getoonde prijzen zijn gebaseerd op eerder opgeslagen tarieven en kunnen wijzigen. Klik op ‘Prijs & beschikbaarheid controleren’ om de actuele beschikbaarheid en definitieve totaalprijs van je vakantie te zien.');
  });

  it('shows the wide-screen bar only once a price is confirmed, with the total of the overview', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    expect(bar(c)).not.toHaveClass('mbar-live');

    let release;
    hotelReply = () => new Promise((r) => { release = () => r(hotelAnswer(ROOMS)); });
    await runCheck(user);
    // The first check is still running: no bar, no figure.
    expect(bar(c)).not.toHaveClass('mbar-live');
    await waitFor(() => expect(release).toBeTruthy());
    release();
    await waitFor(() => expect(bar(c)).toHaveClass('mbar-live'));
    expect(bar(c)).toHaveTextContent('Test Hotel');
    expect(bar(c)).toHaveTextContent('2 volwassenen');
    expect(bar(c)).toHaveTextContent('Totale reissom');
    expect(c.querySelector('.mbp').textContent.replace(/[^\d,]/g, '')).toContain('2292');   // 1180 + 1112
    expect(c.querySelector('.mbc')).toHaveTextContent('Verder boeken');
    expect(c.querySelector('.mbc')).toBeEnabled();
  }, 30000);

  it('never puts the price without the package margin on the page, not even for one paint', async () => {
    const user = userEvent.setup();
    _resetMarginsCache();
    const base = get.getMockImplementation();
    const margins = { apply: true, dynamicPackage: { enabled: true, minMargin: 50, baseMargin: 50, variablePercent: 10 } };
    get.mockImplementation((url, o) => (String(url).includes('/website/margins') ? Promise.resolve({ data: { data: margins } }) : base(url, o)));
    const { container: c } = renderPage();
    const seen = [];
    // Old text values, so a figure replaced straight away is caught too.
    const note = (list) => list.forEach((m) => { seen.push(m.oldValue || ''); m.addedNodes.forEach((n) => seen.push(n.textContent)); });
    const watcher = new MutationObserver(note);
    watcher.observe(bar(c), { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
    await runCheck(user);
    await waitFor(() => expect(bar(c)).toHaveClass('mbar-live'));
    note(watcher.takeRecords());
    watcher.disconnect();
    _resetMarginsCache();
    expect(c.querySelector('.mbp').textContent).not.toMatch(/2\.292/);
    expect(seen.join(' ')).not.toMatch(/2\.292/);
  }, 30000);

  it('shows no price while the margin settings are still on their way', async () => {
    const user = userEvent.setup();
    _resetMarginsCache();
    const base = get.getMockImplementation();
    let answer;
    get.mockImplementation((url, o) => (String(url).includes('/website/margins') ? new Promise((r) => { answer = r; }) : base(url, o)));
    const { container: c } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(post.mock.calls.some(([u]) => String(u).includes('hotel-availability/search'))).toBe(true));
    await new Promise((r) => { setTimeout(r, 300); });
    expect(c.querySelector('.mbc')).toBeDisabled();
    expect(c.textContent).not.toMatch(/2\.292/);
    answer({ data: { data: { apply: true, dynamicPackage: { enabled: true, minMargin: 50, baseMargin: 50, variablePercent: 10 } } } });
    await waitFor(() => expect(bar(c)).toHaveClass('mbar-live'));
    expect(c.querySelector('.mbc')).toBeEnabled();
    expect(c.querySelector('.mbp').textContent).not.toMatch(/2\.292/);
    _resetMarginsCache();
  }, 30000);

  // HD-04 (31 Dec 2026): the new date is checked by itself, so the bar stays and says so.
  it('empties the bar the moment another date is picked: the old total is never left standing', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(bar(c)).toHaveClass('mbar-live'));
    const other = [...c.querySelectorAll('.fc-col')].find((el) => !el.classList.contains('sel') && !el.disabled);
    // The strip centres the picked day, so it is found again by its date.
    const day = other.querySelector('.fc-date').textContent;
    await user.click(other);
    await waitFor(() => expect(c.querySelector('.fc-col.sel .fc-date')).toHaveTextContent(day));
    expect(c.querySelector('.mbc')).toBeDisabled();
    expect(c.querySelector('.mbp').textContent.replace(/[^\d,]/g, '')).not.toContain('2292');
  }, 30000);

  it('says "Jouw kamer" for a chosen room and marks that room only', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.resolve(hotelAnswer(ROOMS));
    const { container: c } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(roomHeading(c)).toMatch(/Jouw kamer$/));
    expect(c.querySelectorAll('.room-group.has-sel')).toHaveLength(1);
    expect(c.querySelectorAll('.room-group-sel')).toHaveLength(1);
    expect(c.querySelector('.room-group-sel')).toHaveTextContent('Geselecteerd');
  }, 30000);

  it('still asks for a choice when no room has a price', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.resolve(hotelAnswer([{ ...PRICED_ROOM, sellingRate: null }]));
    const { container: c } = renderPage({ transport: 'hotel_only' });
    await runCheck(user);
    await waitFor(() => expect(roomHeading(c)).toMatch(/Kies je kamer$/));
    expect(bar(c)).not.toHaveClass('mbar-live');
  }, 30000);

  it('writes a room name in capitals as a sentence, and leaves every other name alone', () => {
    expect(readableRoomName('DOUBLE STANDARD')).toBe('Double standard');
    expect(readableRoomName('FAMILY ROOM TV 2AD')).toBe('Family room TV 2AD');
    expect(readableRoomName('Double Sea View')).toBe('Double Sea View');
    expect(readableRoomName('DBL')).toBe('DBL');
    expect(readableRoomName(null)).toBe('');
  });

  const change = (c, what) => c.querySelector(`.overview-change[aria-label="Wijzigen: ${what}"]`);

  it('the overview links open the field they name and ask no supplier', async () => {
    const user = userEvent.setup();
    const { container: c } = renderPage();
    await screen.findAllByRole('button', { name: /vanaf €\s[\d.]+/i });
    for (const [what, field] of [['reisperiode', 'date'], ['Vervoer', 'origin'], ['Reizigers', 'pax']]) {
      await user.click(change(c, what));
      const trigger = c.querySelector(`[data-stay-field="${field}"]`);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
    }
    expect(post.mock.calls.filter(([u]) => /availability/.test(String(u)))).toHaveLength(0);
  }, 30000);

  it('the room link opens the chosen room and puts the focus on the chosen board', async () => {
    const user = userEvent.setup();
    hotelReply = () => Promise.resolve(hotelAnswer(ROOMS));
    const { container: c } = renderPage();
    await runCheck(user);
    await waitFor(() => expect(change(c, 'Kamers')).toBeTruthy());
    const head = c.querySelector('.room-group.has-sel .room-group-head');
    if (head.getAttribute('aria-expanded') === 'true') await user.click(head);
    const asked = post.mock.calls.length;
    await user.click(change(c, 'Kamers'));
    expect(c.querySelector('.room-group.has-sel .room-group-body')).not.toHaveAttribute('hidden');
    expect(document.activeElement).toHaveClass('room-option', 'selected');
    await user.click(change(c, 'Vluchten'));
    expect(document.activeElement.closest('.flight-section')).toBeTruthy();
    expect(post.mock.calls).toHaveLength(asked);
  }, 30000);

  it.each(['package', 'hotel_only'])('says there is no cooling-off period, after the trip and before the prices (%s)', async (transport) => {
    const user = userEvent.setup();
    const { container: c } = renderPage({ transport });
    await runCheck(user);
    const note = await screen.findByText('Geen wettelijke bedenktijd van toepassing');
    expect(screen.getAllByText('Goed om te weten')).toHaveLength(1);
    expect(before(c.querySelector('.overview-trip-table'), note)).toBe(true);
    expect(before(note, c.querySelector('.overview-body:not(.overview-trip)'))).toBe(true);
  }, 30000);
});
