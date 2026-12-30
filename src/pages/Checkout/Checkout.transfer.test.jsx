import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import Checkout from './Checkout';
import { saveDraft } from '../../utils/checkoutDraft';
import { _resetMarginsCache } from '../../utils/margins';
import { fillContact, fillTraveller, acceptConditions } from '../../test/checkoutForm';

// The airport transfer is bought here, in the extras step, and no longer on the hotel page.
// By this point the flight is fixed, so the pickup can be timed to the arrival that will
// actually be booked — which is what the supplier's rateKey encodes.
//
// It is opt-in: "No transfer" is the state a booking starts in, because an extra that arrives
// pre-selected is a charge nobody agreed to.

const post = vi.fn();
const margins = { data: null };
// The default export is CALLED as a function by useApi (an axios instance is callable) as
// well as used as an object, so the mock has to be both — otherwise the checkout's config
// fetch throws an unhandled rejection that has nothing to do with the test.
vi.mock('../../services/axiosInstance', () => {
  const instance = vi.fn(() => Promise.resolve({ data: {} }));
  instance.post = (...a) => post(...a);
  instance.get = vi.fn((url) => Promise.resolve(
    String(url).includes('/website/margins') && margins.data ? { data: { success: true, data: margins.data } } : { data: {} },
  ));
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const BOOKING = {
  hotelCode: '300984', hotelName: 'Test Hotel', stars: 4, loc: 'Alanya, Türkiye', img: '',
  board: 'All inclusive', nights: 7, adults: 2, currency: '€',
  ppPrice: 300, dateLabel: '7 Sep — 14 Sep', room: 'Double Room', roomExtra: 0,
  search: {
    destination: 'AYT', origin: 'BRU', transport: 'package',
    checkin: '2026-09-07', checkout: '2026-09-14', adults: 2, children: 0, rooms: 1,
  },
  api: {
    hotel: { hotelCode: '300984', checkin: '2026-09-07', checkout: '2026-09-14', nights: 7, rateKey: 'R1', price: 600, currency: '€' },
    flight: {
      from: 'BRU', to: 'AYT', depdate: '2026-09-07', retdate: '2026-09-14', price: 0, tripType: 'roundtrip',
      legs: [
        { from: 'BRU', to: 'AYT', departure: '2026-09-07T09:00:00', arrival: '2026-09-07T13:40:00', airline: 'TB', flightNumber: '4521' },
        { from: 'AYT', to: 'BRU', departure: '2026-09-14T15:00:00', arrival: '2026-09-14T18:10:00', airline: 'TB', flightNumber: '4522' },
      ],
    },
  },
};

const SERVICES = [
  { vehicle: 'Minibus', transferType: 'SHARED', price: 48, rateKey: 'TR-SHARED', vehicleCode: 'MB', maxPax: 8, pickup: { from: 'Antalya Airport', to: 'Test Hotel' } },
  { vehicle: 'Sedan', transferType: 'PRIVATE', price: 115, rateKey: 'TR-PRIVATE', vehicleCode: 'SD', maxPax: 3, pickup: { from: 'Antalya Airport', to: 'Test Hotel' } },
];

// Istanbul: the destination's code is IST (Istanbul Airport), but AJet lands at Sabiha Gökçen
// (SAW), 80 km away. 4 Nov 2026 a live booking was offered and sold a shuttle from IST. Over
// €1.000 as well, so the totals show the thousands separator.
const ISTANBUL = {
  ...BOOKING,
  hotelCode: '86556', hotelName: 'Ramada Old City', loc: 'Istanbul', ppPrice: 692,
  flight: { outFrom: 'DUS', outTo: 'SAW', outDep: '13:10', outArr: '17:25', retFrom: 'SAW', retTo: 'DUS', retDep: '09:25', retArr: '11:55', airline: 'Ajet' },
  search: { ...BOOKING.search, destination: 'IST', origin: 'DUS', checkin: '2027-06-06', checkout: '2027-06-12' },
  api: {
    hotel: { hotelCode: '86556', checkin: '2027-06-06', checkout: '2027-06-12', nights: 6, rateKey: 'R1', price: 1384, currency: '€' },
    flight: {
      from: 'DUS', to: 'SAW', depdate: '2027-06-06', retdate: '2027-06-12', price: 0, tripType: 'roundtrip',
      legs: [
        { from: 'DUS', to: 'SAW', departure: '2027-06-06T13:10:00', arrival: '2027-06-06T17:25:00', airline: 'VF', flightNumber: '26' },
        { from: 'SAW', to: 'DUS', departure: '2027-06-12T09:25:00', arrival: '2027-06-12T11:55:00', airline: 'VF', flightNumber: '25' },
      ],
    },
  },
};

const auth = createSlice({ name: 'auth', initialState: { isAuthenticated: false, user: null }, reducers: {} });
const renderCheckout = (booking = BOOKING) => render(
  <Provider store={configureStore({ reducer: { auth: auth.reducer } })}>
    <MemoryRouter initialEntries={[{ pathname: '/checkout', state: { booking } }]}>
      <Routes><Route path="/checkout" element={<Checkout />} /></Routes>
    </MemoryRouter>
  </Provider>
);

const toExtras = async (user) => {
  fillContact();
  fillTraveller(0, { firstName: 'Ali', lastName: 'Benli', dob: '1990-01-01' });
  fillTraveller(1, { firstName: 'Aylin', lastName: 'Benli', dob: '1992-05-05' });

  await user.click(screen.getByRole('button', { name: /doorgaan naar extra's/i }));
  await waitFor(() => expect(document.querySelector('.ck-modal')).toBeTruthy());
  for (const tick of document.querySelectorAll('.ck-modal .ck-check')) await user.click(tick);
  await user.click(document.querySelector('.ck-rv-confirm'));
  await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/extra's/i));
};

const transferCall = () => post.mock.calls.find(([url]) => String(url).includes('transfer-availability'));

// The transfer card, by its heading — the insurance sections render the same option rows, so
// a page-wide .ck-tr count would include them.
const transferCard = () => [...document.querySelectorAll('.ck-card')]
  .find((c) => /kies je transfer/i.test(c.querySelector('.ck-card-title')?.textContent || ''));
const transferRows = () => [...(transferCard()?.querySelectorAll('.ck-tr') || [])];

// Filling a form field is not what these tests are about, and user-event types one character
// at a time — across a dozen fields that is most of the test's wall clock. Set the value the
// way React reads it (native setter + input event) and keep user-event for the clicks that
// ARE the behaviour under test.
const fill = (el, value) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

beforeEach(() => {
  margins.data = null;
  _resetMarginsCache();
  post.mockReset();
  post.mockImplementation((url) => {
    if (String(url).includes('transfer-availability')) {
      return Promise.resolve({ data: { results: { hotelbeds: { services: SERVICES } } } });
    }
    return Promise.resolve({ data: {} });
  });
});

describe('the airport transfer, bought at the extras step', () => {
  it('is not fetched until the traveller reaches the extras step', async () => {
    const user = userEvent.setup();
    renderCheckout();
    expect(transferCall()).toBeFalsy();          // nothing asked while filling in names

    await toExtras(user);
    await waitFor(() => expect(transferCall()).toBeTruthy());

    // Asked for the party, at the hotel, timed to the ARRIVAL of the outbound flight.
    expect(transferCall()[1]).toMatchObject({
      fromType: 'IATA', fromCode: 'AYT',
      toType: 'ATLAS', toCode: '300984',
      outbound: '2026-09-07T13:40:00',
      adults: 2,
    });
  });

  it('adds nothing until one is chosen, then prices it per vehicle', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toExtras(user);
    await waitFor(() => expect(transferRows()).toHaveLength(3));   // 2 offers + "No transfer"

    // Opt-in: the booking starts with no transfer and no transfer line in the summary.
    expect(transferCard().querySelector('.ck-tr.act')).toHaveTextContent(/geen transfer/i);
    expect(document.body.textContent).not.toMatch(/luchthaventransfer \(per voertuig\)/i);

    await user.click(screen.getByRole('button', { name: /minibus/i }));
    await waitFor(() => expect(document.body.textContent).toMatch(/luchthaventransfer \(per voertuig\)/i));

    // Per VEHICLE: €48 for the party of two, not €48 each.
    const line = [...document.querySelectorAll('.ck-sum-row')].find((r) => /luchthaventransfer/i.test(r.textContent));
    expect(line).toHaveTextContent('€ 48,00');
  });

  it('sends the chosen transfer with the flight it has to meet', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toExtras(user);
    await waitFor(() => expect(transferRows()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: /sedan/i }));

    // "Controleer je boeking" sits between the extras and the payment sheet, so the
    // way out of the extras leads there first.
    await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/overzicht/i));
    await user.click(screen.getByRole('button', { name: /doorgaan naar betaling/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/betaling/i));
    await user.click(screen.getByRole('button', { name: /bancontact/i }));
    acceptConditions();   // each condition has its own box now
    await user.click(await screen.findByRole('button', { name: /^boek en betaal /i }, { timeout: 4000 }));

    await waitFor(() => expect(post.mock.calls.some(([url]) => String(url).includes('online-bookings'))).toBe(true));
    const [, body] = post.mock.calls.find(([url]) => String(url).includes('online-bookings'));
    expect(body.transfer).toMatchObject({
      fromCode: 'AYT', toCode: '300984',
      rateKey: 'TR-PRIVATE', price: 115,
      outbound: '2026-09-07T13:40:00',
      // The driver has to know which plane to meet.
      flightNumber: '4521', companyName: 'TB',
    });
  });
});

describe('the transfer inside the package margin (Levent, 23 Dec 2026)', () => {
  it('shows, adds and sends the price with its part of the margin, in the list and in the total', async () => {
    margins.data = { apply: true, dynamicPackage: { enabled: true, baseMargin: 50, variablePercent: 10, minMargin: 50 } };
    const user = userEvent.setup();
    // Flight 400 + room 500 net: margin 50 + 90 = 140 on the hotel line (640), 1.040 together.
    renderCheckout({
      ...BOOKING, ppPrice: 520,
      api: { hotel: { ...BOOKING.api.hotel, price: 640, cost: 500 }, flight: { ...BOOKING.api.flight, price: 400, cost: 400 } },
    });
    await toExtras(user);
    await waitFor(() => expect(transferRows()).toHaveLength(3));
    // 115 + 10% = 126,50, printed in whole euros like every price here: the package's € 50 is
    // already in the hotel line and is not charged twice.
    expect(screen.getByRole('button', { name: /sedan/i })).toHaveTextContent('€ 127,00');
    await user.click(screen.getByRole('button', { name: /sedan/i }));

    await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/overzicht/i));
    await user.click(screen.getByRole('button', { name: /doorgaan naar betaling/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/betaling/i));
    await user.click(screen.getByRole('button', { name: /bancontact/i }));
    acceptConditions();
    await user.click(await screen.findByRole('button', { name: /^boek en betaal /i }, { timeout: 4000 }));
    await waitFor(() => expect(post.mock.calls.some(([url]) => String(url).includes('online-bookings'))).toBe(true));
    const [, body] = post.mock.calls.find(([url]) => String(url).includes('online-bookings'));
    expect(body.transfer.price).toBe(126.5);
  });
});

describe('a transfer from the airport the plane lands at', () => {
  it('is searched and booked from SAW, not from the destination code IST', async () => {
    const user = userEvent.setup();
    renderCheckout(ISTANBUL);
    await toExtras(user);
    await waitFor(() => expect(transferCall()).toBeTruthy());
    expect(transferCall()[1]).toMatchObject({ fromType: 'IATA', fromCode: 'SAW', toCode: '86556', outbound: '2027-06-06T17:25:00' });

    await waitFor(() => expect(transferRows()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: /sedan/i }));
    await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/overzicht/i));
    await user.click(screen.getByRole('button', { name: /doorgaan naar betaling/i }));
    await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/betaling/i));
    await user.click(screen.getByRole('button', { name: /bancontact/i }));
    acceptConditions();
    await user.click(await screen.findByRole('button', { name: /^boek en betaal /i }, { timeout: 4000 }));

    await waitFor(() => expect(post.mock.calls.some(([url]) => String(url).includes('online-bookings'))).toBe(true));
    const [, body] = post.mock.calls.find(([url]) => String(url).includes('online-bookings'));
    // The server re-prices the transfer with these same params, so it must be SAW here too.
    expect(body.transfer).toMatchObject({ fromType: 'IATA', fromCode: 'SAW', toCode: '86556', flightNumber: '26', companyName: 'VF' });
  });

  it('writes amounts the house way: € 1.384,00, never the US €1,384', async () => {
    renderCheckout(ISTANBUL);
    await waitFor(() => expect(document.body.textContent).toMatch(/€\s1\.384,00/));
    expect(document.body.textContent).not.toMatch(/€1,384/);
  });

  it('says plainly that SUNSKY has no transfer when none is offered, and offers no choice', async () => {
    post.mockImplementation((url) => (String(url).includes('transfer-availability')
      ? Promise.resolve({ data: { results: { hotelbeds: { services: [] } } } })
      : Promise.resolve({ data: {} })));
    const user = userEvent.setup();
    renderCheckout();
    await toExtras(user);
    const card = await screen.findByTestId('transfer-unavailable');
    expect(card).toHaveTextContent('Luchthaventransfer');
    expect(card).toHaveTextContent('Geen transfer beschikbaar via SUNSKY');
    expect(card).toHaveTextContent(/kun je geen afzonderlijke luchthaventransfer via SUNSKY bijboeken/);
    expect(transferCard()).toBeUndefined();
  });

  it('gives the same text when the transfer search fails, and for a hotel-only trip', async () => {
    post.mockImplementation((url) => (String(url).includes('transfer-availability')
      ? Promise.reject(new Error('down'))
      : Promise.resolve({ data: {} })));
    const user = userEvent.setup();
    const { unmount } = renderCheckout();
    await toExtras(user);
    expect(await screen.findByTestId('transfer-unavailable')).toHaveTextContent('Geen transfer beschikbaar via SUNSKY');
    unmount();

    post.mockReset();
    post.mockImplementation(() => Promise.resolve({ data: {} }));
    renderCheckout({ ...BOOKING, search: { ...BOOKING.search, transport: 'hotel_only' }, api: { hotel: BOOKING.api.hotel } });
    await toExtras(user);
    expect(await screen.findByTestId('transfer-unavailable')).toHaveTextContent('Geen transfer beschikbaar via SUNSKY');
    expect(transferCall()).toBeUndefined();
  });
});

// Levent, 23 Dec 2026, point 11: a package came back from a refresh at €974 and only later at
// €1,025, once the chosen transfer had been fetched again.
describe('a total that is not complete yet', () => {
  it('is never shown as the total while the chosen transfer is being fetched again', async () => {
    saveDraft(BOOKING, { step: 0, furthest: 1, travellers: [], transferId: 'SHARED|MB|' });
    let answer;
    const plain = post.getMockImplementation();
    post.mockImplementation((url) => (String(url).includes('transfer-availability')
      ? new Promise((res) => { answer = () => res({ data: { results: { hotelbeds: { services: SERVICES } } } }); })
      : plain(url)));
    renderCheckout();
    const total = () => document.querySelector('.ck-sum-total-val').textContent;
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await new Promise((r) => { setTimeout(r, 600); });
    expect(total()).toMatch(/berekend/i);
    answer();
    await waitFor(() => expect(total()).toMatch(/648/));
  });
});
