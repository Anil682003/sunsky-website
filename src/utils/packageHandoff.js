// The package a results card (or a matrix date) priced, carried to the hotel page so the live
// check asks about THAT package: its flight dates, arrival airport and exact flights, not the
// cheapest live fare of the hotel stay dates (7 Oct 2026).
//
// A package's flight dates are not its stay dates: an overnight flight lands the day after it
// leaves. Searching flights on
// the stay dates priced a different flight than the card had, sometimes on the wrong day.
//
// The card opens the hotel page in a NEW TAB, so everything rides in the query string:
//   pkgOut / pkgBack  the legs of each direction, `AIRLINE|NUMBER|YYYY-MM-DDTHH:MM` joined by `~`
//   pkgDep / pkgRet   the flight departure dates (outbound, return)
//   pkgHome           the date the return lands home (the day after pkgRet when it flies overnight)
//   pkgFrom / pkgTo   the departure and arrival airports
//   pkgFlight         the flight price the card was priced with (the whole party)
//   pkgDays           the trip length in days
// The stay is `checkIn` / `checkOut`, as before.

import { baggageOf } from './flightFilters';
import { packageTravelDays } from './durations';

const up = (s) => String(s ?? '').trim().toUpperCase();
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const isIata = (v) => /^[A-Z]{3}$/.test(up(v));
/** Nights between two dates, read off the dates themselves (never a separately stated count). */
/**
 * Whether the package's fare carries checked baggage both ways: true, false (both directions
 * state an allowance and one has none), or null (not stated). The results card prints its
 * "Ruimbagage inbegrepen" from the same facts, so the hotel page can keep what the card said
 * (Levent, 20 Dec 2026: the card said included, the live check defaulted to a cheaper fare
 * without it).
 */
export function packageCheckedBag(flight) {
  const dirs = [flight?.outbound, flight?.inbound];
  const of = (d) => {
    const b = d?.baggage;
    if (!b) return null;
    if (Number(b.checkedKg) > 0 || Number(b.checkedPieces) > 0) return true;
    return b.checkedKg != null || b.checkedPieces != null ? false : null;
  };
  const v = dirs.map(of);
  if (v.every((x) => x === true)) return true;
  if (v.some((x) => x === false)) return false;
  return null;
}

const nightsOf = (ci, co) => (isDate(ci) && isDate(co) ? Math.round((Date.parse(co) - Date.parse(ci)) / 86_400_000) : null);
/** A leg's local departure to the minute ("2026-12-11T18:35"), or '' when it has none. */
const minuteOf = (v) => {
  const s = String(v ?? '').trim().replace(' ', 'T');
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) ? s.slice(0, 16) : '';
};

/**
 * A flight number without its airline prefix or leading zeros, so "TK0123", "TK 123" and "123"
 * are one flight (the same rule as the admin's cachedFlights.service flightNumberKey).
 */
export function flightNumberKey(airline, flightNo) {
  let n = up(flightNo).replace(/[^A-Z0-9]/g, '');
  const a = up(airline);
  if (a && n.startsWith(a) && n.length > a.length) n = n.slice(a.length);
  return n.replace(/^0+(?=\d)/, '');
}

/** One direction's legs for the URL. '' when a leg has no airline, number or departure time. */
export function encodeLegs(legs) {
  if (!Array.isArray(legs) || !legs.length) return '';
  const parts = legs.map((l) => {
    const airline = up(l?.airline);
    const number = flightNumberKey(airline, l?.flightNumber ?? l?.flightNo);
    const dep = minuteOf(l?.departure);
    return airline && number && dep ? `${airline}|${number}|${dep}` : null;
  });
  return parts.every(Boolean) ? parts.join('~') : '';
}

/** The legs back from the URL; [] when anything in it is unreadable. */
export function decodeLegs(s) {
  if (!s) return [];
  const legs = String(s).split('~').map((p) => {
    const [airline, flightNumber, departure] = p.split('|');
    return up(airline) && flightNumber && minuteOf(departure)
      ? { airline: up(airline), flightNumber: String(flightNumber), departure: minuteOf(departure) }
      : null;
  });
  return legs.every(Boolean) ? legs : [];
}

/**
 * The same flights, leg by leg: airline, flight number and local departure to the minute (the
 * rule the admin's confirm endpoint matches on).
 */
export function legsMatch(pkgLegs = [], liveLegs = []) {
  if (!pkgLegs.length || pkgLegs.length !== liveLegs.length) return false;
  return pkgLegs.every((p, i) => {
    const l = liveLegs[i];
    if (up(p.airline) !== up(l?.airline)) return false;
    if (flightNumberKey(p.airline, p.flightNumber ?? p.flightNo) !== flightNumberKey(l?.airline, l?.flightNumber ?? l?.flightNo)) return false;
    const pd = minuteOf(p.departure);
    return !!pd && pd === minuteOf(l?.departure);
  });
}

/** The local date a cached offer's return lands home, or null when it is not stated (never guessed). */
const homeDateOfOffer = (f) => {
  const legs = f?.inbound?.legs || [];
  const d = String(f?.inbound?.arrivalDate || legs[legs.length - 1]?.arrival || '').slice(0, 10);
  return isDate(d) ? d : null;
};

/**
 * PURE. The days a trip really takes, home to home: from the day the outbound leaves to the day the
 * return lands, both counted (V2.1 REV D §4.1). An 8-day search whose return lands after midnight
 * is a 9-day trip. `flight.travelDays`, the length searched, when the landing is not stated.
 */
export const actualTravelDays = (flight) =>
  packageTravelDays(flight?.outbound?.departureDate, homeDateOfOffer(flight)) ?? (Number(flight?.travelDays) || null);

/** The local date a flight of the page (retLegs) lands home, or null. */
export const homeDateOf = (f) => datePartOf(f?.retLegs?.[f.retLegs.length - 1]?.arrival);

/**
 * A package from the admin's package search (a /packages hotel) or the hotel page's matrix (a
 * cell), in the one shape this page reads. Null when it does not carry a complete round trip.
 */
export function packageFromOffer(offer) {
  const f = offer?.flight;
  const outLegs = f?.outbound?.legs || [];
  const backLegs = f?.inbound?.legs || [];
  const depdate = String(f?.outbound?.departureDate || '').slice(0, 10);
  const retdate = String(f?.inbound?.departureDate || '').slice(0, 10);
  const pkg = {
    from: up(offer?.departureAirport || f?.outbound?.origin),
    to: up(offer?.arrivalAirport || f?.outbound?.destination),
    depdate, retdate, homedate: homeDateOfOffer(f),
    checkin: offer?.stay?.checkin || null,
    checkout: offer?.stay?.checkout || null,
    nights: nightsOf(offer?.stay?.checkin, offer?.stay?.checkout),
    travelDays: Number(offer?.travelDays ?? f?.travelDays) || null,
    outLegs: decodeLegs(encodeLegs(outLegs)),
    backLegs: decodeLegs(encodeLegs(backLegs)),
    flightPrice: Number(offer?.components?.flight ?? f?.price),
    checkedBag: packageCheckedBag(f),
  };
  if (!Number.isFinite(pkg.flightPrice) || pkg.flightPrice <= 0) pkg.flightPrice = null;
  return validPackage(pkg) ? pkg : null;
}

const validPackage = (p) => !!p && isIata(p.from) && isIata(p.to) && isDate(p.depdate) && isDate(p.retdate)
  && isDate(p.checkin) && isDate(p.checkout) && p.nights > 0 && p.outLegs.length > 0 && p.backLegs.length > 0;

/** The URL parameters of a package (see the top of this file). {} when it cannot be carried. */
export function packageParams(offer) {
  const p = packageFromOffer(offer);
  if (!p) return {};
  const out = {
    pkgOut: encodeLegs(p.outLegs), pkgBack: encodeLegs(p.backLegs),
    pkgDep: p.depdate, pkgRet: p.retdate, pkgFrom: p.from, pkgTo: p.to,
  };
  if (p.flightPrice != null) out.pkgFlight = String(p.flightPrice);
  if (p.homedate) out.pkgHome = p.homedate;
  if (p.travelDays) out.pkgDays = String(p.travelDays);
  if (p.checkedBag != null) out.pkgBag = p.checkedBag ? '1' : '0';
  return out;
}

/** The package back from the hotel page's URL (`get` reads one parameter); null when there is none. */
export function packageFromParams(get) {
  const g = (k) => String(get(k) ?? '').trim();
  if (!g('pkgOut')) return null;
  const checkin = g('checkIn');
  const checkout = g('checkOut');
  const pkg = {
    from: up(g('pkgFrom')), to: up(g('pkgTo')),
    depdate: g('pkgDep'), retdate: g('pkgRet'), homedate: isDate(g('pkgHome')) ? g('pkgHome') : null,
    checkin, checkout,
    nights: nightsOf(checkin, checkout),
    travelDays: Number(g('pkgDays')) || null,
    outLegs: decodeLegs(g('pkgOut')), backLegs: decodeLegs(g('pkgBack')),
    flightPrice: Number(g('pkgFlight')) > 0 ? Number(g('pkgFlight')) : null,
    checkedBag: g('pkgBag') === '1' ? true : g('pkgBag') === '0' ? false : null,
  };
  return validPackage(pkg) ? pkg : null;
}

/** Whether a package answers this stay: the live check of exactly its check-in and check-out. */
export const packageApplies = (pkg, checkin, checkout) =>
  !!pkg && pkg.checkin === checkin && pkg.checkout === checkout;

/**
 * The flight question of a stay: the package's flight dates and arrival airport when the stay is
 * the package's, else the stay dates and the hotel's destination (every other day, as before).
 */
export function flightQuestion(pkg, checkin, checkout, destination) {
  return packageApplies(pkg, checkin, checkout)
    ? { depdate: pkg.depdate, retdate: pkg.retdate, to: pkg.to }
    : { depdate: checkin, retdate: checkout, to: destination };
}

/** A flight of the page (outLegs / retLegs) that is the package's flight, both ways. */
export const flightIsPackage = (f, pkg) =>
  !!pkg && legsMatch(pkg.outLegs, f?.outLegs || []) && legsMatch(pkg.backLegs, f?.retLegs || []);

/** The body of POST /flight-availability/cached-search/confirm for a package's flight. */
export function confirmBody(pkg, party) {
  const legs = (ls) => ls.map((l) => ({ airline: l.airline, flightNumber: l.flightNumber, departure: l.departure }));
  return {
    from: pkg.from, to: pkg.to, depdate: pkg.depdate, retdate: pkg.retdate,
    adults: party.adults, children: party.children, infants: party.infants,
    outbound: { legs: legs(pkg.outLegs) }, inbound: { legs: legs(pkg.backLegs) },
    ...(pkg.flightPrice != null ? { totalPrice: pkg.flightPrice } : {}),
    // The card's fare had checked baggage: the confirm keeps a fare with it when one is sold, not
    // a cheaper one of the same flights without (DUS-LIS EW 9602/9603, Levent 22 Dec 2026).
    ...(pkg.checkedBag === true ? { checkedBag: true } : {}),
    // API Settings: the package's flight, checked against the Flight + Hotel supplier rules.
    productType: 'FLIGHT_HOTEL',
  };
}

/** What the confirm endpoint said about the package flight. */
export const PACKAGE_FLIGHT = Object.freeze({
  CONFIRMED: 'CONFIRMED',           // on sale (at the card's price or another one)
  NOT_AVAILABLE: 'NOT_AVAILABLE',   // the supplier answered, and not with this flight
  UNKNOWN: 'UNKNOWN',               // the check failed: says nothing about the flight
});

/**
 * PURE. The live list with the package flight in it: the confirmed flight added when the list
 * does not already hold it (the search is capped; the confirm is not), duplicates of one flight
 * collapsed to the cheapest, cheapest first.
 *
 * @param {object[]} flights     the page's flights (transformFlights)
 * @param {object[]} confirmed   the confirm endpoint's flight, through the same transform ([] when none)
 * @param {object}   pkg
 * @param {Function} sigOf       what makes two fares one flight (the page's flightSig)
 * @param {string|null} confirmStatus  the endpoint's status (null when the call failed)
 * @returns {{ flights: object[], pkgSig: string|null, status: string }}
 */
export function mergePackageFlight(flights, confirmed, pkg, sigOf, confirmStatus) {
  const seen = new Set();
  const list = [...flights, ...confirmed.filter((f) => flightIsPackage(f, pkg))]
    .sort((a, b) => a.totalPrice - b.totalPrice)
    .filter((f) => { const s = sigOf(f); if (seen.has(s)) return false; seen.add(s); return true; });
  // The same flights can come back as several fares. When the card's fare had checked baggage,
  // the package flight is the cheapest of them WITH it (Levent, 22 Dec 2026); else the cheapest.
  const hits = list.filter((f) => flightIsPackage(f, pkg));
  const hit = (pkg?.checkedBag === true && hits.find((f) => baggageOf(f) === 'included')) || hits[0];
  const status = hit ? PACKAGE_FLIGHT.CONFIRMED
    : confirmStatus === 'NOT_AVAILABLE' ? PACKAGE_FLIGHT.NOT_AVAILABLE
      : PACKAGE_FLIGHT.UNKNOWN;
  return { flights: list, pkgSig: hit ? sigOf(hit) : null, status };
}

/**
 * PURE. The package matrix's cells as the price strip's days, keyed by the STAY check-in (the
 * day the rest of the page prices: rooms, checkout). Two flight dates with one stay keep the
 * cheaper. A cell without a price is kept as a day to check (SOURCE_ERROR) or a day with nothing
 * to sell (NO_VALID_COMBINATION), never as a price.
 */
export function matrixDays(cells) {
  const byIso = new Map();
  for (const c of Array.isArray(cells) ? cells : []) {
    if (!c?.date) continue;
    const priced = c.state === 'AVAILABLE' && Number(c.sunskyPayableTotal) > 0;
    // PRICE_UNKNOWN (29 Oct 2026 addendum §4): valid flights, no cached hotel price. No amount,
    // but its flight travels with the date, so picking it live-checks that exact trip.
    const pkg = priced || c.state === 'PRICE_UNKNOWN' ? packageFromOffer(c) : null;
    const iso = pkg?.checkin || c.stay?.checkin || c.date;
    const day = {
      iso,
      departure: c.date,
      price: priced ? Number(c.sunskyPayableTotal) : 0,
      perPerson: priced ? Number(c.pricePerPerson) || null : null,
      nights: pkg?.nights || Number(c.stay?.nights) || null,
      travelDays: Number(c.travelDays) || null,
      // What the date shows: the days up to the landing at home (`travelDays` is the length searched).
      tripDays: actualTravelDays(c.flight) ?? (Number(c.travelDays) || null),
      state: c.state,
      cheapest: !!c.cheapest,
      currency: c.currency || 'EUR',
      // The airport this date's winner actually leaves from (UI-03). With several departure
      // airports competing, two neighbouring dates can have different ones, so the strip has to
      // be able to say which — and picking the date has to take that airport with it, rather
      // than the one that happened to price the card.
      from: up(c.departureAirport) || pkg?.from || null,
      pkg,
    };
    // One bar per DEPARTURE date (the matrix is of flight dates). Keyed by check-in, an evening
    // flight landing after midnight shared its check-in with the next day's departure and one of
    // the two days vanished from the strip (Levent, 27 Oct 2026: "sometimes a day is missing").
    const k = day.departure || iso;
    const had = byIso.get(k);
    if (!had || (day.price > 0 && (!(had.price > 0) || day.price < had.price))) byIso.set(k, day);
  }
  return [...byIso.values()].sort((a, b) => ((a.departure || a.iso) < (b.departure || b.iso) ? -1 : (a.departure || a.iso) > (b.departure || b.iso) ? 1 : 0));
}

// ── the hotel stay a flight's own times give ─────────────────────────────────────
// The admin builds every package's stay from its flight (sunsky-admin packageDates.service.js):
// check-in is the outbound's LOCAL landing date, check-out the return's LOCAL departure date,
// whatever the hour (V2.1 REV D §4.1, 25 Dec 2026). The live list holds other flights on the same
// days, and the cheapest of them can land a day earlier than the stay starts: Jasmine Palace,
// 5 Apr 2027 from CGN, 9 days (Levent, 3 Dec 2026): the package flew VF 12:05 → HRG 01:30 on
// 6 Apr, stay 6 → 12 Apr; the page took Pegasus 01:50 → 09:15 on 5 Apr, a night with no hotel.

const datePartOf = (v) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v ?? '').trim()); return m ? m[1] : null; };
/**
 * PURE. The stay a flight of the page (outLegs / retLegs) makes: { checkin, checkout }, by the
 * admin's rule above. Null when its landing date or its return date cannot be read.
 */
export function stayOfFlight(f) {
  const outLegs = f?.outLegs || [];
  const retLegs = f?.retLegs || [];
  const checkin = datePartOf(outLegs[outLegs.length - 1]?.arrival);
  const checkout = datePartOf(retLegs[0]?.departure);
  return checkin && checkout ? { checkin, checkout } : null;
}

/**
 * PURE. Indexes of the flights whose own stay is exactly this one, or null when none is (or the
 * stay is unknown): then nothing is preferred and every flight competes as before.
 */
export function stayFitIndexes(flights, checkin, checkout) {
  if (!Array.isArray(flights) || !checkin || !checkout) return null;
  const fit = new Set();
  flights.forEach((f, i) => {
    const s = stayOfFlight(f);
    if (s && s.checkin === checkin && s.checkout === checkout) fit.add(i);
  });
  return fit.size ? fit : null;
}

/** PURE. The flights that fit the stay when any does, else all of them (see stayFitIndexes). */
export function stayFlights(flights, checkin, checkout) {
  const fit = stayFitIndexes(flights, checkin, checkout);
  return fit ? flights.filter((_, i) => fit.has(i)) : (flights || []);
}

/**
 * PURE. Whether a flight's own times make exactly this hotel stay (Levent, 3 Dec 2026: "For a
 * fixed hotel stay, offer only flight combinations that match both hotel dates"). A flight whose
 * landing or return date cannot be read is not shown to match. The times are the airports' own
 * local times as the supplier sends them, so a long-haul flight that lands two calendar days later,
 * or one that crosses the date line, is read on the date it really lands.
 */
export function flightMatchesStay(f, checkin, checkout) {
  const s = stayOfFlight(f);
  return !!s && !!checkin && !!checkout && s.checkin === checkin && s.checkout === checkout;
}

/**
 * PURE. Only the flights that match this hotel stay (flightMatchesStay). Without a stay to match
 * (no check-in or check-out) the list is returned as it is.
 */
export function matchStayFlights(flights, checkin, checkout) {
  const list = Array.isArray(flights) ? flights : [];
  if (!checkin || !checkout) return list;
  return list.filter((f) => flightMatchesStay(f, checkin, checkout));
}

/**
 * PURE. The flight construction of the checkout's booking (`api.flight`: one flat `legs` list,
 * out then back) split back into the page's shape. `outCount` (the number of legs out, sent by
 * the hotel page) decides; without it, the way out ends with the first leg that lands at `to`
 * (the destination airport). Null when the legs cannot be split.
 */
export function splitBookedLegs(flight) {
  const legs = Array.isArray(flight?.legs) ? flight.legs : [];
  const n = Number(flight?.outCount);
  if (Number.isInteger(n) && n > 0 && n < legs.length) return { outLegs: legs.slice(0, n), retLegs: legs.slice(n) };
  const to = up(flight?.to);
  const end = to ? legs.findIndex((l) => up(l?.to) === to) : -1;
  if (end < 0 || end === legs.length - 1) return null;
  return { outLegs: legs.slice(0, end + 1), retLegs: legs.slice(end + 1) };
}
