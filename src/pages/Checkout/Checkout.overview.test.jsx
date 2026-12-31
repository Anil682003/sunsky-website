import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Provider } from 'react-redux';
import { configureStore, createSlice } from '@reduxjs/toolkit';
import Checkout from './Checkout';
import { fillContact, fillTraveller } from '../../test/checkoutForm';

// "Controleer je boeking" — the last read before the card comes out.
//
// What is asserted here is what the client asked the page to be: the whole booking on one
// screen, text only, built from the booking data rather than from anything the page happened
// to be showing; the optional sections ABSENT when there is nothing in them, and present with
// the customer's own words when there is; and no price breakdown, because the summary beside
// it already carries one and two copies of a total is how they come to disagree.

const post = vi.fn();
vi.mock('../../services/axiosInstance', () => {
  const instance = vi.fn(() => Promise.resolve({ data: {} }));
  instance.post = (...a) => post(...a);
  instance.get = vi.fn(() => Promise.resolve({ data: {} }));
  return { default: instance, SUPPLIER_TIMEOUT: 25000 };
});
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const BOOKING = {
  hotelCode: '300984', hotelName: 'Test Hotel', stars: 4, loc: 'Alanya, Türkiye', img: '',
  board: 'All inclusive', nights: 7, adults: 2, currency: '€',
  ppPrice: 300, dateLabel: '7 Sep — 14 Sep', room: 'Double Room', roomExtra: 0,
  flight: {
    outDep: '09:00', outArr: '13:40', outFrom: 'BRU', outTo: 'AYT',
    outDate: 'Mo 7 sep 2026', outAirline: 'TUI fly', outAirlineCode: 'TB', outDur: '4u 40m',
    retDep: '23:45', retArr: '01:40', retFrom: 'AYT', retTo: 'BRU',
    retDate: 'Mo 14 sep 2026', retAirline: 'TUI fly', retAirlineCode: 'TB', retDur: '3u 55m',
  },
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
        // Lands after midnight: the page has to say +1 beside the arrival time.
        { from: 'AYT', to: 'BRU', departure: '2026-09-14T23:45:00', arrival: '2026-09-15T01:40:00', airline: 'TB', flightNumber: '4522' },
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
  </Provider>,
);

/** Step 1 → extras → overview, the way a traveller walks it. */
const toOverview = async (user) => {
  fillContact();
  fillTraveller(0, { firstName: 'Ali', lastName: 'Benli', dob: '1990-01-01' });
  fillTraveller(1, { firstName: 'Aylin', lastName: 'Benli', dob: '1992-05-05', gender: 'FEMALE' });
  await user.click(screen.getByRole('button', { name: /doorgaan naar extra's/i }));
  await waitFor(() => expect(document.querySelector('.ck-modal')).toBeTruthy());
  for (const tick of document.querySelectorAll('.ck-modal .ck-check')) await user.click(tick);
  await user.click(document.querySelector('.ck-rv-confirm'));
  await waitFor(() => expect(document.querySelector('.ck-step.act')).toHaveTextContent(/extra's/i));
};

const toReview = async (user) => {
  await toOverview(user);
  await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
  await waitFor(() => expect(document.querySelector('.ck-rv')).toBeTruthy());
};

const sections = () => [...document.querySelectorAll('.ck-rv-sec')];
const sectionTitled = (re) => sections().find((s) => re.test(s.querySelector('.ck-rv-t')?.textContent || ''));
const rowValue = (section, re) => [...section.querySelectorAll('.ck-rv-row')]
  .find((r) => re.test(r.querySelector('.ck-rv-k')?.textContent || ''))
  ?.querySelector('.ck-rv-v')?.textContent?.trim();

beforeEach(() => { post.mockReset(); post.mockResolvedValue({ data: { data: {} } }); });

describe('the booking overview before payment', () => {
  it('is a step of its own between the extras and the payment sheet', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    expect(document.querySelector('.ck-step.act')).toHaveTextContent(/overzicht|boeking/i);
    // And the way on from here is the payment sheet, not another extras page.
    expect(screen.getByRole('button', { name: /doorgaan naar betaling/i })).toBeTruthy();
  });

  it('states the trip in days, never in nights', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    const trip = sectionTitled(/reisoverzicht/i);
    expect(trip).toBeTruthy();
    // Seven nights away is eight days, and the traveller counts days.
    expect(rowValue(trip, /reisduur/i)).toMatch(/8 dagen/);
    expect(rowValue(trip, /accommodatie/i)).toBe('Test Hotel');
    expect(rowValue(trip, /reisgezelschap/i)).toMatch(/2 reizigers/);
  });

  it('says which day a flight lands on when that is not the day it left', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    const flights = sectionTitled(/vluchten/i);
    expect(flights).toBeTruthy();
    const legs = flights.querySelectorAll('.ck-rv-leg');
    expect(legs).toHaveLength(2);
    // Outbound lands the same day; the return crosses midnight.
    expect(legs[0].querySelector('.ck-rv-plus')).toBeNull();
    expect(legs[1].querySelector('.ck-rv-plus')?.textContent).toMatch(/^\+1 dag · \d{1,2} [a-z]{3}$/);
    expect(legs[1].textContent).toMatch(/4522/);           // the flight number it was sold as
    expect(legs[0].textContent).toMatch(/directe vlucht/i); // one leg, no connection
  });

  it('names every traveller with their date of birth, and marks the lead', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    const people = sectionTitled(/reizigers/i).querySelectorAll('.ck-rv-person');
    expect(people).toHaveLength(2);
    expect(people[0].textContent).toMatch(/Ali/);
    expect(people[0].textContent).toMatch(/hoofdreiziger/i);
    expect(people[0].textContent).toMatch(/01\/01\/1990|1990/);
    expect(people[1].textContent).not.toMatch(/hoofdreiziger/i);
  });

  it('leaves out the optional sections when the traveller wrote nothing', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    // An empty "Special requests" heading over a dash reads as something lost.
    expect(sectionTitled(/speciale wensen/i)).toBeUndefined();
    expect(sectionTitled(/bericht aan sunsky/i)).toBeUndefined();
  });

  it('drops a request typed and then answered "Nee": not reviewed, not sent (Levent, 7 Dec 2026)', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toOverview(user);

    const wishCard = document.querySelector('.ck-wish');
    expect(within(wishCard).getByRole('radio', { name: 'Nee' })).toHaveAttribute('aria-checked', 'true');
    expect(wishCard.querySelector('.ck-area')).toBeNull();
    await user.click(within(wishCard).getByRole('radio', { name: 'Ja' }));
    await user.type(wishCard.querySelector('.ck-area'), 'Graag een rustige kamer.');
    await user.click(within(wishCard).getByRole('radio', { name: 'Nee' }));
    expect(wishCard.querySelector('.ck-area')).toBeNull();

    await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
    await waitFor(() => expect(document.querySelector('.ck-rv')).toBeTruthy());
    expect(sectionTitled(/speciale wensen/i)).toBeUndefined();
  });

  it('shows the hotel request and the message to SUNSKY in the words they were written in', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toOverview(user);

    const wish = 'Graag een rustige kamer op een hoge verdieping.';
    const note = 'Reiziger heeft rolstoelassistentie nodig op de luchthaven.';
    // Both forms open only on "Ja" (Levent, 7 Dec 2026); "Nee" is the default.
    for (const card of [document.querySelector('.ck-wish'), document.querySelector('.ck-note')]) {
      await user.click(within(card).getByRole('radio', { name: 'Ja' }));
    }
    const areas = [...document.querySelectorAll('.ck-area')];
    expect(areas.length).toBeGreaterThanOrEqual(2);
    await user.type(areas[0], wish);
    await user.type(areas[areas.length - 1], note);

    await user.click(screen.getByRole('button', { name: /verder naar overzicht/i }));
    await waitFor(() => expect(document.querySelector('.ck-rv')).toBeTruthy());

    const wishSec = sectionTitled(/speciale wensen/i);
    const noteSec = sectionTitled(/bericht aan sunsky/i);
    expect(wishSec?.querySelector('.ck-rv-quote')?.textContent).toBe(wish);
    expect(noteSec?.querySelector('.ck-rv-quote')?.textContent).toBe(note);
    // Each carries its own caveat: a wish is not a promise, and a request is not a booking.
    expect(wishSec.textContent).toMatch(/niet worden gegarandeerd/i);
    expect(noteSec.textContent).toMatch(/pas bevestigd/i);
  }, 45000); // the longest walk through the checkout: slow while the whole suite runs

  it('carries no prices and no edit buttons — the summary holds one total, this holds the facts', async () => {
    const user = userEvent.setup();
    renderCheckout();
    await toReview(user);

    const page = document.querySelector('.ck-rv');
    expect(page.textContent).not.toMatch(/€/);
    expect(page.querySelectorAll('button')).toHaveLength(0);
  }, 45000);
});

describe('the cart of a package (SC-01)', () => {
  const cart = () => document.querySelector('.ck-cart');
  it('trip, room, flights and price in that order, each fact once', async () => {
    renderCheckout();
    await waitFor(() => expect(cart()).toBeTruthy());
    expect([...cart().querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Kamer & verzorging', 'Vluchten', 'Prijsopbouw']);
    expect(cart().querySelector('.ck-cart-trip')).toHaveTextContent(/7 sep – 14 sep · 7 nachten2 reizigers · 1 kamer/);
    expect(cart().textContent.match(/all inclusive/gi)).toHaveLength(1);
    expect(cart().querySelector('.ck-caps, .ck-sum-chip')).toBeNull();
    const [out, back] = [...cart().querySelectorAll('.ck-cart-flight')].map((e) => e.textContent);
    expect(out).toMatch(/Heen.*7 sep.*TB4521.*09:00.*13:40.*\(BRU\).*\(AYT\)/);
    expect(out).not.toMatch(/\+1|overstap/);
    expect(back).toMatch(/Terug.*14 sep.*TB4522.*23:45.*01:40.*\(AYT\).*\(BRU\).*\+1 dag · 15 sep/);
    // Nothing said about baggage by the airline: nothing claimed.
    expect(cart()).not.toHaveTextContent(/bagage/i);
    expect(cart()).toHaveTextContent('Reissom voor 2 reizigers');
    expect(cart()).toHaveTextContent(/Gemiddeld €\s300,00 p\.p\./);
    expect(cart()).toHaveTextContent('Prijs en beschikbaarheid worden vóór betaling gecontroleerd.');
    expect(cart()).not.toHaveTextContent(/prijzen zijn live/i);
  });

  it('a baby pays into the total but is not in the average (Levent, 31 Dec 2026)', async () => {
    renderCheckout({ ...BOOKING, adults: 3, ppPrice: 200, search: { ...BOOKING.search, adults: 2, children: 1, childAges: '1' } });
    await waitFor(() => expect(cart()).toBeTruthy());
    expect(cart()).toHaveTextContent('Reissom voor 3 reizigers');
    expect(cart()).toHaveTextContent(/€\s600,00/);
    expect(cart()).toHaveTextContent(/Gemiddeld €\s300,00 p\.p\./);
  });

  it('names every flight of a connection and says there is a stop', async () => {
    const [direct, back] = BOOKING.api.flight.legs;
    const legs = [{ ...direct, to: 'IST', arrival: '2026-09-07T11:00:00' }, { ...direct, from: 'IST', departure: '2026-09-07T12:30:00', flightNumber: '99' }, back];
    renderCheckout({ ...BOOKING, api: { ...BOOKING.api, flight: { ...BOOKING.api.flight, legs, outCount: 2 } } });
    await waitFor(() => expect(cart()).toBeTruthy());
    const out = cart().querySelector('.ck-cart-flight');
    expect(out).toHaveTextContent('TB4521 · TB99');
    expect(out).toHaveTextContent(/1 (tussen|over)stop|1 stop|1 overstap/);
  });

  it('a hotel without a flight has no flight or baggage; the summary folds without a request', async () => {
    renderCheckout({ ...BOOKING, flight: null, search: { ...BOOKING.search, transport: 'hotel_only' }, api: { hotel: BOOKING.api.hotel } });
    await waitFor(() => expect(cart()).toBeTruthy());
    expect([...cart().querySelectorAll('h4')].map((h) => h.textContent)).toEqual(['Kamer & verzorging', 'Prijsopbouw']);
    const toggle = document.querySelector('.ck-cart-toggle');
    expect(toggle).toHaveTextContent('Bekijk reisoverzicht');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const calls = post.mock.calls.length;
    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent('Verberg reisoverzicht');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(toggle.getAttribute('aria-controls'))).toHaveClass('open');
    expect(post.mock.calls).toHaveLength(calls);
  });
});
