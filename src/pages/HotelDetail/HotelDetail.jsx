import { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { fetchPackages, fetchHotelCheapestStay } from '../../api/filters';
import { packageBody } from '../Results/packageResults';
import { createPortal, flushSync } from 'react-dom';
import { useParams, useLocation, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useTranslation, Trans } from 'react-i18next';
import SectionTabs from './SectionTabs';
import i18n from '../../i18n';
import { localizedDescription } from '../../utils/hotelContentLanguage';
import { offerKey, checkrateBody } from '../../utils/hotelOffer';
import { useSelector } from 'react-redux';
import axiosInstance, { SUPPLIER_TIMEOUT } from '../../services/axiosInstance';
import { sharedGet } from '../../api/sharedGet';
import { fetchFavouriteCodes, addFavourite, removeFavourite } from '../../api';
import { ENDPOINTS } from '../../api/endpoints';
import { DEFAULT_PRICING, computeDeposit } from '../../utils/checkoutPricing';
import { usePromotionQuote, promotionInput, formatDiscount, cents } from '../../utils/promotions';
import { moneyCompact, moneyFull, formatAmount, NBSP } from '../../utils/money';
import { localLabel } from '../../utils/englishLabel';
import { rememberDestCode } from '../../utils/favDest';
import { roundHotelStay, roundStayTotal, perPersonFrom } from '../../utils/priceRounding';
import { partyRoundingActive, baseForParty } from '../../utils/partyRounding';
import { NO_MARGINS, fetchMargins, knownMargins, withRoomMargins, packageMarginOf } from '../../utils/margins';
import { round2 } from '../../utils/marginRules';
import { localCostOfRate, localCost } from '../../utils/localCosts';
import LocalCosts from '../../components/LocalCosts/LocalCosts';
import HotelInfoBox from '../../components/HotelInfoBox/HotelInfoBox';
import SupplierRemarks from '../../components/SupplierRemarks/SupplierRemarks';
import SelectMenu from '../../components/SelectMenu/SelectMenu';
import { useHotelInfo } from '../../hooks/useHotelInfo';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { chargesOfRate, hotelInfoSections } from '../../utils/hotelInfo';
import { checkTimeOf, checkTimeText, withoutCheckTimeSentences } from '../../utils/checkTimes';
import { remarksOfRate } from '../../utils/supplierRemarks';
import HotelImg from '../../components/HotelImg/HotelImg';
import HotelPhotoFallback from '../../components/HotelPhotoFallback/HotelPhotoFallback';
import { groupRoomsByBoard, boardCount, findRateAgain, NO_BOARD_LABEL } from '../../utils/roomBoards';
import { offerFacts, optionsOf } from '../../utils/roomOffers';
import { nightsToDays, stayDays, packageTravelDays, bandForNights, bandByLabel, daysInBand } from '../../utils/durations';
import { trackViewItem } from '../../analytics';
import { countryName } from '../../utils/countryName';
import { useSeoHotelCode } from '../SeoLanding/seoHotelCode';
import useHotelSeoContent, { useHotelSeoPage } from './useHotelSeoContent';
import useHotelHead from './useHotelHead';
import { hotelPlace } from '../../utils/hotelHead';
import HotelSeoBlock from './HotelSeoBlock';
import { rateDetails, boardInfo, decodeEntities } from '../../utils/rateDetails';
import {
  splitRoundTrip, flightFacets, applyFlightFilters, sortFlights, SORTS, dedupeFares,
  fmtClock, FULL_DAY, stopsOf, baggageOf,
} from '../../utils/flightFilters';
import { formatReview, scoreWord, scoreBand } from '../../utils/reviewBadge';
import { airportName, airlineName, flightNumber } from '../../utils/flightNames';
import { journeyMinutes, legMinutes, layoverMinutes } from '../../utils/flightTime';
// The LIVE departure-airport registry, never the static seed: once the dashboard's master list has
// loaded it replaces the seed, so an airport the team deactivated is neither probed nor offered
// here (spec 3.6). `useDepartureAirports` is what loads it on a hotel page opened in a new tab.
import { DEFAULT_ORIGIN, normaliseOrigin, getDepartureAirports, parseOrigins } from '../../utils/airports';
import { useDepartureAirports } from '../../hooks/useDepartureAirports';
import { pickPriorityIndex } from '../../utils/flightPriority';
import AirlineMark from '../../components/AirlineMark/AirlineMark';
import RatingMarks from '../../components/RatingMarks/RatingMarks';
import ShareSheet from '../../components/ShareSheet/ShareSheet';
import NoCoolingOff from '../../components/NoCoolingOff/NoCoolingOff';
import StayBar from '../../components/StayBar/StayBar';
import { ratingLabel } from '../../utils/rating';
import { dobsMatchAges, cleanChildAges } from '../../utils/childDob';
import { loadPax, savePax, hasPaxParams, agesForCheckIn, validOccupancy } from '../../utils/paxStore';
import { earliestCheckInISO, lastDateFor, departsTooSoon, MIN_LEAD_HOURS } from '../../utils/leadTime';
import {
  categoriseFacilities, popularFacilities, nearbyDistances, glanceFacts,
} from '../../utils/facilityCategories';
import { copyText } from '../../utils/copyText';
import { roomNameFromCode } from '../../utils/roomNames';
import { weatherIcon } from '../../utils/weatherIcons';
// ONE availability vocabulary for the whole site. This page used to invent its own per block:
// {loading:true} next to {error:'a finished sentence'} next to {rooms:[]}, four dialects for one
// question, none of which could say "it exists but we could not price it". See friendlyError
// below for what that cost the traveller.
import {
  AVAILABILITY, CAUSE, VALIDATION, available, unavailable, priceUnknown, checking, sourceError,
  fromFailure, anyOf, isChecking, isUnknown,
} from '../../utils/availability';
import { useToast } from '../../context/ToastContext';
import { fetchUnpricedHotels } from '../../api/unpricedHotels';
import { splitFareTypes, perPersonHeads } from '../../utils/fareTypes';
import { roomDelta } from './roomDelta';
import { roomNamesOf, shownRoomName, shownRoomNames, fullRoomName, fullRoomNames, withFullName, readableRoomName } from '../../utils/roomLabel';
import { readRestore, makeRestore, saveRestore, consumeRestore } from './selectionRestore';
import {
  packageFromParams, packageParams, packageApplies, flightQuestion, confirmBody, mergePackageFlight, PACKAGE_FLIGHT,
  stayFitIndexes, matchStayFlights, flightIsPackage,
} from '../../utils/packageHandoff';
import { flightAsPackage, saveChanges, losesCheckedBag, withLiveFare } from './flightSave';
import { airportsFromStored, airportOffer } from './storedAirports';
import { usePackageMatrix, sevenColumns } from './usePackageMatrix';
import { usePackageAirports } from '../../hooks/usePackageAirports';
import { usePackageDepartureDates, makeIsUnavailable, makeDurationUnavailable, departureSummary } from '../../hooks/usePackageDepartureDates';
import { hotelGallery } from './hotelGallery';
import { takeHotelRecord } from './hotelRecord';
import './HotelDetail.css';
// SUNSKY Design 3.0 colour master: colour only, loaded after the page styles so it wins.
import './HotelDetail.colours.css';
// Hotel Detail V1.1 (30 Dec 2026): last, so it wins over the two above.
import './HotelDetail.v11.css';

const CONTRACTS_API = import.meta.env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be';

/* Turn an availability STATE into something a traveller can act on.
 * axios reports its own internals — "timeout of 15000ms exceeded", "Network Error",
 * "Request failed with status code 502" — and these were being printed verbatim on the
 * booking page. A shopper cannot do anything with a millisecond count; they need to know
 * whether to wait, retry, or change their dates. `what` names the thing being searched.
 *
 * WHY IT NO LONGER TAKES THE ERROR. It used to, which meant every catch block flattened the
 * cause to a finished sentence on the spot. Downstream, where the page decides whether a
 * retry is worth offering, whether a price may stay on screen, and above all whether a day
 * gets drawn as "Not available", a timeout, a 500 and an unreadable answer were one
 * indistinguishable string, so the only thing left to branch on was "is there a message",
 * and every kind of failure got the same treatment. The cause now travels as a code on the
 * state (src/utils/availability.js) and this function is the only place that turns it into
 * words. The server's own message is never shown: it is English and written for developers. */
const friendlyError = (av, what) => {
  switch (av?.cause) {
    case CAUSE.TIMEOUT:
      // Say what we could not do and what happens next — nothing else. The old wording
      // ("taking longer than usual. Suppliers can be slow at busy times") narrated our own
      // plumbing at a shopper who neither knows nor cares what a supplier is, described the
      // failure as merely slow while showing it as an error, and then asked them to repeat
      // the thing that had just failed. Nothing here is the traveller's to fix.
      return i18n.t('hotelDetail:errors.timeout', { what, defaultValue: `We couldn’t load live ${what} prices just now. Your dates are saved — try once more, or pick another date above.` });
    case CAUSE.NETWORK:
      return i18n.t('hotelDetail:errors.network', { what, defaultValue: `We couldn’t reach our ${what} prices. Check your connection and try again.` });
    case CAUSE.RATE_LIMITED:
      return i18n.t('hotelDetail:errors.tooMany', 'Too many searches at once. Wait a few seconds, then try again.');
    case CAUSE.UPSTREAM:
      return i18n.t('hotelDetail:errors.unavailable', { what, defaultValue: `Live ${what} prices are unavailable right now. Please try again shortly.` });
    default:
      return i18n.t('hotelDetail:errors.generic', { what, defaultValue: `We couldn’t load ${what} prices for these dates. Please try again.` });
  }
};
// Hotelbeds 400s on a child with no age, so a newly-added child gets this until asked.
const CHILD_AGE_DEFAULT = 8;
// Live flight quotes older than this are not re-used — a fare cached at page-open time
// should not still be answering an airport switch made ten minutes later.
const FLIGHT_CACHE_TTL_MS = 5 * 60 * 1000;
// HD-04: how long the page waits for a next change before it checks the new selection.
const RECHECK_PAUSE_MS = 400;

/* Normalise a raw /flight-availability/search response into the card shape, cheapest first.
 * Pure — the SAME code path serves the traveller's chosen airport and every alternative the
 * fallback probe prices, so a probed fare can never disagree with the fare shown after
 * clicking that alternative. `originCode` matters: the round-trip split and the one-way
 * pairing below both key on which airport counts as "home". */
function transformFlights(data, originCode) {
  const raw = data?.results?.airtuerk?.flights || [];
  const home = String(originCode || '').toUpperCase();
  // The API's bookable keys are `flightKey`/`flightKeys` — they are REQUIRED
  // for live price verification and the Airtuerk reservation. (The old code
  // read a non-existent `offerKey` field, so packages booked from this page
  // carried no keys at all.)
  const keysOf = (x) => (Array.isArray(x?.flightKeys) && x.flightKeys.length
    ? x.flightKeys
    : [x?.flightKey].filter(Boolean));

  // Each round-trip flight already carries its own direction split in
  // `outbound`/`inbound`. Read those directly — the previous code re-derived
  // the split from the flat `legs` array (out + return concatenated) and, since
  // every round-trip's first leg departs the origin, filed EVERY flight as an
  // outbound with none inbound. The card then took legs[0].from → legs[last].to,
  // i.e. BRU → …→ BRU, printing "BRU → BRU · 1 stop" for a direct return trip.
  let flights = raw
    .map((f) => {
      // A fare with no usable price is not an offer. `Number(null)` and `Number('')` are both
      // 0, which is finite, so a missing price used to arrive here as `totalPrice: 0`, sort to
      // the very top of the cheapest-first list, and be shown to the traveller as a free
      // flight, then added to the package total as if it cost nothing. Dropped here and
      // COUNTED by unpricedFares below, so an answer made entirely of unpriced fares is
      // reported as "we could not price this", never as "no flights on these dates".
      if (!(Number(f?.totalPrice) > 0)) return null;
      let outLegs = f.outbound?.legs?.length ? f.outbound.legs : (f.legs || []);
      let retLegs = f.inbound?.legs?.length ? f.inbound.legs : [];
      if (!outLegs.length) return null;
      // Airtuerk marks the split on SOME round trips and not others. When it doesn't,
      // every leg arrives in one array — the card then reads legs[0].from → legs[last].to
      // and prints "BRU → BRU · 1 stop" with the return half missing, and the return-time
      // filter has no departure to read. Recover the split from the stay-length gap.
      if (!retLegs.length) {
        const split = splitRoundTrip(outLegs, home);
        outLegs = split.outLegs; retLegs = split.retLegs;
      }
      return {
        totalPrice: f.totalPrice || 0,
        currency: f.currency || 'EUR',
        outLegs, retLegs,
        stops: Math.max(outLegs.length - 1, retLegs.length - 1, 0),
        fareBreakdown: f.fareBreakdown || [],
        flightKeys: keysOf(f),
        // The fare's real allowance, straight from the supplier. Absent on an older cached
        // response, which is why the card treats "no baggage object" as "say nothing" rather
        // than as "nothing included".
        baggage: f.baggage || null,
      };
    })
    .filter(Boolean);

  // Separate one-way flights (no per-flight outbound/inbound): pair each outbound with each
  // inbound by origin airport. Always, not only when NO fare is a round trip: Airtuerk mixes
  // round-trip fares with one-way ones (AJet) in one answer, and the lone AJet outbound stayed
  // in the list as a "flight" without a return. It was sold and booked one-way: booking 334,
  // DUS→SAW on 1 Sep 2027, stay to 4 Sep, no return flight (5 Nov 2026). This page sells
  // packages, so a flight with no return is never offered.
  if (flights.some((f) => !f.retLegs.length)) {
    const outs = [], ins = [];
    raw.forEach((f) => {
      if (f.outbound?.legs?.length && f.inbound?.legs?.length) return; // already a round trip
      const legs = f.legs || [];
      if (!legs.length) return;
      if ((legs[0].from || '').toUpperCase() === home && (legs[legs.length - 1].to || '').toUpperCase() !== home) outs.push(f);
      else if ((legs[legs.length - 1].to || '').toUpperCase() === home) ins.push(f);
    });
    flights = flights.filter((f) => f.retLegs.length);
    if (outs.length && ins.length) {
      for (const ob of outs) for (const ib of ins) {
        // Same rule as above, applied to the pairing: two halves that do not add up to a real
        // fare are not a round trip anybody can buy. NaN (one half unpriced) fails this too.
        if (!(Number(ob.totalPrice) + Number(ib.totalPrice) > 0)) continue;
        flights.push({
          totalPrice: (ob.totalPrice || 0) + (ib.totalPrice || 0),
          currency: ob.currency || 'EUR',
          outLegs: ob.legs || [], retLegs: ib.legs || [],
          stops: Math.max((ob.legs || []).length - 1, (ib.legs || []).length - 1, 0),
          fareBreakdown: [...(ob.fareBreakdown || []), ...(ib.fareBreakdown || [])],
          flightKeys: [...keysOf(ob), ...keysOf(ib)],
          // Two one-way tickets: priced and booked key by key (TripType 1), shown as a round trip.
          oneWayPair: true,
          baggage: ob.baggage && ib.baggage && JSON.stringify(ob.baggage) === JSON.stringify(ib.baggage) ? ob.baggage : null,
        });
      }
    }
  }
  // A fare that leaves within the next 24 hours cannot be booked, confirmed and ticketed in
  // time, so it is not offered — even on a date the strip allows. The date floor removes
  // today; this removes the 06:00 departure tomorrow morning, which the floor cannot see.
  const bookable = flights.filter((f) => !departsTooSoon(f.outLegs?.[0]?.departure));
  bookable.sort((a, b) => a.totalPrice - b.totalPrice);
  // One card per thing a traveller can actually choose between — the supplier's duplicate
  // fare classes for the same aircraft, times and baggage collapse to their cheapest.
  return dedupeFares(bookable);
}
/* Read a supplier BLOCK's own failure back into the shared vocabulary.
 *
 * The availability backend races every supplier inside one window and hands back a block per
 * supplier that is shaped like an answer whether or not the supplier gave one: a miss comes
 * back as {available:false, rooms:[], error:'Hotelbeds did not respond in time'}, and a
 * supplier that was never called at all comes back as {notApplicable:true, rooms:[]}. An empty
 * `rooms` array therefore means three completely different things, and reading them alike is
 * exactly how a timed-out supplier ends up telling a customer the hotel is full. `error` is the
 * one field that separates "said no" from "could not say", and the sentence in it is the only
 * clue to the cause, so the timeout wording is recovered from it here rather than lost to the
 * generic branch. */
const blockFailure = (block, source) => {
  const msg = String(block?.error || '');
  const err = new Error(msg);
  if (/did not respond in time|timed ?out|timeout/i.test(msg)) err.code = 'ECONNABORTED';
  return fromFailure(err, { sources: [source], detail: 'supplier-block-error' });
};

/* How many fares the supplier sent that transformFlights had to drop for want of a price.
 * "This airport has no flights on these dates" and "flights exist and none of them came with
 * a fare" are invisibly the same thing once the list has been filtered, and they are the two
 * sides of the rule this page kept breaking: the first is a confirmed no, the second is
 * PRICE_UNKNOWN and must never be drawn as unavailability. */
function unpricedFares(data) {
  const raw = data?.results?.airtuerk?.flights;
  if (!Array.isArray(raw)) return 0;
  return raw.filter((f) => !(Number(f?.totalPrice) > 0)).length;
}

/**
 * PURE. The live room answer (POST /hotel-availability/search) as this page holds it: every rate
 * of every supplier cheapest first, the rates that came without a price, and one verdict.
 */
function readRoomsAnswer(data, checkin, checkout) {
  const hb = data?.results?.hotelbeds, dn = data?.results?.diana, wm = data?.results?.w2m;
  const dianaHotelId = dn?.dianaHotelId ?? dn?.hotelId ?? null;
  const w2mHotelCode = wm?.w2mHotelCode ?? null;
  const facts = offerFacts(data?.results);
  const factsOf = (supplier, i) => (facts ? { offer: facts.get(`${supplier}|${i}`) ?? null } : null);
  const allRates = [
    ...((hb?.rooms) || []).map((r, i) => ({ ...r, supplier: 'hotelbeds', ...factsOf('hotelbeds', i) })),
    ...((dn?.rooms) || []).map((r, i) => ({ ...r, supplier: 'diana', dianaHotelId, ...factsOf('diana', i) })),
    ...((wm?.rooms) || []).map((r, i) => ({ ...r, supplier: 'w2m', w2mHotelCode, ...factsOf('w2m', i) })),
  ].map((r) => ({
    // Supplier text is HTML-encoded at source, so "DOUBLE ROOM &amp; TERRACE" arrives with
    // the entity intact and React — correctly — prints it literally. Decode on the way in,
    // so every consumer downstream (card, grouping, checkout hand-off) gets real characters.
    name: decodeEntities(r.roomName) || 'Room',
    // The Dutch name from the admin's Room Translations, for the Dutch site (utils/roomLabel).
    // `name` stays the supplier's own: the booking and finding this rate again work on it.
    nameNl: decodeEntities(r.roomNameNl) || null,
    roomNamesNl: roomNamesOf((r.roomNamesNl || []).map(decodeEntities)),
    // The complete Dutch name behind a short one, sent only when the name above is a short one.
    nameFullNl: decodeEntities(r.roomFullNameNl) || null,
    roomFullNamesNl: roomNamesOf((r.roomFullNamesNl || []).map(decodeEntities)),
    // A multi-room offer: one name per room, listed room by room in the trip summary and at
    // the checkout (Levent, 5 Dec 2026). The room card keeps the offer's own name.
    roomNames: roomNamesOf((r.roomNames || []).map(decodeEntities)),
    board: decodeEntities(r.boardName) || r.boardCode || '',
    // Only the selling price. An offer without one is a "Check price" row: the supplier's net price
    // is never a price for a customer (BE-018 Rev 1.2 §4.1).
    price: r.sellingRate ?? null, currency: r.currency || 'EUR', supplier: r.supplier,
    // The server's facts about this offer, while it groups the rooms (utils/roomOffers).
    ...(r.offer ? { offer: r.offer } : {}),
    // Prefer the supplier's explicit refundable flag (W2M sets it); else derive from policies.
    // Hotelbeds states it in its rate class (NRF = non-refundable). Its cancellation
    // policies cannot decide it: a refundable HB rate carries them too (charges from a
    // date), which marked almost every HB rate non-refundable.
    refundable: r.refundable !== undefined ? r.refundable
      : r.rateClass ? String(r.rateClass).toUpperCase() !== 'NRF'
      : (Array.isArray(r.cancellationPolicies) ? r.cancellationPolicies.length === 0 : undefined),
    rateClass: r.rateClass || null,
    cancellation: Array.isArray(r.cancellationPolicies) ? r.cancellationPolicies : [],
    rateKey: r.rateKey || null, roomCode: r.roomCode || null, boardCode: r.boardCode || null,
    // Hotelbeds, rooms of different shapes: one rate per room shape (utils/hotelOffer).
    rateKeys: Array.isArray(r.rateKeys) ? r.rateKeys : null, parts: Array.isArray(r.parts) ? r.parts : null,
    net: r.net ?? null, dianaHotelId: r.dianaHotelId || null,
    // World2Meet bookable identity — carried into the checkout hand-off.
    bookingCode: r.bookingCode || null, w2mHotelCode: r.w2mHotelCode || null,
    // The stay this rate was priced for: W2M's remarks check (below) must ask about this one.
    ...(r.supplier === 'w2m' ? { stayCheckin: checkin, stayCheckout: checkout } : {}),
    // Taxes payable at the hotel, from the supplier's own `taxes` on THIS rate (UI-09): only
    // Hotelbeds sends them, and only those not included are local. Never added to `price`.
    localCost: localCostOfRate(r),
  }));
  /* THE BUG THIS REPLACES. This list used to end `.filter((r) => r.price != null)`, which
     silently threw away every room the supplier returned without a rate. A hotel that HAS
     rooms on these dates but quoted no price for them therefore arrived here as a hotel
     with NO rooms at all, and the page drew that as the red "This trip is not available"
     card, a dead "Not Available" button and a greyed-out bar in the strip. The customer was
     told their holiday was sold out because our side had no number to print.
     That is PRICE_UNKNOWN ("Check price"), never UNAVAILABLE, so the unpriced rooms are
     kept and counted instead of dropped.
     `bookable` is deliberately the same rule as bookablePrice() in utils/roomBoards.js:
     null, '' and 0 are all unpriced, because Number('') is 0 and 0 is finite, so a missing
     price would otherwise sort to the top of a cheapest-first list and be offered free. */
  const bookable = (v) => (v == null || v === '' || !(Number(v) > 0) ? null : Number(v));
  const rooms = allRates.filter((r) => bookable(r.price) != null).sort((a, b) => a.price - b.price);
  const unpriced = allRates.filter((r) => bookable(r.price) == null);
  const cheapest = data?.results?.cheapest || null;
  // ONE VERDICT PER SUPPLIER, then combined. The hotel is bookable if ANY supplier can
  // book it, so anyOf() is the right combinator, and its ordering is the whole safeguard:
  // UNAVAILABLE ranks last, so "Hotelbeds has nothing" plus "Diana timed out" comes back
  // SOURCE_ERROR rather than "sold out". The one supplier that might have said yes never
  // answered, and the customer is owed that distinction.
  const av = anyOf(['hotelbeds', 'diana', 'w2m'].map((key) => {
    const block = data?.results?.[key];
    // Never asked: no mapping, no credentials, out of scope for this hotel. A supplier
    // that was not consulted is not a voice for or against. The suppliers say so in three
    // different words (see supplierRace.js, diana.service.js, w2m.service.js).
    if (!block || block.notApplicable || block.notInInventory || block.notConfigured) return null;
    if (block.error) return blockFailure(block, key);
    const mine = rooms.filter((r) => r.supplier === key);
    if (mine.length) {
      return available({
        price: mine[0].price, currency: mine[0].currency,
        validation: VALIDATION.LIVE_CONFIRMED, sources: [key],
      });
    }
    // It holds the hotel but gave us nothing we can price: rooms with no rate, or an
    // "available" block whose rooms never arrived. Both are "check price", not "sold out".
    if (unpriced.some((r) => r.supplier === key) || block.available === true) {
      return priceUnknown({ sources: [key], detail: 'rooms-without-rate' });
    }
    return unavailable({ confirmedBy: [key], detail: 'no-rooms' });
  }).filter(Boolean));
  return { av, rooms, unpriced, cheapest };
}

/* What a flight answer with NOTHING bookable in it actually says. Three different things:
 * an answer we could not read or a supplier that reported its own failure (SOURCE_ERROR),
 * fares that all came without a price (PRICE_UNKNOWN), and a supplier that really sent a list
 * with nothing in it (the one confirmed "no flights"). Shared by the page's own search and by
 * the probe of the other airports, so an outage can read as "nobody flies this route" in
 * neither place. */
function emptyFlightAnswer(data) {
  const block = data?.results?.airtuerk;
  if (!block || !Array.isArray(block.flights)) {
    return sourceError({ cause: CAUSE.MALFORMED, sources: ['airtuerk'], detail: 'no-flight-block' });
  }
  // The supplier call itself failed. The backend still answers 200 with an empty `flights`
  // array in that case, which is why this comes before any reading of the list.
  if (block.error) return blockFailure(block, 'airtuerk');
  if (unpricedFares(data) > 0) return priceUnknown({ sources: ['airtuerk'], detail: 'fares-without-price' });
  return unavailable({ confirmedBy: ['airtuerk'], detail: 'no-bookable-fare' });
}

/** An answer that is a failure rather than a result. Never cached: a retry must really ask again. */
const flightAnswerFailed = (data) => {
  const block = data?.results?.airtuerk;
  return !block || !Array.isArray(block.flights) || (!!block.error && block.flights.length === 0);
};

/* WHAT a flight is, rather than where it sits in a list: carrier, number, route and times of
 * every leg both ways, plus the allowance (the same things dedupeFares treats as one option).
 * The list is fetched again on a retry or a re-check, which renumbers it and mints new supplier
 * keys, so an index cannot carry a traveller's choice across it and this can. A fare whose legs
 * carry neither a number nor a time has nothing to be recognised by, so its keys stand in. */
const flightSig = (f) => {
  const legs = [...(f?.outLegs || []), ...(f?.retLegs || [])];
  if (!legs.some((l) => l?.departure || l?.flightNumber)) {
    return `keys:${(f?.flightKeys || []).join(',')}|${f?.totalPrice ?? ''}`;
  }
  const leg = (l) => [l?.airline, l?.flightNumber, l?.from, l?.to, l?.departure, l?.arrival]
    .map((v) => String(v ?? '').trim().toUpperCase()).join('|');
  return [
    (f?.outLegs || []).map(leg).join('>'),
    (f?.retLegs || []).map(leg).join('>'),
    f?.baggage?.checkedKg ?? '', f?.baggage?.checkedPieces ?? '', f?.baggage?.handKg ?? '',
  ].join('~');
};
/** The question a flight list answers: from where, and on which two dates. */
const tripKey = (from, checkin, checkout) => [from, checkin, checkout].join('|');

/* Rates the supplier sent WITHOUT a price, as rows of their own that say "Check price".
 * Grouped on the same room and board identities utils/roomBoards.js uses, so an unpriced rate
 * sits in the card of its own room, after that room's priced boards; a room with nothing priced
 * gets a card of its own after every room that has a price. They carry no price and a string
 * index that can never match a priced rate, so they cannot be selected, cannot be the cheapest
 * and cannot reach the checkout. A board the same room ALSO sells at a price is left out: the
 * priced rate already is that offer. */
const roomKeyOf = (r) => String(r?.roomCode || r?.name || 'Room').trim().toLowerCase() || 'room';
const boardKeyOf = (r) => String(r?.boardCode || r?.board || '').trim().toUpperCase() || '__none__';
function withUnpricedRooms(pricedGroups, unpriced, lang) {
  if (!Array.isArray(unpriced) || !unpriced.length) return pricedGroups;
  const pricedByRoom = new Map(pricedGroups.map((g) => [g.key, g]));
  const extra = new Map();
  unpriced.forEach((r, i) => {
    const rk = roomKeyOf(r);
    const bk = boardKeyOf(r);
    if (pricedByRoom.get(rk)?.boards.some((b) => boardKeyOf(b) === bk)) return;
    if (!extra.has(rk)) extra.set(rk, { key: rk, name: shownRoomName(r, lang).trim() || 'Room', fullName: fullRoomName(r, lang), boards: new Map() });
    const boards = extra.get(rk).boards;
    if (!boards.has(bk)) {
      boards.set(bk, {
        ...r, price: null, unpriced: true, index: `u${i}`,
        boardLabel: String(r?.board || r?.boardCode || '').trim() || NO_BOARD_LABEL,
      });
    }
  });
  const merged = pricedGroups.map((g) => {
    const more = extra.get(g.key);
    if (!more) return g;
    extra.delete(g.key);
    return { ...g, boards: [...g.boards, ...more.boards.values()] };
  });
  return [
    ...merged,
    ...[...extra.values()].map((e) => ({ key: e.key, name: e.name, fullName: e.fullName, boards: [...e.boards.values()], cheapest: null })),
  ];
}

// "Care (Meals)" options. `match` tests the supplier's board name/code on a live room.
const BOARD_PREFS = [
  { id: '',   label: 'No preference' },
  { id: 'RO', label: 'Room only',      match: /room\s*only|^RO$|self.?cater/i },
  { id: 'BB', label: 'Bed & breakfast', match: /breakfast|^BB$/i },
  { id: 'HB', label: 'Half board',      match: /half\s*board|^HB$/i },
  { id: 'FB', label: 'Full board',      match: /full\s*board|^FB$/i },
  { id: 'AI', label: 'All inclusive',   match: /all\s*inclusive|^AI$/i },
];
// Same board dictionary the Results page uses (`results:board.<code>`), so "Half board" reads
// the same word wherever a traveller meets it on the site. The empty id ("no preference") isn't
// a board at all, so it gets its own key rather than living in that shared dictionary.
const boardPrefLabel = (id, fallback) =>
  id ? i18n.t(`results:board.${id}`, fallback) : i18n.t('home:hero.transport.noPreference', fallback);
// Trip lengths the Duration filter offers, in nights.

// The quick chips under the bar, in nights — printed as nights+1 days, so 5→"6 days".

// Read fresh on every call (not cached at import time) so a language switch is reflected
// immediately. `common:calendar.weekdays` is Monday-first ("Mon,Tue,…,Sun"); Date#getDay()
// is Sunday-first, hence the +6 rotation. Short month names are the site's own list — the
// shared `calendar.months` dictionary spells them out in full ("September"), and Dutch
// abbreviates unevenly (maart → mrt, not "maa"), so truncating it would be wrong.
const weekdaysShort = () => i18n.t('common:calendar.weekdays', 'Mon,Tue,Wed,Thu,Fri,Sat,Sun').split(',');
const monthsShort = () => i18n.t('hotelDetail:dates.monthsShort', 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec').split(',');
const monthsLong = () => i18n.t('common:calendar.months', 'January,February,March,April,May,June,July,August,September,October,November,December').split(',');
const calDay  = (iso) => { const d = new Date(iso + 'T00:00:00'); return isNaN(d.getTime()) ? '' : weekdaysShort()[(d.getDay() + 6) % 7]; };
const calDate = (iso) => { const d = new Date(iso + 'T00:00:00'); return isNaN(d.getTime()) ? iso : `${d.getDate()} ${monthsShort()[d.getMonth()]}`; };
// "16 nov 2026": the strip's date with its year, for the travel-period tile under the live
// result. A trip can cross a new year, so the year is never left to be assumed there.
const shortDate = (iso) => { const d = new Date(iso + 'T00:00:00'); return isNaN(d.getTime()) ? '' : `${calDate(iso)} ${d.getFullYear()}`; };
// The confirmation voice — "Saturday 07 September 2026". Written out in full for the
// availability recap, where "7 Sep" is too terse to be checked against a passport or a
// day off work. Assembled from local parts rather than toLocaleDateString because en-GB
// slips a comma in after the weekday on some engines and drops the leading zero.
const longDate = (iso) => {
  const d = new Date(iso + 'T00:00:00');
  return isNaN(d.getTime()) ? '' : `${String(d.getDate()).padStart(2, '0')} ${monthsLong()[d.getMonth()]} ${d.getFullYear()}`;
};
// NB: formatted from the LOCAL date parts, not toISOString(). The input is parsed at local
// midnight, so serialising through UTC handed back the previous day for every traveller east
// of Greenwich (IST: "20 Mar + 7 nights" → 26 Mar) — a whole night short in the availability
// search, the checkout payload and the shared link.
// How far ahead the departure calendar asks which days can be flown. /feasibility takes 31 days
// per request, so a quarter costs three; the full twelve-month horizon would cost twelve. Days
// past it were never judged and stay selectable rather than greyed on no evidence.
const DEPARTURE_LOOKAHEAD_DAYS = 92;

const addDaysISO = (iso, n) => {
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d.getTime())) return iso;
  d.setDate(d.getDate() + n);
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
// Nights between two ISO dates (checkout − checkin), or null if either is missing/invalid.
// Parsed in UTC so an offset boundary can't shift the count. This is the SOURCE OF TRUTH for the
// stay length — the searched dates decide the nights, never a hardcoded default. N nights shows
// as N+1 days on the label (see durations.js).
const nightsBetween = (ci, co) => {
  if (!ci || !co) return null;
  const a = Date.parse(`${ci}T00:00:00Z`);
  const b = Date.parse(`${co}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  const n = Math.round((b - a) / 86400000);
  return n > 0 ? n : null;
};
// The trip length worded the way the traveller searched for it. The page counts a stay in
// NIGHTS, but every filter, chip and heading on the site speaks DAYS ("7 days" = 6 nights),
// so a raw nights figure printed under a "days" label reads back a day short — someone who
// searched "7 days" was shown "6 days" on the fare strip and the availability card while the
// dates beside them spanned the full week. ONE function prints trip length on this page, and
// it converts. Anything measuring the stay itself (a nightly rate, an insurance multiplier)
// keeps using `nights` directly — that arithmetic is in nights and must stay in nights.
const dayLabel = (nights) => {
  const d = nightsToDays(nights);
  return i18n.t('hotelDetail:stayBar.daysChip', { count: d, defaultValue: `${d} ${d === 1 ? 'day' : 'days'}` });
};
// A matrix date's length is the TRIP the traveller chose (travelDays, up to the day the return
// leaves; a landing after midnight shows as "+1 day" with the flight, Levent 26 Dec 2026), not
// hotel nights + 1: a flight landing after
// midnight starts the hotel a day later, so a 6-day trip can have 4 hotel nights (1046866, 1 Nov 2026).
const cellDayLabel = (p) => (p.travelDays
  ? i18n.t('hotelDetail:stayBar.daysChip', { count: p.travelDays, defaultValue: `${p.travelDays} ${p.travelDays === 1 ? 'day' : 'days'}` })
  : dayLabel(p.nights));
// The floor for the fare strip and every date field on this page: 24 hours from now, in
// BELGIAN time (see utils/leadTime.js). The strip pages backwards to that day and no further,
// because a departure inside a day cannot be confirmed with the supplier and turned into
// documents in time — and it is measured in Brussels rather than on the traveller's own clock,
// so the same dates are offered wherever they are sitting.
const todayISO = () => earliestCheckInISO();
// Days shown at once. The cache endpoint returns exactly this many, forward from the check-in
// it is given, so a "week" of the strip and one request are the same thing.
const CAL_DAYS = 7;
// Where a day the traveller picks gets parked: dead centre, three days visible either side.
const CAL_CENTRE = Math.floor(CAL_DAYS / 2);
const fmtTime = (s) => {
  if (!s) return '';
  const d = new Date(s);
  if (!isNaN(d.getTime())) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const m = String(s).match(/(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : String(s);
};
const fmtDur = (min) => { const m = Number(min); if (!m || m <= 0) return ''; return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`; };
/**
 * Calendar days between take-off and touchdown, for the "+1 day" beside an arrival time.
 * An overnight flight lands at 01:50 the NEXT morning; printing that bare next to a 12:35
 * departure reads as a trip that arrives before it left.
 */
const dayOffset = (from, to) => {
  const a = new Date(from), b = new Date(to);
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return 0;
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(b) - day(a)) / 86400000);
};
const fmtDateLong = (s) => { if (!s) return ''; const d = new Date(s); if (isNaN(d.getTime())) return ''; return `${weekdaysShort()[(d.getDay() + 6) % 7]} ${d.getDate()} ${monthsShort()[d.getMonth()]}. ${d.getFullYear()}`; };
/** "1 Sep" — short enough to sit inside a chip. Takes a Date (cancellation deadlines are parsed). */
const fmtDay = (d) => (d instanceof Date && !isNaN(d.getTime())) ? `${d.getDate()} ${monthsShort()[d.getMonth()]}` : '';

/** Beside an arrival time: "+1 day · 12 Apr" when it lands on a later day (Levent, 26 Dec 2026). */
const NextDay = ({ days, arrival }) => (days > 0 ? (
  <sup className="bp-nextday">
    {i18n.t('hotelDetail:flightCard.nextDay', { count: days, defaultValue_one: '+{{count}} day', defaultValue_other: '+{{count}} days' })} · {fmtDay(new Date(arrival))}
  </sup>
) : null);

/* ── tiny SVG helper ── */
const S = ({ children, size = 16, sw = 2, fill = 'none', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...rest}>{children}</svg>
);

const ICON = {
  pin:   <S><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></S>,
  cal:   <S><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></S>,
  users: <S><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /></S>,
  plane: <S><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></S>,
  board: <S><path d="M18 8h1a4 4 0 010 8h-1" /><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z" /></S>,
  moon:  <S><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></S>,
  // Days, not nights (Levent, 6 Dec 2026): a trip length counted in days gets the sun.
  sun:   <S><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M2 12h2M20 12h2M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5" /></S>,
  check: <S sw={2.5}><path d="M20 6L9 17l-5-5" /></S>,
  share: <S><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8" /><polyline points="16 6 12 2 8 6" /><line x1="12" y1="2" x2="12" y2="15" /></S>,
  heart: <S><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" /></S>,
  // A rosette seal with a check: the one mark for "verified" (the shield read as security).
  seal: (
    <svg className="sd-eb-seal" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M23 12l-2.44-2.79.34-3.69-3.61-.82-1.89-3.2L12 2.96 8.6 1.5 6.71 4.69 3.1 5.5l.34 3.7L1 12l2.44 2.79-.34 3.7 3.61.82L8.6 22.5l3.4-1.47 3.4 1.46 1.89-3.19 3.61-.82-.34-3.69L23 12z" />
      <path className="sd-eb-tick" d="M8 12.4l2.6 2.6L16 9.6" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  gallery: <S><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></S>,
  bed:   <S><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" /><path d="M4 10V6a2 2 0 012-2h12a2 2 0 012 2v4" /><line x1="2" y1="20" x2="22" y2="20" /></S>,
  shield:<S><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></S>,
  noTransfer: <S><circle cx="12" cy="12" r="10" /><line x1="2" y1="12" x2="22" y2="12" /></S>,
  car:   <S><path d="M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11" /><path d="M3 16v-3a2 2 0 012-2h14a2 2 0 012 2v3" /><circle cx="7" cy="16" r="1.6" /><circle cx="17" cy="16" r="1.6" /><path d="M3 19h18" /></S>,
  clock: <S><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></S>,
  /* Which way the live price moved. A circled arrow rather than a bare one: these sit inside
     a coloured pill at 8-11px, where an unenclosed stroke reads as a speck. */
  arrowDown: <S sw={2.4}><circle cx="12" cy="12" r="9.5" /><path d="M12 7.6v8.8" /><path d="M8.4 12.8L12 16.4l3.6-3.6" /></S>,
  arrowUp:   <S sw={2.4}><circle cx="12" cy="12" r="9.5" /><path d="M12 16.4V7.6" /><path d="M8.4 11.2L12 7.6l3.6 3.6" /></S>,
  arrow: <S sw={2.5}><path d="M5 12h14" /><path d="M12 5l7 7-7 7" /></S>,
  arrowBack: <S><path d="M9 14l-4-4 4-4" /><path d="M5 10h11a4 4 0 010 8h-1" /></S>,
  warn:  <S><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></S>,
  info:  <S><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></S>,
  tag:   <S><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" /><line x1="7" y1="7" x2="7.01" y2="7" /></S>,
  bag:   <S><path d="M6 9a6 6 0 0112 0v9a2 2 0 01-2 2H8a2 2 0 01-2-2z" /><path d="M9 9V6a3 3 0 016 0v3" /><line x1="10" y1="13" x2="14" y2="13" /></S>,
  checkedBag: <S><rect x="5" y="7" width="14" height="13" rx="2" /><path d="M9 7V4h6v3" /><line x1="10" y1="11" x2="10" y2="16" /><line x1="14" y1="11" x2="14" y2="16" /></S>,
  seat:  <S><path d="M5 4v9a3 3 0 003 3h6" /><path d="M5 16l-1 4M14 16l1 4" /><path d="M19 20a2 2 0 01-2-2v-2a3 3 0 00-3-3" /></S>,
  lock:  <S><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></S>,
  spark: <S><path d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4-6.2-4.6-6.2 4.6 2.4-7.4L2 9.4h7.6z" /></S>,
  /* Two arrows passing each other: "swap this for another one", on the control that opens
     the other fares. A plane there said "flight" twice and nothing about exchanging it. */
  swap:  <S sw={2.2}><path d="M4 8h13l-3.4-3.4" /><path d="M20 16H7l3.4 3.4" /></S>,
  doc:   <S sw={2.2}><path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z" /><path d="M14 3v5h5" /><line x1="9" y1="13" x2="15" y2="13" /><line x1="9" y1="17" x2="13" y2="17" /></S>,
  /* Solid and flying RIGHT — the little plane that rides the dashed route line in the
     flight-details modal. `plane` above is a stroked outline drawn at 45°, which at 19px on
     a 2px dashed rule read as a smudge rather than as an aircraft heading somewhere. This is
     the standard nose-up silhouette turned a quarter-turn so it flies along the line. */
  planeGo: (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path transform="rotate(90 12 12)" d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
    </svg>
  ),
  /* A calendar with a small clock, on the strip cells that still need a live check: the date
     exists, the price is not known yet, and finding out takes a moment. Drawn in the cell's
     own ink (currentColor) so the amber cell and its selected state recolour it for free;
     the clock face is cut out of the calendar with a light fill so the two shapes read as
     one icon rather than a clock pasted over a grid. */
  calClock: (
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7.5A2.5 2.5 0 016.5 5h11A2.5 2.5 0 0120 7.5V10H4z" fill="currentColor" stroke="none" />
      <path d="M4 10v8.5A2.5 2.5 0 006.5 21H12" />
      <path d="M4 10h16V7.5A2.5 2.5 0 0017.5 5h-11A2.5 2.5 0 004 7.5z" />
      <path d="M8 3v3M16 3v3" />
      <circle cx="8" cy="14" r="1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="14" r="1" fill="currentColor" stroke="none" />
      <circle cx="17.5" cy="17.5" r="4.5" fill="#FFFFFF" />
      <path d="M17.5 15.4v2.3l1.5 1" />
    </svg>
  ),
  /* The marks on the three cards under the strip. Filled discs rather than the stroked
     outlines above, because each sits alone at the top of a card and has to carry the
     verdict on its own before a word is read. */
  circleX: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  warnDisc: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M12 6.6l5.2 9.2H6.8z" fill="#fff" />
      <path d="M12 10.3v2.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="12" cy="14.6" r=".9" fill="currentColor" />
    </svg>
  ),
  bangDisc: (
    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <path d="M12 6.5v6.5" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="12" cy="16.8" r="1.4" fill="#fff" />
    </svg>
  ),
  refresh: <S sw={2.4}><path d="M20.5 12a8.5 8.5 0 01-14.9 5.6" /><path d="M3.5 12a8.5 8.5 0 0114.9-5.6" /><path d="M18 2.5v4h-4" /><path d="M6 21.5v-4h4" /></S>,
};

/**
 * What a fare actually includes, from the supplier's own allowance.
 *
 * The comment that used to sit here said the response "carries no baggage/service fields" and
 * that a cabin bag, checked bag, meal and seat "are the standard inclusion" — so the card
 * printed all four on every fare. Checking the live Airtuerk response showed the first half
 * false and the second half unknowable: it DOES send `baggage` (kilos), `baggagePiece`,
 * `handLuggage` and `cabinClass` on the same object as the flightKey, and it sends nothing at
 * all about meals or seats.
 *
 * So: baggage is stated from data, and the meal/seat claims are gone. `0` from this supplier
 * means "not included" and earns no chip; a missing baggage object means the supplier told us
 * nothing, and the strip stays empty rather than inventing a reassurance.
 */
function fareInclusions(baggage) {
  if (!baggage) return [];
  const out = [];
  const hasChecked = baggage.checkedKg > 0 || baggage.checkedPieces > 0;

  if (baggage.checkedKg > 0) {
    out.push({ icon: ICON.checkedBag, label: i18n.t('hotelDetail:baggage.checkedKg', { kg: baggage.checkedKg, defaultValue: `Checked baggage ${baggage.checkedKg} kg` }), ok: true });
  } else if (baggage.checkedPieces > 0) {
    // Some carriers price by piece rather than weight; say whichever one the fare uses.
    out.push({
      icon: ICON.checkedBag,
      label: i18n.t('hotelDetail:baggage.checkedPieces', { count: baggage.checkedPieces, defaultValue: `Checked baggage ${baggage.checkedPieces} ${baggage.checkedPieces === 1 ? 'piece' : 'pieces'}` }),
      ok: true,
    });
  }

  // Cabin baggage.
  //
  // With a real figure we print it. Without one we still say "included" WHENEVER THE FARE
  // CARRIES HOLD BAGGAGE, because no airline sells you a 25kg hold allowance and then refuses
  // you a cabin bag — the two travel together. Airtuerk reports handLuggage as 0 on every
  // option we have seen, which reads as "not itemised" rather than "not permitted".
  //
  // But note what is NOT claimed: no weight. The inference "a hold-baggage fare allows a cabin
  // bag" is safe; "and it is 7kg" is not, and inventing that number is exactly the habit this
  // whole change removed. If Tursys ever populates handLuggage, the real figure appears here
  // automatically and this branch stops being used.
  if (baggage.handKg > 0) {
    out.unshift({ icon: ICON.bag, label: i18n.t('hotelDetail:baggage.cabinKg', { kg: baggage.handKg, defaultValue: `Cabin bag ${baggage.handKg} kg` }), ok: true });
  } else if (hasChecked) {
    out.unshift({ icon: ICON.bag, label: i18n.t('hotelDetail:baggage.cabinIncluded', 'Cabin bag included'), ok: true });
  }

  return out;
}

const TAB_ICON = {
  Prices: <S sw={2}><path d="M9 5H2v7l6.29 6.29c.94.94 2.48.94 3.42 0l3.58-3.58c.94-.94.94-2.48 0-3.42L9 5z" /><path d="M6 9.01V9" /></S>,
  Information: <S sw={2}><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></S>,
  Facilities: <S sw={2}><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></S>,
  Weather: <S sw={2}><circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /></S>,
  Map: <S sw={2}><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" /><line x1="8" y1="2" x2="8" y2="18" /><line x1="16" y1="6" x2="16" y2="22" /></S>,
  Reviews: <S sw={2}><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></S>,
};

/* ── static demo data (from the design) ── */
const TABS = ['Prices', 'Information', 'Facilities' /*, 'Weather', 'Map', 'Reviews' */];
// PRICE_DAYS / PRICE_MIN / PRICE_MAX / FLIGHTS removed: the fare strip and the flight list
// now render live data or an honest empty state. The demo week (7 hardcoded March fares with
// invented "was" prices) and the two hardcoded TUI fly / Transavia itineraries were shown
// whenever a call failed, the hotel was full, or a filter was edited — indistinguishable from
// real results, and both fed the checkout hand-off.
// MODAL_FLIGHTS / SIDEBAR_FILTERS removed: the modal now renders the live result set and
// builds its filter groups from `flightFacets`, so a hardcoded flight list and a fixed list
// of filter options can no longer disagree with what was actually searched.
// MEAL_PLANS / ROOM_TYPES / STAYS removed with the demo room list. ROOM_TYPES in particular
// carried invented scarcity ("Only 2 available!", "Only 1 room available!") on rooms that had
// never been searched — urgency applied to stock nobody had checked.
// FACILITIES / MORE_FACILITIES / FAC_ICON removed with the demo facility list. They were 18
// invented amenity strings ("Free WiFi", "Swimming pool") shown whenever /hotels/bulk had not
// answered — and not one of them matched a real Hotelbeds name, which calls the pool "Outdoor
// freshwater pool" and the wifi "Wi-fi". The tab now renders the hotel's own facilities or an
// honest empty state, so a page can no longer promise a spa the hotel does not have.
//
// WEATHER removed for the same reason: twelve hardcoded Mediterranean months that took no
// input, so a Brussels hotel and a Bodrum resort both claimed 31°C in July. There is no
// weather feed anywhere in the estate; until one exists the block stays out.

// Icon vocabulary for the facility categories and the popular row. Keys are the `icon` values
// `facilityCategories.js` emits, so the mapping lives in one place and a new category cannot
// silently render blank.
const FAC_SVG = {
  concierge:     <S sw={2}><path d="M3 21h18" /><path d="M5 21v-7a7 7 0 0114 0v7" /><path d="M12 7V4" /><circle cx="12" cy="3" r="1" /></S>,
  restaurant:    <S sw={2}><path d="M3 2v7a2 2 0 002 2h1a2 2 0 002-2V2" /><path d="M6 11v11" /><path d="M18 2c-1.7 1.3-2.5 3.3-2.5 6 0 2 .8 3 2.5 3v11" /></S>,
  pool:          <S sw={2}><path d="M2 19c1.4-1.3 3.1-1.3 4.5 0s3.1 1.3 4.5 0 3.1-1.3 4.5 0 3.1 1.3 4.5 0" /><path d="M2 14c1.4-1.3 3.1-1.3 4.5 0s3.1 1.3 4.5 0 3.1-1.3 4.5 0 3.1 1.3 4.5 0" /><path d="M8 14V5a2 2 0 114 0" /><path d="M16 14V5" /></S>,
  beach:         <S sw={2}><path d="M12 3a9 9 0 019 9H3a9 9 0 019-9z" /><path d="M12 12v7a3 3 0 006 0" /></S>,
  slide:         <S sw={2}><path d="M4 20c5 0 4-14 9-14h7" /><path d="M2 20h20" /><circle cx="17" cy="4" r="2" /></S>,
  spa:           <S sw={2}><path d="M12 2s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z" /></S>,
  gym:           <S sw={2}><path d="M6.5 6.5l11 11" /><path d="M4 8l-2 2 4 4-2 2" /><path d="M20 16l2-2-4-4 2-2" /></S>,
  kids:          <S sw={2}><circle cx="9" cy="6" r="3" /><path d="M6 21v-6l-2-3 3-3h4l3 3-2 3v6" /><circle cx="18" cy="8" r="2" /><path d="M16 21v-5l2-2 2 2v5" /></S>,
  entertainment: <S sw={2}><path d="M2 8s2-2 4-2 3 2 3 4-1 6-4 6-3-3-3-4" /><path d="M22 8s-2-2-4-2-3 2-3 4 1 6 4 6 3-3 3-4" /></S>,
  parking:       <S sw={2}><path d="M5 17h14" /><path d="M6 17v-4l2-5h8l2 5v4" /><circle cx="8" cy="17" r="1.6" /><circle cx="16" cy="17" r="1.6" /></S>,
  shuttle:       <S sw={2}><path d="M17.8 19.2L16 11l3.5-3.5a2.1 2.1 0 00-3-3L13 8 4.8 6.2a.8.8 0 00-.8 1.3L8 11l-2 3H3l2 4 4 2 3-2v-3l3.7 4a.8.8 0 001.3-.8z" /></S>,
  shop:          <S sw={2}><path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" /><line x1="3" y1="6" x2="21" y2="6" /><path d="M16 10a4 4 0 01-8 0" /></S>,
  garden:        <S sw={2}><path d="M12 22V12" /><path d="M12 12C12 8 9 5 5 5c0 4 3 7 7 7z" /><path d="M12 15c0-3 2.5-5.5 6-5.5 0 3.5-2.5 6-6 5.5z" /></S>,
  business:      <S sw={2}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" /></S>,
  leaf:          <S sw={2}><path d="M11 20A7 7 0 019.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8a7 7 0 01-10 10z" /><path d="M2 22c1.5-3 3.5-5 6.5-7" /></S>,
  info:          <S sw={2}><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></S>,
  bar:           <S sw={2}><path d="M8 22h8" /><path d="M12 15v7" /><path d="M3 4h18l-9 11z" /></S>,
  wifi:          <S sw={2}><path d="M5 12.55a11 11 0 0114.08 0" /><path d="M1.42 9a16 16 0 0121.16 0" /><path d="M8.53 16.11a6 6 0 016.95 0" /><line x1="12" y1="20" x2="12.01" y2="20" /></S>,
  city:          <S sw={2}><path d="M3 21h18" /><path d="M5 21V7l7-4v18" /><path d="M12 9h7v12" /><path d="M8 10h1M8 14h1M15 13h1M15 17h1" /></S>,
  harbour:       <S sw={2}><circle cx="12" cy="5" r="2" /><path d="M12 22V7" /><path d="M5 12a7 7 0 0014 0" /><path d="M8 9h8" /></S>,
  bus:           <S sw={2}><rect x="4" y="4" width="16" height="12" rx="2" /><path d="M4 11h16" /><path d="M7 20v-2M17 20v-2" /><circle cx="8" cy="16" r="1" /><circle cx="16" cy="16" r="1" /></S>,
  golf:          <S sw={2}><path d="M12 20V4l7 4-7 4" /><ellipse cx="12" cy="21" rx="5" ry="1.6" /></S>,
  ski:           <S sw={2}><path d="M3 20l16-6" /><path d="M5 21l15-6" /><circle cx="15" cy="5" r="2" /><path d="M13 9l3 3-2 3" /></S>,
  plane:         <S sw={2}><path d="M17.8 19.2L16 11l3.5-3.5a2.1 2.1 0 00-3-3L13 8 4.8 6.2a.8.8 0 00-.8 1.3L8 11l-2 3H3l2 4 4 2 3-2v-3l3.7 4a.8.8 0 001.3-.8z" /></S>,
  bed:           <S sw={2}><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" /><path d="M2 17h20" /><path d="M6 10V7a2 2 0 012-2h8a2 2 0 012 2v3" /></S>,
  accessible:    <S sw={2}><circle cx="12" cy="4" r="2" /><path d="M9 8h6l-1 5h-3l3 8" /><path d="M12 13a5 5 0 11-4.5 7" /></S>,
  shield:        <S sw={2}><path d="M12 2l8 4v6c0 5-3.4 8.7-8 10-4.6-1.3-8-5-8-10V6l8-4z" /><polyline points="9 12 11 14 15 10" /></S>,
  check:         <S sw={2.5}><polyline points="20 6 9 17 4 12" /></S>,
};

// Weather shapes, keyed by whatever weatherIcon() resolves a condition code to.
const WX_SVG = {
  sun:         <S sw={2}><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M2 12h2M20 12h2M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5" /></S>,
  moon:        <S sw={2}><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" /></S>,
  partly:      <S sw={2}><circle cx="8" cy="8" r="3.2" /><path d="M8 1.5v1.6M2.6 8H1.5M3.9 3.9l-.8-.8M12.9 3.9l.8-.8" /><path d="M17.5 20H8.2a4.2 4.2 0 010-8.4 5.4 5.4 0 0110.3 1.6 3.4 3.4 0 01-1 6.8z" /></S>,
  partlyNight: <S sw={2}><path d="M13.5 6.4A4.6 4.6 0 018.2 1.6a4.8 4.8 0 105.3 4.8z" /><path d="M17.5 20H8.2a4.2 4.2 0 010-8.4 5.4 5.4 0 0110.3 1.6 3.4 3.4 0 01-1 6.8z" /></S>,
  cloud:       <S sw={2}><path d="M17.5 19H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 19z" /></S>,
  rain:        <S sw={2}><path d="M17.5 15H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 15z" /><path d="M9 18.5l-1 2.5M14 18.5l-1 2.5" /></S>,
  heavyRain:   <S sw={2}><path d="M17.5 14H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 14z" /><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3" /></S>,
  storm:       <S sw={2}><path d="M17.5 14H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 14z" /><path d="M13 16l-3 4h4l-3 4" /></S>,
  snow:        <S sw={2}><path d="M17.5 14H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 14z" /><path d="M9 18v.01M12 20v.01M15 18v.01M10.5 21v.01M13.5 21v.01" /></S>,
  fog:         <S sw={2}><path d="M17.5 12H7.5a4.5 4.5 0 010-9 6 6 0 0111.4 1.8A3.6 3.6 0 0117.5 12z" /><path d="M4 16h16M6 20h12" /></S>,
};

const WX_FACT_SVG = {
  wave:    <S sw={2}><path d="M2 16c1.4-1.3 3.1-1.3 4.5 0s3.1 1.3 4.5 0 3.1-1.3 4.5 0 3.1 1.3 4.5 0" /><path d="M2 10c1.4-1.3 3.1-1.3 4.5 0s3.1 1.3 4.5 0 3.1-1.3 4.5 0 3.1 1.3 4.5 0" /></S>,
  uv:      <S sw={2}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.2 4.2l1.5 1.5M18.3 18.3l1.5 1.5M2 12h2M20 12h2M4.2 19.8l1.5-1.5M18.3 5.7l1.5-1.5" /></S>,
  sunrise: <S sw={2}><path d="M12 3v5M8.5 6.5L12 3l3.5 3.5" /><path d="M2 18h20M5 14a7 7 0 0114 0" /></S>,
  sunset:  <S sw={2}><path d="M12 8V3M8.5 4.5L12 8l3.5-3.5" /><path d="M2 18h20M5 14a7 7 0 0114 0" /></S>,
};

// The UV number alone means nothing to most people; the WHO band does.
// The band in the page's language (was English only: "2 · Low" on the Dutch site).
function uvLabel(uv, t) {
  const n = Number(uv);
  if (!Number.isFinite(n)) return null;
  const [key, en] = n < 3 ? ['low', 'Low'] : n < 6 ? ['moderate', 'Moderate'] : n < 8 ? ['high', 'High']
    : n < 11 ? ['veryHigh', 'Very high'] : ['extreme', 'Extreme'];
  return `${Math.round(n)} · ${t(`info.weather.uvBand.${key}`, en)}`;
}

// WeatherAPI returns "06:24 AM" / "05:36 PM". Shown on the 24-hour clock a Belgian reads
// ("6:24", "17:36"), without the leading zero; anything else is shown as it came.
const tidyTime = (time) => {
  const s = String(time || '').trim();
  const m = s.match(/^(\d{1,2}):(\d{2})\s*([AaPp])[Mm]$/);
  if (!m) return s.replace(/^0/, '');
  const h = (Number(m[1]) % 12) + (/[Pp]/.test(m[3]) ? 12 : 0);
  return `${h}:${m[2]}`;
};

const COPY_SVG  = <S size={14} sw={2}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></S>;
const PHONE_SVG = <S sw={2}><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z" /></S>;
const FAX_SVG   = <S sw={2}><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V2H8v5" /><line x1="6" y1="13" x2="6.01" y2="13" /></S>;
const RATINGS = [
  { l: 'Location', v: 9.6 }, { l: 'Cleanliness', v: 9.4 }, { l: 'Service', v: 9.2 },
  { l: 'Rooms', v: 9.1 }, { l: 'Food', v: 8.9 },
];
const REVIEWS = [
  { n: 'Anna K.', init: 'AK', d: 'March 2026', s: 9.5, t: 'Absolutely stunning hotel! The views from our room were breathtaking and the staff went above and beyond.' },
  { n: 'Marco B.', init: 'MB', d: 'February 2026', s: 9.2, t: 'Perfect adults-only getaway. The spa treatments were world-class and the private beach felt truly exclusive.' },
  { n: 'Sophie L.', init: 'SL', d: 'January 2026', s: 9.4, t: 'We celebrated our anniversary here and it was magical. The attention to detail and the incredible cocktail bar made this trip unforgettable.' },
];
/* NB: there is deliberately no stock-photo fallback here any more. A hotel with no images
   used to borrow five Unsplash beaches, so the page showed a property the traveller was
   never going to stay in. Missing photos now render <HotelPhotoFallback> instead. */

/* ── Photo categories ──────────────────────────────────────────────────────
   Hotelbeds image-type dictionary — the SAME codes the admin dashboard's
   Gallery tab groups by (IMAGE_TYPE_LABELS in hotel.controller.js). Every
   image row from /hotels/bulk carries `imageTypeCode`; unknown/null codes
   fold into General so nothing is ever dropped. */
const PHOTO_TYPES = {
  GEN:  'General',
  RES:  'Exterior',
  HAB:  'Rooms',
  PIS:  'Pool',
  PLY:  'Beach',
  TER:  'Terrace',
  JAR:  'Garden',
  REST: 'Restaurant',
  BAR:  'Bar',
  SPA:  'Spa',
  GIM:  'Gym',
  DEP:  'Sports & Leisure',
  LOB:  'Lobby',
  COM:  'Common Areas',
  SAL:  'Meeting Rooms',
  CON:  'Conference Rooms',
};
// Hotelbeds stores beach photos as PLA (playa); the dashboard dictionary says PLY.
// Fold the live code into the canonical one so beach photos never show as "Pla".
const PHOTO_TYPE_ALIAS = { PLA: 'PLY' };
const PHOTO_TYPE_ORDER = Object.keys(PHOTO_TYPES); // overview → sleep → water → outdoors → food → wellness → indoors
const PHOTO_TYPE_ICONS = {
  GEN:  <S><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></S>,
  RES:  <S><path d="M3 21h18" /><path d="M5 21V5a2 2 0 012-2h10a2 2 0 012 2v16" /><path d="M9 7h1M14 7h1M9 11h1M14 11h1M9 15h1M14 15h1" /></S>,
  HAB:  <S><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" /><path d="M2 17h20" /><path d="M6 10V7a2 2 0 012-2h8a2 2 0 012 2v3" /></S>,
  PIS:  <S><path d="M2 6c1.5-1.5 3.5-1.5 5 0s3.5 1.5 5 0 3.5-1.5 5 0 3.5 1.5 5 0" /><path d="M2 12c1.5-1.5 3.5-1.5 5 0s3.5 1.5 5 0 3.5-1.5 5 0 3.5 1.5 5 0" /><path d="M2 18c1.5-1.5 3.5-1.5 5 0s3.5 1.5 5 0 3.5-1.5 5 0 3.5 1.5 5 0" /></S>,
  PLY:  <S><path d="M12 2a9 9 0 019 9H3a9 9 0 019-9z" /><path d="M12 11v8a3 3 0 006 0" /><path d="M12 2v2" /></S>,
  TER:  <S><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></S>,
  JAR:  <S><path d="M7 21h10" /><path d="M12 21V11" /><path d="M12 11C12 7 9 4 4 4c0 5 3 8 8 7z" /><path d="M12 14c0-3 2.5-5.5 7-5.5 0 4-2.5 6.5-7 5.5z" /></S>,
  REST: <S><path d="M3 2v7a2 2 0 002 2h4a2 2 0 002-2V2" /><path d="M7 2v20" /><path d="M21 15V2a5 5 0 00-5 5v6a2 2 0 002 2h3z" /><path d="M21 15v7" /></S>,
  BAR:  <S><path d="M8 22h8" /><path d="M12 15v7" /><path d="M12 15a5 5 0 005-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 005 5z" /></S>,
  SPA:  <S><path d="M12 2s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z" /></S>,
  GIM:  <S><path d="M6.5 6.5l11 11" /><path d="M21 21l-1-1M3 3l1 1" /><path d="M18 22l4-4M2 6l4-4" /><path d="M3 10l7-7M14 21l7-7" /></S>,
  LOB:  <S><path d="M19 9V6a2 2 0 00-2-2H7a2 2 0 00-2 2v3" /><path d="M3 16a2 2 0 002 2h14a2 2 0 002-2v-5a2 2 0 00-4 0v2H7v-2a2 2 0 00-4 0z" /><path d="M5 18v2M19 18v2" /></S>,
  COM:  <S><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></S>,
  SAL:  <S><rect x="3" y="4" width="18" height="12" rx="1" /><path d="M12 16v4M8 20h8" /></S>,
  DEP:  <S><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></S>,
  CON:  <S><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16" /></S>,
};

/* ── Flight card sub-component — a boarding-pass row per direction ── */
const stopsLabel = (n) => (n <= 0 ? i18n.t('hotelDetail:flightCard.direct', 'Direct') : i18n.t('hotelDetail:flightCard.stops', { count: n, defaultValue: `${n} stop${n > 1 ? 's' : ''}` }));
// "Outbound"/"Return" are also the identifiers the logic branches on (`dir === 'Return'`), so
// the prop stays English everywhere it's passed — only the two places it's actually printed
// route it through this.
const dirLabel = (dir) => (dir === 'Return' ? i18n.t('hotelDetail:flightCard.return', 'Return') : i18n.t('hotelDetail:flightCard.outbound', 'Outbound'));


// One direction, summarised across its legs: airline of the first leg, endpoints, total
// gate-to-gate time and stop count. The middle "via" line names the layover airports.
function Journey({ dir, legs }) {
  if (!legs?.length) return null;
  const first = legs[0], last = legs[legs.length - 1];
  const durMin = journeyMinutes(legs);
  const stops = legs.length - 1;
  const vias = legs.slice(1).map((l) => airportName(l.from));
  const overnight = dayOffset(first.departure, last.arrival);
  return (
    <div className="bp-journey">
      <div className="bp-jhead">
        <span className="bp-dir">{dir === 'Return' ? ICON.arrowBack : ICON.plane}<span>{dirLabel(dir)}</span></span>
        <span className="bp-jdate">{fmtDateLong(first.departure)}</span>
        <span className="bp-airline">
          <AirlineMark code={first.airline} className="bp-airmark" nameClassName="bp-airname" />
          <span className="bp-flno">{flightNumber(first)}</span>
        </span>
      </div>
      <div className="bp-route">
        <div className="bp-end">
          <div className="bp-time">{fmtTime(first.departure)}</div>
          <div className="bp-city" title={airportName(first.from)}>{airportName(first.from)}</div>
          <div className="bp-code">{first.from}</div>
        </div>
        <div className="bp-mid">
          <div className="bp-dur">{fmtDur(durMin)}</div>
          <div className="bp-track"><span className="bp-plane">{ICON.planeGo}</span></div>
          <div className={`bp-stops${stops ? ' has' : ''}`}>{stopsLabel(stops)}</div>
        </div>
        <div className="bp-end bp-end-r">
          <div className="bp-time">
            {fmtTime(last.arrival)}
            <NextDay days={overnight} arrival={last.arrival} />
          </div>
          <div className="bp-city" title={airportName(last.to)}>{airportName(last.to)}</div>
          <div className="bp-code">{last.to}</div>
        </div>
      </div>
      {stops > 0 && <div className="bp-via">{ICON.clock} {i18n.t('hotelDetail:flightCard.via', { places: vias.join(', '), defaultValue: `Via ${vias.join(', ')}` })}</div>}
    </div>
  );
}

// The per-segment timeline shown when a card is expanded (airline, flight number, each
// leg's own gate times, and the layover between legs).
function JourneyTimeline({ label, legs }) {
  if (!legs?.length) return null;
  return (
    <div className="fd-journey">
      <div className="fd-dir"><span className="fd-dir-label">{dirLabel(label)}</span><span className="fd-dir-date">{fmtDateLong(legs[0].departure)}</span></div>
      {legs.map((leg, i) => (
        <div key={i} className="fd-seg-wrap">
          {i > 0 && (() => {
            const lay = layoverMinutes(legs[i - 1], leg);
            return lay ? <div className="fd-layover">{ICON.clock} {i18n.t('hotelDetail:flightCard.layoverIn', { duration: fmtDur(lay), airport: airportName(leg.from), defaultValue: `${fmtDur(lay)} layover in ${airportName(leg.from)}` })}</div> : null;
          })()}
          <div className="fd-segment">
            <div className="fd-seg-timeline"><div className="fd-dot" /><div className="fd-line" /><div className="fd-dot" /></div>
            <div className="fd-seg-body">
              <div className="fd-seg-row"><span className="fd-seg-airport">{airportName(leg.from)} <em>{leg.from}</em></span><span className="fd-seg-time">{fmtTime(leg.departure)}</span></div>
              <div className="fd-seg-meta"><span className="fd-seg-air"><AirlineMark code={leg.airline} className="fd-seg-mark" />{flightNumber(leg)}</span><span className="fd-seg-dur">{fmtDur(legMinutes(leg))}</span></div>
              <div className="fd-seg-row"><span className="fd-seg-airport">{airportName(leg.to)} <em>{leg.to}</em></span><span className="fd-seg-time">{fmtTime(leg.arrival)}</span></div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ── Flight-filter controls ─────────────────────────────────────────────────────
   Airlines beyond this many hide behind "Show more" — the rail is 250px and a charter
   destination can come back with a dozen carriers. */
const AIRLINES_COLLAPSED = 4;

/* How many flight cards the change-flight modal lists before "Show more flights", and how
   many each press adds (§12B.9, UI-24).

   It was six, chosen so a laptop screen held the whole list without scrolling. The contract
   asks for twenty, and twenty is the better answer for the reason the old number was picked:
   the point of this list is comparison, and six cards out of forty is not a comparison, it is
   a sample. There is no cap on what exists behind it — "Show more" keeps adding twenty. */
const MODAL_PAGE = 20;

/**
 * The ⓘ beside a filter group's title. Native `title` rather than a scripted tooltip: it
 * survives inside the modal's own scroll container, needs no positioning logic, and is
 * already what a keyboard and a screen reader read.
 */
function FilterHint({ text }) {
  return (
    <span className="mf-hint" title={text} aria-label={text} role="img">
      <S size={13} sw={2}><circle cx="12" cy="12" r="10" /><path d="M12 16v-4M12 8h.01" /></S>
    </span>
  );
}

/**
 * Departure-time range — two handles over one track.
 *
 * The bounds are the earliest and latest departure in the RESULT SET, not a decorative
 * 00:00–23:59: a handle dragged into an hour nothing departs in can only empty the list, and
 * seeing the real span is itself the answer to "when do these flights actually leave?".
 *
 * Both inputs sit on top of each other (`.mf-range`, pointer-events on the thumbs only) so
 * neither handle can block the other, and each clamps against its twin so they cannot cross.
 */
/** A direction whose options all leave at the same minute: no range to drag, so its one time. */
function FixedTimeNote({ title, fromLabel, text }) {
  return (
    <div className="modal-filter-group">
      <div className="modal-filter-title">{title}</div>
      {fromLabel && <div className="mf-range-from">{fromLabel}</div>}
      <div className="mf-range-value">{text}</div>
    </div>
  );
}

function TimeRangeFilter({ title, fromLabel, hint, span, value, onChange }) {
  const [from, to] = value;
  const pct = (v) => ((v - span.min) / Math.max(1, span.max - span.min)) * 100;
  const setFrom = (v) => onChange([Math.min(Number(v), to), to]);
  const setTo = (v) => onChange([from, Math.max(Number(v), from)]);
  const touched = from > span.min || to < span.max;

  return (
    <div className="modal-filter-group">
      <div className="modal-filter-title">
        {title}
        <FilterHint text={hint} />
        {touched && (
          <button type="button" className="mf-link" onClick={() => onChange(null)}>{i18n.t('hotelDetail:flightModal.reset', 'Reset')}</button>
        )}
      </div>
      {fromLabel && <div className="mf-range-from">{fromLabel}</div>}
      <div className="mf-range-ends">
        <span>{fmtClock(span.min)}</span>
        <span>{fmtClock(span.max)}</span>
      </div>
      <div className="mf-range-wrap">
        <div className="mf-range-track">
          <div className="mf-range-fill" style={{ left: `${pct(from)}%`, right: `${100 - pct(to)}%` }} />
        </div>
        <input type="range" className="mf-range" min={span.min} max={span.max} step={5}
          value={from} onChange={(e) => setFrom(e.target.value)}
          aria-label={i18n.t('hotelDetail:flightModal.titleEarliest', { title, defaultValue: `${title} — earliest` })} />
        <input type="range" className="mf-range" min={span.min} max={span.max} step={5}
          value={to} onChange={(e) => setTo(e.target.value)}
          aria-label={i18n.t('hotelDetail:flightModal.titleLatest', { title, defaultValue: `${title} — latest` })} />
      </div>
      <div className={`mf-range-value${touched ? ' on' : ''}`}>{fmtClock(from)} – {fmtClock(to)}</div>
    </div>
  );
}

/**
 * One direction as a COLUMN, for the page's headline flight card: the badge and date, then the
 * carrier on its own line, then the route, then what the fare carries.
 *
 * The stacked `Journey` above puts all three on one line, which works in a list of options
 * where the itinerary is scanned. Here there are only two directions and the card is the width
 * of the page, so they sit side by side and each gets room to be read rather than scanned.
 */
/** `compact` puts the carrier on the SAME row as the direction and the date, opposite them.
 *  In a list of a dozen options every row costs a card its place on the screen, and the
 *  carrier is a label there rather than a heading. The page's one headline card keeps the
 *  carrier on a line of its own, where the name is big enough to be read as a heading. */
function JourneyColumn({ dir, legs, compact }) {
  if (!legs?.length) return null;
  const first = legs[0], last = legs[legs.length - 1];
  const durMin = journeyMinutes(legs);
  const stops = legs.length - 1;
  const vias = legs.slice(1).map((l) => airportName(l.from));
  const overnight = dayOffset(first.departure, last.arrival);

  const carrier = (
    <span className={`bp-airrow${compact ? ' bp-airrow-head' : ''}`}>
      <AirlineMark code={first.airline} className="bp-airmark" nameClassName="bp-airname" />
      <span className="bp-flno">{flightNumber(first)}</span>
    </span>
  );

  return (
    <div className={`fc-leg${compact ? ' fc-leg-compact' : ''}`}>
      <div className="bp-jhead">
        <span className="bp-dir">{dir === 'Return' ? ICON.arrowBack : ICON.plane}<span>{dirLabel(dir)}</span></span>
        <span className="bp-jdate">{fmtDateLong(first.departure)}</span>
        {compact && carrier}
      </div>

      {!compact && carrier}

      <div className="bp-route">
        <div className="bp-end">
          <div className="bp-time">{fmtTime(first.departure)}</div>
          <div className="bp-city" title={airportName(first.from)}>{airportName(first.from)}</div>
          <div className="bp-code">{first.from}</div>
        </div>
        <div className="bp-mid">
          <div className="bp-dur">{fmtDur(durMin)}</div>
          <div className="bp-track"><span className="bp-plane">{ICON.planeGo}</span></div>
          <div className={`bp-stops${stops ? ' has' : ''}`}>{stopsLabel(stops)}</div>
        </div>
        <div className="bp-end bp-end-r">
          <div className="bp-time">
            {fmtTime(last.arrival)}
            <NextDay days={overnight} arrival={last.arrival} />
          </div>
          <div className="bp-city" title={airportName(last.to)}>{airportName(last.to)}</div>
          <div className="bp-code">{last.to}</div>
        </div>
      </div>

      {stops > 0 && <div className="bp-via">{ICON.clock} {i18n.t('hotelDetail:flightCard.via', { places: vias.join(', '), defaultValue: `Via ${vias.join(', ')}` })}</div>}
    </div>
  );
}

/* ── Flight details: a dialog with two tabs ─────────────────────────────────────
   "View flight details" used to unfold an accordion under the card, which pushed the page
   around and left the itinerary competing with the card it came from. It is a dialog now, and
   the baggage moved out of the itinerary into a tab of its own: a chip reading "Checked
   baggage 20 kg" beside a route is the shortest possible answer to a question that actually
   has several parts to it.

   WHAT THE SUPPLIER STATES, AND WHAT IT DOES NOT. Airtuerk returns one allowance for the
   FARE — hold weight or pieces, and hand luggage — and nothing per leg, no dimensions, and
   nothing at all about a personal item. So the table prints the fare's allowance against
   every flight in the journey and says so underneath; there is no personal-item column and no
   "40 x 30 x 15", because those would be numbers we invented, and a baggage table is read at
   a check-in desk. */

/** Cabin-bag (overhead locker) cell. The table cell reads "Included / 55 × 40 × 20 cm" —
 *  the design shows the industry-baseline dimension rather than a weight in this column,
 *  since a stated hand-luggage weight is the exception and the standard dimension is what
 *  a traveller reads at the gate. Same reasoning as personalAllowance above. */
const cabinAllowance = (b) => {
  // No airline sells a hold allowance and then refuses a cabin bag; treat any answered fare
  // as having a cabin bag included.
  if (b?.handKg > 0 || (b && (b.checkedKg > 0 || b.checkedPieces > 0))) {
    return { ok: true, main: i18n.t('hotelDetail:baggage.included', 'Included'), sub: '55 x 40 x 20 cm' };
  }
  return { ok: false, main: i18n.t('hotelDetail:baggage.notStated', 'Not stated'), sub: i18n.t('hotelDetail:baggage.airlineRulesApply', 'Airline rules apply') };
};

/**
 * Personal-item (under-seat) cell. Suppliers we sell rarely itemise this — it is a small
 * bag every scheduled airline permits alongside a cabin bag by default. We call it
 * "Included" whenever we have any baggage object at all (i.e. the fare answered), and
 * cap the sub-label at the industry-standard 40 × 30 × 15 cm baseline the design calls
 * for. The dimensions are the IATA baseline, not fare-specific — the note at the foot
 * of the table already reminds the reader that anything beyond the basics is set by the
 * airline.
 */
const personalAllowance = (b) => {
  if (b) return { ok: true, main: i18n.t('hotelDetail:baggage.included', 'Included'), sub: '40 x 30 x 15 cm' };
  return { ok: false, main: i18n.t('hotelDetail:baggage.notStated', 'Not stated'), sub: i18n.t('hotelDetail:baggage.airlineRulesApply', 'Airline rules apply') };
};

/** Hold-baggage cell. Kilos or pieces, whichever the fare is sold in, under "Included" like the
 *  other two columns (Levent, batch 3: one design across all three). */
const checkedAllowance = (b) => {
  if (b?.checkedKg > 0) return { ok: true, main: i18n.t('hotelDetail:baggage.included', 'Included'), sub: `${b.checkedKg} kg` };
  if (b?.checkedPieces > 0) {
    return { ok: true, main: i18n.t('hotelDetail:baggage.included', 'Included'), sub: i18n.t('hotelDetail:baggage.pieces', { count: b.checkedPieces, defaultValue: `${b.checkedPieces} piece${b.checkedPieces === 1 ? '' : 's'}` }) };
  }
  if (b) return { ok: false, main: i18n.t('hotelDetail:baggage.notIncluded', 'Not included'), sub: i18n.t('hotelDetail:baggage.canBeAdded', 'Can be added at booking') };
  return { ok: false, main: i18n.t('hotelDetail:baggage.notStated', 'Not stated'), sub: i18n.t('hotelDetail:baggage.airlineRulesApply', 'Airline rules apply') };
};

/**
 * One pattern in all three columns (Levent, batch 3):
 *   • "✓ Included" (green) / "40 x 30 x 15 cm", "55 x 40 x 20 cm" or "20 kg" (grey)
 *   • "Not stated" / "Not included" (grey) / a short caveat (grey)
 */
const AllowanceCell = ({ ok, main, sub }) => {
  const variant = ok ? 'inc' : 'off';
  return (
    <span className={`fdm-allow fdm-allow-${variant}`}>
      <span className="fdm-allow-main">
        {ok && ICON.check}
        {main}
      </span>
      <em className="fdm-allow-sub">{sub}</em>
    </span>
  );
};

/**
 * One direction of the itinerary, laid out to match the design: the legs sit SIDE BY SIDE
 * inside the direction's card, with a horizontal amber layover pill between them and the
 * airline row printed under each. Rendered vertically before, which read as a list; this
 * reads as a diagram of the trip.
 *
 * The header carries a summary of the fare's baggage on the right — the tab is one click
 * away for the whole table, but a traveller scanning the itinerary should not have to leave
 * this view to know whether a bag is included.
 */
function DetailsJourney({ dir, legs }) {
  if (!legs?.length) return null;
  const direct = legs.length === 1;

  // Column track: one column per leg, with an auto-width layover column wedged between each
  // pair. Handed to the CSS as a CUSTOM PROPERTY rather than as `grid-template-columns`
  // directly, so the narrow-viewport media query can still collapse the row to a single
  // column — an inline `grid-template-columns` would outrank it.
  const cols = ['minmax(0,1fr)', ...legs.slice(1).map(() => 'auto minmax(0,1fr)')].join(' ');

  // Explicit placement, same custom-property trick. Leg i sits in column 2i+1 of row 1; the
  // layover before it in column 2i. Each airline row sits in row 2 under the leg that flew
  // it, spanning that leg's column plus the layover column beside it, so its hairline runs
  // the width of the leg above rather than stopping short of the amber pill.
  const railStyle    = (i) => ({ '--gc': String(2 * i + 1), '--gr': '1', order: 3 * i });
  const layoverStyle = (i) => ({ '--gc': String(2 * i),     '--gr': '1', order: 3 * i - 1 });
  const carrierStyle = (i) => ({
    '--gc': `${2 * i + 1} / ${i === legs.length - 1 ? '-1' : String(2 * i + 3)}`,
    '--gr': '2',
    order: 3 * i + 1,
  });

  const rail = (leg, i) => {
    const overnight = dayOffset(leg.departure, leg.arrival);
    return (
      <div className="fdm-legrail" style={railStyle(i)}>
        <div className="fdm-point">
          <div className="fdm-time">{fmtTime(leg.departure)}</div>
          <div className="fdm-place">{airportName(leg.from)}</div>
          <div className="fdm-code">{leg.from}</div>
        </div>
        <div className="fdm-mid">
          <div className="fdm-dur">{fmtDur(legMinutes(leg))}</div>
          <div className="bp-track"><span className="bp-plane">{ICON.planeGo}</span></div>
          {direct && <div className="fdm-flag">{i18n.t('hotelDetail:flightCard.directFlight', 'Direct flight')}</div>}
        </div>
        <div className="fdm-point">
          <div className="fdm-time">
            {fmtTime(leg.arrival)}
            <NextDay days={overnight} arrival={leg.arrival} />
          </div>
          <div className="fdm-place">{airportName(leg.to)}</div>
          <div className="fdm-code">{leg.to}</div>
        </div>
      </div>
    );
  };

  const carrierInner = (leg) => (
    <>
      <AirlineMark code={leg.airline} className="bp-airmark" nameClassName="bp-airname" />
      <span className="bp-flno">{flightNumber(leg)}</span>
    </>
  );
  const carrier = (leg, i) => (
    <div className="fdm-carrier" style={carrierStyle(i)}>{carrierInner(leg)}</div>
  );

  /* No baggage summary here. It stated the fare's allowance on a tab whose subject is the
     itinerary, on a dialog whose OTHER tab is the allowance in full — weights, pieces,
     per flight. Two answers to one question, the shorter one first. */
  const head = (
    <div className="fdm-jhead">
      <span className="bp-dir">{dir === 'Return' ? ICON.arrowBack : ICON.plane}<span>{dirLabel(dir)}</span></span>
      <span className="fdm-jsep" aria-hidden="true" />
      <span className="fdm-jdate">{fmtDateLong(legs[0].departure)}</span>
      {/* One leg, one carrier: it belongs on the head row, opposite the date, where it is a
          label for the journey rather than a fourth column of the times. */}
      {direct && <div className="fdm-carrier fdm-carrier-head">{carrierInner(legs[0])}</div>}
    </div>
  );

  // A direct flight has one leg and no layover, so the times keep the whole width and the
  // carrier rides the head row. Anything with a connection has to stack — rails across the
  // top, then one airline row per leg beneath, because each leg has its own carrier.
  if (direct) {
    return (
      <div className="fdm-journey">
        {head}
        <div className="fdm-legrow fdm-legrow-direct">
          {rail(legs[0], 0)}
        </div>
      </div>
    );
  }

  return (
    <div className="fdm-journey">
      {head}
      <div className="fdm-legrow" style={{ '--fdm-cols': cols }}>
        {legs.map((leg, i) => {
          const lay = i > 0 ? layoverMinutes(legs[i - 1], leg) : null;
          return (
            <Fragment key={`${leg.flightNumber || 'leg'}-${i}`}>
              {lay != null && (
                <div className="fdm-layover" style={layoverStyle(i)}>
                  {ICON.clock}
                  <span>
                    <b>{i18n.t('hotelDetail:flightCard.layoverDuration', { duration: fmtDur(lay), defaultValue: `${fmtDur(lay)} layover` })}</b>
                    <em>{airportName(leg.from)} ({leg.from})</em>
                  </span>
                </div>
              )}
              {rail(leg, i)}
            </Fragment>
          );
        })}
        {legs.map((leg, i) => (
          <Fragment key={`carrier-${leg.flightNumber || 'leg'}-${i}`}>{carrier(leg, i)}</Fragment>
        ))}
      </div>
    </div>
  );
}

function BaggageTable({ dir, legs, baggage }) {
  if (!legs?.length) return null;
  const personal = personalAllowance(baggage);
  const cabin = cabinAllowance(baggage);
  const checked = checkedAllowance(baggage);
  return (
    <div className="fdm-bagblock">
      <div className="fdm-jhead">
        <span className="bp-dir">{dir === 'Return' ? ICON.arrowBack : ICON.plane}<span>{dirLabel(dir)}</span></span>
        <span className="fdm-jsep" aria-hidden="true" />
        <span className="fdm-jdate">{fmtDateLong(legs[0].departure)}</span>
      </div>
      <div className="fdm-tablewrap">
        <table className="fdm-table">
          <thead>
            <tr>
              <th>{i18n.t('hotelDetail:flightCard.flight', 'Flight')}</th>
              <th>{i18n.t('hotelDetail:flightCard.airline', 'Airline')}</th>
              <th>{i18n.t('hotelDetail:flightCard.route', 'Route')}</th>
              <th><span className="fdm-th">{ICON.bag}<b>{i18n.t('hotelDetail:baggage.personalItem', 'Personal item')}</b><em>{i18n.t('hotelDetail:baggage.underSeat', 'under seat')}</em></span></th>
              <th><span className="fdm-th">{ICON.bag}<b>{i18n.t('hotelDetail:baggage.cabinBag', 'Cabin bag')}</b><em>{i18n.t('hotelDetail:baggage.overheadLocker', 'overhead locker')}</em></span></th>
              <th><span className="fdm-th">{ICON.checkedBag}<b>{i18n.t('hotelDetail:baggage.checkedBaggage', 'Checked baggage')}</b><em>{i18n.t('hotelDetail:baggage.holdLuggage', 'hold luggage')}</em></span></th>
            </tr>
          </thead>
          <tbody>
            {legs.map((leg, i) => (
              <tr key={`${leg.flightNumber || i}-${i}`}>
                <td className="fdm-td-flno">{flightNumber(leg)}</td>
                <td>
                  <span className="fdm-td-air">
                    <AirlineMark code={leg.airline} className="bp-airmark" nameClassName="bp-airname" />
                  </span>
                </td>
                <td className="fdm-td-route">
                  {airportName(leg.from)} ({leg.from}) <span className="fdm-arrow">→</span> {airportName(leg.to)} ({leg.to})
                </td>
                <td><AllowanceCell {...personal} /></td>
                <td><AllowanceCell {...cabin} /></td>
                <td><AllowanceCell {...checked} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * "Read more" on the Information section (Levent, 5 Dec 2026): the full description and, once a
 * rate is checked, the hotel's important information and the rate's remarks, which used to sit
 * between the price details and the total. Portalled to <body> like the flight details dialog,
 * for the same reason (a transformed ancestor would trap position:fixed).
 */
export function HotelAboutModal({ title, description, rateLabel = '', children = null, onClose }) {
  const { t } = useTranslation('hotelDetail');
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  const boxRef = useRef(null);
  useDialogFocus(boxRef, true, { onClose });
  return createPortal((
    <div className="modal-overlay show fdm-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} className="fdm about-dlg" role="dialog" aria-modal="true" aria-labelledby="about-dlg-title">
        <div className="fdm-head">
          <div className="fdm-title" id="about-dlg-title">{title}</div>
          <button className="modal-close" onClick={onClose} aria-label={t('actions.close', 'Close')}>
            <S sw={2.5}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>
          </button>
        </div>
        <div className="about-dlg-body">
          {description && <div className="about-dlg-desc">{description}</div>}
          {children && (
            <div className="about-dlg-rate">
              {rateLabel && <div className="about-dlg-rate-label">{t('info.forSelectedRoom', { room: rateLabel, defaultValue: 'For your selected room: {{room}}' })}</div>}
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  ), document.body);
}

/**
 * The dialog itself. `flight` carries the legs and the fare's single baggage allowance.
 *
 * Exported for its own test: reaching it through the page means standing up the whole live
 * availability flow first, which tests neither the itinerary layout nor the baggage table.
 */
export function FlightDetailsModal({ flight, onClose }) {
  const [tab, setTab] = useState('info');
  const out = flight?.outLegs || [];
  const ret = flight?.retLegs || [];

  // A dialog over a scrolling page has to hold the page still underneath it, and Escape has
  // to close it — this is the only way out other than the two buttons.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);
  const boxRef = useRef(null);
  useDialogFocus(boxRef, true, { onClose });

  // PORTALLED TO THE BODY, and it has to be. Rendered where it sits in the tree it was a
  // descendant of .flight-card (overflow:hidden, which clipped it) inside .flight-section and
  // .tp, both of which carry a transform — and a transformed ancestor becomes the containing
  // block for position:fixed, so "cover the viewport" instead meant "cover the card". The
  // dialog measured 947x738 at y=1995 on a 1440x950 screen, with its own scrollbar, looking
  // like a panel trapped in a box. Nothing in the page can clip it from here.
  return createPortal((
    <div className="modal-overlay show fdm-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={boxRef} className="fdm" role="dialog" aria-modal="true" aria-label={i18n.t('hotelDetail:flightCard.flightDetails', 'Flight details')}>
        <div className="fdm-head">
          <div>
            <div className="fdm-title">{i18n.t('hotelDetail:flightCard.flightDetails', 'Flight details')}</div>
            <div className="fdm-sub">
              {ret.length ? i18n.t('hotelDetail:flightCard.selectedOutboundAndReturn', 'Your selected outbound and return') : i18n.t('hotelDetail:flightCard.selectedFlight', 'Your selected flight')}
            </div>
          </div>
          <button className="modal-close" onClick={onClose} aria-label={i18n.t('hotelDetail:actions.close', 'Close')}>
            <S sw={2.5}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>
          </button>
        </div>

        <div className="fdm-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'info'}
            className={`fdm-tab${tab === 'info' ? ' on' : ''}`} onClick={() => setTab('info')}>
            {ICON.plane}{i18n.t('hotelDetail:flightCard.flightDetails', 'Flight details')}
          </button>
          <button type="button" role="tab" aria-selected={tab === 'bags'}
            className={`fdm-tab${tab === 'bags' ? ' on' : ''}`} onClick={() => setTab('bags')}>
            {ICON.checkedBag}{i18n.t('hotelDetail:flightCard.baggage', 'Baggage')}
          </button>
        </div>

        <div className="fdm-body">
          {tab === 'info' ? (
            <>
              <DetailsJourney dir="Outbound" legs={out} />
              <DetailsJourney dir="Return" legs={ret} />
            </>
          ) : (
            <>
              <BaggageTable dir="Outbound" legs={out} baggage={flight?.baggage} />
              <BaggageTable dir="Return" legs={ret} baggage={flight?.baggage} />
            </>
          )}
        </div>

        {/* The caveat belongs with the way out, not at the end of a scrolling body where it
            scrolls past the thing it qualifies. One footer row: what to know, then Close. */}
        <div className="fdm-foot">
          <div className="fdm-note">
            {ICON.info}
            <span>
              {tab === 'info'
                ? i18n.t('hotelDetail:flightCard.timesLocalNote', 'Times are shown in local time. Flight durations include estimated taxi and boarding times.')
                : i18n.t('hotelDetail:flightCard.baggagePerPassengerNote', "Baggage allowance is per passenger and per direction. For more details, please check the airline's conditions.")}
            </span>
          </div>
          <button type="button" className="fdm-close-btn" onClick={onClose}>{i18n.t('hotelDetail:actions.close', 'Close')}</button>
        </div>
      </div>
    </div>
  ), document.body);
}

/* ── Loading skeletons ──────────────────────────────────────────────────────────
   Each one mirrors the real card's geometry, so the block doesn't jump when the data
   lands. A shared `.sk-sh` shimmer drives the sweep; `aria-busy` + a visually-hidden
   caption keep the wait announced to a screen reader instead of silently blank. */
const Sk = ({ w, h = 12, r = 6, style }) => (
  <span className="sk-sh" style={{ width: w, height: h, borderRadius: r, ...style }} />
);

function FlightCardSkeleton() {
  return (
    <div className="flight-card sk-card" aria-hidden="true">
      {[0, 1].map((k) => (
        <div key={k}>
          {k === 1 && <div className="bp-tear" />}
          <div className="bp-journey">
            <div className="bp-jhead"><Sk w={86} h={20} r={999} /><Sk w={110} /><span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}><Sk w={23} h={23} r={7} /><Sk w={92} /></span></div>
            <div className="bp-route">
              <div><Sk w={78} h={26} r={8} /><Sk w={64} style={{ marginTop: 8 }} /></div>
              <div className="bp-mid"><Sk w={52} h={10} /><Sk w="100%" h={2} r={2} /><Sk w={44} h={10} /></div>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}><Sk w={78} h={26} r={8} /><Sk w={64} style={{ marginTop: 8 }} /></div>
            </div>
          </div>
        </div>
      ))}
      <div className="bp-incl">{[74, 104, 92, 88].map((w, i) => <Sk key={i} w={w} h={26} r={999} />)}</div>
      <div className="flight-bottom"><Sk w={132} h={30} r={999} /><span style={{ display: 'flex', gap: 10, alignItems: 'center' }}><Sk w={62} h={20} /><Sk w={84} h={32} r={999} /></span></div>
    </div>
  );
}

/**
 * Rooms are the one wait on this page that is genuinely slow — a live round-trip to the supplier,
 * seconds not milliseconds. Three grey card outlines held that wait silently, and a shimmer that
 * long stops reading as "loading" and starts reading as "broken": nothing on screen ever said
 * what was happening or that it was still happening.
 *
 * So the rooms get a named wait instead of a skeleton. The doors fill left-to-right on a loop, so
 * there is always visible forward motion, and the caption cycles through what is actually going on
 * — purely in CSS, so a slow supplier costs no timers and no re-renders.
 */
function RoomsLoading() {
  return (
    <div className="rooms-loading" role="status" aria-busy="true">
      <span className="sr-only">{i18n.t('hotelDetail:rooms.checkingLiveAvailabilitySr', 'Checking live room availability…')}</span>
      <div className="rl-head" aria-hidden="true">
        <span className="rl-badge">{ICON.bed}</span>
        <div className="rl-copy">
          <div className="rl-title">{i18n.t('hotelDetail:rooms.findingYourRooms', 'Finding your rooms')}<i className="rl-dot" /><i className="rl-dot" /><i className="rl-dot" /></div>
          {/* Stacked and cross-faded on one 10.5s loop; the box is sized by the first line so the
              others can sit on top of it without the card changing height mid-wait. */}
          <div className="rl-lines">
            <span>{i18n.t('hotelDetail:rooms.knockingOnDoor', "Knocking on the hotel's door")}</span>
            <span>{i18n.t('hotelDetail:rooms.readingRates', "Reading back today's live rates")}</span>
            <span>{i18n.t('hotelDetail:rooms.sortingBoards', 'Sorting the boards, cheapest first')}</span>
          </div>
        </div>
      </div>
      <div className="rl-doors" aria-hidden="true">
        {[0, 1, 2, 3].map((d) => <span key={d} className="rl-door" style={{ '--d': d }} />)}
      </div>
    </div>
  );
}

/* While a section is loading it shows ONLY its placeholders — no heading, no status line.
   The shapes already say "something is coming"; the extra "Checking live room availability…"
   line and the step heading above it were three separate things all announcing the same wait,
   and with three sections loading at once the page read as a stack of status messages.
   The label stays for screen readers via .sr-only — visually silent, still announced, since
   removing it would leave a non-sighted user with no signal at all. */
function SkeletonBlock({ label, children }) {
  return (
    <div className="sk-wrap" role="status" aria-busy="true">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/**
 * `banner` turns the card into the page's ONE headline flight: a titled blue band across the
 * top saying which fare this is and why it was chosen. Only the on-page card passes it — the
 * modal lists many cards and a banner on each would be noise, so there it stays undefined and
 * the card renders exactly as before.
 *
 * A banner also suppresses the green `cheapest` frame, because the band already says in words
 * what the frame said in colour, and both at once made the card shout twice.
 */
function FlightCard({ f, selected, cheapest, banner, option, onSelect, onChange, changeLabel }) {
  const [expanded, setExpanded] = useState(false);
  // The headline card opens the details as a DIALOG; the list cards inside the change-flight
  // modal keep the inline accordion, because a dialog on top of a dialog is a trap.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const out = f.outLegs || [];
  const ret = f.retLegs || [];
  const hasDetails = out.length > 0;
  const fareIncludes = fareInclusions(f.baggage);

  const detailsBtn = (
    <button className="flight-details-btn" onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }} disabled={!hasDetails}>
      {expanded ? i18n.t('hotelDetail:flightCard.hideFlightDetails', 'Hide flight details') : i18n.t('hotelDetail:flightCard.viewFlightDetails', 'View flight details')}
      <S size={13} sw={2.4} className={expanded ? 'fdb-caret up' : 'fdb-caret'}><path d="M6 9l6 6 6-6" /></S>
    </button>
  );

  // ── The page's ONE headline flight ──
  //
  // A heading, not a banner. The card used to open with a solid blue band carrying a pill, a
  // sentence and a white note box: three levels of emphasis competing inside 90px, on a colour
  // that forced every grey in it to be invented again. It reads as a section now — a small
  // badge saying WHY this flight, the heading, one grey line under it — and the "Selected"
  // confirmation sits top right where a status belongs rather than at the foot of the card.
  //
  // Two directions side by side because there are only ever two of them here and the card is
  // the full width of the page: each direction gets its own bordered panel, its own carrier
  // line and its own allowance, instead of being scanned as a list.
  if (banner) {
    return (
      <div className={`flight-card bannered${expanded ? ' expanded' : ''}`}>
        <div className="fc-banner">
          <div className="fc-banner-main">
            {banner.badge && (
              <div className="fc-banner-pill">{ICON.spark}<span>{banner.badge}</span></div>
            )}
            <div className="fc-banner-title">{banner.title}</div>
            <div className="fc-banner-sub">{banner.sub}</div>
            {banner.note && (
              <div className="fc-banner-note">{ICON.info}<span>{banner.note}</span></div>
            )}
          </div>
          <div className="flight-selected-badge fc-selected-lg">{ICON.check} {i18n.t('hotelDetail:flightCard.selected', 'Selected')}</div>
        </div>

        {/* One column per direction. A one-way has no second column to fill, so the outbound
            takes the whole width rather than leaving half the card blank. */}
        {/* No allowance chips here. They repeated the same two lines under both directions —
            the allowance is a term of the FARE, not of a leg — and the Baggage tab of the
            details dialog answers the question properly, with weights and pieces. */}
        <div className={`fc-legs${ret.length ? '' : ' fc-legs-one'}`}>
          <JourneyColumn dir="Outbound" legs={out} />
          {ret.length > 0 && <JourneyColumn dir="Return" legs={ret} />}
        </div>

        {/* The three things left to do with a flight you have been given: look at it, swap it,
            or read the small print about what the price covers. The fare itself is not repeated
            here — the holiday's price is stated above the card and again at the overview, and a
            third number in between only invited the traveller to check whether they matched. */}
        <div className="flight-bottom">
          <button className="flight-details-btn" onClick={() => setDetailsOpen(true)} disabled={!hasDetails}>
            {ICON.doc}
            {i18n.t('hotelDetail:flightCard.viewFlightDetails', 'View flight details')}
            <S size={13} sw={2.4} className="fdb-caret"><path d="M6 9l6 6 6-6" /></S>
          </button>
          {onChange && (
            <button type="button" className="fc-change" onClick={onChange}>
              {ICON.swap}
              <span>{changeLabel}</span>
            </button>
          )}
        </div>

        {f.warning && <div className="flight-warning">{ICON.warn} {f.warning}</div>}
        {detailsOpen && <FlightDetailsModal flight={f} onClose={() => setDetailsOpen(false)} />}
      </div>
    );
  }

  // ── The modal's layout: the two directions side by side, one price rail on the right ──
  //
  // The itinerary is the SAME column pair the page's headline card uses — outbound left,
  // return right, a hairline between them — rather than the stacked Journey pair this card
  // used to carry. Stacked, one option ran to nearly 500px and two cards would not fit on a
  // laptop screen at once, which is fatal in a list whose whole purpose is comparison: you
  // cannot compare what you cannot see together. Side by side the card is roughly half as
  // tall and three fit in the same space.
  //
  // The rail answers the only question this list asks — "what does switching to this one
  // cost me?" — and answers it PER PERSON first, because that is the figure a traveller
  // holds in their head. The package figure and the whole-party fare stay underneath as
  // fine print, so nothing is hidden and nothing shouts twice.
  if (option) {
    const { perPerson } = option;   // € each, against the flight marked as selected
    // The same flights are sold as two fares, with and without checked baggage: without this line
    // they looked like one flight at two prices (Kempinski The Dome, XQ 553/550; Levent, 24 Dec 2026).
    const allowance = checkedAllowance(f.baggage);
    const bagText = allowance.ok
      ? i18n.t('hotelDetail:flightCard.withCheckedBag', { amount: allowance.sub, defaultValue: `${allowance.sub} checked baggage` })
      : f.baggage ? i18n.t('hotelDetail:flightCard.noCheckedBag', 'No checked baggage')
        : i18n.t('hotelDetail:flightCard.checkedBagNotStated', 'Checked baggage not stated');
    // Compact (Price Display brief): a per-head share keeps its cents when it has them (€ 2,25),
    // a whole euro shows none (€ 2); never rounded to the euro, so it adds up against the package.
    const money = (n) => moneyCompact(Math.abs(n));
    return (
      <div className={`flight-card option${selected ? ' selected' : ''}${cheapest && !selected ? ' cheapest' : ''}${expanded ? ' expanded' : ''}`}>
        <div className="fc-split">
          <div className="fc-main">
            {/* No allowance row and no status strip. Both said the same thing on every card
                in the list — the allowance is a term of the fare, and "Alternative flight"
                is what a card in a list of alternatives already is — and between them they
                cost two rows on each of a dozen options, which is two rows of the screen
                this list needs for comparing. */}
            <div className={`fc-legs${ret.length ? '' : ' fc-legs-one'}`}>
              <JourneyColumn dir="Outbound" legs={out} compact />
              {ret.length > 0 && <JourneyColumn dir="Return" legs={ret} compact />}
            </div>
          </div>

          {/* The rail asks and answers the list's one question — "what does switching to
              this one cost me?" — and then offers the switch. Per person, because that is
              the figure a traveller holds in their head; the whole-party fare is the same
              fact multiplied, and the note above the list already says taxes are in. */}
          <div className="fc-rail">
            {selected ? (
              <div className="flight-selected-badge">{ICON.check} {i18n.t('hotelDetail:flightCard.selected', 'Selected')}</div>
            ) : (
              <button
                type="button" className="fc-pick" role="radio" aria-checked="false"
                onClick={onSelect}
                aria-label={perPerson == null || perPerson === 0
                  ? i18n.t('hotelDetail:flightCard.selectThisFlight', 'Select this flight')
                  : i18n.t('hotelDetail:flightCard.selectThisFlightDelta', { sign: perPerson > 0 ? i18n.t('hotelDetail:flightCard.plus', 'plus') : i18n.t('hotelDetail:flightCard.minus', 'minus'), amount: money(perPerson), defaultValue: `Select this flight, ${perPerson > 0 ? 'plus' : 'minus'} ${money(perPerson)} per person` })}
              >
                {f.delta === 0 && <span className="fc-best">{ICON.spark} {i18n.t('hotelDetail:flightCard.lowestFare', 'Lowest fare')}</span>}
                {perPerson != null && (
                  <span className={`fc-swing${perPerson === 0 ? ' same' : perPerson > 0 ? ' up' : ' down'}`}>
                    {perPerson === 0
                      ? <b>{i18n.t('hotelDetail:flightCard.samePrice', 'Same price')}</b>
                      : <b>{moneyCompact(perPerson, { sign: true })}</b>}
                  </span>
                )}
                <span className="fc-swing-cap">{perPerson == null ? i18n.t('hotelDetail:rooms.checkPrice', 'Check price') : i18n.t('hotelDetail:flightCard.perPerson', 'per person')}</span>
                <span className="fc-radio" aria-hidden="true" />
              </button>
            )}
            <span className={`fc-bag${allowance.ok ? ' in' : ''}`}>{ICON.checkedBag}<span>{bagText}</span></span>
            {detailsBtn}
          </div>
        </div>

        {f.warning && <div className="flight-warning">{ICON.warn} {f.warning}</div>}
        {expanded && hasDetails && (
          <div className="fd-panel">
            <div className="fd-journeys">
              <JourneyTimeline label="Outbound" legs={out} />
              <JourneyTimeline label="Return" legs={ret} />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    // Green is this page's SELECTED colour — it is what the chosen room wears, and what the
    // "Selected" badge on this very card has always been. So the green frame follows
    // `selected`, and exactly one card can hold it at a time.
    //
    // `cheapest` used to draw that green frame independently, which meant the cheapest fare
    // sat in green whether or not it was chosen: pick any other flight and two cards were lit
    // at once, the green one on a flight the traveller had just moved away from. It now marks
    // the best price in BLUE, and steps aside entirely on the selected card — the fare is
    // still named in words by the "Lowest fare" chip, which is the honest place for it.
    <div className={`flight-card${banner ? ' bannered' : ''}${selected ? ' selected' : ''}${cheapest && !selected && !banner ? ' cheapest' : ''}${expanded ? ' expanded' : ''}`}>
      {banner && (
        <div className="fc-banner">
          <div className="fc-banner-main">
            <div className="fc-banner-title">{banner.title}</div>
            <div className="fc-banner-sub">{banner.sub}</div>
          </div>
          {banner.note && (
            <div className="fc-banner-note">{ICON.info}<span>{banner.note}</span></div>
          )}
        </div>
      )}
      <div className="bp-body">
        <Journey dir="Outbound" legs={out} />
        {ret.length > 0 && (<><div className="bp-tear" /><Journey dir="Return" legs={ret} /></>)}
      </div>

      {/* What this fare ACTUALLY includes, from the supplier's own allowance.
          This strip used to be a fixed four — "Cabin bag · Checked baggage · Meal on board ·
          Seat included" — printed identically on every fare, which told travellers a
          hand-luggage-only fare included a checked bag and a meal. Baggage allowance is a term
          of the airline's contract, not decoration.
          Airtuerk returns `baggage` in KILOS and `baggagePiece` as a count; 0 means not
          included. It sends no meal or seat field at all, so those two claims are gone rather
          than guessed. When the supplier tells us nothing the strip renders nothing — silence
          is honest, an unearned tick is not. */}
      {fareIncludes.length > 0 && (
        <div className="bp-incl" aria-label={i18n.t('hotelDetail:flightCard.includedInFare', 'Included in this fare')}>
          {fareIncludes.map((x) => (
            <span key={x.label} className={`bp-chip${x.ok ? ' bp-chip-inc' : ''}`}>{x.icon}{x.label}</span>
          ))}
        </div>
      )}

      <div className="flight-bottom">
        <button className="flight-details-btn" onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }} disabled={!hasDetails}>
          {expanded ? i18n.t('hotelDetail:flightCard.hideFlightDetails', 'Hide flight details') : i18n.t('hotelDetail:flightCard.viewFlightDetails', 'View flight details')}
        </button>
        <div className="bp-buy">
          <div className="bp-price">
            {f.price != null && <b className="live-price">{moneyCompact(f.price)}</b>}
            {/* WHO the figure covers. A fare this size is read as per person by anyone who
                doesn't ask, and being wrong about that on the way into a checkout is the
                expensive kind of wrong. */}
            {f.price != null && <span className="bp-price-cap">{i18n.t('hotelDetail:flightCard.totalAllTravellers', 'Total for all travellers')}</span>}
            {/* What this fare costs ON TOP of the cheapest one on offer. Absolute prices are
                hard to rank at a glance when every card reads "€1,969"; the gap is the number
                the traveller is actually deciding on. `delta === 0` is the cheapest itself.
                Suppressed under a banner, which already names the fare in words. */}
            {!banner && f.delta === 0 && <span className="bp-delta bp-delta-best">{ICON.spark} {i18n.t('hotelDetail:flightCard.lowestFare', 'Lowest fare')}</span>}
            {f.delta > 0 && <span className="bp-delta">{moneyCompact(Math.round(f.delta), { sign: true })}</span>}
          </div>
          <span className="flight-incl">{ICON.check} {i18n.t('hotelDetail:flightCard.allInFare', 'All-in fare')}</span>
          {selected
            ? <div className="flight-selected-badge">{ICON.check} {i18n.t('hotelDetail:flightCard.selected', 'Selected')}</div>
            : <button className="flight-select-btn" onClick={onSelect}>{i18n.t('hotelDetail:flightCard.select', 'Select')}</button>}
        </div>
      </div>
      {f.warning && <div className="flight-warning">{ICON.warn} {f.warning}</div>}

      {expanded && hasDetails && (
        <div className="fd-panel">
          <div className="fd-journeys">
            <JourneyTimeline label="Outbound" legs={out} />
            <JourneyTimeline label="Return" legs={ret} />
          </div>
        </div>
      )}
    </div>
  );
}

// The TripAdvisor rating, shown in the hero next to the star rating. `review` is the
// normalised shape from the availability API — { rate, count, type, outOf } — or null, in
// which case the badge renders nothing at all (an unrated hotel shows no empty widget).
//
// The rating is drawn as five circles filled proportionally to `rate/outOf` (TripAdvisor's own
// convention), with the numeric score and, when we have it, the review count. `count === 0`
// means "rated, but the count wasn't returned" — we show the score without a misleading "0".
function GuestRating({ review }) {
  const r = formatReview(review);
  if (!r) return null;
  // The band drives the colour, so the badge can never celebrate a score its own word calls
  // "Fair". `title` keeps the full sentence available to screen readers and on hover.
  return (
    <span className={`sd-rating sd-rating-${scoreBand(r.score)}`} title={r.title}>
      <span className="sd-rating-badge">
        {r.score}<span className="sd-rating-outof">/{r.outOf}</span>
      </span>
      {/* Two lines, nothing else. A proportional meter lived here briefly and was a mistake:
          in a flex column it stretched to the width of the review-count line, so it read as a
          stray rule floating between the verdict and the source rather than as a scale. */}
      <span className="sd-rating-body">
        <span className="sd-rating-word">{scoreWord(r.score)}</span>
        <span className="sd-rating-meta">
          <span className="sd-rating-src">{r.label}</span>
          {r.count > 0 && <span className="sd-rating-count">{r.count.toLocaleString('en-GB')} reviews</span>}
        </span>
      </span>
    </span>
  );
}

// A mosaic tile. HotelImg already steps down through the smaller CDN sizes; when even the
// last one fails the tile used to `display:none` itself and leave a navy gap in the hero —
// now it swaps in the illustrated fallback, so the mosaic keeps its five-tile composition.
// `onFail` tells the page which sources are dead, so a hotel whose WHOLE set 404s (they
// exist: 18684 carries 31 rows and the CDN serves none of them) collapses to one panel
// instead of five near-identical illustrations.
function HeroPhoto({ src, seed, onFail, ...rest }) {
  // Derive-during-render (same pattern as HotelImg): a new src un-breaks the tile without
  // an effect and its extra render pass.
  const [broken, setBroken] = useState({ src, failed: false });
  const failed = broken.src === src && broken.failed;
  if (broken.src !== src) setBroken({ src, failed: false });

  if (!src || failed) return <HotelPhotoFallback variant="tile" seed={seed} />;
  return <HotelImg src={src} onError={() => { setBroken({ src, failed: true }); onFail?.(src); }} {...rest} />;
}

export default function HotelDetail() {
  const { t } = useTranslation('hotelDetail');
  /**
   * Two routes reach this page and only one of them has the code in the URL.
   *
   * /hotel/:hotelCode is the original handle and still supplies it as a param. The permanent
   * SEO URL /hotel/turkije/antalya/monart-city (SEO Master §5) ends in a NAME slug, so
   * `SeoLanding` resolves that slug to a code server-side and provides it through context.
   * Nothing else about this page changes: it is the same page at a readable address, which
   * is what §8's "maximum one canonical hotel SEO page" requires.
   */
  const { hotelCode: paramHotelCode } = useParams();
  const seoHotelCode = useSeoHotelCode();
  const hotelCode = paramHotelCode || seoHotelCode;

  /**
   * The Intro and Main Content an author wrote for this hotel in CMS -> SEO Pages
   * (08.21.09 V1.0). Null when nothing is written, and then no block is rendered.
   */
  const seoBlock = useHotelSeoContent(hotelCode);
  // The resolver's whole answer (permanent URL, title, description): the tab title and the
  // canonical follow it (08.21 §3).
  const seoPage = useHotelSeoPage(hotelCode);
  const { state } = useLocation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const pageRef = useRef(null);
  // Back from the checkout: the selection as it was handed over (selectionRestore.js), read once
  // when the page opens. `live` is null when there is none or it is too old to quote.
  const [restored] = useState(() => readRestore(state, hotelCode));
  const restoredLive = restored?.live || null;
  useEffect(() => { if (restored) consumeRestore(); }, [restored]);

  // The results card opens this page in a NEW TAB, which cannot carry react-router's
  // in-memory `state` — so every field falls back to a URL query param. `qp` reads those.
  const qp = (key) => searchParams.get(key) || '';

  // `live=1` — opened from an "on request" results card. The price cache has NO price for this
  // hotel on these dates (that is precisely why the card carried no figure), so the calendar
  // call would only learn what the results page already knows. It is skipped, and the page goes
  // straight to the live check. See `liveOnly` for the other way into the same layout.
  const urlLive = searchParams.get('live') === '1';

  // Hotel identity: from the clicked card when navigating in-app, else rebuilt from the URL.
  const hotel = state?.hotel || {
    hotelCode,
    name:        qp('name'),
    img:         qp('img'),
    loc:         qp('loc'),
    stars:       qp('stars'),
    currency:    qp('currency'),
    totalAmount: Number(qp('total')) || undefined,
  };

  // Full content record (images, description, facilities). Handed over in-app; when the page
  // is opened cold we fetch it ourselves so the gallery/description are real, not the demo set.
  const [fetchedInfo, setFetchedInfo] = useState(null);
  // Whether that fetch has finished (either way). The hero needs it to tell "no photos yet,
  // still loading" from "this hotel genuinely has none" — the first shows a skeleton, the
  // second the illustrated fallback, and flashing the fallback mid-load would look broken.
  const [infoSettled, setInfoSettled] = useState(!!state?.info || !hotelCode);
  useEffect(() => {
    if (state?.info || !hotelCode) return;
    let cancelled = false;
    // The request may already be on its way: started at boot from the code in the page head
    // (hotelRecord.js), so the name, location and photos no longer wait for the SEO resolve.
    takeHotelRecord(hotelCode)
      .then((rec) => { if (cancelled) return; if (rec) setFetchedInfo(rec); setInfoSettled(true); })
      .catch(() => { if (!cancelled) setInfoSettled(true); /* keep whatever the URL gave us */ });
    return () => { cancelled = true; };
  }, [hotelCode, state?.info]);
  const info = state?.info || fetchedInfo;
  // Switched OFF in the admin — the hotel itself, or its zone, destination or country (Levent,
  // 8 Oct 2026). No price check, no booking: the page says so and nothing more. The backend
  // refuses the live check and the booking for it as well.
  // Named hotelOff, never `unavailable`: that name is the availability-state builder imported
  // above, and shadowing it broke every sold-out day on this page (8 Oct 2026).
  const hotelOff = info?.active === false;
  // Hotel prose in the traveller's language. Falls back to English when Hotelbeds has no Dutch
  // text for a property, which is better than an empty About block.
  // Without its check-in / check-out sentence (batch 4): the times are shown once, in "Hotel at a
  // glance", from the structured data the description sometimes contradicts.
  const description = useMemo(
    () => withoutCheckTimeSentences(localizedDescription(info, i18n.language)),
    [info, i18n.language],
  );

  // Header / booking facts, preferring the richest source available.
  // The REAL name from the hotel-info record (bulk) wins over the carried-in name, because the
  // price cache often has no hotelName and the card then passes a "Hotel {code}" placeholder —
  // which must never override the actual name once the info loads.
  const carriedName = hotel?.name && !/^Hotel\s+\d+$/i.test(hotel.name.trim()) ? hotel.name.trim() : '';
  // Never the hotel code (it flashed in the title until the info loaded, 7 Oct 2026): while the
  // record loads the title and breadcrumb show a skeleton; a hotel without one is named neutrally.
  const realName = info?.name?.trim() || carriedName;
  const nameLoading = !realName && !infoSettled;
  const hotelName = realName || t('hotelNameUnavailable', 'Hotel');
  // Never invent a rating: unknown star data renders NO stars (the old `|| 5`
  // fallback showed budget hotels as "5-star").
  const stars = Number(hotel?.stars) || Number(info?.stars) || 0;
  // Star (hotel) vs key (apartment) rating. Apartments are rated in keys, not stars — the bulk
  // info record carries the kind; fall back to a star rating from the star count.
  const dispRating = info?.rating || (stars > 0 ? { kind: 'star', value: stars } : null);
  // Prefer the clean geo city (info.cityName) over the raw supplier text (info.city) and over
  // hotel.loc — the latter is the SEARCH SCOPE label (e.g. "Costa del Sol" for a multi-city
  // search), not necessarily this hotel's own city.
  // Empty until the record arrives: a placeholder place name ("Greece, Zakynthos") showed on
  // every hotel while it loaded.
  const locLabel = localLabel(info?.cityName || info?.city || hotel?.loc || '');
  // The hotel's district ("Gumbet", "Taksim"), shown next to the city — skipped when it just
  // repeats the city name.
  const zoneLabel = info?.zoneName && info.zoneName.toLowerCase() !== String(locLabel).toLowerCase()
    ? localLabel(info.zoneName)
    : '';
  // The tab title, description and canonical of THIS hotel, rewritten whenever the hotel changes
  // (08.21 §3: the tab kept the first hotel's name after opening a second). The place and the
  // Dutch description are the ones the server writes into the HTML, so a crawler and the tab read
  // the same words.
  // Its hreflang and share card too, the hotel's first photo making the card (the hero's, as
  // `images` below picks it).
  useHotelHead({
    hotelCode,
    name: realName,
    place: hotelPlace({ zoneName: info?.zoneName, city: info?.cityName || info?.city || hotel?.loc }),
    stars: Number(hotel?.stars) || Number(info?.stars) || 0,
    blurb: localizedDescription(info, 'nl'),
    image: hotelGallery(info?.images).photos[0]?.url || (typeof hotel?.img === 'string' ? hotel.img : null),
    seoPage,
  });
  // Holiday overview (Levent, batch 3): "Turkse Riviera · Turkije", the country in the page's
  // language from its ISO code; left off when unknown or when it would repeat the destination.
  // The hotel record names the country as `countryCode` (Hotelbeds' ISO-2, "TR"); `countryIso`
  // is read first for the results-page handoff.
  const countryLabel = countryName(info?.countryIso || info?.countryCode, String(i18n.language || 'nl').slice(0, 2), '');
  const overviewLoc = countryLabel && countryLabel.toLowerCase() !== String(locLabel).toLowerCase()
    ? `${locLabel} · ${countryLabel}`
    : locLabel;
  const currency = hotel?.currency || '€';
  const ccy = currency === 'EUR' ? '€' : currency;
  // The SUNSKY price notation (utils/money.js, Price Display brief): compact on the headline,
  // chips, calendar, date strip, flight and room options (€ 647 / € 647,50); full, always two
  // decimals, in the overview breakdown and the live confirmation's totals (€ 2.587,00).
  // Formatting only: the amounts are what they were.
  const pc = (n, opts) => moneyCompact(n, { currency: ccy, ...opts });
  const pf = (n, opts) => moneyFull(n, { currency: ccy, ...opts });
  // A date card's price with its cents a step smaller ('€ 2.559' then ',18'): the figure is
  // unchanged, but at full size the cents made it wider than a phone card (26 Nov 2026).
  const pcCard = (n) => {
    const text = pc(n);
    const m = /^(.*\d)(,\d{2})$/.exec(text || '');
    return m ? <>{m[1]}<span className="fc-cents">{m[2]}</span></> : text;
  };
  // ── the "Compare the lowest prices" bar edits the search IN PLACE ───────────
  // Every field starts at what the traveller searched (router state → URL param) and
  // an entry in `ovr` overrides it. Keeping the override separate means an untouched
  // filter still reflects the original search, and "reset" is just clearing the key.
  // `pickedFrom` in the link: the airport the traveller chose on this page, kept through a refresh
  // (the address-bar sync below writes it), so the strip still compares from that airport only.
  const [ovr, setOvr] = useState(() => restored?.ovr || (() => {
    const picked = String(searchParams.get('pickedFrom') || '').trim().toUpperCase();
    return picked ? { origin: normaliseOrigin(picked), originPicked: true } : {};
  })());
  // Stay length: the searched check-in/check-out dates are the source of truth (a "7 day" search
  // is checkOut − checkIn = 6 nights). Only when no dates are present do we fall back to an
  // explicit nights value, then to 6 (a one-week "7 day" default). This stops the page inventing
  // a 7-night stay for a 6-night search and pushing the checkout a day late.
  const paramNights = nightsBetween(state?.checkIn || qp('checkIn'), state?.checkOut || qp('checkOut'))
    ?? (Number(state?.nights || qp('nights')) || 6);
  const nights = ovr.nights ?? paramNights;
  // NOTE: the page-wide "from" figure is `fromPP` (see below). There is deliberately no
  // hardcoded fallback price — a cold visit shows "Pick a date", never an invented number.

  // real photos from the bulk hotel record (fallback to demo gallery). Kept as the CANONICAL
  // (default-size) URLs; each <HotelImg> below requests the size its box needs and falls back
  // safely if that size is missing — so the array is also safe to hand to checkout/favourites
  // as a plain reference.
  //
  // MASTER-FIRST: sorted by the admin's visualOrder (the promoted master image has the lowest
  // value), so the hero and the first gallery tile are always the master image.
  // At most 40 photos, main image first, spread over the categories, 1 per room type
  // (hotelGallery.js). The room cards read the full record, so they keep every room photo.
  const gallery = hotelGallery(info?.images);
  const realImages = gallery.photos.length ? gallery.photos.map((im) => im.url) : null;
  //
  // When the record has none, the only honest candidate left is the thumbnail the results
  // card carried in; with neither, `images` is EMPTY and the hero paints the illustrated
  // fallback rather than someone else's hotel.
  const cardImg = typeof hotel?.img === 'string' && hotel.img.trim() ? hotel.img.trim() : null;
  const images = realImages && realImages.length ? realImages : (cardImg ? [cardImg] : []);

  // Sources the CDN refused, collected from the tiles. A record can list photos that do not
  // exist at any size (18684: 31 rows, none served), and five separate "this one failed"
  // illustrations read as a broken page — so when the whole mosaic is dead we treat the hotel
  // as photo-less and show the single panel.
  const [deadImages, setDeadImages] = useState(() => new Set());
  const markDead = (src) => setDeadImages((prev) => (prev.has(src) ? prev : new Set(prev).add(src)));
  const mosaic = images.slice(0, 5);
  const mosaicDead = mosaic.length > 0 && mosaic.every((src) => deadImages.has(src));

  // What the gallery shows: the 40 (at most) chosen photos.
  const photoCount = realImages?.length || images.length;
  const hasPhotos = images.length > 0 && !mosaicDead;
  // Still waiting on /hotels/bulk and nothing to show meanwhile — skeleton, not fallback.
  const photosLoading = !hasPhotos && !mosaicDead && !infoSettled;
  // One photo (or none) can't fill a five-tile mosaic, so the panel goes full-bleed instead.
  const soloPhoto = !photosLoading && (!hasPhotos || images.length < 2);
  // What checkout, favourites and the share card should use as the thumbnail — nothing at all
  // when the set is dead, so they draw their own stand-in instead of a broken <img>.
  const heroImage = hasPhotos ? images[0] : undefined;

  // Group the real photos by imageTypeCode (the admin dashboard's categories: General,
  // Rooms, Pool, Beach, Bar…). Demo/fallback images carry no type, so `photoCats` stays
  // null there and the categorized explorer simply isn't offered.
  const photoCats = (() => {
    if (!gallery.photos.length) return null;
    const by = new Map();
    const sorted = [...gallery.photos].sort((a, b) => (a.order ?? a.visualOrder ?? 999) - (b.order ?? b.visualOrder ?? 999));
    for (const im of sorted) {
      if (!im?.url) continue;
      const raw = PHOTO_TYPE_ALIAS[im.imageTypeCode] || im.imageTypeCode;
      const code = typeof PHOTO_TYPES[raw] === 'string' ? raw : 'GEN';
      if (!by.has(code)) by.set(code, []);
      by.get(code).push(im.url);
    }
    if (!by.size) return null;
    return [...by.entries()]
      .map(([code, imgs]) => ({ code, label: PHOTO_TYPES[code], imgs }))
      .sort((a, b) => PHOTO_TYPE_ORDER.indexOf(a.code) - PHOTO_TYPE_ORDER.indexOf(b.code));
  })();

  // Search context (for the live calendar + availability calls). URL params are the
  // fallback so a new tab / shared link still prices the same stay.
  // Opened by its bare address (a shared or Google link) the page is told no destination; the
  // hotel's own record knows it. Without it nothing here could ask which days have flights, so
  // the Flight + Hotel calendar offered every day (Levent, 24 Dec 2026).
  const destination  = state?.destination || qp('destination') || info?.destinationCode || '';
  const paramCheckIn  = state?.checkIn  || qp('checkIn');
  const paramCheckOut = state?.checkOut || qp('checkOut');
  // Today is the floor for EVERY departure date on this page. Clamped here, at the single place
  // the whole page reads its check-in from, rather than at each consumer: a bookmarked or shared
  // link months old used to leave the search bar advertising a departure that had already
  // happened while the price strip quietly showed this week — two different stays on one screen,
  // and a flight search run for a date no airline will sell.
  const today = todayISO();
  const notBeforeToday = (iso) => (iso && iso < today ? today : iso);
  const rawCheckIn   = ovr.checkIn ?? paramCheckIn;
  const baseCheckIn  = notBeforeToday(rawCheckIn);
  const checkInWasPast = !!rawCheckIn && baseCheckIn !== rawCheckIn;
  // Check-out follows check-in + nights once EITHER has been edited; an untouched bar
  // keeps the searched check-out verbatim (it may not be checkIn+nights apart). A clamped
  // check-in counts as an edit — keeping the old check-out verbatim would put it BEFORE the
  // check-in and price a negative stay.
  const baseCheckOut = (ovr.checkIn != null || ovr.nights != null || checkInWasPast)
    ? (baseCheckIn ? addDaysISO(baseCheckIn, nights) : paramCheckOut)
    : paramCheckOut;
  // The party last committed anywhere on the site, kept for 8 days (utils/paxStore). It is
  // consulted ONLY when neither the router state nor the address bar says who is travelling —
  // a shared or favourited link states its own occupancy and must keep it, or opening someone
  // else's "2 adults" hotel would re-price it for the visitor's own family. `hasPaxParams`
  // treats the three counts as one answer, so a link carrying only `adults` still owns all of
  // them rather than borrowing a remembered second room.
  const linkOwnsPax = state?.adults != null || state?.children != null || state?.rooms != null
    || hasPaxParams(searchParams);
  const [storedPax] = useState(() => (linkOwnsPax ? null : loadPax()));
  const sAdults   = String(ovr.adults   ?? state?.adults   ?? (qp('adults')   || storedPax?.adults   || '2'));
  const sChildren = String(ovr.children ?? state?.children ?? (qp('children') || storedPax?.children || '0'));
  const sRooms    = String(ovr.rooms ?? state?.rooms  ?? (qp('rooms')  || storedPax?.rooms  || '1'));
  // Rooms booked — the whole-euro rounding unit is one room's stay (rule 10, utils/priceRounding).
  const roomsCount = Math.max(1, parseInt(sRooms, 10) || 1);
  // Numeric party size, for the places that recap the search back to the traveller rather than
  // send it to a supplier. Defaults match sAdults/sChildren/sRooms above.
  const availAdults   = Number(sAdults)   || 2;
  const availChildren = Number(sChildren) || 0;
  const availRooms    = Number(sRooms)    || 1;
  // children's ages (csv) — HotelBeds requires an age per child for availability.
  // A restored party contributes ages RECOMPUTED for the date being searched rather than the
  // ones filed days ago: the stored figure was true for whatever departure was open then,
  // and a child who has had a birthday since is a year older to the hotel.
  const storedChildAges = storedPax ? agesForCheckIn(storedPax, baseCheckIn) : '';
  const paramChildAges = String(ovr.childAges ?? state?.childAges ?? cleanChildAges(qp('childAges') || storedChildAges, CHILD_AGE_DEFAULT));
  // Trim/pad the age list to the chosen child count — HB 400s on a child with no age.
  const sChildAges = (() => {
    const n = parseInt(sChildren, 10) || 0;
    if (!n) return '';
    const ages = paramChildAges.split(',').map((a) => a.trim()).filter(Boolean);
    return Array.from({ length: n }, (_, i) => ages[i] || String(CHILD_AGE_DEFAULT)).join(',');
  })();
  // The birthdays behind those ages, as typed in the search bar. Nothing on this page prices
  // on them — the supplier takes the age — but the checkout books on the date, so they ride
  // along rather than being asked for a second time. Only kept while they still agree with
  // the ages actually being priced (`dobsMatchAges`), never padded with a guess.
  const paramChildDobs = String(ovr.childDobs ?? state?.childDobs ?? (qp('childDobs') || storedPax?.childDobs || ''));
  const sChildDobs = (() => {
    const n = parseInt(sChildren, 10) || 0;
    if (!n || !paramChildDobs) return '';
    const dobs = paramChildDobs.split(',').map((d) => d.trim()).filter(Boolean);
    if (dobs.length !== n) return '';
    return dobsMatchAges(dobs.join(','), sChildAges, baseCheckIn) ? dobs.join(',') : '';
  })();
  // Who sleeps in which room ("2-1,1-0"): the search bar shows the rooms as arranged. Kept only
  // while it adds up to the party above; otherwise the bar spreads the totals, as before. The
  // supplier search itself still takes the totals and the room count.
  const sOccupancy = validOccupancy(
    ovr.occupancy ?? state?.occupancy ?? (qp('occupancy') || storedPax?.occupancy || ''),
    Number(sAdults) || 0, Number(sChildren) || 0, roomsCount,
  );
  // Remember the party for the next visit — but only once it has been EDITED here (`ovr`),
  // never on arrival. A hotel link opened from a share, a favourite or a crawler carries
  // somebody else's occupancy, and writing that on sight would overwrite the visitor's own
  // family with two strangers and throw their children's birthdays away.
  const paxEdited = ovr.adults != null || ovr.children != null || ovr.rooms != null
    || ovr.childAges != null || ovr.childDobs != null || ovr.occupancy != null;
  useEffect(() => {
    if (!paxEdited) return;
    savePax({ adults: sAdults, children: sChildren, rooms: sRooms, occupancy: sOccupancy, childAges: sChildAges, childDobs: sChildDobs });
  }, [paxEdited, sAdults, sChildren, sRooms, sOccupancy, sChildAges, sChildDobs]);
  // A confirmed "no" answers ONE question: this departure day, for this length of stay and this
  // party. Keyed on all of it, so a day or a duration a supplier has confirmed as empty never
  // starts another live check, while any other combination on the same day still can.
  // The rooms as the customer arranged them, sent with every price question (Levent, 31 Dec 2026:
  // the price is for who sleeps in which room). One room needs no split.
  const roomSplit = Number(sRooms) > 1 ? sOccupancy : '';
  const emptyKey = (iso) => [iso, nights, sAdults, sChildren, sRooms, sChildAges, roomSplit].join('|');
  // The active departure airports: the dashboard's master list once it has loaded, the seed
  // until then. The hook fetches it (once per session) and re-renders when it lands, so the
  // airport picker, the chips and the probe below all read the same, current list.
  const { airports: departureAirports } = useDepartureAirports();
  const departureCodes = useMemo(() => departureAirports.map((a) => a.code), [departureAirports]);
  const activeAirports = useMemo(() => new Set(departureCodes), [departureCodes]);
  // Departure airport — priority order: an in-page edit, then the airport chosen on the
  // results page (URL — the card opens in a new tab, so only the query string arrives),
  // then the default. `normaliseOrigin` guards the URL value: an airport we don't sell
  // from would be handed to the supplier verbatim and come back empty with no explanation.
  const origin = normaliseOrigin(ovr.origin ?? state?.origin ?? qp('origin') ?? DEFAULT_ORIGIN);
  // How the traveller gets there, decided on the results page and honoured here: own
  // transport runs NO flight (or transfer) search at all — a supplier call for a flight
  // the traveller said they don't want. Links that predate the parameter (bookmarks,
  // favourites, OG shares) keep the historic behaviour: flights shown.
  const transport = ovr.transport ?? ((state?.transport || qp('transport')) === 'hotel_only' ? 'hotel_only' : 'package');
  // Board preference: '' = no preference, else a boardRank key the room list filters on.
  // An All Inclusive search hands over `board=AI` (Results): the page opens on that meal plan.
  const boardPref = ovr.board ?? (qp('board').toUpperCase() === 'AI' ? 'AI' : '');
  // ── the package this page is about (utils/packageHandoff) ──
  // The results card hands over the package it priced: its flights, flight dates and arrival
  // airport. A date picked in the package matrix replaces it with that date's package. The live
  // check asks about exactly that package when its stay is the one being checked; any other stay
  // asks the stay dates, as before. Own transport has no package.
  const urlPkg = useMemo(() => packageFromParams((k) => searchParams.get(k)), [searchParams]);
  const [pkgPick, setPkgPick] = useState(() => restored?.pkgPick ?? null);
  const pkgMode = transport === 'package';
  // Hotel Only + Add Flight (V2.1 REV D §4.3): the stay the traveller chose is binding. Only flights
  // leaving and landing on its check-in date and leaving on its check-out date fit it; the date's own
  // package never changes its nights. Until the traveller picks other dates here.
  const stayFixed = pkgMode && (ovr.fixedStay ?? qp('fixedStay') === '1');
  // The airport on the results card the traveller opened (Levent, 26 Nov 2026). With no airport
  // chosen, Results may pick the cheapest one; once a card is opened, ITS airport is the offer.
  // The live check prices that airport on every date; a cheaper airport is only offered, with the
  // saving against the confirmed price, and taken only when the traveller picks it; an airport
  // that no longer flies is said so, and the traveller chooses. Replaces the automatic switches
  // of 25 Oct (the day's winner) and 24 Nov (a cheaper airport live) for a card's package.
  // Let go only by the traveller: an airport picked here, or "No preference" in the bar.
  // `fromCard` keeps it through a refresh once a new date has taken the card's package out of
  // the link (the address-bar sync below writes it).
  const cardFromRaw = urlPkg?.from || String(qp('fromCard') || '').trim().toUpperCase();
  const cardFrom = pkgMode && cardFromRaw ? normaliseOrigin(cardFromRaw) : '';
  // The airports the traveller ticked, here or on Results: a SET, '' = no preference. The airport of
  // the offer (`origin`) follows the chosen date and never edits it (HD-01, Levent, 30 Dec 2026).
  const poolRaw = String(ovr.origins ?? qp('origins') ?? '').trim();
  const poolSize = parseOrigins(poolRaw).length;
  // With several ticked the date's own winner is the offer (HD-01), so the card's airport is held
  // only when the traveller did not name several.
  const holdCardAirport = !!cardFrom && ovr.originPicked === undefined && poolSize < 2;
  // (`pkgOffer`, the package of the day on screen, is read below the matrix.)

  /**
   * GA4 `view_item` (Tracking Master §10): the traveller opened a specific hotel.
   *
   * WAITS FOR `infoSettled`. The page renders immediately from the carried-in card data and
   * fills in from /hotels/bulk a moment later, so firing on mount would report half of all
   * hotels as "Hotel 123456" and lose the country entirely. One event per hotel per search
   * context either way - the ref below is what stops the re-render that arrives with the real
   * name from sending a second one.
   *
   * NO VALUE IS SENT. §10's example carries none, and the only figure available here is a
   * from-price for a party that may not be this traveller's. §11 bans exactly that number
   * from `begin_checkout`; seeding GA4's item revenue with it here would be no better.
   */
  const viewItemSentRef = useRef(null);
  useEffect(() => {
    if (!hotelCode || !infoSettled) return;

    const isPackage = transport === 'package';
    const key = `${hotelCode}|${transport}|${baseCheckIn}|${baseCheckOut}|${sAdults}|${sChildren}`;
    if (viewItemSentRef.current === key) return;
    viewItemSentRef.current = key;

    trackViewItem({
      transport,
      country: info?.countryIso ? countryName(info.countryIso, 'en', info.countryIso) : null,
      destination: info?.cityName || info?.city || null,
      hotelCode,
      hotelName,
      departureDate: baseCheckIn,
      departureAirport: isPackage ? origin : null,
      duration: baseCheckIn && baseCheckOut
        ? (isPackage ? packageTravelDays(baseCheckIn, baseCheckOut) : stayDays(baseCheckIn, baseCheckOut))
        : null,
      adults: Number(sAdults) || 0,
      children: Number(sChildren) || 0,
      board: boardPref || null,
    });
  }, [
    hotelCode, infoSettled, transport, baseCheckIn, baseCheckOut, sAdults, sChildren,
    hotelName, origin, boardPref, info?.countryIso, info?.cityName, info?.city,
  ]);

  // ONE page, three sections (Levent, 23 Nov 2026: "one continuous, natural scrolling
  // experience", both directions, no jumps or repositioning): Prijzen, Informatie and
  // Voorzieningen sit one under the other and the page simply scrolls through them. The tab bar
  // (SectionTabs) only lights up the section being read and glides to one when clicked.
  const sectionRefs = useRef({});
  // The weather is fetched once the Informatie section comes near the screen, as it was when its
  // tab opened, so a visitor who only looks at prices does not cost a weather call.
  const [infoNear, setInfoNear] = useState(false);
  useEffect(() => {
    if (infoNear) return undefined;
    const el = sectionRefs.current.Information;
    if (!el || typeof IntersectionObserver === 'undefined') { setInfoNear(true); return undefined; }
    const obs = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setInfoNear(true); obs.disconnect(); }
    }, { rootMargin: '900px 0px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [infoNear]);
  const [saved, setSaved] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);   // the Information section's "Read more" dialog
  const isAuth = useSelector((s) => s.auth?.isAuthenticated);
  const { showToast } = useToast();

  // Reflect whether this hotel is already in the user's favourites.
  useEffect(() => {
    if (!isAuth || !hotelCode) return;
    let active = true;
    fetchFavouriteCodes().then((set) => { if (active) setSaved(set.has(String(hotelCode))); });
    return () => { active = false; };
  }, [isAuth, hotelCode]);

  const handleSave = () => {
    if (!isAuth) { showToast(t('save.signInToSave', 'Sign in to save favourites'), 'info'); navigate('/login'); return; }
    const was = saved;
    setSaved(!was); // optimistic
    // Remember the destination code so Favourites can re-open this hotel with live prices.
    if (!was) rememberDestCode(hotelCode, destination);
    const req = was
      ? removeFavourite(hotelCode)
      : addFavourite({ hotelCode, hotelName, destination: locLabel, stars, imageUrl: heroImage, destinationCode: destination });
    req
      .then(() => showToast(was ? t('save.removedFromFavourites', 'Removed from favourites') : t('save.savedToFavourites', 'Saved to favourites'), 'success'))
      .catch(() => {
        setSaved(was); // revert on failure
        showToast(t('save.couldNotUpdateFavourites', 'Couldn’t update favourites. Please try again.'), 'error');
      });
  };
  // The chosen departure DAY, held as an ISO date rather than a strip index. The strip pages a
  // week at a time now, so position 3 means a different date after every page — only the date
  // itself survives paging, and it stays selected even when it scrolls out of view.
  const [selectedISO, setSelectedISO] = useState(() => restored?.selectedISO ?? null);
  // The picked strip day's DEPARTURE date: two departures can share one check-in (an evening flight
  // landing after midnight), so the check-in alone cannot say which bar was picked.
  const [selectedDep, setSelectedDep] = useState(() => restored?.selectedDep ?? null);
  const [liveChecked, setLiveChecked] = useState(() => !!restoredLive);
  // HD-04 (Levent, 31 Dec 2026): true from the traveller's first SUCCESSFUL check on. Before it no
  // supplier is asked without a click (25 Oct 2026); after it every committed change is checked again
  // by itself (`recheckPending`) and the check button does not come back.
  const [postLive, setPostLive] = useState(false);
  // A departure date taken in the calendar that the strip had not loaded yet: picked once it has.
  const [typedDay, setTypedDay] = useState(null);
  // The rate card the checkout prices from (admin → Pricing & Rules), read here for ONE thing:
  // the deposit rule, so the overview can preview the deposit and the balance the checkout
  // will ask for. Null until it answers, or when it cannot be read: the overview then prices
  // off the shipped defaults, exactly as the checkout does, rather than inventing a split.
  const [checkoutCfg, setCheckoutCfg] = useState(null);
  useEffect(() => {
    let on = true;
    // sharedGet: a dropped connection gets one more try. Never a kept answer (ttlMs 0).
    sharedGet(ENDPOINTS.checkoutConfig, { ttlMs: 0 })
      .then((body) => { if (on && body?.success && body.data) setCheckoutCfg(body.data); })
      .catch(() => {});
    return () => { on = false; };
  }, []);
  // Whether Hotelbeds actually sells a transfer between this airport and this hotel. The
  // overview used to promise one unconditionally ("added at checkout"), which is a promise
  // the next page cannot always keep: plenty of hotel/airport pairs have no service at all.
  // null while unknown, so the row appears only on a yes, never on a timeout or a failure.
  const [transferOffered, setTransferOffered] = useState(null);
  const transferAskedRef = useRef('');
  // The flight the traveller EXPLICITLY picked in the change-flight list, or null while the
  // page's own default applies. Held by what the flight is (flightSig) and the trip it was
  // picked for, never by its position: see `selectedFlight` further down, which is derived from
  // this and is what every card, total and the checkout hand-off read. The modal writes this
  // directly; it used to hold its own separate index, so picking a flight there changed nothing
  // on the page behind it.
  const [flightPick, setFlightPick] = useState(() => (restoredLive && restored.flightPick) || null);   // { sig, flight, trip }
  const [modalOpen, setModalOpen] = useState(false);
  // The flight picked INSIDE the dialog but not yet applied. Choosing a card used to apply it
  // and shut the dialog in one move, so a mis-click changed the booking with no way back but
  // reopening the list. Now a card arms this, and Save is what commits it.
  const [draftIdx, setDraftIdx] = useState(null);
  // Every way into the dialog goes through here, so the draft always starts from "nothing
  // picked yet" rather than from whatever the last visit left behind. Not an effect on
  // modalOpen: that is a setState during commit, which cascades a second render.
  const openFlightModal = () => { setDraftIdx(null); setSaveCheck(null); setModalOpen(true); };
  // The live check Save runs before it applies the choice: null, or { status: 'checking' |
  // 'changed' (with `changes`, waiting for the traveller's yes) | 'flight-gone' | 'room-gone' |
  // 'failed' }. Until it passes, the flight they had stays. The ref numbers the checks, so an
  // answer for a dialog that was closed, or for another flight, is dropped.
  const [saveCheck, setSaveCheck] = useState(null);
  const saveSeqRef = useRef(0);
  const keepFiltersRef = useRef(false);
  const armFlight = (idx) => { if (saveCheck?.status === 'checking') return; setSaveCheck(null); setDraftIdx(idx); };
  useEffect(() => { if (!modalOpen) saveSeqRef.current += 1; }, [modalOpen]);
  // Lightbox now carries its OWN photo list, so it can show either the full set
  // (mosaic tiles) or one category from the explorer: { imgs, i, label|null }.
  const [lightbox, setLightbox] = useState(null);
  // Full-screen categorized photo explorer (only offered when photoCats exists).
  const [explorer, setExplorer] = useState(false);
  const [explorerCat, setExplorerCat] = useState('ALL');
  const [showAllFac, setShowAllFac] = useState(false);
  // Which category cards have had their "+N more" opened, keyed by category key.
  const roomRailRef = useRef(null);
  // null = never asked · {loading} · {failure: <availability value>} · {data}. The block is
  // simply absent until asked, and stays absent on a failure: a forecast is not an offer, so
  // there is nothing here the page could wrongly claim. The cause is still classified rather
  // than thrown away as `{error:true}`, so this block speaks the same dialect as the rest of
  // the page and can be given words later without re-deriving what went wrong.
  const [weather, setWeather] = useState(null);
  const [openCats, setOpenCats] = useState(() => new Set());
  // Which value the copy buttons last put on the clipboard, so exactly one shows "Copied".
  const [copied, setCopied] = useState(null);

  // ── Facility + location derivations ──────────────────────────────────────────
  // The supplier's own grouping is far coarser than anything worth showing a guest (one group
  // called "Facilities" carries a third of a resort's rows), so the raw list is re-bucketed
  // into travel-shaped categories. All four are pure functions of the same array.
  const rawFacilities = info?.facilities;
  const { categories: facCategories, total: facTotal } = useMemo(
    () => categoriseFacilities(rawFacilities, i18n.language), [rawFacilities, i18n.language],
  );
  const popularFacs = useMemo(() => popularFacilities(rawFacilities), [rawFacilities]);
  const nearby = useMemo(() => nearbyDistances(rawFacilities), [rawFacilities]);
  const glance = useMemo(() => glanceFacts(rawFacilities), [rawFacilities]);

  const toggleCat = (key) => setOpenCats((prev) => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  // Weather is fetched only once the Information tab is actually opened, and only once per
  // hotel. Most visitors never leave the Prices tab, and the upstream plan is metered — asking
  // on page load would spend a call for every hotel anyone glances at.
  // "Have we asked yet" is a ref, not the state below, and the difference is the whole bug:
  // with `weather` in the dep array, setting it to {loading} re-ran this effect, whose cleanup
  // flipped `cancelled` on the request still in flight — so the answer arrived and was thrown
  // away, and the block never appeared. The ref keeps the guard out of the dependency graph.
  const weatherAsked = useRef(null);
  useEffect(() => {
    if (!infoNear || !info?.latitude || !info?.longitude) return undefined;
    const key = `${info.latitude},${info.longitude}`;
    if (weatherAsked.current === key) return undefined;
    weatherAsked.current = key;

    let cancelled = false;
    setWeather({ loading: true });
    axiosInstance
      .get('/weather', { params: { lat: info.latitude, lon: info.longitude } })
      .then(({ data }) => {
        if (cancelled) return;
        // A 200 we cannot read is a failure, not an absence of weather. Same rule as the
        // price calendar, classified by the same code so the two cannot drift apart.
        setWeather(data?.success && data?.data
          ? { data: data.data }
          : { failure: sourceError({ cause: CAUSE.MALFORMED, sources: ['weather'] }) });
      })
      .catch((e) => { if (!cancelled) setWeather({ failure: fromFailure(e, { sources: ['weather'] }) }); });
    return () => { cancelled = true; };
  }, [infoNear, info?.latitude, info?.longitude]);

  const copyValue = async (value, key) => {
    const ok = await copyText(value);
    if (!ok) return;
    setCopied(key);
    window.setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
  };
  // `.live` holds the chosen rate's index in the flat live-rooms array. The old per-stay /
  // per-meal keys went with the demo room list.
  const [selectedRoom, setSelectedRoom] = useState(() => (restoredLive && restored.selectedRoom) || {});

  // live data: 7-day calendar + per-day availability
  // null = never asked (no dates yet) · [] = asked, nothing on offer · [...] = live prices.
  // `calError` separates "the price service failed" from "this hotel is genuinely full",
  // because the traveller needs a different answer to each and the old code showed a
  // hardcoded demo week for both.
  // Fare-strip cache. `byDate` accumulates EVERY week the traveller has paged through, so
  // stepping back to a week already seen costs nothing and the picked day stays priceable after
  // it scrolls out of view. `scope` records the search those prices were quoted under — change
  // the hotel, the party or the length of stay and the whole map is dropped rather than mixing
  // prices for two different stays in one strip.
  // `answered` is every day a block has come BACK for (with a price or without). `byDate` alone
  // cannot tell "no price" from "not asked yet", and the week is fetched in more than one block.
  const [cal, setCal] = useState({ scope: '', byDate: {}, answered: new Set() });
  // First day of the visible week. `base` pins it to the departure date it was paged from, so
  // editing the search snaps the strip back to the new date with no effect and no stale offset.
  // Back from the checkout: the week that was on screen, pinned to this visit's own date.
  const [win, setWin] = useState(() => (restored?.winStart ? { base: baseCheckIn, start: restored.winStart } : { base: null, start: null }));
  // false, or the failure itself as a shared availability value (SOURCE_ERROR with its cause),
  // so an unreadable or failed calendar is kept apart from an empty one all the way down.
  const [calError, setCalError]     = useState(false);
  const [calReload, setCalReload]   = useState(0);      // bumped by the Try again button
  const [calLoading, setCalLoading] = useState(false);
  // `av` is the shared availability value and the ONLY thing allowed to decide what this page
  // claims about a day. `rooms` are the rates behind an AVAILABLE, `unpriced` the rates the
  // supplier sent with no rate at all (kept, not dropped: see checkAvailabilityForDay), and
  // null = never asked.
  const [liveRoomsRaw, setLiveRooms] = useState(() => restoredLive?.rooms ?? null);   // {av, rooms[]?, unpriced[]?, cheapest?}
  // The Margin Menu on live prices (Levent, 16 Nov 2026: rooms and packages were sold at purchase
  // price). The supplier's answer is kept as it came; `liveRooms` is the same answer as this page
  // SELLS it — each room's price with its margin (a package's on flight + room together) — so
  // every row, total and the checkout hand-off quote one number, the one the server re-checks.
  // Nothing switched on (sunsky-admin MARGINS_APPLY) → exactly the supplier's prices, as before.
  const [margins, setMargins] = useState(() => knownMargins() || NO_MARGINS);
  // False until the config was asked once. A live answer already here by then (back from the
  // checkout) is not priced yet: it would show the supplier's price, without the margin.
  const [marginsAsked, setMarginsAsked] = useState(() => !!knownMargins());
  useEffect(() => {
    let on = true;
    fetchMargins().then((m) => { if (on) { setMargins(m); setMarginsAsked(true); } });
    return () => { on = false; };
  }, []);
  // The selected flight's price, for the package margin (the flight is chosen further down).
  const [marginFlight, setMarginFlight] = useState(null);
  const liveRooms = useMemo(
    () => withRoomMargins(liveRoomsRaw, margins, { isPackage: transport === 'package', flightNet: marginFlight }),
    [liveRoomsRaw, margins, transport, marginFlight]
  );
  // Every question a supplier has CONFIRMED as empty, keyed by `emptyKey` (day, length of stay
  // and party). Kept across edits of the search on purpose: each entry is a fact about its own
  // criteria only, and it is what stops a confirmed "no" from ever being checked live again.
  const [checkedEmpty, setCheckedEmpty] = useState(() => new Set(Array.isArray(restored?.checkedEmpty) ? restored.checkedEmpty : []));
  // The hotel's TripAdvisor rating: { rate, count, type, outOf } or null. Primary source is the
  // harvested store, served on the bulk hotel-info record (`info.review`) — no live call. This
  // state is only a FALLBACK for a hotel the harvest hasn't covered yet: if the traveller picks
  // a date, the availability response carries a live rating we adopt (see checkAvailability).
  const [review, setReview]         = useState(() => restoredLive?.review ?? null);
  const [liveFlights, setLiveFlights] = useState(() => restoredLive?.flights ?? null); // {av, flights[]?, cheapest?, from?, checkin?, checkout?, probing?, alternatives?, airportsUnknown?, checkingAirport?, askedPkg?}

  // ── the page's one reading of "can this be booked" ──────────────────────────
  // Everything below asks these, never the raw objects. `unavailable()` cannot be built
  // without naming the sources that positively answered "none", and `fromFailure()` cannot
  // return UNAVAILABLE at all, so a timeout, a 500, an unreadable answer or a room with no
  // rate can no longer reach the traveller as "Not available".
  const roomsAv = liveRooms?.av || null;
  const flightsAv = liveFlights?.av || null;
  const roomsChecking = isChecking(roomsAv);
  const flightsChecking = isChecking(flightsAv);
  const roomsFailed = roomsAv?.state === AVAILABILITY.SOURCE_ERROR;
  const flightsFailed = flightsAv?.state === AVAILABILITY.SOURCE_ERROR;
  // "It is there, we just have no price for it": rooms that came back without rates, or fares
  // that came back without a price. Neither is a sold-out hotel or a route nobody flies.
  const roomsPriceUnknown = roomsAv?.state === AVAILABILITY.PRICE_UNKNOWN;
  const flightsPriceUnknown = flightsAv?.state === AVAILABILITY.PRICE_UNKNOWN;
  // The only confirmed negative on the flight side, and it is only ever set from a supplier
  // that really answered with a list and nothing bookable in it.
  const flightsNone = flightsAv?.state === AVAILABILITY.UNAVAILABLE;
  // Everything we could not settle: a failure, or a missing price. They share one amber row
  // with a retry, because the traveller's next move is the same for both.
  const roomsUnsettled = isUnknown(roomsAv);
  const roomsMessage = !roomsUnsettled ? null
    : roomsPriceUnknown
      ? t('rooms.priceUnknown', 'This hotel has rooms for your dates, but no price came back. Try the check again.')
      : friendlyError(roomsAv, 'room');
  const flightsMessage = !flightsFailed ? null
    : friendlyError(flightsAv, 'flight');

  // Scroll-reveal.
  //
  // `.reveal` starts at opacity:0 and only becomes visible once this observer adds `.vis`. It
  // therefore MUST re-run whenever new `.reveal` nodes can appear, or those nodes sit invisible
  // forever — at full height, because opacity does not remove them from layout. That is exactly
  // what happened to the flights and overview sections: they mount only after the availability
  // check, long after this effect last ran on [activeTab], so the page showed the rooms and then
  // several hundred pixels of blank space where two invisible sections were still taking up room.
  // (room-section and transfer-section had been hand-patched with a literal `vis` to dodge this;
  // the deps below fix the cause, so new sections don't need to remember that trick.)
  //
  // Re-running is cheap and idempotent: the query skips anything already revealed, and each
  // element is unobserved the moment it fires.
  useEffect(() => {
    const els = pageRef.current?.querySelectorAll('.reveal:not(.vis)') || [];
    if (!els.length) return undefined;
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vis'); obs.unobserve(e.target); } });
    }, { threshold: 0.1 });
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
    // `checkedEmpty`, not the `dayUnavailable` derived from it further down the component: a
    // const referenced above its declaration is a temporal-dead-zone ReferenceError thrown on
    // every render, which blanks the whole page. Same failure mode as the `sel` outage. The
    // underlying state changes at exactly the same moments, so the effect still re-runs when a
    // day's availability flips.
  }, [liveChecked, checkedEmpty, transport, liveRooms, liveFlights]);

  // lock body scroll when modal open
  useEffect(() => {
    document.body.style.overflow = modalOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [modalOpen]);

  // lightbox: scroll lock + keyboard nav
  // No photos at all → nothing to open (the hero panel is an illustration, not a picture).
  const openLightbox  = (imgs, i = 0, label = null) => { if (imgs?.length) setLightbox({ imgs, i, label }); };
  const closeLightbox = () => setLightbox(null);
  const prevImg = (e) => { e?.stopPropagation(); setLightbox((lb) => lb && { ...lb, i: (lb.i - 1 + lb.imgs.length) % lb.imgs.length }); };
  const nextImg = (e) => { e?.stopPropagation(); setLightbox((lb) => lb && { ...lb, i: (lb.i + 1) % lb.imgs.length }); };
  useEffect(() => {
    if (!lightbox) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowLeft') prevImg();
      else if (e.key === 'ArrowRight') nextImg();
    };
    window.addEventListener('keydown', onKey);
    // Closing the lightbox must NOT unlock scroll if the explorer is still open underneath.
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = explorer ? 'hidden' : ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lightbox, explorer]);

  // Focus goes into the photo views and the flight chooser, stays there, and returns on closing;
  // their Escape handling is the effects here.
  const explorerRef = useRef(null);
  const lightboxRef = useRef(null);
  useDialogFocus(explorerRef, explorer);
  useDialogFocus(lightboxRef, !!lightbox);

  // explorer: scroll lock + Escape (only when the lightbox isn't open above it)
  const openExplorer = (cat = 'ALL') => { setExplorerCat(cat); setExplorer(true); };
  useEffect(() => {
    if (!explorer) return;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape' && !lightbox) setExplorer(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explorer, lightbox]);

  // animate rating bars once Reviews tab is opened

  // Preload only the mosaic's photos (hero + 4 tiles). The rest load when the gallery or the
  // lightbox shows them (lazy), not all at once when the page opens: on a phone that was up to
  // 30 full-size photos competing with the page itself.
  useEffect(() => {
    images.slice(0, 5).forEach((src) => { const im = new window.Image(); im.src = src; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  // ── Flight + Hotel: the strip is the package matrix (usePackageMatrix) ──
  // Departure dates with a complete package of this hotel, each priced flight + hotel from the
  // cache, so the strip quotes on the same basis as the results card. The trip length is the
  // package's own (an overnight flight makes a 6-night stay of an 8-day trip), and it stays put
  // when a date is picked, so picking never re-asks the matrix; editing the nights does.
  const matrixTravelDays = ovr.travelDays ?? (ovr.nights == null && urlPkg?.travelDays ? urlPkg.travelDays : nights + 1);

  // Opened without dates of the traveller's own (by name: `auto=1`, or a bare link): the page lands
  // on this hotel's cheapest dates of the coming 12 months, never on a default day that may have no
  // flight or price (Levent, 25 Oct 2026; HD-05). Flight + Hotel: the cheapest complete package,
  // Hotel Only: the cheapest hotel stay, without a flight or airport in the question. Stored prices
  // only. Once, and only while the traveller has not set a date or length here.
  // `auto=day`: the dates ARE their choice, brought along from the search; the page opens on them.
  // Back from the checkout the page reopens what the traveller chose, never the cheapest package.
  const autoLandRef = useRef(!!restored);
  const autoMode = restored || urlPkg ? '' : (qp('auto') || (paramCheckIn ? '' : '1'));
  const [cheapestPkg, setCheapestPkg] = useState({ state: 'idle' }); // idle | asking | none | failed
  // The page's own lookup: waiting | asking | done (dates found) | missed (none, so none is chosen).
  const [autoLand, setAutoLand] = useState(() => (autoMode === '1' ? 'waiting' : 'off'));
  const autoLanding = autoLand === 'waiting' || autoLand === 'asking';
  const [landed, setLanded] = useState(null);           // { checkIn, nights } the lookup chose
  // The day on the strip that belongs to it, or the traveller's own day: selected once loaded.
  const [autoDay, setAutoDay] = useState(() => (autoMode === 'day' && transport === 'package' ? paramCheckIn : null));
  const [ownDayMissing, setOwnDayMissing] = useState(false);
  // A duration category chosen in the search, with no dates.
  const askedBand = !paramCheckIn || autoMode === '1' ? qp('duration') : '';
  const askedNights = askedBand ? daysInBand(bandByLabel(askedBand)).map((d) => d - 1).filter((n) => n > 0) : null;
  const askedForRef = useRef(null);
  useEffect(() => { askedForRef.current = transport; }, [transport]);
  // `force`: the traveller asked (button), so it moves the date even over one they set.
  const landOnCheapestPackage = (force = false) => {
    setCheapestPkg({ state: 'asking' });
    if (!force) setAutoLand('asking');
    return fetchPackages({
      ...packageBody({
        fp: { adults: sAdults || '2', children: sChildren || '0', rooms: sRooms || '1', occupancy: roomSplit }, childAges: sChildAges,
        // The airports the traveller chose are never widened.
        origins: parseOrigins(poolRaw), hotelCodes: [String(hotelCode)], dated: false,
        bandNights: force ? null : askedNights, band: force ? null : askedBand,
        filters: { nonstop: qp('routing').toLowerCase() === 'nonstop' },
      }),
      destinations: [destination], pageSize: 1,
    }).then((data) => {
      const h = (data?.hotels || []).find((x) => String(x.hotelCode) === String(hotelCode));
      const ci = h?.stay?.checkin;
      if (!ci || !h?.stay?.nights) {
        // Part of the search unanswered is not "no package".
        setCheapestPkg({ state: data?.complete === false ? 'failed' : 'none' });
        if (!force) setAutoLand('missed');
        return;
      }
      setCheapestPkg({ state: 'idle' });
      if (!force) {
        setAutoLand('done');
        if (askedForRef.current !== 'package') { landOnCheapestStay(); return; }   // switched to Hotel Only meanwhile
        setLanded({ checkIn: ci, nights: h.stay.nights });
        setAutoDay(packageParams(h).pkgDep || ci);
      }
      setOvr((p) => (!force && (p.checkIn || p.nights != null) ? p : {
        ...p, checkIn: ci, nights: h.stay.nights,
        ...(h.flight?.travelDays ? { travelDays: h.flight.travelDays } : {}),
      }));
    }).catch(() => { setCheapestPkg({ state: 'failed' }); if (!force) setAutoLand('missed'); });
  };
  const landOnCheapestStay = () => {
    setAutoLand('asking');
    return fetchHotelCheapestStay({
      hotelCode: String(hotelCode), destination, adults: String(sAdults || '2'), children: String(sChildren || '0'), rooms: String(sRooms || '1'),
      ...(sChildAges ? { childAges: sChildAges } : {}), ...(askedNights?.length ? { nights: askedNights.join(',') } : {}),
    }).then(({ stay }) => {
      if (!stay?.checkIn || !stay?.nights) { setAutoLand('missed'); return; }
      setAutoLand('done');
      if (askedForRef.current !== 'hotel_only') { landOnCheapestPackage(false); return; }
      setLanded({ checkIn: stay.checkIn, nights: stay.nights });
      setOvr((p) => (p.checkIn || p.nights != null ? p : { ...p, checkIn: stay.checkIn, nights: stay.nights }));
    }).catch(() => setAutoLand('missed'));
  };
  useEffect(() => {
    if (autoLandRef.current || autoMode !== '1' || !hotelCode) return;
    if (!destination) { if (infoSettled) setAutoLand('missed'); return; }
    if (ovr.checkIn || ovr.nights != null || stayFixed) { setAutoLand('off'); return; }
    autoLandRef.current = true;
    if (transport === 'package') landOnCheapestPackage(false); else landOnCheapestStay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotelCode, destination, transport, infoSettled]);
  const matrixBase = urlPkg && urlPkg.checkin === baseCheckIn ? urlPkg.depdate : baseCheckIn;
  const [mAnchor, setMAnchor] = useState({ base: null, date: null });
  // The departure date of the day the traveller picked on the strip: the strip stays centred on it
  // (three dates either side) — also when a filter changes afterwards (airport, length, meals),
  // Levent 27 Oct 2026. The arrows page away from it (they set mAnchor and clear this).
  // Back from the checkout: the strip opens on the dates that were on screen.
  const [mCentre, setMCentre] = useState(() => (restored?.matrixDate ? { base: matrixBase, date: restored.matrixDate } : { base: null, date: null }));
  const matrixDate = (mCentre.base === matrixBase && mCentre.date) || (mAnchor.base === matrixBase && mAnchor.date) || matrixBase;
  const [matrixReload, setMatrixReload] = useState(0);
  /**
   * The departure airports the strip prices each date from (UI-03).
   *
   * Not `origin`. That is the airport which priced the card the traveller clicked, and using it
   * here would quietly turn one winning flight into a filter on all seven dates — the contract's
   * "an airport choice is never narrowed without the traveller doing it", broken by the page that
   * is supposed to honour it. So:
   *
   *   they ticked some, here or on Results → those compete, each date from the cheapest of them,
   *                                          also after another airport was taken for one date (HD-01);
   *   they ticked none, took one airport   → that one, because it IS their choice;
   *   they ticked none                     → empty, which the API reads as every active airport.
   *
   * Without ticked airports only `originPicked` narrows it. `ovr.origin` alone is also set by picking a date, which
   * follows that date's winner; letting that narrow the strip would re-price the other six from
   * it and move the prices the traveller was comparing.
   */
  // While the bar shows the clicked card's airport (held, nothing ticked on Results), the strip
  // prices from that airport too: the bar said Münster while 21 Feb showed a Cologne price
  // (Suncanarias La Chocita, Levent 28 Nov 2026). "No preference" in the bar still compares all.
  const holdOnly = holdCardAirport && !poolRaw;
  const matrixOrigins = poolRaw || (ovr.originPicked && ovr.origin ? [ovr.origin] : (holdOnly ? [cardFrom] : ''));
  // "No preference" in the bar: no airport named here and none ticked on Results — every active
  // airport competes (the default for a hotel opened from an all-airports search).
  // The card's airport, while it is held, is shown as the airport, not as "No preference".
  const originAny = !holdCardAirport && !(ovr.originPicked && ovr.origin) && !poolRaw;
  const matrix = usePackageMatrix({
    enabled: pkgMode && !!matrixDate, hotelCode, destination, date: matrixDate, travelDays: matrixTravelDays,
    origins: matrixOrigins, adults: sAdults, children: sChildren, childAges: sChildAges, rooms: sRooms, occupancy: roomSplit,
    routing: qp('routing').toLowerCase() === 'nonstop' ? 'nonstop' : '', reload: matrixReload,
  });
  // By check-in (what the rest of the page prices); two departures with one check-in: the cheaper.
  const matrixByDate = useMemo(() => {
    const m = {};
    for (const d of matrix.days) {
      const had = m[d.iso];
      if (!had || (d.price > 0 && (!(had.price > 0) || d.price < had.price))) m[d.iso] = d;
    }
    return m;
  }, [matrix.days]);
  // Always seven columns (Levent, 4 Nov 2026): the package dates, the selected one in the middle,
  // short sides filled with neighbouring calendar days marked "Not available"; never a day before
  // tomorrow. The arrows page to the dates just out of view.
  const matrixColumns = useMemo(
    () => sevenColumns(matrix.days, matrixDate, addDaysISO(today, 1), { prev: matrix.prev, next: matrix.next }),
    [matrix.days, matrix.prev, matrix.next, matrixDate, today]
  );
  // The strip is the matrix while it loads and whenever it has dates. When it cannot answer (it
  // failed, or has no package date around this one in the cache) the hotel calendar stands in,
  // marked as hotel prices, so the traveller can still check a date live: flights are then
  // searched on the stay dates, as before.
  const useMatrix = pkgMode && (matrix.loading || matrix.days.length > 0);

  // Flight + Hotel: the departure airports with a valid package to THIS hotel (its approved,
  // covering arrival airports) in the fortnight around the departure (admin /feasibility). The
  // Transport choice and the "another airport" chips offer only these; unknown: every airport.
  const pkgAirportsAround = usePackageAirports({
    enabled: pkgMode && !!matrixDate, destinations: destination ? [destination] : [], hotelCode,
    from: matrixDate ? notBeforeToday(addDaysISO(matrixDate, -7)) : null,
    to: matrixDate ? addDaysISO(matrixDate, 7) : null,
    travelDays: matrixTravelDays, adults: sAdults, children: sChildren, childAges: sChildAges,
  });
  // The airports the traveller ticked on the results page, the offer's own first (Levent, 26 Nov
  // 2026): they stay available to choose here, also when one has no package around this date.
  const searchedOrigins = useMemo(() => {
    const ticked = poolRaw.split(',').map((c) => c.trim().toUpperCase()).filter((c, i, all) => departureCodes.includes(c) && all.indexOf(c) === i);
    return cardFrom && ticked.includes(cardFrom) ? [cardFrom, ...ticked.filter((c) => c !== cardFrom)] : ticked;
  }, [poolRaw, departureCodes, cardFrom]);
  const originCodes = useMemo(() => {
    const rest = departureCodes.filter((c) => !searchedOrigins.includes(c));
    return [...searchedOrigins, ...(pkgAirportsAround.origins ? rest.filter((c) => pkgAirportsAround.origins.has(c) || c === origin) : rest)];
  }, [departureCodes, searchedOrigins, pkgAirportsAround.origins, origin]);
  // The chosen departure airport can no longer make a package for this hotel (a cache update,
  // or another choice changed): it stays chosen and says so; only the traveller picks another
  // (Ch 1 §9A, Ch 3 case 23). Unknown (loading, failed) is never "not available".
  const originGone = pkgMode && !!origin && !!pkgAirportsAround.origins && !pkgAirportsAround.origins.has(origin);
  // The same for the other airports of the search: named in the list as not available.
  const originNotes = pkgMode && pkgAirportsAround.origins
    ? Object.fromEntries([...new Set([origin, ...searchedOrigins])].filter((c) => c && !pkgAirportsAround.origins.has(c))
      .map((c) => [c, t('flights.originGoneShort', 'Not available')]))
    : undefined;

  // UI-01 (Ch1 §7, §9A): the departure days this search can actually fly, so the StayBar
  // calendar can grey the rest. This page is where the feature earns its keep: one hotel means
  // one destination, so its arrival airports sit well inside the ten the endpoint will take,
  // where a multi-country results search usually does not.
  //
  // Asked from today rather than around the chosen date, because this calendar is how the
  // traveller MOVES that date; judging only the fortnight they are already on would grey every
  // day they might move to.
  const stayDateFrom = earliestCheckInISO();
  // The quarter AROUND the searched date, not from today (Levent, 24 Nov 2026): Karpathos flies
  // Tuesdays from May, and a June search asked only today + 92 days, so every June day was
  // "never judged" and stayed selectable. A month before the searched date (the calendar opens
  // on it and the traveller moves from there) and two after; never before the first bookable day.
  const calFrom = (() => {
    const around = addDaysISO(matrixBase || stayDateFrom, -31);
    return around > stayDateFrom ? around : stayDateFrom;
  })();
  // A bare hotel address says no trip length. The bar then reads "6-10 days" and 7 is only the
  // page's own start: judged at exactly 7, a destination with weekly flights (8 days) showed no
  // day at all. So the whole band is asked, and the picked day takes a length that flies.
  const lengthChosen = ovr.nights != null || ovr.travelDays != null || !!urlPkg?.travelDays
    || nightsBetween(state?.checkIn || qp('checkIn'), state?.checkOut || qp('checkOut')) != null
    || Number(state?.nights || qp('nights')) > 0;
  const calTravelDays = (() => {
    if (lengthChosen) return matrixTravelDays;
    const { minDays, maxDays } = bandForNights(nights);
    return Array.from({ length: maxDays - minDays + 1 }, (_, i) => minDays + i);
  })();
  const stayDates = usePackageDepartureDates({
    // Asked with this hotel's destination rather than the airports the question above returns,
    // so it no longer waits on that answer. `hotelCode` keeps it about THIS hotel: the server
    // narrows to the arrival airports whose GeoData scope covers it.
    enabled: pkgMode && !!destination,
    destinations: destination ? [destination] : [],
    hotelCode, origins: searchedOrigins,
    from: calFrom,
    to: addDaysISO(calFrom, DEPARTURE_LOOKAHEAD_DAYS),
    travelDays: calTravelDays,
    adults: sAdults, children: sChildren, childAges: sChildAges,
  });
  // The same days whichever way the hotel was opened (Levent, 24 Dec 2026): the quarter above
  // depends on the date the page opened on, so June was judged from a June search and wide open
  // from a direct link. Once the calendar is opened the whole bookable horizon is asked, nearest
  // months first, like the homepage does; until a month is answered the quarter above counts.
  const [calendarOpened, setCalendarOpened] = useState(false);
  const allDates = usePackageDepartureDates({
    enabled: calendarOpened && pkgMode && !!destination,
    destinations: destination ? [destination] : [],
    hotelCode, origins: searchedOrigins,
    from: stayDateFrom,
    to: lastDateFor('package'),
    travelDays: calTravelDays,
    adults: sAdults, children: sChildren, childAges: sChildAges,
  });
  /** A day picked in the calendar: with no length chosen yet, the nearest one that flies then. */
  const withFlyingLength = (patch) => {
    if (lengthChosen || !pkgMode || !patch?.checkIn || 'nights' in patch) return patch;
    const lengths = allDates.lengths?.get(patch.checkIn) || stayDates.lengths?.get(patch.checkIn);
    if (!lengths?.length || lengths.includes(matrixTravelDays)) return patch;
    const off = (n) => Math.abs(n - matrixTravelDays);
    return { ...patch, nights: lengths.reduce((a, b) => (off(b) < off(a) ? b : a)) - 1 };
  };
  const staySummary = useMemo(
    () => departureSummary(allDates.dates) || departureSummary(stayDates.dates),
    [allDates.dates, stayDates.dates]
  );

  // UI-07 (Ch1 §9A, Ch3 §6): which exact trip lengths this hotel can actually be packaged for.
  //
  // A second question, deliberately. The one above fixes `travelDays` so its dates are the days
  // that fly AT THE CHOSEN LENGTH, which is what the calendar needs. An answer narrowed that way
  // knows nothing about the other lengths, so asking it for the duration chips would mark every
  // length but the current one sold out. Both are cached for two minutes server side.
  //
  // Asked AROUND the searched date, not from today (Levent, 21 Nov 2026): a seasonal destination
  // with no winter flights (Crete) had every length crossed out for a May stay, because the
  // next three months fly nothing. Two weeks either side of the searched departure, one call
  // (the feasibility endpoint takes at most 31 days). No answer refuses nothing.
  const durFrom = (() => {
    const around = addDaysISO(matrixBase || stayDateFrom, -15);
    return around > stayDateFrom ? around : stayDateFrom;
  })();
  const stayDurations = usePackageDepartureDates({
    // Without a date there is nothing to ask around: the coming weeks say nothing about summer.
    enabled: pkgMode && !!destination && !!matrixBase,
    destinations: destination ? [destination] : [],
    hotelCode, origins: searchedOrigins,
    from: durFrom,
    to: addDaysISO(durFrom, 30),
    adults: sAdults, children: sChildren, childAges: sChildAges,
  });
  const durationUnavailable = useMemo(
    () => makeDurationUnavailable(stayDurations.durations),
    [stayDurations.durations]
  );
  // No flexibility control on this bar: the traveller picks one departure day, so ±0.
  const departureUnavailable = useMemo(() => {
    const near = makeIsUnavailable(stayDates.dates, 0, stayDates.range);
    const all = makeIsUnavailable(allDates.dates, 0, allDates.range);
    return near && all ? (iso) => near(iso) || all(iso) : near || all;
  }, [stayDates.dates, stayDates.range, allDates.dates, allDates.range]);
  // ── the paged fare strip ──
  // The cache endpoint always returns CAL_DAYS days FORWARD from the check-in it is handed, so
  // paging is nothing more than asking again from a different day. Today is the hard floor: the
  // traveller can step back as far as the current week and no further.
  // `today` / `notBeforeToday` are defined up with baseCheckIn — the clamp has to happen before
  // anything reads the check-in, not just before the strip does.
  // The DEFAULT window (arriving from results, or after a search edit drops the pick) centres
  // the searched day — three days either side to compare against, exactly like pickDay does —
  // instead of parking it as the leftmost bar. Near-today departures sit as close to centre as
  // the floor allows.
  const winStart = (win.base === baseCheckIn && win.start) ? win.start : notBeforeToday(addDaysISO(baseCheckIn, -CAL_CENTRE));
  const canPageBack = !!winStart && winStart > today;
  // ONE DAY per press, not one week: the strip walks along the calendar the way the traveller
  // reads it, so stepping back off Monday the 4th lands on Sunday the 3rd rather than skipping a
  // week out of view.
  const pageDay = (delta) => {
    if (!winStart) return;
    const next = notBeforeToday(addDaysISO(winStart, delta));
    if (next === winStart) return;           // already against the floor — nothing to redraw
    setWin({ base: baseCheckIn, start: next });
  };

  // Prices only compare within one search, so this is the identity the cached days belong to.
  // `calReload` is part of it, which is what makes the "Try again" button re-fetch.
  const calScope = [hotelCode, destination, nights, sAdults, sChildren, sRooms, roomSplit, transport, calReload].join('|');

  // Every day already asked for, so stepping never re-requests one. A ref rather than state
  // because writing it must not itself re-run the effect that reads it.
  const askedRef = useRef({ scope: '', days: new Set() });
  // The newest request for days on screen: the one that says when loading ends. Not the effect that
  // sent it: stepping on before the answer re-runs the effect with nothing left to ask, and
  // "loading" then never ended (HD-04 waits for it).
  const calAskRef = useRef(0);

  useEffect(() => {
    if (urlLive) return;                   // nothing cached to fetch — see `urlLive`
    // Flight + Hotel prices on the package matrix below: a hotel-only price is not a package.
    if (useMatrix || !hotelCode || !destination || !winStart) { setCalError(false); return; }
    const asked = askedRef.current;
    if (asked.scope !== calScope) { asked.scope = calScope; asked.days = new Set(); }

    const roomsN = Math.max(1, parseInt(sRooms, 10) || 1);

    // One request, covering CAL_DAYS days forward from `blockStart`.
    const load = (blockStart, visible) => {
      for (let k = 0; k < CAL_DAYS; k++) asked.days.add(addDaysISO(blockStart, k));
      const qs = new URLSearchParams({
        // checkOut is derived from the block, not from the original search: the endpoint reads
        // the stay length off this pair, so sending the searched check-out would re-price a
        // stepped-to day at the wrong number of nights.
        hotelCode: String(hotelCode), destination, checkIn: blockStart, checkOut: addDaysISO(blockStart, nights),
        adults: sAdults, children: sChildren, rooms: String(roomsN), source: 'combined',
        maxAdultsPerRoom: String(Math.ceil((parseInt(sAdults, 10) || 1) / roomsN)),
        maxChildrenPerRoom: String(Math.ceil((parseInt(sChildren, 10) || 0) / roomsN)),
      });
      if (roomSplit) qs.set('occupancy', roomSplit);
      // Hotel only: each day at the price SUNSKY sells the hotel alone for (Hotel Only margin).
      if (transport === 'hotel_only') qs.set('sell', 'hotel');
      const ask = visible ? ++calAskRef.current : 0;
      if (visible) { setCalLoading(true); setCalError(false); }
      fetch(`${CONTRACTS_API}/contracts/hotel-price-calendar?${qs.toString()}`)
        // A 4xx/5xx that returns an HTML error page used to land in .catch() looking exactly
        // like a network failure; check the status so a real outage is reported as one.
        // The status rides on the error so the shared classifier can tell a 5xx from our own 4xx.
        .then((r) => { if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); })
        .then((j) => {
          // Days are keyed by date, so a block that arrives after the traveller has stepped on
          // is still worth keeping — only a stale SEARCH is discarded.
          if (askedRef.current.scope !== calScope) return;
          // A 200 without a calendar in it is an answer we could not read, not a week with
          // nothing on offer: read as `[]` it drew "No availability for these dates".
          if (!Array.isArray(j?.calendar)) throw new SyntaxError('price calendar answered without a calendar');
          const rows = j.calendar;
          setCal((prev) => {
            const keep = prev.scope === calScope;
            const byDate = keep ? { ...prev.byDate } : {};
            for (const c of rows) if (c?.date) byDate[c.date] = c;
            const answered = new Set(keep ? prev.answered : []);
            for (let k = 0; k < CAL_DAYS; k++) answered.add(addDaysISO(blockStart, k));
            return { scope: calScope, byDate, answered };
          });
        })
        .catch((e) => {
          // Let a failed block be retried rather than remembered as "asked and empty".
          for (let k = 0; k < CAL_DAYS; k++) asked.days.delete(addDaysISO(blockStart, k));
          // Kept as a classified failure, never a bare flag: it can only ever be SOURCE_ERROR.
          if (visible && ask === calAskRef.current && askedRef.current.scope === calScope) setCalError(fromFailure(e, { sources: ['price-calendar'] }));
        })
        .finally(() => { if (visible && ask === calAskRef.current) setCalLoading(false); });
    };

    // Cover a week either side of the visible seven days, so a run of single-day steps never
    // waits on the network. Blocks are laid end to end from the first uncovered day.
    // Clamped inline rather than through the render-scoped helper: that helper is a new function
    // every render, so depending on it would re-run this effect on every single one.
    const back = addDaysISO(winStart, -CAL_DAYS);
    const first = back < today ? today : back;
    const last = addDaysISO(winStart, CAL_DAYS * 2 - 1);
    const blocks = [];
    for (let d = first; d <= last; d = addDaysISO(d, 1)) {
      if (asked.days.has(d)) continue;
      blocks.push(d);
      d = addDaysISO(d, CAL_DAYS - 1);       // this block covers the next CAL_DAYS days
    }

    // The block holding the days actually on screen goes first and owns the loading state; the
    // neighbours are only pre-warming, so they wait a beat rather than tripling the work of
    // every page view for travellers who never touch the arrows.
    const onScreen = blocks.find((b) => b <= winStart && winStart < addDaysISO(b, CAL_DAYS));
    if (onScreen) load(onScreen, true);
    const rest = blocks.filter((b) => b !== onScreen);
    const warm = rest.length ? setTimeout(() => rest.forEach((b) => load(b, false)), 500) : null;

    return () => { if (warm) clearTimeout(warm); };
  }, [useMatrix, hotelCode, destination, winStart, nights, sAdults, sChildren, sRooms, roomSplit, calScope, today, urlLive]);

  // Live prices only. There is deliberately NO demo fallback: this strip used to drop to a
  // hardcoded week of March 2026 fares whenever the call failed OR the hotel was genuinely
  // full, rendered identically to real data — so an outage and a sold-out hotel both looked
  // like seven bookable days, and the day the traveller clicked carried no date to price.
  // Only the days priced under the CURRENT search count; anything left from a previous one is
  // ignored rather than shown next to freshly quoted days.
  const stripLoading = autoLanding || (useMatrix ? matrix.loading : calLoading);
  const stripReload = () => (useMatrix ? setMatrixReload((n) => n + 1) : setCalReload((n) => n + 1));
  // The arrows: one day for the hotel calendar, the next flight dates for the matrix.
  const stripCanBack = useMatrix ? !!matrixColumns.prev : canPageBack;
  const stripCanForward = useMatrix ? !!matrixColumns.next : true;
  const stripStep = (delta) => {
    if (!useMatrix) { pageDay(delta); return; }
    const d = delta < 0 ? matrixColumns.prev : matrixColumns.next;
    if (d) { setMCentre({ base: null, date: null }); setMAnchor({ base: matrixBase, date: d }); }
  };

  const byDate = useMatrix ? matrixByDate : (cal.scope === calScope ? cal.byDate : {});
  const winDates = winStart ? Array.from({ length: CAL_DAYS }, (_, i) => addDaysISO(winStart, i)) : [];
  // Incl. flight with no package dates here: no strip at all. A hotel-price strip offered days
  // with no flight as if they were holidays (Levent, 25 Oct 2026); the panel below says so and
  // offers the hotel's cheapest package instead.
  const pkgNoDates = pkgMode && !matrix.loading && !matrix.error && matrix.days.length === 0 && !!matrix.scope;
  const usingLive = useMatrix ? matrix.days.length > 0 : (!pkgNoDates && winDates.some((iso) => byDate[iso]));
  const priceDays = useMatrix
    // The bar names the DEPARTURE date (the matrix is of flight dates); `iso` is the stay's
    // check-in, the day the rest of the page prices.
    // `from` is the airport the date's winner leaves from (UI-03). It has to be copied across
    // like every other field here: without it the column never named its airport, and picking
    // the date never adopted it, so the live check asked the card's airport about a date whose
    // package left from another one, and confirmed nothing.
    ? matrixColumns.days.map((d) => ({
      iso: d.iso, day: calDay(d.departure), date: calDate(d.departure), departure: d.departure,
      price: d.price, pp: d.perPerson, currency: d.currency || 'EUR', nights: d.nights || nights, travelDays: d.travelDays || null,
      state: d.state, cheapest: d.cheapest, pkg: d.pkg, from: d.from, filler: !!d.filler,
    }))
    : usingLive
    ? winDates.map((iso) => {
      const c = byDate[iso];
      // A day the cache hasn't costed comes back null; 0 is the page's word for "no price
      // yet", which the strip renders as "Check live price".
      return { iso, day: calDay(iso), date: calDate(iso), price: roundHotelStay(c?.price ?? 0, roomsCount), currency: c?.currency || 'EUR', nights };
    })
    : [];
  // Why the strip is empty, so the copy can say something true.
  const calState = usingLive ? 'live'
    : !winStart ? 'nodates'
    : calError ? 'failed'
    : 'none';
  // Bar heights scale across the PRICED days only. Including the un-costed ones dragged the
  // floor to 0, which flattened every real price into the top of the range.
  // Every price per person on this page is divided by this: adults and children, never babies.
  const paxCount = perPersonHeads({ adults: Number(sAdults) || 2, children: sChildren, childAges: sChildAges });
  // A package's p.p. price, as the package search and the matrix divide it: by the travellers who
  // are not infants (a lap infant is not a share of the price).
  //
  // Hotel Only is shown as the TOTAL for the whole stay, never per person or per night (Levent,
  // 23 Dec 2026): dividing by one makes every figure built on this (the strip, the live check, the
  // moved-price notes, the "from" chip and the phone bar) the party's total in one place.
  const stayOnly = transport === 'hotel_only';
  const ppPax = stayOnly ? 1 : paxCount;
  // The per-person figure a bar PRINTS. Heights, "flat week" and the "Lowest price" flag are read
  // off it, not off the party totals behind it: totals of €111 and €112 both print "€56", and
  // scaling on the totals drew one of seven identical "€56" bars at half height under a "Lowest
  // price" flag (Belle Ocean, 9–15 Dec 2026).
  const shownPP = (p) => (Number(p.price) > 0 ? (p.pp ?? perPersonFrom(p.price, ppPax)) : 0);
  const priced = priceDays.filter((p) => p.price > 0).map(shownPP);
  const pMin = priced.length ? Math.min(...priced) : 0;
  const pMax = priced.length ? Math.max(...priced) : 1;
  const priceVaries = pMin !== pMax;
  // Do the dates on screen leave from more than one airport (UI-03)? Only then is the code
  // worth printing under each column: with one airport it repeats seven times and says nothing,
  // with two it explains why one date is cheaper than its neighbour.
  //
  // Not memoised: it is a Set over at most seven strings, and `priceDays` is built
  // conditionally just above, which is exactly the shape the compiler cannot verify a
  // useMemo against.
  const airportsVary = new Set(priceDays.map((p) => p.from).filter(Boolean)).size > 1;
  // The cheapest whole-party total on screen, for the page's "from" figure (a total, not p.p.).
  const totals = priceDays.filter((p) => p.price > 0).map((p) => p.price);
  const minTotal = totals.length ? Math.min(...totals) : 0;
  // Which day carries the "Lowest price" flag. Days routinely TIE at the cheapest figure, and
  // matching on price alone badged every one of them — three bars all shouting "lowest" tells
  // the traveller nothing. The earliest day at that price wins the flag.
  // The matrix names its own "Cheapest" (lowest total, then the longest trip, then the date
  // closest to the one asked: the contract's tie-break), so it is not re-derived here.
  const lowIdx = useMatrix
    ? priceDays.findIndex((p) => p.cheapest && p.price > 0)
    : priceDays.findIndex((p) => p.price > 0 && shownPP(p) === pMin);
  // ── A hotel only World2Meet can sell on these dates ─────────────────────────────
  // The header search opens a hotel it names straight on THIS page — it never passes through the
  // results list, so it never carries `live=1`. When the cache calendar comes back with nothing
  // at all for the week, the old page said "No availability for these dates" and offered no way
  // to check, which on a hotel searched by name reads as "we do not sell it". Ask the one
  // question that settles it — can World2Meet sell THIS hotel for THESE dates — and if so, use
  // the same live-check layout a results card opens with.
  //
  // Only on a genuinely empty answer: EVERY day of the visible week has come back, none with a
  // price, and no block failed (the "try again" panel owns that). The week arrives in more than
  // one block, so "the first block was empty" is not enough — deciding on it fired a supplier call
  // and could flip the page to the live layout and back when the next block brought prices.
  const weekAnswered = cal.scope === calScope && winDates.length > 0
    && winDates.every((iso) => cal.answered.has(iso));
  // Hotel only: in flight + hotel mode the package matrix decides (contract Ch 3 §4).
  const w2mKey = (!useMatrix && !urlLive && hotelCode && baseCheckIn && weekAnswered && !calError && !usingLive)
    ? [hotelCode, destination, baseCheckIn, nights, sAdults, sChildren, sRooms, sChildAges].join('|')
    : null;
  const [w2mSell, setW2mSell] = useState({ key: null, ok: false });
  useEffect(() => {
    if (!w2mKey) return;
    const key = w2mKey;
    const ctrl = new AbortController();
    let live = true;
    fetchUnpricedHotels({
      destinations: destination ? [destination] : [],
      hotelCodes: [String(hotelCode)],
      checkIn: baseCheckIn,
      checkOut: addDaysISO(baseCheckIn, nights),
      adults: sAdults, children: sChildren, childAges: sChildAges, rooms: sRooms,
    }, { signal: ctrl.signal }).then((list) => {
      if (live) setW2mSell({ key, ok: list.some((h) => String(h.hotelCode) === String(hotelCode)) });
    });
    return () => { live = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w2mKey]);
  // Still waiting on that answer — the strip keeps its skeleton rather than flashing "no
  // availability" for the second before the live layout replaces it.
  const w2mChecking = w2mKey != null && w2mSell.key !== w2mKey;
  const liveOnly = urlLive || (w2mKey != null && w2mSell.key === w2mKey && w2mSell.ok);

  // The strip opens with the traveller's OWN departure date already selected, so the check
  // button is there for the date they searched instead of asking them to re-pick it. Derived
  // rather than stored: an explicit pick always wins, and because `applyFilter` clears the
  // pick, editing the search falls back to whatever the new departure date is — no effect, no
  // extra render pass, nothing to keep in sync.
  const pickedISO = selectedISO ?? notBeforeToday(baseCheckIn);
  // Flight + Hotel with the date strip: nothing is checked until the traveller PICKS a departure
  // date there (Levent, 17 Nov 2026). Arriving from a hotel search or the results page, the link's
  // date is only where the strip opens — checking it unpicked showed a holiday "available" with no
  // day selected on the strip.
  // A day IS selected (Levent, 18 Nov 2026) when the traveller clicked one, or when they came from
  // a results card: its link carries that card's package for exactly this day (urlPkg), so the
  // day is shown selected and the button works at once. A hotel-name search carries no package:
  // nothing is selected and the button waits for a pick. The strip's tick and the button follow
  // this ONE rule — before, the tick showed the link's date while the button still said "pick a
  // date", and only picking another day and back made it work.
  const urlDayChosen = !!(urlPkg && pickedISO && urlPkg.checkin === pickedISO);
  // No cheapest date was found for a page opened without dates: the default one is nobody's choice,
  // so Hotel Only selects nothing either (HD-05).
  const noOwnDate = !selectedISO && !ovr.checkIn && (autoLanding || autoLand === 'missed');
  const mustPickDay = (pkgMode && useMatrix && !selectedISO && !urlDayChosen && !stayFixed) || (!urlDayChosen && !stayFixed && noOwnDate);
  // Position of the picked day IN THE VISIBLE WEEK, for the highlight alone. -1 once the
  // traveller has paged away from it, which correctly leaves no bar selected on screen — and -1
  // while no day is selected (mustPickDay), so the strip never ticks a day the button ignores.
  const pickedIdx = (selectedISO && selectedDep && useMatrix)
    ? priceDays.findIndex((p) => p.departure === selectedDep)
    : mustPickDay ? -1 : priceDays.findIndex((p) => p.iso === pickedISO);

  // On a phone the strip shows three cards at a time and scrolls sideways (26 Nov 2026: the
  // picked day, usually the middle of seven, sat half off-screen behind the arrow). Whenever the
  // picked day or the dates on the strip change, the picked card is brought to the middle. On a
  // wide screen the strip does not scroll, so this does nothing there.
  // The strip element arrives through a callback ref (state), not useRef: it mounts in whatever
  // render the prices land in, which need not change any other value this effect watches.
  const [fcStripEl, setFcStripEl] = useState(null);
  const fcStripDays = priceDays.map((p) => p.iso).join(',');
  // Once per change, as soon as the strip has been laid out: a ResizeObserver waits for a real
  // width when the price section is not measured yet.
  useEffect(() => {
    const strip = fcStripEl;
    if (!strip) return undefined;
    let done = false;
    const align = () => {
      if (done || strip.clientWidth < 40 || strip.scrollWidth <= strip.clientWidth + 1) return;
      const col = strip.children[pickedIdx >= 0 ? pickedIdx : 0];
      if (!col) return;
      done = true;
      const s = strip.getBoundingClientRect();
      const c = col.getBoundingClientRect();
      const left = strip.scrollLeft + (c.left - s.left) - (strip.clientWidth - c.width) / 2;
      // Instant, not smooth: the cards are still filling in with prices at this point, and a
      // layout change mid-animation made the snap points pull a smooth scroll back to the start.
      strip.scrollTo({ left: Math.max(0, left), behavior: 'instant' });
    };
    // Right away (layout is measurable after the render); the frame and the observer only
    // matter when the section had no width yet, and do nothing once aligned.
    align();
    const frame = requestAnimationFrame(align);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(align) : null;
    ro?.observe(strip);
    return () => { cancelAnimationFrame(frame); ro?.disconnect(); };
  }, [fcStripEl, pickedIdx, fcStripDays]);
  // The picked day itself is read from the whole cache, NOT the visible week, so paging never
  // silently drops the traveller's chosen date out of the action card and the checkout hand-off.
  const keepsStay = (p) => !stayFixed
    || (!!p && p.depdate === pickedISO && packageApplies(p, pickedISO, addDaysISO(pickedISO, nights)));
  const pickedEntry = stayFixed ? (matrix.days.find((d) => d.pkg && keepsStay(d.pkg)) || null) : (selectedISO && selectedDep && useMatrix && matrix.days.find((d) => d.departure === selectedDep && d.iso === selectedISO))
    || (pickedISO ? byDate[pickedISO] : null);
  // The package the live check asks about: a date picked in the matrix, else the results card's
  // package on its own day, else the matrix's package for the day on screen (a date typed in the
  // search bar). It answers only its own stay (packageApplies); any other stay asks its dates.
  // Airports ticked anew here make a new question: the card's own package no longer answers it.
  const cardPkgCounts = !!urlPkg && ovr.origins === undefined && (!urlPkg.travelDays || matrixTravelDays === urlPkg.travelDays);
  // Another trip length neither: that date's package of the new length does (its nights and flights).
  const cardPkgHere = cardPkgCounts && urlPkg.checkin === pickedISO && keepsStay(urlPkg);
  const pkgOffer = !pkgMode ? null
    : (pkgPick || (cardPkgHere ? urlPkg : null) || pickedEntry?.pkg || null);
  // The date on screen is the matrix's package for it — also when it was never clicked: the
  // page opens on the check-in of its link, and a trip-length chip only changes the nights. A
  // 7-day package of an overnight flight has 5 nights; kept at the link's 6, the live check asked
  // (and the checkout would have booked) 2 → 8 Jul, an 8-day trip, under "7 days" (Levent,
  // 16 Nov 2026, Delphin Diva). So adopt the package's nights as a click on the date does
  // (pickDay), keeping the trip length the matrix was asked for so it is not asked again.
  const adoptNights = pkgMode && useMatrix && !stayFixed && !pkgPick && !(cardPkgCounts && urlPkg.checkin === pickedISO)
    && pickedEntry?.pkg?.checkin === pickedISO && Number(pickedEntry.pkg.nights) > 0
    ? Number(pickedEntry.pkg.nights) : null;
  // The airport the offer on screen leaves from (HD-01, "Actief aanbod"): the one checked live, the
  // one the traveller took, else the winner of the chosen date. Null while that is not known yet.
  const activeFrom = !pkgMode ? null
    : liveFlights?.from || (liveChecked || ovr.originPicked || holdCardAirport || poolSize === 1 ? origin
      : mustPickDay || matrix.loading ? null : (pkgOffer?.from || pickedEntry?.from || null));
  useEffect(() => {
    if (adoptNights == null || adoptNights === nights) return;
    setOvr((p) => ({ ...p, nights: adoptNights, travelDays: matrixTravelDays }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adoptNights, nights]);
  // In `liveOnly` there is no cache to read a day out of, but the traveller still has a date —
  // the one they searched — and the action card is the whole point of the page.
  const pd = (pickedISO && (liveOnly || Object.keys(byDate).length))
    ? {
      iso: pickedISO, day: calDay(pickedISO), date: calDate(pickedISO),
      // A package total is already whole euros for the whole trip (rounded once, up).
      price: useMatrix ? (Number(pickedEntry?.price) || 0) : roundHotelStay(pickedEntry?.price ?? 0, roomsCount),
      currency: pickedEntry?.currency || 'EUR',
      lowest: useMatrix ? !!pickedEntry?.cheapest : !!pickedEntry?.isLowest, nights,
    }
    : null;

  // The dates the page SHOWS. With a flight that is the trip: outbound flight date → return
  // flight date, the day the strip is keyed by and the results card shows. The hotel stay can
  // start a day later after an overnight flight (Bali: out Wed 6 Jan, check-in Thu 7 Jan), and
  // showing the check-in in the date field, action card and overview while the strip selected
  // the departure read as two different trips (Levent, 28 Oct 2026). Hotel only: the stay.
  const stayCi = pd?.iso || baseCheckIn;
  const stayCo = stayCi ? addDaysISO(stayCi, nights) : baseCheckOut;
  const ownPkg = pkgMode && packageApplies(pkgOffer, stayCi, stayCo);
  const tripFrom = pkgMode ? ((ownPkg && pkgOffer.depdate) || pickedEntry?.departure || stayCi) : stayCi;
  // The trip ends on the day the return flight leaves, so its days are the length chosen; a landing
  // after midnight is said with the flight ("+1 day"), never as a longer trip (Levent, 26 Dec 2026).
  const tripTo = pkgMode ? ((ownPkg && pkgOffer.retdate) || pickedEntry?.pkg?.retdate || stayCo) : stayCo;
  const tripDays = pkgMode ? packageTravelDays(tripFrom, tripTo) : null;
  const tripDayLabel = tripDays
    ? t('stayBar.daysChip', { count: tripDays, defaultValue: `${tripDays} ${tripDays === 1 ? 'day' : 'days'}` })
    : dayLabel(nights);

  // The picked day was live-checked and came back with NO bookable rooms. It stays selected
  // on screen (pickDay refuses re-picks, not the original selection), so the action card must
  // say so — not quote the stale cache estimate under a green "available" tick.
  const dayUnavailable = !!(pd && checkedEmpty.has(emptyKey(pd.iso)));
  // ── HD-04: the selection changed after the first successful check ──
  // `liveChecked` goes false with every committed change, so "post-live and not checked" IS the
  // question still to be asked. It waits for the strip (stored prices): that says which package,
  // airport and nights the date stands for. A date with nothing to sell is never asked. Stored
  // hotel prices that could not be read say nothing about a stay: that one is asked all the same.
  const calWait = !useMatrix && !urlLive && !pkgNoDates && !!winStart
    && (calLoading || (cal.scope !== calScope && !calError));
  const recheckWaits = matrix.loading || calWait || w2mChecking || (adoptNights != null && adoptNights !== nights);
  const recheckPending = postLive && !liveChecked && !!pickedISO && !hotelOff && !dayUnavailable && (
    recheckWaits ? (!mustPickDay || !!typedDay)
      : !mustPickDay && (((usingLive || liveOnly) && !!pd) || (!pkgMode && !!calError)) && pickedEntry?.state !== 'NO_VALID_COMBINATION');
  const recheckReady = recheckPending && !recheckWaits;
  // What the page shows as "being checked or checked": the sections stay in place meanwhile.
  const checkShown = liveChecked || recheckPending;
  // Whether the picked day carries a cache estimate at all. A lavender (un-cached) day has
  // price 0 — every card that would print "from €{pd.price}" must check this first, or a
  // failed live check quotes "from €0" as if it were a fare.
  const pdEstimate = Number(pd?.price) > 0;

  const filtersTouched = Object.keys(ovr).length > 0;
  // ── the one "from" figure the page quotes ────────────────────────────────────
  // Everything headline-priced (hero chip, Book card, mobile bar, share text, the checkout
  // hand-off) reads this, so those can never disagree with each other.
  //
  // It follows what the traveller actually asked for: the day they picked, else the cheapest
  // day the calendar just returned. Once ANY filter is touched it will NOT fall back to the
  // total the results card arrived with — that number priced the search they just changed, and
  // showing it beside a re-priced calendar quotes two different stays at once. When there is
  // nothing true to quote it is null and the UI says so, rather than inventing a figure (this
  // used to read a hardcoded 765 on a cold visit).
  const stayFrom = (() => {
    // The supplier was asked about the picked day and said no. Whatever the cache once
    // estimated for it is not a price anyone can pay — the hero chip, Book card and mobile
    // bar all read this figure, and each of them would otherwise quote €X beside the red
    // "not available" card.
    if (dayUnavailable) return null;
    if (Number(pd?.price) > 0) return Number(pd.price);
    if (usingLive && minTotal > 0) return minTotal;
    if (!filtersTouched && Number(hotel?.totalAmount) > 0) return Number(hotel.totalAmount);
    return null;
  })();
  // Per person — the calendar prices a whole stay for the whole party.
  const fromPP = stayFrom != null ? perPersonFrom(stayFrom, ppPax) : null;

  // ── the meal plans that exist on the SELECTED day ────────────────────────────
  // Live availability is authoritative but it is a SUPPLIER hit, made only when the traveller
  // asks for it. The cache's own `cheapest` endpoint answers the narrower question for free:
  // asked for one hotel on one date it returns `boardFacets` — e.g. {"RO":1,"BB":1} — so the
  // picker can name this hotel's real meal plans for the day on show without calling a
  // supplier at all. (Verified per hotel: 130163 sells RO+BB where 300984 sells only RO.)
  const [dateBoards, setDateBoards] = useState(null);
  // Whether the boards probe FAILED, as opposed to never having run. Both leave `dateBoards`
  // null and both make the picker offer every meal plan, which is the right fallback: hiding
  // a plan this hotel may well sell would be a claim we cannot support. But the hint
  // under the picker must not tell a traveller to "check a date" when they already have and
  // the call fell over.
  const [boardsFailed, setBoardsFailed] = useState(false);
  const pickedIso = pd?.iso || baseCheckIn;
  useEffect(() => {
    if (!hotelCode || !destination || !pickedIso) { setDateBoards(null); return; }
    const roomsN = Math.max(1, parseInt(sRooms, 10) || 1);
    const qs = new URLSearchParams({
      destinations: destination, hotelCodes: String(hotelCode),
      checkIn: pickedIso, checkOut: addDaysISO(pickedIso, nights),
      adults: sAdults, children: sChildren, rooms: String(roomsN),
      pageSize: '1', source: 'combined',
    });
    if (roomSplit) qs.set('occupancy', roomSplit);
    let cancelled = false;
    fetch(`${CONTRACTS_API}/contracts/cheapest?${qs.toString()}`)
      // A 5xx that answers with a JSON body carries no boardFacets, and `Object.keys` of
      // nothing is an empty list, indistinguishable from "this hotel sells no meal plan on
      // that day". Read the status, so an outage is known to be an outage.
      .then((r) => { if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); return r.json(); })
      .then((j) => { if (!cancelled) { setDateBoards(Object.keys(j?.boardFacets || {})); setBoardsFailed(false); } })
      // The failure is kept classified (a SOURCE_ERROR with its cause) rather than as `true`,
      // like every other catch on this page; the hint below only needs to know it happened.
      .catch((e) => { if (!cancelled) { setDateBoards(null); setBoardsFailed(fromFailure(e, { sources: ['cache-boards'] })); } });
    return () => { cancelled = true; };
  }, [hotelCode, destination, pickedIso, nights, sAdults, sChildren, sRooms, roomSplit]);

  // ── shareable link ──────────────────────────────────────────────────────────
  // A shared link must re-open the SAME stay, so the whole search context rides in
  // the query string (this page reads those as its fallback when there's no in-app
  // router state) — same contract as the Results card's deep link, minus the long
  // image URL, which the page re-fetches anyway. Dates follow the day the traveller
  // has actually picked in the calendar, not just the one they arrived with.
  const shareCheckIn  = pd?.iso || baseCheckIn;
  const shareCheckOut = pd?.iso ? addDaysISO(pd.iso, nights) : baseCheckOut;
  const shareUrl = (() => {
    const qs = new URLSearchParams();
    const put = (k, v) => { if (v != null && String(v).trim() !== '' && String(v) !== 'undefined') qs.set(k, String(v)); };
    put('checkIn', shareCheckIn);   put('checkOut', shareCheckOut);
    put('adults', sAdults);         put('children', sChildren);
    put('rooms', sRooms);           put('childAges', sChildAges);
    put('nights', nights);          put('destination', destination);
    // the recipient sees the same trip: same transport mode, same departure airport
    put('transport', transport);    put('origin', origin);
    // display fallbacks, so the recipient never sees "Hotel 123456" while the record loads
    put('name', hotelName);         put('loc', locLabel);
    put('stars', stars || '');      put('currency', hotel?.currency || '');
    put('total', hotel?.totalAmount);
    // `siteOrigin`, NOT `origin` — that name is the departure airport in this component,
    // and shadowing it here put the airport param above into a temporal dead zone.
    const siteOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const q = qs.toString();
    // The hotel's permanent URL where it has one, so a shared link is the address Google
    // indexes (08.21 §2); the code URL otherwise, which shows the same page.
    const permanent = typeof seoPage?.canonicalPath === 'string' && seoPage.canonicalPath.startsWith('/hotel/') ? seoPage.canonicalPath : null;
    return `${siteOrigin}${permanent || `/hotel/${hotelCode}`}${q ? `?${q}` : ''}`;
  })();

  // Editing the bar changed only component state, so the address bar disagreed with the screen:
  // a refresh threw the edits away and Back left the page instead of undoing them. Push the
  // edited context into the URL (replace, so one Back still leaves the hotel) — the page already
  // reads these params as its cold-start fallback, which is what makes a refresh survive.
  //
  // A date picked in the strip is part of that context too (Ch1 §7: clicking a date makes it
  // the selected date and moves the window with it). Its stay is written, not the one the page
  // opened on. The pick used to land here only through what it changes besides the date (its
  // airport, a stay a night shorter), so the bar kept the OLD date beside the NEW date's stay
  // length and airport, and a refresh re-opened a trip that was neither. Nothing is written
  // before a click (Unified Results T29), and every key this does not set is left as it came,
  // the search's ± days among them.
  const urlCheckIn = selectedISO || baseCheckIn;
  const urlCheckOut = selectedISO ? addDaysISO(selectedISO, nights) : baseCheckOut;
  useEffect(() => {
    if ((!filtersTouched && !selectedISO) || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const set = (k, v) => { if (v != null && String(v).trim() !== '') url.searchParams.set(k, String(v)); };
    set('checkIn', urlCheckIn);   set('checkOut', urlCheckOut);
    set('adults', sAdults);       set('children', sChildren);
    set('rooms', sRooms);         set('childAges', sChildAges);
    set('nights', nights);
    set('transport', transport);  set('origin', origin);
    // The results card's airport, held while the traveller has not chosen another (see cardFrom).
    if (holdCardAirport) url.searchParams.set('fromCard', cardFrom);
    else url.searchParams.delete('fromCard');
    if (stayFixed) url.searchParams.set('fixedStay', '1');
    else url.searchParams.delete('fixedStay');
    // Dates the page chose by itself are looked up again after a refresh; the traveller's own are kept.
    if (landed && urlCheckIn === landed.checkIn && nights === landed.nights) url.searchParams.set('auto', '1');
    else if (autoMode && (ovr.checkIn || ovr.nights != null || selectedISO)) { url.searchParams.set('auto', 'day'); url.searchParams.delete('duration'); }
    if (ovr.originPicked && ovr.origin) url.searchParams.set('pickedFrom', ovr.origin);
    else url.searchParams.delete('pickedFrom');
    // Airports ticked anew here survive a refresh too.
    if (ovr.origins) url.searchParams.set('origins', ovr.origins);
    else if (ovr.origins !== undefined) url.searchParams.delete('origins');
    // The birthdays survive a refresh with everything else, and LEAVE the URL the moment they
    // stop matching the ages being priced — a stale date is worse than none (see childDob.js).
    if (sChildDobs) url.searchParams.set('childDobs', sChildDobs);
    else url.searchParams.delete('childDobs');
    // Who sleeps in which room (several rooms only), so a refresh keeps the rooms as arranged.
    if (Number(sRooms) > 1 && sOccupancy) url.searchParams.set('occupancy', sOccupancy);
    else url.searchParams.delete('occupancy');
    // The card's package belongs to its own stay: a stay edited away from it leaves the link, so a
    // refresh never asks that package's flights for another stay.
    if (urlPkg && (ovr.origins !== undefined || urlCheckIn !== urlPkg.checkin || urlCheckOut !== urlPkg.checkout)) {
      for (const k of ['pkgOut', 'pkgBack', 'pkgDep', 'pkgRet', 'pkgHome', 'pkgFrom', 'pkgTo', 'pkgFlight', 'pkgDays']) url.searchParams.delete(k);
    }
    // The card's total goes with it, for the same reason: refreshed onto another stay, the page
    // falls back to that figure (`stayFrom`) until the strip answers, and would quote the card's
    // price for a date the card never priced.
    if (urlCheckIn !== paramCheckIn || urlCheckOut !== paramCheckOut) url.searchParams.delete('total');
    if (url.toString() !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [filtersTouched, selectedISO, urlCheckIn, urlCheckOut, paramCheckIn, paramCheckOut, sAdults, sChildren, sRooms, sOccupancy, sChildAges, sChildDobs, nights, transport, origin, urlPkg, stayFixed, holdCardAirport, cardFrom, ovr.originPicked, ovr.origin, ovr.origins, landed, autoMode, ovr.checkIn, ovr.nights]);

  // Only a REAL "from" figure goes in the message; `stayFrom` already refuses the €0 the price
  // cache returns for an uncosted day and the total of a search that has since been edited.
  const shareFrom = fromPP;
  const shareDates = shareCheckIn
    ? `${calDate(shareCheckIn)}${shareCheckOut ? ` – ${calDate(shareCheckOut)}` : ''}`
    : '';
  const sharePax = t('chips.adults', { count: Number(sAdults) || 2 })
    + (Number(sChildren) > 0 ? t('chips.childrenSuffix', { count: Number(sChildren) }) : '');
  const shareMeta = [shareDates, tripDayLabel, sharePax].filter(Boolean).join(' · ');
  const shareText = [
    `${hotelName} — ${locLabel}`,
    shareMeta,
    shareFrom == null ? '' : stayOnly
      ? t('chips.fromStayTotal', { amount: pc(shareFrom) })
      : t('chips.fromPP', { amount: pc(shareFrom) }),
  ].filter(Boolean).join('\n');

  // Live rates as "room type → its board options". Selection still addresses the flat
  // `liveRooms.rooms` array by index, so the booking hand-off keeps the exact rateKey.
  const allRoomGroups = useMemo(() => groupRoomsByBoard(liveRooms?.rooms, i18n.language), [liveRooms, i18n.language]);
  // "Care (Meals)" narrows the rates on show. Filtering happens AFTER grouping so each
  // surviving board keeps its original `index` — that handle is the rateKey the booking
  // hand-off needs, and re-indexing a filtered input would book the wrong rate.
  const roomGroups = useMemo(() => {
    const pref = BOARD_PREFS.find((b) => b.id === boardPref);
    if (!pref?.match) return allRoomGroups;
    return allRoomGroups
      .map((g) => ({ ...g, boards: g.boards.filter((b) => pref.match.test(`${b.boardLabel} ${b.boardCode || ''}`)) }))
      .filter((g) => g.boards.length > 0)
      .map((g) => ({ ...g, cheapest: g.boards[0] }));
  }, [allRoomGroups, boardPref]);
  // What the room LIST shows: the priced groups above, plus every room or board the supplier
  // returned without a rate, as a "Check price" row (withUnpricedRooms). A room with no price is
  // there, so it is listed rather than dropped, and a hotel whose rooms all came back unpriced
  // still shows its rooms instead of reading as sold out. Selection, the cheapest flag and the
  // checkout all keep reading `roomGroups`, which holds priced rates only.
  const listGroups = useMemo(() => {
    const pref = BOARD_PREFS.find((b) => b.id === boardPref);
    const unpriced = (liveRooms?.unpriced || [])
      .filter((r) => !pref?.match || pref.match.test(`${r.board || ''} ${r.boardCode || ''}`));
    return withUnpricedRooms(roomGroups, unpriced, i18n.language);
  }, [roomGroups, liveRooms, boardPref, i18n.language]);
  const boardFilterHidAll = (allRoomGroups.length > 0 || liveRooms?.unpriced?.length > 0) && listGroups.length === 0;

  // ── which rate the page is quoting ───────────────────────────────────────────
  // The card above the room list and the room list itself must name the SAME rate. They did
  // not: the card opened on index 0 of the flat array — the cheapest rate from any supplier,
  // before the "Care (meals)" filter — while the list below only ever showed the rates that
  // survived that filter. A traveller who had asked for Bed & Breakfast was quoted an All
  // Inclusive price and board they could not see, could not have chosen, and could not undo
  // except by clicking a room, which silently corrected the price they had already read.
  //
  // Derived rather than corrected in an effect: the fallback re-evaluates the moment the
  // filter changes, so there is no render where the two disagree and no state to keep in step.
  const visibleRateIndices = useMemo(
    () => new Set(roomGroups.flatMap(optionsOf).map((b) => b.index)),
    [roomGroups]
  );
  // An explicit pick wins for as long as it is still on screen; otherwise the cheapest rate
  // the traveller can actually see. `roomGroups` and each group's boards are both sorted
  // cheapest-first, so that is the first board of the first group.
  // HD-04: the room the traveller had chosen is not sold for the changed selection. Nothing takes
  // its place by itself: they choose again, and until then there is no total and no booking.
  const roomNeedsChoice = !!selectedRoom.gone && selectedRoom.live == null && roomGroups.length > 0;
  const liveIndex = (selectedRoom.live != null && visibleRateIndices.has(selectedRoom.live))
    ? selectedRoom.live
    : roomNeedsChoice ? null : (roomGroups[0]?.boards?.[0]?.index ?? null);

  /**
   * The price every other room row is measured against: the rate the page is CURRENTLY quoting
   * (UI-04 / Ch1 §8, Ch2 §6, Ch3 §6).
   *
   * It used to be each group's own cheapest, which answered a question nobody asks. A traveller
   * who has chosen a sea-view half-board room is not wondering what it costs relative to the
   * cheapest rate in that same room; they are wondering what moving from where they stand now
   * costs. Comparing against the cheapest also made every figure a surcharge, so a room that
   * would SAVE them money looked like one more thing to pay for, and the way back down was
   * invisible.
   *
   * Searched across `roomGroups` rather than the group being drawn, because the quoted rate can
   * sit in a different room, and in a collapsed one: the baseline must not change just because
   * its row is off screen.
   */
  const liveRatePrice = useMemo(() => {
    if (liveIndex == null) return null;
    for (const g of roomGroups) {
      for (const b of optionsOf(g)) if (b.index === liveIndex) return b.price;
    }
    return null;
  }, [roomGroups, liveIndex]);

  /**
   * Who a deposit per traveller is counted for: every traveller who pays a share.
   *
   * A lap infant is not one, so it never divides the deposit. For the deposit only, as the server
   * counts it; prices per person on the page are divided by `paxCount`.
   */
  const depositPax = useMemo(() => {
    const p = splitFareTypes(Number(sAdults) || 2, sChildAges ? sChildAges.split(',') : []);
    return Math.max(1, p.adults + p.children);
  }, [sAdults, sChildAges]);

  // live selection → live price shown in the Book Now card / mobile bar / checkout
  const liveRoom = (liveRooms?.rooms?.length && liveIndex != null) ? liveRooms.rooms[liveIndex] : null;
  // The mandatory local costs of THAT rate (UI-09). Live data only, so nothing before the check;
  // they move with the traveller's room choice and travel to the checkout with it.
  // Hotelbeds states the tax payable at the hotel only in its rate check (CheckRate), not in
  // availability: the selected Hotelbeds room is checked once (by rateKey) and its amount shown
  // (Rome 17813: €42 payable on arrival, 5 Nov 2026). Never added to any price.
  // The same check carries the supplier's remarks for that rate (`rateComments`, Levent 20 Nov
  // 2026), so it now runs for every selected Hotelbeds rate, not only one whose local costs are
  // unknown: one call per rate the traveller picks, answered once and remembered by rateKey.
  const [checkedRates, setCheckedRates] = useState(() => restoredLive?.checkedRates || {});
  // Keyed by the whole offer: rooms of different shapes are one rate each, and all of them are checked.
  const selRateKey = liveRoom && String(liveRoom.supplier || 'hotelbeds').toLowerCase() === 'hotelbeds' ? offerKey(liveRoom) : null;
  useEffect(() => {
    if (!selRateKey || selRateKey in checkedRates) return;
    let alive = true;
    setCheckedRates((m) => ({ ...m, [selRateKey]: null }));
    axiosInstance.post('/hotel-availability/checkrate', checkrateBody(liveRoom), { timeout: SUPPLIER_TIMEOUT })
      .then(({ data }) => {
        if (alive) setCheckedRates((m) => ({ ...m, [selRateKey]: { localCost: localCost(data?.localCosts), localCharges: data?.localCharges ?? null, remarks: data?.rateComments ?? null } }));
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selRateKey]);
  // World2Meet sends a rate's remarks only with its booking-rules check (never with availability):
  // the selected W2M rate is checked once, as the Hotelbeds one above (tracker r10, 24 Nov 2026).
  const selW2m = liveRoom && String(liveRoom.supplier || '').toLowerCase() === 'w2m' && liveRoom.bookingCode && liveRoom.w2mHotelCode && liveRoom.stayCheckin
    ? liveRoom : null;
  const selW2mKey = selW2m ? `w2m|${selW2m.w2mHotelCode}|${selW2m.bookingCode}|${selW2m.stayCheckin}|${selW2m.stayCheckout}|${sAdults}|${sChildAges}|${sRooms}|${roomSplit}` : null;
  useEffect(() => {
    if (!selW2mKey || selW2mKey in checkedRates) return;
    let alive = true;
    setCheckedRates((m) => ({ ...m, [selW2mKey]: null }));
    axiosInstance.post('/hotel-availability/w2m-remarks', {
      bookingCode: selW2m.bookingCode, w2mHotelCode: selW2m.w2mHotelCode,
      checkin: selW2m.stayCheckin, checkout: selW2m.stayCheckout,
      adults: Number(sAdults) || 2,
      children: sChildAges ? sChildAges.split(',').length : 0,
      childAges: sChildAges ? sChildAges.split(',').map(Number) : [],
      rooms: Number(sRooms) || 1,
      ...(roomSplit ? { occupancy: roomSplit } : {}),
    }, { timeout: SUPPLIER_TIMEOUT })
      .then(({ data }) => {
        // W2M's DirectPayment supplements (city tax, resort fee), as the admin reads them from the
        // same check that brings the remarks (Ana y Jose Holbox, 26 Nov 2026: 2.179,92 MXN).
        if (alive) setCheckedRates((m) => ({ ...m, [selW2mKey]: { localCost: localCost(data?.localCosts), localCharges: data?.localCharges ?? null, remarks: data?.rateComments ?? null } }));
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selW2mKey]);
  const checkedRate = selRateKey ? checkedRates[selRateKey] : selW2mKey ? checkedRates[selW2mKey] : null;
  const liveLocalCost = liveRoom?.localCost || checkedRate?.localCost || null;
  // "Belangrijke informatie van het hotel" (V1.1 + V1.2, 27 Nov 2026): the selected rate's local
  // charges as its live check states them (pending until it answers; Diana: no information), and
  // the hotel's transfer notice and deposit. Shown only when the admin has switched the box on.
  const liveCharges = liveRoom ? chargesOfRate({ supplier: liveRoom.supplier, checked: checkedRate?.localCharges }) : null;
  const hotelInfo = useHotelInfo({
    hotelCode, supplier: liveRoom?.supplier || null, destination, country: info?.countryIso || null,
  });
  // Adults Only (V2.2 §04): no age threshold is known, so a party with a child cannot book it.
  const partyHasChildren = (Number(sChildren) || 0) > 0;
  const adultsOnlyBlocked = !!hotelInfo?.adultsOnly && partyHasChildren;
  // The supplier's remarks for THIS rate, in full; they follow the traveller's room choice.
  const liveRemarks = remarksOfRate(liveRoom, checkedRate?.remarks);
  // The board of THAT rate, named exactly as the room rows name it — the availability recap
  // has to move with the traveller's choice, so picking half board over the cheapest all-in
  // rate changes the price and the board type together. Derived straight from the selected
  // rate rather than from rateInfo, whose map only covers the rates a board FILTER left on
  // screen; the selection can point outside it.
  const liveBoard = liveRoom ? boardInfo(liveRoom.boardCode, liveRoom.board).label : null;
  // The board the hero chip and the booking card name: the selected room's, else the meal plan
  // the traveller asked for, else nothing (nothing is known before a check).
  const shownBoard = liveBoard || (() => { const bp = BOARD_PREFS.find((b) => b.id && b.id === boardPref); return bp ? boardPrefLabel(bp.id, bp.label) : null; })();

  // ── the live price against the estimate it replaced ──────────────────────────
  // The strip quotes a CACHED estimate per day; the check then asks the supplier what that day
  // really costs. Either answer is worth stating outright — a saving the traveller was not
  // told about is a saving they did not get, and an increase discovered at the checkout is
  // worse than one shown here — so the estimate stays on screen struck through and the
  // difference is named.
  //
  // The two figures are comparable, and it is worth saying why: the calendar endpoint takes no
  // departure airport, so like `liveRoom.price` it prices the STAY for the whole party and
  // neither carries a flight. Comparing the calendar figure against the room+flight total
  // would manufacture a difference the size of an airfare.
  //
  // BASIS IS EVERYTHING, and it is why this computes the move twice. The strip is priced PER
  // PERSON and the card quotes the party TOTAL; striking one against the other would invent a
  // change of exactly the party size. Each surface compares against its own basis, and each
  // subtraction is done on the ROUNDED figures actually printed, so "€286 → €305, €19 higher"
  // adds up on screen rather than to a hidden third decimal.
  // (cacheWas / liveNow / ppMoved: below liveTotal, which a package compares against.)

  // ── which meal plans this hotel actually sells ───────────────────────────────
  // The picker used to offer all six unconditionally, so a hotel that only sells room-only
  // still advertised All Inclusive and the traveller found out only after running a check.
  // Nothing in the content record helps: `/hotels/bulk` has a `boards` field but the cache
  // leaves it empty for every hotel tested. The live availability response is the one
  // authoritative source, so once rates are in we list only the boards they contain, each
  // with the cheapest price on it. Before that we cannot know, and say so rather than imply
  // the list is this hotel's.
  const boardsKnown = allRoomGroups.length > 0;
  const boardOptions = useMemo(() => {
    // No live rates yet, but the cache already told us which boards this hotel sells on the
    // selected day — list exactly those (no prices; the cache only reports which exist).
    if (!boardsKnown) {
      if (!dateBoards) return BOARD_PREFS.map((b) => ({ ...b, label: boardPrefLabel(b.id, b.label) }));
      const onDate = BOARD_PREFS.filter((b) => b.id && dateBoards.includes(b.id));
      if (!onDate.length) return BOARD_PREFS.map((b) => ({ ...b, label: boardPrefLabel(b.id, b.label) }));
      return [
        { id: '', label: boardPrefLabel('', 'No preference') },
        ...onDate.map((b) => ({ id: b.id, label: boardPrefLabel(b.id, b.label) })),
        ...BOARD_PREFS.filter((b) => b.id && b.id === boardPref && !dateBoards.includes(b.id))
          .map((b) => ({ id: b.id, label: boardPrefLabel(b.id, b.label), note: t('stayBar.notOnThisDate', 'not on this date') })),
      ];
    }
    const rates = allRoomGroups.flatMap(optionsOf);
    const cheapestOn = (pref) => rates
      .filter((b) => pref.match.test(`${b.boardLabel} ${b.boardCode || ''}`))
      .reduce((lo, b) => (lo == null || b.price < lo ? b.price : lo), null);
    const offered = BOARD_PREFS.filter((b) => b.match).map((b) => ({ ...b, price: cheapestOn(b) }));
    return [
      { id: '', label: boardPrefLabel('', 'No preference') },
      ...offered.filter((b) => b.price != null)
        .map((b) => ({ id: b.id, label: boardPrefLabel(b.id, b.label), note: t('stayBar.fromPrice', { amount: moneyCompact(roundHotelStay(b.price, roomsCount), { currency: ccy }), defaultValue: `from ${moneyCompact(roundHotelStay(b.price, roomsCount), { currency: ccy })}` }) })),
      // A board the traveller has chosen that these dates don't offer stays visible and
      // labelled, so the list never silently drops the option they are looking at.
      ...offered.filter((b) => b.price == null && b.id === boardPref)
        .map((b) => ({ id: b.id, label: boardPrefLabel(b.id, b.label), note: t('stayBar.notOnTheseDates', 'not on these dates') })),
    ];
  }, [boardsKnown, allRoomGroups, boardPref, ccy, dateBoards, t, roomsCount]);
  // Counted over the list that is RENDERED, which includes rooms that came back without a
  // price. Counting roomGroups (priced only) would report fewer boards than are on screen.
  const nBoards = useMemo(() => boardCount(listGroups), [listGroups]);

  // Per-rate facts for the cards: board wording, occupancy, per-night / per-guest splits and
  // the real cancellation position. Keyed by the rate's index in the flat `rooms` array —
  // the same handle selection and the booking hand-off already use. An unpriced row is keyed
  // by its own string index ("u0"), which no priced rate can ever share.
  const rateInfo = useMemo(() => {
    const out = new Map();
    for (const g of listGroups) {
      for (const b of optionsOf(g)) {
        out.set(b.index, rateDetails(b, { nights, adults: Number(sAdults) || 2, children: Number(sChildren) || 0 }));
      }
    }
    return out;
  }, [listGroups, nights, sAdults, sChildren]);

  // The single cheapest bookable rate in the hotel — earns the "Lowest price" flag. Groups are
  // already cheapest-first, so this is the first board of the first group, unless a refundable
  // offer leads there at a little more: the flag stays with the offer that really costs least.
  const cheapestIndex = useMemo(
    () => roomGroups.flatMap(optionsOf).reduce((lo, b) => (lo == null || b.price < lo.price ? b : lo), null)?.index ?? null,
    [roomGroups]
  );

  // Big resorts return 15+ room types (57 for a 2-room party at Royal Holiday Palace); show
  // three and let the traveller open three more at a time, never the whole list in one go
  // (Levent, 5 Dec 2026: one click opened 51 rooms; batch 3: three, not six).
  const ROOMS_STEP = 3;
  const [roomsShown, setRoomsShown] = useState(ROOMS_STEP);
  const visibleGroups = listGroups.slice(0, roomsShown);
  const roomsLeft = Math.max(0, listGroups.length - roomsShown);
  // Room types fold (batch 3): the one holding the selected rate is open, the rest show only
  // their name. What the traveller opens or closes by hand stays that way; the selection itself
  // lives in selectedRoom and never changes by folding.
  const [roomOpen, setRoomOpen] = useState({});
  const selGroupKey = listGroups.find((g) => optionsOf(g).some((b) => b.index === liveIndex))?.key ?? null;
  // "Other offers" under a board: folded until opened, or while the chosen offer is one of them.
  const [othersOpen, setOthersOpen] = useState({});
  const isRoomOpen = (key) => roomOpen[key] ?? (key === selGroupKey);

  // ── Flight modal: real filtering and sorting over the LIVE result set ──────────────
  // Every flight keeps `idx`, its position in `liveFlights.flights`, because that is what
  // `selectedFlight` addresses and what the booking hand-off reads for `flightKeys`.
  // Filtering and sorting reorder the view only — never the array underneath the selection.
  // Memoised so its identity is stable across renders — otherwise the `|| []` minted a fresh
  // array every render, and the `[allFlights]` effect below (clearFlightFilters) fired on
  // every render, each setState re-rendering: an infinite "maximum update depth" loop.
  const allFlights = useMemo(() => liveFlights?.flights || [], [liveFlights]);
  const cheapestFare = allFlights.length ? Math.min(...allFlights.map((f) => f.totalPrice || Infinity)) : null;
  const facets = useMemo(() => flightFacets(allFlights), [allFlights]);
  const [fSort, setFSort] = useState('price');
  // Flight type ('all' | 'direct' | 'stops') and baggage ('any' | 'included' | 'excluded')
  // are one-of-three choices, so they are a single value each rather than three booleans that
  // could contradict one another.
  const [fType, setFType] = useState('all');
  const [fBaggage, setFBaggage] = useState('any');
  const [fAirlines, setFAirlines] = useState([]);
  // Arrival airports ticked (only offered where the flights land at two or more, e.g. IST / SAW).
  const [fArrivals, setFArrivals] = useState([]);
  // Phone only: the filter rail is a sheet over the list rather than a column beside it.
  const [filterSheet, setFilterSheet] = useState(false);
  // Desktop only: the rail folds away to a tab down the left edge, giving the cards the
  // width back. Open to begin with — a filter nobody can see is a filter nobody uses.
  const [railOpen, setRailOpen] = useState(false);   // folded until asked for: the list is what the dialog is for
  // Departure-time sliders. `null` means untouched: the range is whatever the results span,
  // so a slider dropped back to its ends filters nothing.
  const [fOutRange, setFOutRange] = useState(null);
  const [fRetRange, setFRetRange] = useState(null);
  const [showAllAirlines, setShowAllAirlines] = useState(false);
  // How many cards the list shows before "Show more flights". A comparison list is only
  // useful while it can be held in view; forty cards is a scroll, not a comparison.
  //
  // The count is stored ALONGSIDE the list it was counted against, so a new filter or sort
  // — which mints a new `modalFlights` — falls back to the first page on its own. An effect
  // watching the list would have done the same thing a render later, and one render showing
  // forty cards of a list the traveller has just narrowed is exactly the flicker to avoid.
  const [pager, setPager] = useState({ list: null, n: MODAL_PAGE });

  // A slider with no facet behind it has no bounds to drag between; `span` supplies them and
  // doubles as the untouched value.
  const outSpan = facets.outboundSpan;
  const retSpan = facets.returnSpan;
  const outRange = fOutRange || (outSpan ? [outSpan.min, outSpan.max] : FULL_DAY);
  const retRange = fRetRange || (retSpan ? [retSpan.min, retSpan.max] : FULL_DAY);
  // Only a range NARROWER than the span is a constraint — the full span keeps every flight,
  // including any whose departure time could not be read.
  const outConstrained = !!(outSpan && fOutRange && (outRange[0] > outSpan.min || outRange[1] < outSpan.max));
  const retConstrained = !!(retSpan && fRetRange && (retRange[0] > retSpan.min || retRange[1] < retSpan.max));

  const modalFlights = useMemo(() => {
    const tagged = allFlights.map((f, idx) => ({ ...f, idx }));
    return sortFlights(applyFlightFilters(tagged, {
      type: fType,
      baggage: fBaggage,
      airlines: fAirlines,
      arrivals: fArrivals,
      outboundRange: outConstrained ? outRange : null,
      returnRange: retConstrained ? retRange : null,
    }), fSort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFlights, fType, fBaggage, fAirlines, fArrivals, outRange[0], outRange[1], retRange[0], retRange[1],
    outConstrained, retConstrained, fSort]);

  const activeFilterCount = (fType !== 'all' ? 1 : 0) + (fBaggage !== 'any' ? 1 : 0)
    + (fAirlines.length ? 1 : 0) + (fArrivals.length ? 1 : 0) + (outConstrained ? 1 : 0) + (retConstrained ? 1 : 0);
  const clearFlightFilters = () => {
    setFType('all'); setFBaggage('any'); setFAirlines([]); setFArrivals([]);
    setFOutRange(null); setFRetRange(null); setShowAllAirlines(false);
  };
  const toggleAirline = (code) =>
    setFAirlines((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  // A filter set that survives one search rarely fits the next — reset when results change.
  // Except the routing choice made on the results page (?routing=nonstop, build order step 13):
  // it is set again on every new list that has a non-stop flight to keep. A list without one
  // starts unfiltered, so no box the traveller cannot see is left ticked.
  const wantsNonstop = qp('routing').toLowerCase() === 'nonstop';
  useEffect(() => {
    if (keepFiltersRef.current) { keepFiltersRef.current = false; return; }
    clearFlightFilters();
    if (wantsNonstop && allFlights.some((f) => stopsOf(f) === 0) && allFlights.some((f) => stopsOf(f) > 0)) setFType('direct');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allFlights]);
  const shownFlights = pager.list === modalFlights ? pager.n : MODAL_PAGE;

  // ── which flight the page is holding (spec 2.7, 3.6, 3.10) ──────────────────────
  // Two kinds of selection, with different rights, and the page used to treat them as one
  // index that any new list or airport simply overwrote:
  //
  //  - the AUTOMATIC default: the cheapest flight within the stop ceiling (pickPriorityIndex),
  //    taken among the flights the traveller's filters let through. It is the page's choice,
  //    so it follows the filters: tick "Direct flights" and it moves to the cheapest direct.
  //  - an EXPLICIT pick: the flight the traveller clicked in the list. It is theirs, so it is
  //    never replaced. Not by a filter that excludes it, not by a list fetched again for the
  //    same trip, not by a cheaper fare turning up. If a filter excludes it, or a fresh answer
  //    no longer has it, it stays on screen as their choice with a notice, and the package
  //    cannot be booked until they choose again or clear the filters (`flightNeedsChoice`).
  //
  // A pick belongs to the trip it was made on (airport and dates): a new day or a new airport
  // is a new question, and fetchFlights lets the old pick go.
  const liveTrip = liveFlights?.from ? tripKey(liveFlights.from, liveFlights.checkin, liveFlights.checkout) : null;
  const pick = flightPick && flightPick.trip === liveTrip ? flightPick : null;
  const pickIdx = pick ? allFlights.findIndex((f) => flightSig(f) === pick.sig) : -1;
  // A fresh, readable answer for the same trip that no longer carries the chosen flight. Not
  // while a check runs or after one failed: then we simply do not know yet.
  // (Fares that came back without a price are not "gone" either: that answer says nothing
  // about whether the chosen flight still flies, only that nobody priced it.)
  const pickLost = !!pick && !!liveFlights && !flightsChecking && !flightsFailed && !flightsPriceUnknown && pickIdx < 0;
  const filtersOn = activeFilterCount > 0;
  const passingIdx = useMemo(() => new Set(modalFlights.map((f) => f.idx)), [modalFlights]);
  // The package's own flight (the one the results card priced), when the live answer holds it.
  // It is the page's default, so it yields to the traveller's filters like any default would.
  const pkgSig = liveFlights?.pkgSig || null;
  // The flights whose own times make exactly the stay being booked (utils/packageHandoff
  // stayOfFlight, the admin's check-in / check-out rule). The page's default is taken among them
  // when there are any: a cheaper flight landing a day before the check-in left the traveller a
  // night with no hotel and the cart a shorter stay than the trip on screen (Jasmine Palace,
  // Levent 3 Dec 2026). The others stay in the list to choose. None fits: no preference.
  const stayFit = useMemo(
    () => (transport === 'package' ? stayFitIndexes(allFlights, liveFlights?.checkin, liveFlights?.checkout) : null),
    [allFlights, liveFlights?.checkin, liveFlights?.checkout, transport],
  );
  // Whether the card's fare had checked baggage (see `autoIdx`).
  const pkgCheckedBag = pkgOffer?.checkedBag === true;
  const autoIdx = useMemo(() => {
    if (!allFlights.length) return -1;
    const inStay = (idx) => !stayFit || stayFit.has(idx);
    // The cheapest of the flights at these indexes, or -1 when there are none.
    const cheapestOf = (idxs) => (idxs.length ? idxs[pickPriorityIndex(idxs.map((i) => allFlights[i]))] : -1);
    const every = allFlights.map((_, i) => i);
    // The card said "Ruimbagage inbegrepen": the automatic choice keeps a fare that carries it
    // whenever one fits the stay. A cheaper fare without checked baggage changed what the card
    // had promised (Ma Biche Kemer, 17 Jul 2027: EUR 1,116 with baggage on the card, EUR 1,027
    // without it after the live check; Levent, 20 Dec 2026). The traveller can still choose a
    // fare without baggage, or filter for one.
    const fitStay = every.filter(inStay);
    const withBag = pkgCheckedBag ? fitStay.filter((i) => baggageOf(allFlights[i]) === 'included') : [];
    const fitting = withBag.length ? withBag : fitStay;
    if (pkgSig) {
      const at = allFlights.findIndex((f) => flightSig(f) === pkgSig);
      // Only while it is still the cheapest (Levent, 24 Nov 2026): the card's flight was the
      // cheapest when the night priced it, and fares move during the day. A cheaper flight for
      // the same stay is the one a traveller who chose nothing should get ("€64 more than the
      // cheapest option" on an automatic choice, Cologne → Antalya 18 Apr 2027). The same STAY:
      // a cheaper flight that does not fit it is not compared (see `stayFit`).
      const cheapest = cheapestOf(fitting);
      const pkgFare = Number(allFlights[at]?.totalPrice);
      const lowest = Number(allFlights[cheapest]?.totalPrice);
      const stillCheapest = at >= 0 && !(Number.isFinite(pkgFare) && Number.isFinite(lowest) && lowest < pkgFare);
      // And only with checked baggage when the card promised it and a fare with it fits the stay:
      // the confirm can match the card's flights as a cheaper fare without it (DUS-LIS EW
      // 9602/9603, 8 Feb 2027: 23 kg on the card, a 0 kg BASIC after the live check; Levent
      // 22 Dec 2026). The bag rule above used to be skipped whenever the card's flight matched.
      const keepsBag = !pkgCheckedBag || !withBag.length || withBag.includes(at);
      if (stillCheapest && keepsBag && inStay(at) && (!filtersOn || passingIdx.has(at))) return at;
    }
    if (filtersOn) {
      // The automatic choice follows the filters, but never gives up checked baggage on its own:
      // an airline or a "direct only" tick is not a yes to a fare without it (Levent, 23 Dec 2026).
      // When nothing that passes keeps it, the flight stays and the traveller chooses (and agrees
      // on Save). Asking for flights without checked baggage is that yes.
      const own = cheapestOf(fitting);
      const passing = every.filter((i) => passingIdx.has(i)
        && (fBaggage === 'excluded' || !losesCheckedBag(allFlights[own], allFlights[i])));
      const pick = cheapestOf(passing.filter(inStay));
      if (pick >= 0) return pick;
      if (passing.length) return cheapestOf(passing);
    }
    return cheapestOf(fitting);
  }, [allFlights, filtersOn, passingIdx, pkgSig, stayFit, pkgCheckedBag, fBaggage]);
  // Index into `allFlights` of the flight on the card, or -1 when the explicit pick is gone.
  const selectedFlight = pick ? pickIdx : autoIdx;
  // The flight held does not pass the filters that are set: an explicit pick they now exclude,
  // or filters that exclude every flight, so not even a default can honour them.
  const flightOffFilters = filtersOn && selectedFlight >= 0 && !passingIdx.has(selectedFlight);
  const flightNeedsChoice = transport === 'package' && (pickLost || flightOffFilters);
  // The fare the traveller is holding right now — every other card's price impact is measured
  // against this, and it moves as soon as they choose a different flight.
  const selectedFare = selectedFlight >= 0 ? (allFlights[selectedFlight]?.totalPrice ?? null) : null;
  /* The alternatives: everything that matches the filters EXCEPT the flight already held
     (§12B.9, UI-24). That one is shown on its own above the list, so the traveller is not
     asked to spot their own choice among the options they are choosing between.

     Kept as its own list rather than filtered in place, because the counts, the facets and
     `passingIdx` are all about what MATCHES the filters, and the held flight does match. It
     has been moved, not excluded. */
  const listedFlights = useMemo(
    () => modalFlights.filter((f) => f.idx !== selectedFlight),
    [modalFlights, selectedFlight],
  );
  /* The held flight itself, for the card above the list. Only when it is actually in the
     matching set: a pick that was lost, or that the traveller's own filters now exclude, has
     a notice of its own and must not be shown as though it were still theirs to keep. */
  const heldFlight = useMemo(
    () => modalFlights.find((f) => f.idx === selectedFlight) || null,
    [modalFlights, selectedFlight],
  );
  // A package is priced and booked WITH a flight that is current and inside the traveller's own
  // filters. A flight check that failed or came back without a price, or a choice still to be
  // made, leaves no bookable total: never the room alone, quietly booked as a hotel-only stay.
  const flightBlocked = transport === 'package' && (flightsFailed || flightsPriceUnknown || flightNeedsChoice);
  const liveFlight = !flightBlocked && selectedFlight >= 0 ? (allFlights[selectedFlight] || null) : null;
  // The card said "Ruimbagage inbegrepen" and the page's own choice has none: no fare with checked
  // baggage was sold live for this trip. Said next to the price, never a silent swap (Levent,
  // 22 Dec 2026). Not for a flight the traveller picked: that one is their choice.
  const checkedBagDropped = transport === 'package' && pkgCheckedBag && !pick && !!liveFlight && baggageOf(liveFlight) !== 'included';
  // The rooms' package margin follows the flight actually selected (see `liveRooms`).
  const liveFlightPrice = Number(liveFlight?.totalPrice) || null;
  // Set while rendering, not in an effect: an effect runs after the screen is painted, so the
  // supplier's price without the margin (€ 2.222 before € 2.495) was on screen, and bookable, for
  // a moment (31 Dec 2026).
  if (marginFlight !== liveFlightPrice) setMarginFlight(liveFlightPrice);

  // Escape closes the dialog, like the photo explorer and the flight-details dialog on this
  // same page — but the filter SHEET first when one is up, because on a phone that sheet is
  // covering the list and dismissing the whole dialog would throw away the search with it.
  useEffect(() => {
    if (!modalOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (filterSheet) setFilterSheet(false); else setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, filterSheet]);

  // Focus goes into the dialog on open and back to whatever opened it on close. Without
  // this, opening from "Change flight" leaves the caret behind the overlay: the first Tab
  // walks into the page underneath rather than into the list that just appeared.
  const modalCloseRef = useRef(null);
  const modalOpenerRef = useRef(null);
  useEffect(() => {
    if (!modalOpen) return undefined;
    modalOpenerRef.current = document.activeElement;
    modalCloseRef.current?.focus();
    return () => {
      // A sheet left open on a phone would still be over the list when the dialog is
      // reopened, and — reopened on a wide screen — over a rail with room to sit beside it.
      setFilterSheet(false);
      const opener = modalOpenerRef.current;
      modalOpenerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, [modalOpen]);
  const flightModalRef = useRef(null);
  useDialogFocus(flightModalRef, modalOpen);   // Tab stays inside

  // Flights and rooms are searched in parallel but must appear TOGETHER — a flight card
  // shown before its rooms have loaded reads as "flight found, no hotel", and a stay with
  // no available rooms isn't a bookable holiday at all. So both sections hold on the loading
  // skeleton until BOTH results are in. Flights are only awaited for a package search; on
  // own-transport there is no flight leg to wait for.
  // A package whose airport had no flight while the other airports are still being asked: there
  // is no package price yet. The room alone was shown meanwhile as the live price (€43 p.p.
  // "€172 lower", Best Nobel 25 Nov, CRL → CGN, Levent 5 Nov 2026), until CGN came in at €149.
  const probingNoFlight = transport === 'package' && !!liveFlights?.probing && !(liveFlights?.flights || []).length;
  const marginsPending = !marginsAsked && !!liveRoomsRaw?.rooms?.length;
  const liveBusy = (transport === 'package' && (flightsChecking || probingNoFlight)) || roomsChecking || marginsPending || recheckPending;
  // Another airport taken by the traveller is being checked: flights and rooms stay in place, but the
  // price on screen is no longer the one they are choosing, so it is not shown and not booked (HD-04).
  const airportChecking = transport === 'package' && !!liveFlights?.checkingAirport;
  const priceBusy = liveBusy || airportChecking;

  // Hotel + flight only. The airport transfer is priced and added at the checkout now, so
  // this page never quotes a total that includes something it does not sell.
  // Whole euros (rule 10): a package rounds hotel + flight once; hotel only rounds per room.
  // The flightBlocked guard stays: with a failed or unpriced flight check there is no package
  // to quote, and the room price alone presented as a trip total is the wrong number.
  // A package has no live total while its flight is still being checked: the room alone, shown
  // for a moment as "flight + hotel" (€105 p.p. before €341, 7 Oct 2026), is not that price.
  // Hotel only is priced the moment the room is in, as before.
  // And no flight at all is no package: the room alone was shown as "flight + hotel" on a day
  // with no flight (€213 p.p. against €450, Eftalia Ocean 24 Nov, 25 Oct 2026).
  const packageNoFlight = transport === 'package' && liveChecked && !flightsChecking && !liveFlights?.probing && !flightBlocked && !liveFlight;
  const liveTotal = liveRoom && !marginsPending && !flightBlocked && !packageNoFlight && !(transport === 'package' && (flightsChecking || probingNoFlight))
    ? roundStayTotal(liveRoom.price || 0, liveFlight?.totalPrice || 0, roomsCount)
    : null;
  const displayTotal = liveTotal != null ? liveTotal : stayFrom;
  // A room is really chosen (the cheapest one is, on arrival): the heading then says "Your room"
  // and asks for a choice only when one is still needed (HD-08.1).
  const roomChosen = !!liveRoom && !liveBusy;
  // The price bar on a wide screen (HD-07.1): from the first confirmed price on, never before.
  // While a later check runs it stays, without a price and without a way to book.
  const [barSeen, setBarSeen] = useState(false);
  const quoteLive = liveTotal != null && !priceBusy;
  if (quoteLive && !barSeen) setBarSeen(true);
  if (quoteLive && liveChecked && !postLive) setPostLive(true);

  // The package total this same room would make with another flight: its package margin follows
  // the flight (withRoomMargins), so a difference in fares is not the difference in price. The
  // other-airport chips compare THIS with the confirmed total (Levent, 26 Nov 2026: the saving
  // against the confirmed price for the same dates, travellers and hotel option).
  const bagText = (b) => (!b ? t('flightModal.check.notStated', 'not stated')
    : b.kg ? `${b.kg} kg` : b.pieces ? t('flightModal.check.pieces', { count: b.pieces, defaultValue: `${b.pieces} pieces` })
      : t('flightModal.check.notIncluded', 'not included'));
  const cancelText = (c) => (c.refundable === false ? t('flightModal.check.nonRefundable', 'non-refundable')
    : c.from ? t('flightModal.check.freeUntil', { date: niceDate(addDaysISO(c.from, -1)), defaultValue: `free until ${niceDate(addDaysISO(c.from, -1))}` })
      : t('flightModal.check.asBooked', 'as stated with the room'));
  const saveFailed = ['flight-gone', 'room-gone', 'failed'].includes(saveCheck?.status);
  // `room`: another rate for the same stay (the live check on Save flight); the page's own by default.
  const packageTotalWith = (flightTotal, room = liveRoom) => {
    if (!room || !(Number(flightTotal) > 0)) return null;
    const net = Number(room.supplierPrice ?? room.price) || 0;
    const margin = margins?.apply ? packageMarginOf(margins, { flightNet: Number(flightTotal), hotelNet: net }) : 0;
    return roundStayTotal(margin > 0 ? round2(net + margin) : net, Number(flightTotal), roomsCount);
  };

  /* Does Hotelbeds sell a transfer between this airport and this hotel? Asked once per
     airport+hotel+date, only for a package (hotel-only has no arrival to meet), and only
     after a day has been checked — before that there is no date to quote against.

     The same call checkout makes on its add-ons step, so a yes here is the same yes the
     traveller meets there. Anything other than a service list leaves the row off: a
     promise of "added at checkout" that checkout cannot keep is worse than silence. */
  useEffect(() => {
    if (transport !== 'package' || !liveChecked || !destination || !hotelCode) return;
    const day = pd?.iso || baseCheckIn;
    if (!day) return;
    // Timed to the flight's landing, never a guessed hour (Levent, 17 Dec 2026): checkout offers
    // no transfer without the flight times, so this row is not promised without them either.
    const arr = liveFlight?.outLegs?.[liveFlight.outLegs.length - 1]?.arrival;
    const arrOk = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(String(arr || ''));
    if (!arrOk) { setTransferOffered(false); return; }
    const outbound = `${String(arr).slice(0, 16)}:00`;
    const key = `${destination}|${hotelCode}|${day}|${outbound}`;
    if (transferAskedRef.current === key) return;
    transferAskedRef.current = key;
    axiosInstance.post('/transfer-availability/search', {
      fromType: 'IATA', fromCode: destination,
      toType: 'ATLAS', toCode: String(hotelCode),
      outbound,
      adults: Number(sAdults) || 2, children: Number(sChildren) || 0, infants: 0,
    })
      .then(({ data }) => setTransferOffered((data?.results?.hotelbeds?.services || []).length > 0))
      .catch(() => setTransferOffered(false));
  }, [transport, liveChecked, destination, hotelCode, pd?.iso, baseCheckIn, liveFlight, sAdults, sChildren]);

  const cacheWas = pdEstimate ? Number(pd.price) : null;
  // The live price is rounded by the SAME whole-euro rule as the cache figure it is compared
  // with (rule 10). Nearest-rounding here against a cache that rounds up would report a false
  // "€1 lower" on most stays.
  // Flight + Hotel: the strip quotes a package (flight + hotel), so the live answer it is
  // compared with is the package total, never the room alone (that "moved" by an airfare).
  const liveNow = useMatrix ? liveTotal : (liveRoom ? roundHotelStay(liveRoom.price, roomsCount) : null);
  /** One traveller's share in whole euros — for the strip, where a bar is 9px of type wide. */
  const ppOf = (total) => (total != null ? perPersonFrom(total, ppPax) : null);
  // The move on the CARD's basis (party total) and on the STRIP's basis (per person). Null
  // when there is nothing honest to compare: no live answer yet, or a day the cache never
  // costed, where there is no earlier price to have moved from.
  const priceMoved = (cacheWas != null && liveNow != null && liveNow !== cacheWas)
    ? liveNow - cacheWas
    : null;
  const wasPP = ppOf(cacheWas);
  const nowPP = ppOf(liveNow);
  const ppMoved = (wasPP != null && nowPP != null && nowPP !== wasPP) ? nowPP - wasPP : null;
  // The green availability box on a Flight + Hotel page whose strip fell back to hotel prices
  // (the package matrix did not answer). Once the flight is priced the box quotes the HOLIDAY,
  // room + flight, as the price block below it does: it showed €66 p.p. (the room) beside a
  // €379 / €190 p.p. holiday total (Levent, 11 Nov 2026). No "moved" note there: the estimate
  // it would be measured against is a room-only price. The strip keeps its room comparison.
  const pkgBoxTotal = transport === 'package' && !useMatrix && liveTotal != null ? liveTotal : null;
  const boxNow = pkgBoxTotal ?? liveNow;
  const boxMoved = pkgBoxTotal != null ? null : priceMoved;
  const boxPPMoved = pkgBoxTotal != null ? null : ppMoved;
  // live-aware overview card numbers (hotel+flight base; transfer listed separately)
  const ovPax = (Number(sAdults) || 2) + (Number(sChildren) || 0);

  // The "Compare the lowest prices" filter bar shows the REAL search context when
  // the page was reached from a search (demo values only on direct visits).
  const niceDate = (iso) => {
    if (!iso) return null;
    const d = new Date(`${iso}T00:00:00`);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(i18n.language === 'nl' ? 'nl-BE' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  };
  // Editing any field re-prices the stay, so every live result gathered under the OLD
  // parameters is dropped: keeping them would show a price for a search the traveller
  // has just changed. The calendar re-fetches on its own (these values are its deps).
  // Other airports ticked in the bar (HD-01): every date is priced again from exactly these, and the
  // offer becomes the chosen date's winner among them. Date, length, party and meals stay.
  const applyAirports = (codes) => {
    const all = departureCodes.length > 1 && departureCodes.every((c) => codes.includes(c));
    const next = all ? [] : codes;
    const shown = originAny ? [] : poolRaw ? searchedOrigins : [origin];
    if (next.length === shown.length && next.every((c) => shown.includes(c))) return;
    setOvr((p) => ({
      ...p, origins: next.join(','), originPicked: false,
      origin: !next.length || next.includes(origin) ? origin : next[0],
    }));
    setPkgPick(null);
    setFlightPick(null);
    holdRoom();
    setLiveChecked(false);
    invalidateRooms(); setLiveRooms(null);
    invalidateFlights(); setLiveFlights(null);
  };

  // The room the traveller CHOSE goes along to the next check, which looks it up again (HD-04). A
  // second change while a check still runs keeps the one already held; the page's own default does
  // not go along, it is simply the cheapest again.
  const holdRoom = () => {
    if (liveRoom) keepRoomRef.current = postLive && selectedRoom.live != null ? liveRoom : null;
    else if (!postLive) keepRoomRef.current = null;
  };
  // The same offer once more, for a changed room or board whose live prices have aged (HD-04).
  const recheckOffer = (room) => {
    keepRoomRef.current = room;
    setLiveChecked(false);
    invalidateRooms(); setLiveRooms(null);
    invalidateFlights(); setLiveFlights(null);
  };
  const pricesAged = () => postLive && liveChecked && Date.now() - (liveRoomsRaw?.at || 0) > FLIGHT_CACHE_TTL_MS;
  // Another meal plan: the chosen room stays when it is sold with it, else the traveller chooses.
  const applyBoard = (id) => {
    setOvr((p) => ({ ...p, board: id }));
    const pref = BOARD_PREFS.find((b) => b.id === id);
    const fits = (b) => !pref?.match || pref.match.test(`${b.boardLabel} ${b.boardCode || ''}`);
    let room = liveRoom;
    if (postLive && liveRoom && selectedRoom.live != null) {
      const boards = optionsOf(allRoomGroups.find((g) => optionsOf(g).some((b) => b.index === selectedRoom.live)));
      const same = boards.find((b) => b.index === selectedRoom.live && fits(b)) || boards.find(fits);
      room = same || null;
      setSelectedRoom((p) => ({ ...p, live: same ? same.index : null, gone: !same }));
    } else if (selectedRoom.live == null) room = null;
    if (pricesAged()) recheckOffer(room);
  };
  const pickRoom = (rate) => {
    setSelectedRoom((p) => ({ ...p, live: rate.index, gone: false }));
    if (pricesAged()) recheckOffer(rate);
  };

  const applyFilter = (rawPatchIn) => {
    if (rawPatchIn?.origins) { applyAirports(rawPatchIn.origins); return; }
    // After the first check an unchanged value is no change, and a date of birth that keeps the age
    // prices nothing: neither asks a supplier again.
    if (postLive) {
      const now = {
        checkIn: pkgMode ? tripFrom : pickedISO, adults: String(sAdults), children: String(sChildren), rooms: String(sRooms),
        childAges: sChildAges, occupancy: sOccupancy, transport,
        nights: pkgMode && useMatrix ? matrixTravelDays - 1 : nights,
      };
      const ks = Object.keys(rawPatchIn);
      if (ks.every((k) => k === 'childDobs')) { setOvr((p) => ({ ...p, ...rawPatchIn })); return; }
      if (!mustPickDay && ks.every((k) => k in now && String(rawPatchIn[k]) === String(now[k] ?? ''))) return;
    }
    // With a flight the date field is the DEPARTURE date (it shows tripFrom). The page's own
    // state is the hotel check-in, so a departure whose flight lands the next day maps to that
    // day's check-in, and the strip selects the departure that was typed rather than the one
    // before it (Levent, 28 Oct 2026).
    let rawPatch = rawPatchIn;
    const typedDep = pkgMode && rawPatchIn?.checkIn
      ? matrix.days.find((d) => d.departure === rawPatchIn.checkIn) : null;
    if (typedDep) rawPatch = { ...rawPatchIn, checkIn: typedDep.iso };
    // An airport picked in the bar is the traveller's own choice and narrows the strip to it;
    // "No preference" ('') lets every airport compete again (the airport shown keeps following
    // the picked day's winner).
    let patch = rawPatch;
    if ('origin' in rawPatch) {
      const { origin: o, ...rest } = rawPatch;
      patch = o ? { ...rest, origin: o, originPicked: true } : { ...rest, originPicked: false };
    }
    const keys = Object.keys(patch);
    // HOW the traveller gets there (transport mode, departure airport) is not WHEN or WHO:
    // the live ROOM rates were priced for dates and occupancy that these edits don't touch,
    // so they stay on screen — clearing them forced a pointless second availability check.
    // Only the flight is re-resolved (and the transfer, when flights are toggled).
    if (keys.length && keys.every((k) => k === 'origin' || k === 'originPicked' || k === 'transport')) {
      const addsFlight = patch.transport === 'package' && transport === 'hotel_only';
      setOvr((p) => ({ ...p, ...patch, ...(addsFlight ? { fixedStay: true } : patch.transport === 'hotel_only' ? { fixedStay: false } : {}) }));
      if (addsFlight) {
        // Their hotel stay stays selected, and so does its room when the check below still has it.
        const day = pd?.iso || baseCheckIn;
        setPkgPick(null);
        setSelectedISO(day); setSelectedDep(day);
        setMCentre({ base: matrixBase, date: day });
        if (liveRoom || !postLive) keepRoomRef.current = liveRoom;
        keepForFlightRef.current = true;
      }
      invalidateFlights();          // orphan any in-flight flight response
      // A new airport (or flights switched off) is the traveller's own new choice, and a flight
      // picked from the old airport cannot fly from the new one.
      setFlightPick(null);
      const nextTransport = patch.transport ?? transport;
      const nextOrigin = patch.origin ?? origin;
      if (nextTransport === 'hotel_only') {
        // Flights off: the flight leaves the price. The room stays.
        setLiveFlights(null);
        // The room is sold under other terms without a flight, so it is asked again (HD-04).
        if (postLive) { holdRoom(); setLiveChecked(false); invalidateRooms(); setLiveRooms(null); }
        return;
      }
      const checkin = pd?.iso || baseCheckIn;
      if (!checkin || !destination) { setLiveFlights(null); return; }
      // Before any availability check the flight section isn't on screen at all, so
      // re-resolving it here would be a supplier hit nobody sees. The check itself fetches
      // under whatever transport/origin is set by then.
      if (!liveChecked) { setLiveFlights(null); return; }
      // Hotel only → Incl. flight is a different holiday: the page goes back to "Check price &
      // availability" and asks the suppliers only when the traveller clicks (no hidden live
      // call — Lowest Price by Entry §4, Levent 25 Oct 2026). After a first successful check it is
      // asked by itself (HD-04).
      if (patch.transport === 'package' && transport !== 'package') {
        setLiveChecked(false); invalidateRooms(); setLiveRooms(null); setLiveFlights(null);
        return;
      }
      const checkout = pd?.iso ? addDaysISO(pd.iso, nights) : baseCheckOut;
      fetchFlights(checkin, checkout, nextOrigin);
      return;
    }
    // A new length of stay is a new trip length for the matrix (a picked date's length is kept
    // only until the traveller sets one), and a new check-in or party is a new package question.
    setOvr((p) => ({
      ...p, ...patch, ...(keys.includes('nights') ? { travelDays: undefined } : {}),
      // Another date or length: with airports ticked, its own winner is the offer again (HD-01).
      ...(poolRaw && p.originPicked && (keys.includes('checkIn') || keys.includes('nights')) ? { originPicked: false } : {}),
      ...(keys.includes('checkIn') || keys.includes('nights') ? { fixedStay: false } : {}),
    }));
    holdRoom();
    if (!keys.every((k) => k === 'childDobs' || k === 'board')) setPkgPick(null);
    // Every live result was priced under the OLD parameters, so it goes — a rate fetched for
    // dates the traveller has just changed must never stay on screen, let alone be bookable.
    setLiveChecked(false);
    invalidateRooms();
    setLiveRooms(null);
    // The days found EMPTY are NOT forgotten any more. Each one is keyed by the duration and
    // party it was empty for (`emptyKey`), so under the new criteria nothing is disabled that
    // nobody has checked, and going back to the old criteria never checks a confirmed "no" again.
    invalidateFlights();
    setLiveFlights(null);
    // The PICKED DAY is a different matter. Changing a child's age doesn't move the stay,
    // and changing its length doesn't move the departure day — the day is still in the
    // strip, so clearing it made the traveller re-pick for nothing. Only a change of
    // check-in (or of who is travelling, which re-prices every day) drops it.
    // `childDobs` rides with `childAges` here: it prices nothing on this page, so a date
    // arriving alongside an age the traveller just saved must not drop the picked day.
    const keepsTheDay = keys.every((k) => k === 'childAges' || k === 'childDobs' || k === 'nights');
    if (typedDep) { setSelectedISO(typedDep.iso); setSelectedDep(typedDep.departure); }
    // After the first check only another date moves the day: a saved party is checked on it.
    else if (!keepsTheDay && (!postLive || keys.includes('checkIn'))) { setSelectedISO(null); setSelectedDep(null); }
    if (keys.includes('checkIn')) setTypedDay(postLive && pkgMode && !typedDep ? patch.checkIn : null);
  };
  const resetFilters = () => { keepRoomRef.current = null; setTypedDay(null); setSelectedRoom({}); setOvr({}); setPkgPick(null); setMAnchor({ base: null, date: null }); setMCentre({ base: null, date: null }); setSelectedISO(null); setSelectedDep(null); setWin({ base: null, start: null }); setLiveChecked(false); invalidateRooms(); setLiveRooms(null); invalidateFlights(); setLiveFlights(null); };

  // The same figure as `liveTotal`, so the overview can never quote a package the rest of the
  // page refuses to book (a failed or unpriced flight check, or a flight still to be chosen).
  // Recomputing the rounding here would just be a second chance to disagree with it.
  const ovBase = liveTotal;
  // The checked rate's information for the "Read more" dialog: the hotel box (local charges,
  // transfer notice, deposit, age) and the rate comments, in English as received.
  const aboutRateInfo = ovBase != null && !!liveRoom && !liveBusy;
  // The selected rate's comments from EVERY supplier (W2M's come from its own check), as the box
  // above the total showed them before (Levent, 5 Dec 2026: the transfer comment was missing).
  const aboutRemarks = aboutRateInfo ? liveRemarks : null;
  const aboutHasBox = aboutRateInfo && !!hotelInfo?.live && hotelInfoSections({
    localCharges: liveCharges, deposit: hotelInfo?.deposit, notice: hotelInfo?.notice,
    adultsOnly: !!hotelInfo?.adultsOnly, partyHasChildren,
  }).length > 0;
  const aboutHasRateInfo = aboutHasBox || !!String(aboutRemarks || '').trim();
  // PROMOTIONS & DISCOUNTS (spec v1.2 §5): an automatic promotion this stay qualifies for, as the
  // ONE central calculation answers it (utils/promotions). Only once there is a reliable live
  // price, and only automatic ones: a promo code is typed at checkout. The trip price stays as
  // it is; the discount is one extra line and the total (and the deposit) follow it.
  const ovPromoQuote = usePromotionQuote(ovBase != null ? promotionInput({
    product: pkgMode ? 'package' : 'hotel',
    hotelCode,
    travelDate: tripFrom,
    travellers: ovPax,
    eligiblePrice: ovBase,
    // What this travel costs SUNSKY (the supplier prices before the margin), for the margin check.
    eligibleCost: liveRoom
      ? (Number(liveRoom.supplierPrice ?? liveRoom.price) || 0)
        + (pkgMode ? (Number(liveFlight?.netPrice ?? liveFlight?.totalPrice) || 0) : 0)
      : null,
  }) : null);
  const ovPromo = ovBase != null && ovPromoQuote.applied?.amount > 0 && ovPromoQuote.applied.amount < ovBase
    ? ovPromoQuote.applied : null;
  // Whole-euro rules (Levent, 26 Nov 2026; utils/partyRounding), when on: the base offer after its
  // discount up to the smallest whole euro that divides by the travellers, infants included
  // (€ 409,61 for 2 -> € 410, € 205 p.p.), exactly as the server charges it. The trip price line
  // then shows that amount plus the discount, so the lines still add up to the total.
  const partyOn = partyRoundingActive();
  const ovPromoAmt = ovPromo ? ovPromo.amount : 0;
  const ovTotal = ovBase != null ? (partyOn ? baseForParty(ovBase - ovPromoAmt, ovPax) : cents(ovBase - ovPromoAmt)) : null;
  const ovTrip = ovBase == null ? null : partyOn ? cents(ovTotal + ovPromoAmt) : ovBase;
  // The green box quotes the same trip price (before the discount, as it always has), per person
  // over the adults and children, so its figure and the overview's agree. Its "lower/higher after the live
  // check" note is measured on what it shows.
  const boxShown = partyOn && boxNow != null && boxNow === liveTotal && ovTrip != null ? ovTrip : boxNow;
  const boxShownPP = boxShown == null ? null
    : stayOnly ? boxShown
      : (boxShown !== boxNow ? Math.round((boxShown / paxCount) * 100) / 100 : ppOf(boxShown));
  const boxMovedShown = boxMoved == null ? null : (boxShown - cacheWas || null);
  const boxPPMovedShown = boxPPMoved == null ? null : (Math.round((boxShownPP - wasPP) * 100) / 100 || null);
  // A total with cents (a percentage discount) shows them; whole euros stay as they always were.
  // The deposit the checkout will ask for on this total, under the same rule and the same
  // arithmetic (utils/checkoutPricing mirrors the server). Null when deposits are off or the
  // rule yields none, and then the overview says nothing about a split rather than guess one.
  // The trip kind (a package, or a stay) and the travellers who pay a share (not lap infants) are
  // what the server reads off the booking it creates, so they are what this preview uses too.
  // On the price after the promotion: deposit rules apply to the discounted travel price.
  const ovDeposit = ovTotal != null
    ? computeDeposit(checkoutCfg || DEFAULT_PRICING, ovTotal, tripFrom, { kind: pkgMode ? 'package' : 'hotel', pax: depositPax })
    : null;
  const shownBase = airportChecking ? null : ovBase;
  const shownTotal = airportChecking ? null : ovTotal;
  const shownDeposit = airportChecking ? null : ovDeposit;
  // "2027-01-27" → "27/01/2027": the balance date as SUNSKY prints every date.
  const ovDueDate = ovDeposit?.balanceDueDate ? ovDeposit.balanceDueDate.split('-').reverse().join('/') : '';

  // ── shared flight fetch (used on mount + day-click + airport/transport switches) ──
  //
  // Race guard: `flightSeqRef` is a monotonic id. Every fetch takes the next id and only
  // the CURRENT id may write results — a slow response from an airport or a date the
  // traveller has since moved away from is dropped, never painted. Anything that clears
  // `liveFlights` without starting a new fetch must bump the id too (invalidateFlights),
  // or the orphaned response would land on the cleared screen.
  //
  // Cache: raw supplier responses keyed by route+dates+pax, TTL 5 min, so going back to an
  // airport that was just checked does not pay a second supplier call.
  const flightSeqRef = useRef(0);
  const flightCacheRef = useRef(new Map());
  // The live check of ANOTHER airport the traveller clicked, numbered apart: the package on screen
  // stays while it runs, and anything that replaces that package drops its answer.
  const altSeqRef = useRef(0);
  // The room of a Hotel Only stay a flight is being added to: looked up again by the next check.
  const keepRoomRef = useRef(null);
  const keepForFlightRef = useRef(false);
  const roomPickRef = useRef(selectedRoom);
  useEffect(() => { roomPickRef.current = selectedRoom; }, [selectedRoom]);
  const invalidateFlights = () => { flightSeqRef.current += 1; altSeqRef.current += 1; };
  // The same race guard for the room check, which had none: an answer for a day the traveller
  // has since moved off landed on the new selection and quoted its rate there, as if it had
  // been checked for the new day. Anything that clears `liveRooms` bumps it (invalidateRooms).
  const roomsSeqRef = useRef(0);
  const invalidateRooms = () => { roomsSeqRef.current += 1; };
  // The party as flight fare types — the same split the checkout and the booking re-price on
  // (utils/fareTypes): an infant flies on a lap at the infant fare, a 12-year-old pays as an
  // adult. Sending every child as a "child" quoted a fare here that checkout then corrected.
  const flightParty = splitFareTypes(Number(sAdults) || 2, sChildAges ? sChildAges.split(',') : []);
  const flightSearchKey = (from, checkin, checkout) =>
    `${from}|${checkin}|${checkout}|${flightParty.adults}|${flightParty.children}|${flightParty.infants}`;
  // One supplier question at a time and never the same one twice within the TTL: a question still
  // being answered is shared, a real answer (`keep`) is reused, anything else is asked anew.
  const askOnce = (key, ask, keep) => {
    const cache = flightCacheRef.current;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at <= FLIGHT_CACHE_TTL_MS) return hit.answer;
    const mine = { at: Date.now() };
    mine.answer = ask().then(
      (data) => { if (!keep(data) && cache.get(key) === mine) cache.delete(key); return data; },
      (e) => { if (cache.get(key) === mine) cache.delete(key); throw e; },
    );
    cache.set(key, mine);
    return mine.answer;
  };
  // The package's stay asks the package's flight dates and arrival airport (an overnight flight
  // leaves the day before check-in); every other stay asks its own dates (utils/packageHandoff).
  // Every approved arrival airport with a package to this hotel, when there are two or more
  // (Istanbul IST / SAW): the live search asks each, so the flight dialog can offer them all and
  // its Arrival airport filter has something to filter (Levent, 27 Oct 2026). The supplier search
  // is per airport — asking the destination code alone only ever returned IST.
  const arrivalCodes = useMemo(() => {
    const a = pkgAirportsAround.arrivals;
    if (!a) return null;
    const codes = Object.entries(a).filter(([, st]) => (st?.trips || 0) > 0).map(([c]) => String(c).toUpperCase()).sort();
    return codes.length >= 2 ? codes : null;
  }, [pkgAirportsAround.arrivals]);
  // The package an airport is asked for on this stay: the offer's own, or the stored flight that
  // airport was shown with (storedAirports), so the live check asks exactly that flight's dates.
  const packageOfAirport = (from, checkin, checkout) => {
    if (packageApplies(pkgOffer, checkin, checkout) && pkgOffer.from === from) return pkgOffer;
    if (liveFlights?.checkin !== checkin || liveFlights?.checkout !== checkout) return null;
    if (liveFlights.from === from) return liveFlights.askedPkg || null;
    const alt = (liveFlights.alternatives || []).find((a) => a.code === from);
    return alt?.flight ? { ...flightAsPackage(alt.flight, { from }), checkin, checkout } : null;
  };
  const searchFlightsRaw = (from, checkin, checkout, pkg = pkgOffer) => {
    const fq = flightQuestion(pkg, checkin, checkout, destination);
    // Every arrival airport, on the package's own dates when there is one; the package's own
    // airport is always among them, so its flight is still found and confirmed as it is.
    const tos = arrivalCodes ? [...new Set([String(fq.to).toUpperCase(), ...arrivalCodes])] : [fq.to];
    if (tos.length === 1) return searchFlightsTo(from, fq, tos[0]);
    return Promise.allSettled(tos.map((to) => searchFlightsTo(from, fq, to))).then((settled) => {
      const ok = settled.filter((r) => r.status === 'fulfilled' && !flightAnswerFailed(r.value)).map((r) => r.value);
      if (!ok.length) {
        const first = settled.find((r) => r.status === 'fulfilled');
        if (first) return first.value;
        throw settled[0].reason;
      }
      // One answer with every airport's flights: the first answer's frame, the flights joined.
      const flights = ok.flatMap((d) => d?.results?.airtuerk?.flights || []);
      const base = ok[0];
      return { ...base, results: { ...base.results, airtuerk: { ...(base.results?.airtuerk || {}), available: flights.length > 0, flights } } };
    });
  };
  const searchFlightsTo = (from, fq, to) => {
    const key = `${flightSearchKey(from, fq.depdate, fq.retdate)}|${to}`;
    return askOnce(key, () => axiosInstance.post('/flight-availability/search', {
      from, to, depdate: fq.depdate, retdate: fq.retdate,
      adults: flightParty.adults, children: flightParty.children, infants: flightParty.infants,
      // A package holiday: the backend returns only what the airport's connection policy allows.
      package: true,
      // Only a real answer is kept. A supplier that failed inside a 200 used to be cached for
      // five minutes, so "Try again" replayed the same failure without asking anyone.
    }, { timeout: SUPPLIER_TIMEOUT }).then(({ data }) => data), (data) => !flightAnswerFailed(data));
  };

  const fetchFlights = (checkin, checkout, fromOverride = null) => {
    if (!destination) { invalidateFlights(); setLiveFlights(null); return; }
    // `fromOverride` exists because `origin` is read from this render's closure — the
    // airport-switch handlers fetch for the airport just picked, not the one on screen.
    const from = normaliseOrigin(fromOverride || origin);
    const seq = ++flightSeqRef.current;
    // A flight the traveller picked belongs to the trip it was picked for. Asking again about
    // the SAME trip (a retry, a re-check) keeps it, and it is looked up again by what it is in
    // the new answer; a different airport or other dates are a new question and let it go.
    const trip = tripKey(from, checkin, checkout);
    setFlightPick((p) => (p && p.trip !== trip ? null : p));
    // No `keep`: this is a new question (a new day, a new airport), and carrying the old fare
    // forward would park a price nobody has quoted for this choice underneath it.
    altSeqRef.current += 1;
    const pkgHere = packageOfAirport(from, checkin, checkout);
    setLiveFlights({ av: checking({ sources: ['airtuerk'] }) });
    askFlights(from, checkin, checkout, pkgHere).then((live) => {
      if (seq !== flightSeqRef.current) return;
      setLiveFlights(live);
      // The other airports are read from the stored flights, never searched live here (REV D §3.4).
      // Not after a failure: then the next step is a retry, not another airport.
      if (live.probing) loadOtherAirports(from, checkin, checkout, seq);
    });
  };

  // Ask one airport live for one stay: the search, and `pkgHere`'s own flight confirmed. Resolves
  // to what `liveFlights` becomes; never rejects (a failure is an answer of its own).
  const askFlights = (from, checkin, checkout, pkgHere) => {
    // The package's own flight is confirmed alongside the search: the search returns a capped
    // list, the confirm looks for exactly these flights (no cap). Only from the package's own
    // departure airport, and only for its own stay.
    const confirmReq = pkgHere
      ? askOnce(`confirm|${JSON.stringify(confirmBody(pkgHere, flightParty))}`,
        () => axiosInstance.post('/flight-availability/cached-search/confirm', confirmBody(pkgHere, flightParty), { timeout: SUPPLIER_TIMEOUT }).then(({ data }) => data),
        (data) => !!data?.flight)
      : Promise.resolve(null);
    const asked = { from, checkin, checkout, askedPkg: pkgHere && pkgHere !== pkgOffer ? pkgHere : null };
    return Promise.allSettled([searchFlightsRaw(from, checkin, checkout, pkgHere || pkgOffer), confirmReq]).then(([searched, confirmed]) => {
      // A 502 (the supplier failed) carries its answer in the body: SOURCE_ERROR, never "gone".
      const conf = confirmed.status === 'fulfilled' ? confirmed.value : (confirmed.reason?.response?.data || null);
      const confFlights = conf?.flight && (conf.status === 'CONFIRMED' || conf.status === 'PRICE_CHANGED')
        ? transformFlights({ results: { airtuerk: { flights: [conf.flight] } } }, from).filter((f) => flightIsPackage(f, pkgHere))
        : [];
      // The search failed: the package flight alone is still an answer; without it, the failure is.
      if (searched.status === 'rejected' && !confFlights.length) throw searched.reason;
      const data = searched.status === 'fulfilled' ? searched.value : { results: { airtuerk: { flights: [] } } };
      console.log('[Detail] flight-availability response', data?.results);
      const merged = pkgHere ? mergePackageFlight(transformFlights(data, from), confFlights, pkgHere, flightSig, conf?.status ?? null) : null;
      const answered = merged ? merged.flights : transformFlights(data, from);
      // Only flights whose own times make exactly this hotel stay (Levent, 3 Dec 2026: "For a
      // fixed hotel stay, offer only flight combinations that match both hotel dates"; Frontend
      // Logic Master §2). A flight landing a day before the check-in, or leaving home a night
      // after the check-out, is not offered, neither as the default nor in the list.
      const flights = matchStayFlights(answered, checkin, checkout);
      // The supplier did fly these dates, only never on times that make this stay.
      const noStayMatch = answered.length > 0 && !flights.length;
      const pkgInfo = merged ? { pkgSig: merged.pkgSig, pkgStatus: merged.status } : {};
      // Nothing is selected here any more. The default used to be written into the selection
      // on every answer, which silently replaced a flight the traveller had explicitly chosen
      // whenever the list was fetched again. The page now derives the default (the cheapest
      // flight within the stop ceiling, among those the filters allow) and keeps an explicit
      // pick by identity: see `selectedFlight`.
      if (!flights.length) {
        // WHY THIS IS THREE CASES AND NOT ONE. "No flights from Brussels for these dates" is a
        // claim about the world, and it used to be printed for every empty list: including an
        // answer that carried no flight block at all (an outage that replied 200) and an answer
        // whose every fare arrived without a price. Only a supplier that really sent a list
        // with nothing bookable in it has told us "none". The rest we simply do not know.
        const av = noStayMatch
          ? unavailable({ confirmedBy: ['airtuerk'], detail: 'no-flight-for-stay' })
          : emptyFlightAnswer(data);
        if (av.state === AVAILABILITY.SOURCE_ERROR) return { av, flights: [], ...asked };
        return { av, flights: [], ...asked, probing: true, alternatives: null, noStayMatch, ...pkgInfo };
      }
      // Found flights — and the traveller still deserves to know what the airport an hour up
      // the motorway would cost (loadOtherAirports), shown as a DIFFERENCE against this package
      // rather than as a bare price: "+€35 p.p." is a decision, "€287 p.p." is homework.
      return {
        // The fare a supplier has just quoted for exactly these dates is LIVE_CONFIRMED; the
        // list is cheapest-first, so flights[0] is the offer this state is about.
        av: available({
          price: flights[0].totalPrice, currency: flights[0].currency,
          validation: VALIDATION.LIVE_CONFIRMED, sources: ['airtuerk'],
        }),
        flights, cheapest: data?.results?.cheapest || null, ...asked,
        probing: true, alternatives: null, ...pkgInfo,
      };
    }).catch((e) => ({
      // fromFailure() cannot produce UNAVAILABLE, which is the whole point of routing every
      // catch block through it: a dead supplier can never surface as "no flights from here".
      av: fromFailure(e, { sources: ['airtuerk'] }),
      ...asked,
    }));
  };

  // ── the other departure airports, from the stored flights ──
  // One request to our own cache (admin /flight-availability/package-flights) with every valid
  // stored flight for exactly this hotel stay: no live supplier call for an airport nobody chose
  // (Levent, 25 Dec 2026, V2.1 REV D §2.3 / §3.4). These prices are indicative; an airport is
  // checked live when the traveller clicks it (applyAlternative). The airport is never changed
  // here, not even when this one has no flight for the stay (Levent, 3 Dec 2026).
  const loadOtherAirports = (from, checkin, checkout, seq) => {
    // The live registry: an airport the team deactivated on the dashboard is not asked about.
    const codes = getDepartureAirports().map((a) => a.code).filter((c) => c !== from);
    const params = {
      hotelCode: String(hotelCode), destination, checkIn: checkin, checkOut: checkout,
      origins: codes.join(','), adults: Number(sAdults) || 2, children: Number(sChildren) || 0,
    };
    if (sChildAges) params.childAges = sChildAges;
    const asked = codes.length
      ? axiosInstance.get('/flight-availability/package-flights', { params }).then(({ data }) => data).catch(() => null)
      : Promise.resolve({ success: true, flights: [] });
    asked.then((data) => {
      // Leaving on the departure date on screen: another day is another trip (REV D §4.1, D03).
      const depart = flightQuestion(pkgOffer, checkin, checkout, destination).depdate;
      const { alternatives, known } = airportsFromStored(data, { from, checkin, checkout, depart });
      // Only onto the result set it was asked for. `airportsUnknown`: the stored flights could not
      // say, so no sentence may claim that none of our airports flies the route.
      setLiveFlights((prev) => (
        prev && prev.from === from && seq === flightSeqRef.current
          ? { ...prev, probing: false, alternatives, airportsUnknown: !known }
          : prev
      ));
    });
  };

  // The traveller clicked another airport: only now is that airport checked live, its flight and
  // the room for the same stay. What they had stays on screen while it runs, and stays theirs when
  // the check finds nothing or fails (V2.1 REV D §3.5, §8.4 d).
  const applyAlternative = async (code) => {
    const { checkin, checkout, from: heldFrom, flights: heldFlights } = liveFlights || {};
    if (!checkin || !checkout || liveFlights.checkingAirport) return;
    const seq = ++altSeqRef.current;
    const roomPick = selectedRoom;
    const pkg = packageOfAirport(code, checkin, checkout);
    const heldAsOffer = heldFlights?.length ? heldFlights[selectedFlight] || heldFlights[0] : null;
    const others = liveFlights.alternatives || [];
    setLiveFlights((p) => (p ? { ...p, checkingAirport: code } : p));
    const [live, room] = await Promise.all([
      askFlights(code, checkin, checkout, pkg),
      liveRoom ? findRoomAgain(checkin, checkout) : null,   // no room priced yet: the flight alone
    ]);
    if (seq !== altSeqRef.current) return;   // another day, airport or flight chosen meanwhile
    const noFlight = !live.flights?.length;
    if (noFlight || room?.gone || room?.failed) {
      setLiveFlights((p) => (p ? {
        ...p, checkingAirport: null,
        // Confirmed: this airport has no flight for the stay any more, so it is not offered again.
        alternatives: live.av.state === AVAILABILITY.UNAVAILABLE ? (p.alternatives || []).filter((a) => a.code !== code) : p.alternatives,
      } : p));
      showToast(live.av.state === AVAILABILITY.UNAVAILABLE
        ? t('flights.airportGone', { airport: airportName(code), defaultValue: `No flight from ${airportName(code)} is available for this stay any more. Nothing has changed in your trip.` })
        : room?.gone && !noFlight ? t('flights.airportRoomGone', 'Your room is no longer available for these dates. Nothing has changed in your trip.')
          : t('flights.airportFailed', { airport: airportName(code), defaultValue: `We could not check ${airportName(code)} just now. Nothing has changed in your trip. Please try again.` }), 'error');
      return;
    }
    flightSeqRef.current += 1;
    // `originPicked` separates THIS from the airport that merely follows a chosen date: only a
    // traveller naming an airport narrows the strip to it (UI-03). Without the distinction,
    // picking a date would re-price the other six from that date's airport and the strip would
    // shift under the hand that touched it.
    setOvr((p) => ({ ...p, origin: code, originPicked: true }));
    setFlightPick(null);
    // Another room chosen while this ran: theirs stays.
    if (room && roomPickRef.current === roomPick) applyRoomAgain(room);
    // The airport they came from joins the others with the fare it was just quoted at.
    const alternatives = [...others.filter((a) => a.code !== code),
      ...(heldAsOffer ? [airportOffer(heldFrom, heldAsOffer, heldFlights.length)] : [])].sort((a, b) => a.total - b.total);
    setLiveFlights({ ...live, probing: false, alternatives, airportsUnknown: liveFlights.airportsUnknown });
  };

  const pickDay = (iso, entry = null) => {
    if (!iso || checkedEmpty.has(emptyKey(iso))) return;
    // The date already checked, clicked again: nothing changed, so nothing is asked (HD-04).
    if (postLive && liveChecked && !mustPickDay && iso === pickedISO && (!entry?.departure || entry.departure === (selectedDep || tripFrom))) return;
    setTypedDay(null);
    holdRoom();
    if (useMatrix) {
      // A matrix date with flights and no room for any of their stays has nothing to sell.
      if (entry?.state === 'NO_VALID_COMBINATION') return;
      // Another date: a new trip, no longer the hotel stay a flight was added to.
      if (stayFixed) { setOvr((p) => ({ ...p, fixedStay: false })); if (!postLive) keepRoomRef.current = null; }
      // The date's own package. The results card's package stays when its own date is picked
      // again: that is the package the traveller came here for.
      const own = !!(cardPkgCounts && entry?.pkg
        && (poolSize < 2 || entry.pkg.from === urlPkg.from) && entry.pkg.checkin === urlPkg.checkin && entry.pkg.depdate === urlPkg.depdate);
      setPkgPick(own ? null : (entry?.pkg || null));
      // Its stay may be a night shorter or longer than the one on screen (flight times decide
      // it). The trip length the matrix was asked for stays, so the strip is not asked again.
      const n = own ? urlPkg.nights : entry?.pkg?.nights;
      if (n && n !== nights) setOvr((p) => ({ ...p, nights: n, travelDays: matrixTravelDays }));
      // Picking a date picks the airport its winner leaves from (UI-03). With several airports
      // competing, the cheapest package on this date may well start somewhere other than the one
      // that priced the card, and the offer below has to be that package, not a rebuild of it
      // from the old airport. The traveller can still change it afterwards; this only follows
      // the date they chose.
      // A card's airport is held (Levent, 26 Nov 2026): the date changes, the airport does not.
      const dayFrom = holdCardAirport ? cardFrom : (own ? urlPkg.from : entry?.from);
      if (dayFrom && (dayFrom !== origin || (poolRaw && ovr.originPicked))) {
        // An airport taken for the previous date does not follow to this one; the ticked ones stay.
        setOvr((p) => ({ ...p, origin: dayFrom, ...(poolRaw && p.originPicked ? { originPicked: false } : {}) }));
      }
      // The strip re-centres on the picked day — three dates before it, three after — as the
      // hotel calendar does (Levent, 27 Oct 2026): the day chosen is the one everything follows.
      // Its DEPARTURE date: an evening flight's check-in is the next day.
      setMCentre({ base: matrixBase, date: entry?.departure || iso });
    } else {
      // Re-centre on the chosen day, so the three days either side are on screen to compare
      // against — which is the whole reason for picking a date here rather than in the date
      // field. Clamped like every other window move: a day in the first half-week sits as near
      // the middle as today allows rather than dragging the strip into the past.
      setWin({ base: baseCheckIn, start: notBeforeToday(addDaysISO(iso, -CAL_CENTRE)) });
    }
    setSelectedISO(iso);
    setSelectedDep(entry?.departure || null);
    setLiveChecked(false);
    invalidateRooms();
    setLiveRooms(null);
    invalidateFlights();
    setLiveFlights(null);
    // Un-cached (lavender) days used to skip the button and hit the supplier on the click
    // itself. Client call: EVERY day is picked first and priced on demand — one flow, one
    // button — so selecting a lavender bar shows the same "Check price & availability" card
    // as a priced one ("price on request" instead of an estimate), and no live search fires
    // until the traveller asks for it.
  };

  const searchRooms = (checkin, checkout) => axiosInstance.post('/hotel-availability/search', {
    hotelCode: String(hotelCode), checkin, checkout,
    adults: Number(sAdults) || 2, children: Number(sChildren) || 0,
    // HB requires an age per child; rooms lets groups get multi-room rates
    childAges: sChildAges ? sChildAges.split(',').map(Number) : [],
    rooms: Number(sRooms) || 1,
    // Who sleeps in which room; the ages above are in room order.
    ...(roomSplit ? { occupancy: roomSplit } : {}),
    // API Settings: the product this price is for, so a supplier not allowed to sell it is left
    // out of the answer (the booking is checked again before it is made).
    productType: transport === 'hotel_only' ? 'HOTEL_ONLY' : 'FLIGHT_HOTEL',
  }, { timeout: SUPPLIER_TIMEOUT });

  // ── Save flight: checked live before it is applied (Levent, 17 Dec 2026 §3; flightSave.js) ──
  /** The chosen flight, live: { flight } · { gone } the suppliers no longer sell it · { failed }. */
  const findFlightAgain = async (chosen, checkin, checkout) => {
    const from = liveFlights?.from || normaliseOrigin(origin);
    const q = flightAsPackage(chosen, { from, fallback: flightQuestion(pkgOffer, checkin, checkout, destination) });
    const wanted = flightSig(chosen);
    // Only the Airtürk account this fare came from: the other one sells the same flights as another
    // fare, which came back as "the price has changed" whenever the fare's own account was silent.
    const own = chosen.flightKeys?.[0] ? { fareKey: chosen.flightKeys[0] } : {};
    // The very same fare, else the same flights sold with other baggage (shown as a change).
    const among = (data) => {
      const list = matchStayFlights(transformFlights(data, from), checkin, checkout);
      return list.find((f) => flightSig(f) === wanted) || list.find((f) => flightIsPackage(f, q)) || null;
    };
    try {
      // Straight to the supplier: the five-minute answer the list came from is what is in doubt.
      const { data } = await axiosInstance.post('/flight-availability/search', {
        from: q.from, to: q.to, depdate: q.depdate, retdate: q.retdate,
        adults: flightParty.adults, children: flightParty.children, infants: flightParty.infants,
        package: true, ...own,
      }, { timeout: SUPPLIER_TIMEOUT });
      const hit = flightAnswerFailed(data) ? null : among(data);
      if (hit) return { flight: hit };
    } catch { /* the confirm below may still answer */ }
    // The search returns a capped list; the confirm looks for exactly these flights.
    const confirm = async (extra) => {
      try {
        const { data } = await axiosInstance.post('/flight-availability/cached-search/confirm', { ...confirmBody(q, flightParty), ...extra }, { timeout: SUPPLIER_TIMEOUT });
        const hit = data?.flight ? among({ results: { airtuerk: { flights: [data.flight] } } }) : null;
        if (hit) return { flight: hit };
        if (data?.status === 'NOT_AVAILABLE') return { gone: true };
      } catch (e) {
        if (e?.response?.data?.status === 'NOT_AVAILABLE') return { gone: true };
      }
      return { failed: true };
    };
    const found = await confirm(own);
    // Its own account answered and sells it no more: the other may (shown as a change).
    return found.gone && own.fareKey ? confirm({}) : found;
  };
  /** The room the page quotes, live again for the same stay: { live, rate } · { gone } · { failed }. */
  const findRoomAgain = async (checkin, checkout) => {
    try {
      const { data } = await searchRooms(checkin, checkout);
      const live = readRoomsAnswer(data, checkin, checkout);
      // By the name on screen first, so the rate found is one the list shows; then by the supplier's
      // own name, because an answer that came without its Dutch names has not lost the room.
      const rate = findRateAgain(groupRoomsByBoard(live.rooms, i18n.language), liveRoom, i18n.language)
        || findRateAgain(groupRoomsByBoard(live.rooms), liveRoom);
      if (rate) return { live, rate };
      // Gone only when the room's own supplier answered without it, never when it did not answer.
      const own = data?.results?.[String(liveRoom.supplier || 'hotelbeds').toLowerCase()];
      return own && !own.error ? { gone: true } : { failed: true };
    } catch {
      return { failed: true };
    }
  };
  const applyRoomAgain = (room) => {
    invalidateRooms();
    setLiveRooms(room.live);
    // The room they had, wherever it now sits; still the page's own default when it is that.
    const first = groupRoomsByBoard(room.live.rooms, i18n.language)[0]?.boards?.[0]?.index;
    setSelectedRoom((p) => ({ ...p, live: p.live == null && room.rate.index === first ? null : room.rate.index }));
  };
  const applySavedFlight = ({ chosen, flight, room }) => {
    const sigWas = flightSig(chosen);
    keepFiltersRef.current = true;   // the same list with one fare renewed, not a new search
    altSeqRef.current += 1;   // an airport check still running answers for the flight they just left
    setLiveFlights((p) => (p ? { ...p, checkingAirport: null, flights: withLiveFare(p.flights, sigWas, flight, flightSig) } : p));
    if (room) applyRoomAgain(room);
    setFlightPick({ sig: flightSig(flight), flight, trip: liveTrip });
    setModalOpen(false);
  };
  const saveFlight = async () => {
    const chosen = draftIdx == null ? null : allFlights[draftIdx];
    if (!chosen || saveCheck?.status === 'checking') return;
    if (saveCheck?.status === 'changed') { applySavedFlight(saveCheck.result); return; }   // their yes
    const seq = ++saveSeqRef.current;
    const checkin = liveFlights?.checkin;
    const checkout = liveFlights?.checkout;
    const heldNow = allFlights[selectedFlight] || pick?.flight || null;   // the flight they have until this is saved
    setSaveCheck({ status: 'checking' });
    const [f, room] = await Promise.all([
      findFlightAgain(chosen, checkin, checkout),
      liveRoom ? findRoomAgain(checkin, checkout) : null,   // no room priced yet: the flight alone
    ]);
    if (seq !== saveSeqRef.current) return;   // closed, or another flight chosen meanwhile
    if (f.gone || room?.gone) { setSaveCheck({ status: f.gone ? 'flight-gone' : 'room-gone' }); return; }
    if (f.failed || room?.failed) { setSaveCheck({ status: 'failed' }); return; }
    const result = { chosen, flight: f.flight, room };
    const changes = saveChanges(
      { total: packageTotalWith(chosen.totalPrice), flight: chosen, room: liveRoom },
      { total: packageTotalWith(f.flight.totalPrice, room?.rate), flight: f.flight, room: room?.rate || null },
      heldNow ? { total: packageTotalWith(heldNow.totalPrice), flight: heldNow } : null,
    );
    if (changes.any) setSaveCheck({ status: 'changed', changes, result });
    else applySavedFlight(result);
  };

  const checkAvailabilityForDay = (dayISO) => {
    const checkin = dayISO || pickedISO || baseCheckIn;
    if (!checkin || hotelOff) return;
    // A day a supplier has already confirmed as empty never starts another live check. There
    // is nothing left to ask, and asking would replace the honest "not available" card with a
    // spinner and then re-derive the same answer at the cost of a supplier call. Keyed on the
    // duration and party as well (`emptyKey`), so the same holds for a length of stay.
    const emptyAs = emptyKey(checkin);
    if (checkedEmpty.has(emptyAs)) return;
    setLiveChecked(true);
    const checkout = addDaysISO(checkin, nights);
    console.log('[Detail] check availability →', { hotelCode, destination, checkin, checkout });
    if (!hotelCode || !checkin) { invalidateRooms(); setLiveRooms(null); setLiveFlights(null); return; }
    // This check's own ticket. Only the newest check may write the room state.
    const roomsSeq = ++roomsSeqRef.current;

    // Live hotel rooms.
    // No `keep`: the card shows a spinner where the price goes while this runs, and a figure a
    // supplier confirmed for a DIFFERENT day or a different party must never sit under a new
    // selection as though it had been quoted for it. CHECKING carries no price here by
    // construction, so there is nothing to leak.
    setLiveRooms({ av: checking({ sources: ['hotel-availability'] }) });
    const roomsKey = ['rooms', transport, checkin, checkout, sAdults, sChildren, sChildAges, sRooms, roomSplit].join('|');
    askOnce(roomsKey,
      () => searchRooms(checkin, checkout),
      ({ data }) => readRoomsAnswer(data, checkin, checkout).av.state === AVAILABILITY.AVAILABLE).then(({ data }) => {
      // An answer for a selection the traveller has since moved off is dropped, not painted.
      if (roomsSeq !== roomsSeqRef.current) return;
      console.log('[Detail] hotel-availability response', data?.results);
      const { av, rooms, unpriced, cheapest } = readRoomsAnswer(data, checkin, checkout);
      // No pick yet for this day's results. Null rather than 0: index 0 is the cheapest rate
      // from ANY supplier before the meal filter runs, which is exactly the rate the card used
      // to quote while the list below showed something else. `liveIndex` resolves the default
      // from what is actually on screen.
      // A flight added to a Hotel Only stay keeps that stay's room and board (REV D §4.3, H07).
      // HD-04: so does the room the traveller had chosen, after any change.
      const kept = keepRoomRef.current;
      const forFlight = keepForFlightRef.current;
      keepForFlightRef.current = false;
      const same = kept && rooms?.length
        ? findRateAgain(groupRoomsByBoard(rooms, i18n.language), kept, i18n.language) || findRateAgain(groupRoomsByBoard(rooms), kept)
        : null;
      // Chosen by the traveller and not sold here: they choose again, nothing replaces it. Held on to
      // meanwhile, so the next change can still find it.
      const gone = !!kept && !!rooms?.length && !same && roomPickRef.current.live != null;
      if (!gone) keepRoomRef.current = null;
      setSelectedRoom((p) => ({ ...p, live: same && (p.live != null || forFlight) ? same.index : null, gone }));
      if (kept && rooms?.length && !same) {
        showToast(forFlight ? t('flights.addedRoomGone', 'Your room cannot be booked together with a flight. Please choose a room.')
          : t('rooms.chosenGone', 'The room you chose is not available for this selection. Choose another room.'), 'error');
      }
      setLiveRooms({ av, rooms, unpriced, cheapest, at: flightCacheRef.current.get(roomsKey)?.at ?? Date.now() });
      // The one and only door to the red card, the dead button and the grey bar, and it now
      // opens for a confirmed negative alone.
      if (av.state === AVAILABILITY.UNAVAILABLE) {
        setCheckedEmpty((prev) => new Set(prev).add(emptyAs));
      }
      if (data?.review) setReview((prev) => prev ?? data.review);
    }).catch((e) => {
      if (roomsSeq !== roomsSeqRef.current) return;
      setLiveRooms({
        // fromFailure() cannot return UNAVAILABLE, which is the whole point of routing every
        // catch block through it: a timeout can no longer be drawn as a sold-out hotel. The
        // cause rides along as a code and only friendlyError turns it into a sentence.
        av: fromFailure(e, { sources: ['hotel-availability'] }),
      });
    });

    // Live flights for the newly picked dates — but only for a traveller who asked to fly.
    // Own transport prices the room alone. (The airport transfer is sold at the checkout,
    // where the flight is already fixed, so no transfer call is made from this page.)
    // With no airport named by the traveller, the flight is searched from the airport that won
    // this day on the strip (every airport competing), not the one in the link: Eftalia Ocean
    // 24 Nov priced from DUS/CGN, the live check asked only BRU, which flies no direct (25 Oct).
    if (transport === 'package') {
      // The package this day stands for (the card's own, or the strip's winner) is searched from
      // ITS airport, so its flight is confirmed as it is; with no package, the strip's winner.
      // Selva Arenal 13 Nov: package from CGN (21 flights live), searched from BRU (none, 25 Oct).
      const ownPkg = packageApplies(pkgOffer, checkin, checkout) ? pkgOffer : null;
      const dayFrom = ovr.originPicked ? null
        : holdCardAirport ? cardFrom
          : (ownPkg?.from || pickedEntry?.from || (stayFixed ? null : matrixByDate[checkin]?.from) || null);
      if (dayFrom && dayFrom !== origin) setOvr((p) => ({ ...p, origin: dayFrom }));
      // The live check asks the airport this day's offer shows, and keeps it: a cheaper airport,
      // or one that flies when this one no longer does, is listed below for the traveller to pick
      // (Levent, 3 Dec 2026; replaces the 5 Nov automatic switch).
      fetchFlights(checkin, checkout, dayFrom);
    }
  };
  const checkAvailability = () => {
    if (mustPickDay) {
      showToast(t('prices.pickDateFirst', 'Choose a departure date in the calendar first.'), 'info');
      document.querySelector('.fc-strip')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    checkAvailabilityForDay(pickedISO);
  };

  // HD-04: after the first successful check, one check for what the traveller settled on. A short
  // pause joins quick changes (three days clicked in a row) into one question; an answer to an
  // older selection is dropped by the tickets above.
  const recheckRef = useRef(null);
  useEffect(() => { recheckRef.current = () => checkAvailabilityForDay(pickedISO); });
  const recheckKey = [pickedISO, selectedDep, nights, transport, origin, poolRaw, ovr.originPicked, matrix.scope,
    sAdults, sChildren, sChildAges, sRooms, roomSplit, pkgOffer?.from, pkgOffer?.depdate].join('|');
  useEffect(() => {
    if (!recheckReady) return undefined;
    const wait = setTimeout(() => recheckRef.current(), RECHECK_PAUSE_MS);
    return () => clearTimeout(wait);
  }, [recheckReady, recheckKey]);
  // A date from the calendar: its own package is picked as a click on the strip would.
  useEffect(() => {
    if (!typedDay || matrix.loading) return;
    const day = matrix.days.find((d) => d.departure === typedDay);
    if (day) pickDay(day.iso, day);
    setTypedDay(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedDay, matrix.loading]);
  // The day the page opened on: selected on the strip, nothing asked from a supplier. A day of the
  // traveller's own without a package is said, never swapped for another.
  useEffect(() => {
    if (!autoDay) return;
    if (!pkgMode || selectedISO) { setAutoDay(null); return; }
    if (matrix.loading || !matrix.scope) return;
    const day = matrix.days.find((d) => d.departure === autoDay) || matrix.days.find((d) => d.iso === autoDay);
    if (day?.pkg) pickDay(day.iso, day);
    else if (autoMode === 'day' && matrix.days.length) setOwnDayMissing(true);
    setAutoDay(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoDay, matrix.loading, matrix.scope, pkgMode]);

  // "Check again" on the amber card: the very same check as the button above the strip, plus
  // one line of toast once it settles. The card that carried the button is replaced by
  // whatever comes back, so without this a retry that failed again would look like nothing
  // happened, and one that worked would never be acknowledged as a retry at all.
  const retryPendingRef = useRef(false);
  const stayBarRef = useRef(null);
  const retryCheck = () => { retryPendingRef.current = true; checkAvailability(); };
  useEffect(() => {
    if (!retryPendingRef.current || !liveChecked || liveBusy || !roomsAv) return;
    retryPendingRef.current = false;
    if (roomsFailed) showToast(roomsMessage || t('prices.liveCheckFailedTitle', 'Availability cannot be checked right now'), 'error');
    else showToast(t('prices.checkedAgain', 'Availability and price checked again'), 'success');
  }, [liveChecked, liveBusy, roomsAv, roomsFailed, roomsMessage, showToast, t]);

  // goReviews removed — Reviews tab commented out for now

  // hand the full selection over to the checkout screen
  const goCheckout = () => {
    const useLive = liveTotal != null;
    // An Adults Only hotel with a child in the party: the information box says why; the server
    // refuses the booking too.
    if (adultsOnlyBlocked) {
      document.querySelector('.overview-hotel-info')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // Never hand off while flight/transfer availability is still loading — the
    // package contents (and the total) aren't final yet. The Book button is also
    // disabled in this state; this is the belt-and-braces guard.
    if (priceBusy) return;
    if (roomNeedsChoice) {
      showToast(t('rooms.chosenGone', 'The room you chose is not available for this selection. Choose another room.'), 'info');
      document.querySelector('.room-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // The flight they chose no longer fits (a filter excludes it, or a fresh answer no longer
    // has it), or their filters exclude every flight. Nothing is swapped in for them: the list
    // opens so they can choose again or change the filters, which is the only way on.
    if (flightNeedsChoice) {
      if (allFlights.length) { openFlightModal(); return; }
      // The fresh answer has no flights at all from this airport: there is no list to open,
      // and the way on is another airport or other dates, which the flight section offers.
      showToast(t('flights.choice.gone', 'The selected flight option is no longer available. Choose another flight.'), 'info');
      document.querySelector('.flight-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // A booking needs a rate the supplier actually quoted. This used to be papered over by
    // the demo room/flight/meal, which gave the checkout something to show; with those gone
    // an unchecked booking would hand over a €0 stay, so send the traveller to the check
    // instead of to payment.
    if (!useLive) {
      // A check that ran and could not settle (it failed, or came back without a price) is not
      // "check availability first": they did. Say what happened, in the words the section
      // itself uses, and take them to its retry.
      const unsettled = roomsUnsettled ? roomsMessage
        : transport !== 'package' ? null
          : flightsFailed ? flightsMessage
            : flightsPriceUnknown
              ? t('flights.faresWithoutPrice', { airport: airportName(liveFlights?.from || origin), defaultValue: `Flights from ${airportName(liveFlights?.from || origin)} came back without a price. Try the check again, or compare another airport.` })
              : null;
      // An outage is an error; a price that did not come back is not, it is a check to repeat.
      showToast(unsettled || t('prices.checkAvailabilityFirst', 'Check availability first so we can price your stay.'),
        roomsFailed || (transport === 'package' && flightsFailed) ? 'error' : 'info');
      // Master sends an unsettled check to its own panel. Otherwise the strip — plus `.fc-pop`,
      // the check card, which is all the live-only layout has: without it this button pointed at
      // elements that are not on the page and did nothing visible.
      document.querySelector(unsettled ? '.live-error, .live-empty' : '.fc-strip, .fc-blank, .fc-pop')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // Seed the checkout traveller forms with the FULL searched party (adults +
    // children) — the server re-prices flight/transfer from the travellers'
    // actual dates of birth, so the form count must match the searched occupancy.
    const pax = (Number(sAdults) || 2) + (Number(sChildren) || 0);
    const checkin = pd?.iso || baseCheckIn;
    const checkout = pd?.iso ? addDaysISO(pd.iso, nights) : baseCheckOut;
    // ppPrice covers hotel+flight only — the transfer is priced PER VEHICLE and is
    // added by the checkout as its own line (never multiplied by travellers).
    // WHOLE-EURO total (rule 10) — this is what the backend will charge: it applies the same
    // rounding (sunsky-admin priceValidation) to the supplier's re-priced amount. A package
    // rounds hotel + flight once; hotel only rounds per room stay.
    // Without a live rate the stay total is whatever the page is quoting — the picked day or
    // the cheapest day in the calendar (`stayFrom`), NOT the total the results card arrived
    // with, which may price a search the traveller has since edited.
    const total = useLive
      ? roundStayTotal(liveRoom.price || 0, liveFlight?.totalPrice || 0, roomsCount)
      : (stayFrom != null ? roundHotelStay(stayFrom, roomsCount) : 0);
    // Per-person share of that total, NOT rounded again — checkout multiplies back by pax,
    // so rounding here would make the displayed total drift from the amount charged.
    const perPerson = Math.max(0.01, total / pax);

    // Only a room that was really returned by availability. Naming a demo room ("Double Room
    // Design Room") on the payment summary described a room that had never been priced.
    const roomName = useLive ? liveRoom.name : '';
    // The board of the room being booked. There is no fallback: the old 'All inclusive' was
    // printed on room-only stays (hotel.board is never set from a link).
    const board = useLive ? (liveRoom.board || liveBoard || '') : '';

    const outLg = liveFlight?.outLegs || [];
    const retLg = liveFlight?.retLegs || [];
    const allLegs = [...outLg, ...retLg];
    // In LIVE mode the checkout must only ever show a flight that will really be
    // booked — if no live flight is available/selected, flight is null (the old
    // code fell back to a DEMO flight while api.flight was null: the customer saw
    // an ARKEFLY itinerary that was never part of the booking).
    // Flatten a pair of leg arrays into the summary shape the checkout/voucher read.
    const flatFlight = (oL, rL, oDate, rDate) => ({
      outDep: fmtTime(oL[0]?.departure), outArr: fmtTime(oL[oL.length - 1]?.arrival),
      outFrom: oL[0]?.from || origin, outTo: oL[oL.length - 1]?.to || destination,
      outDate: oDate, outAirline: airlineName(oL[0]?.airline),
      // The raw marketing code travels alongside the display name, because a logo can only be
      // looked up by code and the name has already been resolved to something unsearchable by
      // the time the checkout reads it.
      outAirlineCode: oL[0]?.airline || null,
      outDur: fmtDur(journeyMinutes(oL)),
      ...(rL.length ? {
        retDep: fmtTime(rL[0]?.departure), retArr: fmtTime(rL[rL.length - 1]?.arrival),
        retFrom: rL[0]?.from, retTo: rL[rL.length - 1]?.to,
        retDate: rDate, retAirline: airlineName(rL[0]?.airline),
        retAirlineCode: rL[0]?.airline || null,
        retDur: fmtDur(journeyMinutes(rL)),
      } : {}),
    });
    // Only ever a flight that was really searched and selected. The non-live branch used to
    // hand the DEMO itinerary to checkout, so a customer who never ran an availability check
    // reached the payment summary looking at a 07:00 TUI fly departure that did not exist.
    // The flight's own dates and airports: a package's flight can leave the day before
    // check-in and return the day of check-out or before (utils/packageHandoff).
    const fq = flightQuestion(pkgOffer, checkin, checkout, destination);
    const dispFlight = (liveFlight && allLegs.length)
      ? flatFlight(outLg, retLg, calDate(fq.depdate), calDate(fq.retdate))
      : null;

    const outLabel = dispFlight?.outDate?.replace('.', '') || '';
    const retLabel = dispFlight?.retDate?.replace('.', '') || '';
    // With a flight the trip is outbound departure → return departure, as this page shows it
    // ("5 Apr – 13 Apr, 9 days"); the hotel nights are only part of it. The cart printed the hotel
    // stay instead ("6 Apr – 12 Apr, 6 nights") under a 9-day pick (Levent, 3 Dec 2026).
    const tripDaysOut = dispFlight && fq.depdate && fq.retdate ? packageTravelDays(fq.depdate, fq.retdate) : null;
    const trip = tripDaysOut ? { from: fq.depdate, to: fq.retdate, days: tripDaysOut } : null;
    const dateLabel = trip
      ? `${calDate(trip.from)} — ${calDate(trip.to)}`
      : useLive
        ? `${pd?.date} — ${calDate(checkout)}`
        : (retLabel ? `${outLabel} — ${retLabel}` : outLabel);

    // Everything chosen here, kept in this page's history entry for the way back (Levent,
    // 3 Dec 2026: the selection was lost on returning from the cart). The flight is kept as the
    // traveller's own pick when filters chose it, because the filters themselves start clear
    // again on a new list; without filters the page's default lands on the same flight anyway.
    const heldPick = pick || (filtersOn && liveFlight && liveTrip ? { sig: flightSig(liveFlight), flight: liveFlight, trip: liveTrip } : null);
    saveRestore(makeRestore(hotelCode, {
      ovr, pkgPick, selectedISO, selectedDep,
      matrixDate: useMatrix ? matrixDate : null,
      winStart: useMatrix ? null : winStart,
      checkedEmpty: [...checkedEmpty],
      flightPick: heldPick,
      selectedRoom,
      live: {
        rooms: liveRoomsRaw,
        flights: liveFlights ? { ...liveFlights, probing: false, checkingAirport: null } : null,
        review,
        // Answered rate checks only: one still running would never be asked again.
        checkedRates: Object.fromEntries(Object.entries(checkedRates).filter(([, v]) => v != null)),
      },
    }));

    navigate('/checkout', {
      state: {
        booking: {
          hotelCode, hotelName, stars: Math.min(stars, 5), loc: locLabel,
          // Carried for the marketing layer, which needs a country on begin_checkout and
          // purchase (Tracking Master §5) and has no other source for one: `loc` is a city
          // label and the checkout never calls /hotels/bulk itself.
          countryIso: info?.countryIso || null,
          cityName: info?.cityName || info?.city || null,
          img: heroImage, board,
          nights, adults: pax, currency: ccy,
          // `perPerson` both times: checkout multiplies this back by pax, so handing it a
          // whole-party stay total (as `pd.price` is) billed every traveller for the group.
          // No `origPrice`: the only source of a struck-through "was" price was the demo
          // week's invented `orig` field, so it advertised a discount that never existed.
          ppPrice: perPerson, origPrice: null,
          dateLabel,
          // The trip with its flights: { from, to, days } (departure dates), null without a flight.
          trip,
          flight: dispFlight,
          room: roomName,
          // One name per room for a multi-room offer, listed line by line at the checkout.
          roomNames: useLive ? (liveRoom.roomNames || null) : null,
          // Their Dutch names, shown by the checkout on the Dutch site. The booking itself
          // (api.hotel.room) keeps the supplier's name.
          roomNl: useLive ? (liveRoom.nameNl || null) : null,
          roomNamesNl: useLive ? (liveRoom.roomNamesNl || null) : null,
          // The complete Dutch names behind short ones: shown with them, right up to the voucher.
          roomFullNl: useLive ? (liveRoom.nameFullNl || null) : null,
          roomFullNamesNl: useLive ? (liveRoom.roomFullNamesNl || null) : null,
          roomExtra: 0,
          // The board the supplier actually quoted, never a demo meal plan at a made-up price.
          meal: useLive ? (liveRoom.board || 'Room only') : '',
          mealPrice: 0,
          // The rate's mandatory local costs, for the checkout to show under its total (UI-09).
          // Display only: outside `api`, so it can never reach the amount charged.
          localCost: useLive ? liveLocalCost : null,
          // The same rate's local charges for the information box (display only, like localCost).
          localCharges: useLive ? liveCharges : null,
          // The supplier's remarks for this rate, as verified here, with the rateKey they belong
          // to: the checkout shows them in full and asks the supplier again only if the rate
          // itself changes there (a re-price).
          remarks: useLive && liveRemarks ? { rateKey: offerKey(liveRoom), text: liveRemarks } : null,
          // No transfer travels from this page any more — it is chosen in the checkout's
          // extras step, which fetches it against the flight arrival being booked.
          transfer: null,
          // ── the search behind this quote ──
          // Everything the checkout needs to ASK THE SUPPLIER AGAIN: a traveller who corrects
          // a child's date of birth there changes the age the stay and the fare were priced
          // on, and the only honest answer is a fresh availability call with the corrected
          // party. Without these the checkout would have to guess the destination, the
          // occupancy split and which rate to re-match, or send the old price on regardless.
          search: {
            destination, origin, transport,
            checkin, checkout, nights,
            adults: Number(sAdults) || 2,
            children: Number(sChildren) || 0,
            rooms: Number(sRooms) || 1,
            occupancy: roomSplit,
            childAges: sChildAges,
            // Empty unless the dates still agree with the ages that were priced (childDob.js).
            childDobs: sChildDobs,
            // Which rate to look for again after a re-price — the rateKey is regenerated by
            // every availability call, so the room/board pair is the stable identity.
            roomCode: useLive ? (liveRoom.roomCode || null) : null,
            boardCode: useLive ? (liveRoom.boardCode || null) : null,
            // The flight's own question, for a re-price (its dates are not the stay's).
            flightTo: fq.to, flightDepdate: fq.depdate, flightRetdate: fq.retdate,
          },
          // ── payload for the backend Online-booking create call ──
          api: {
            hotel: {
              hotelCode: String(hotelCode), hotelName, checkin, checkout, nights,
              // Refundability travels with the rate so the payment step can put the
              // non-refundable warning in front of the traveller before they pay, instead
              // of it surfacing for the first time in the cancellation policy.
              refundable: useLive ? (liveRoom.refundable ?? null) : null,
              cancellation: useLive ? (liveRoom.cancellation || []) : [],
              room: roomName, supplier: useLive ? (liveRoom.supplier || 'hotelbeds') : 'hotelbeds',
              // Where the hotel is, so the booking saves the right transfer notice (V1.2).
              destinationCode: destination || null,
              countryCode: info?.countryIso || null,
              // For the admin's booking screens (Itinerary): the board booked and where the hotel is.
              board: board || null,
              city: info?.cityName || info?.city || null,
              location: hotel?.loc || null,
              stars: Number(stars) > 0 ? Math.min(Number(stars), 5) : null,
              // identifiers the supplier reservation needs (from the live availability response)
              rateKey: useLive ? (liveRoom.rateKey || null) : null,
              // Hotelbeds, rooms of different shapes: every room's rate, and which room each is for.
              rateKeys: useLive ? (liveRoom.rateKeys || null) : null,
              parts: useLive ? (liveRoom.parts || null) : null,
              roomCode: useLive ? (liveRoom.roomCode || null) : null,
              boardCode: useLive ? (liveRoom.boardCode || null) : null,
              dianaHotelId: useLive ? (liveRoom.dianaHotelId || null) : null,
              // World2Meet bookable identity (opaque BookingCode + its HotelCode).
              bookingCode: useLive ? (liveRoom.bookingCode || null) : null,
              w2mHotelCode: useLive ? (liveRoom.w2mHotelCode || null) : null,
              // EXACT supplier price: the server re-prices against it (tamper check), then
              // rounds the charge itself — the rounding is never taken from the client.
              price: useLive ? liveRoom.price : total, currency: ccy,
              rooms: roomsCount,
              // The rooms as priced: the booking puts the same people in the same rooms.
              occupancy: roomSplit || null,
              childAges: sChildAges ? sChildAges.split(',').map(Number) : [],
              // The supplier price before the margin: only for the promotion's margin check on
              // the checkout's display (the server checks with its own verified cost).
              cost: useLive ? (Number(liveRoom.supplierPrice ?? liveRoom.price) || null) : null,
            },
            flight: (useLive && liveFlight)
              ? {
                  // The airport the fare was REALLY searched from — this was hardcoded to
                  // Brussels, so a booking flown from Eindhoven was recorded as ex-BRU.
                  from: liveFlights?.from || origin, to: fq.to, depdate: fq.depdate, retdate: fq.retdate,
                  price: liveFlight.totalPrice, currency: ccy, legs: allLegs,
                  // How many of `legs` are the way out: the checkout re-checks the hotel dates
                  // against the flight's own times with it (utils/packageHandoff splitBookedLegs).
                  outCount: outLg.length,
                  cost: Number(liveFlight.netPrice ?? liveFlight.totalPrice) || null,
                  fareBreakdown: liveFlight.fareBreakdown || [],
                  // Opaque Airtuerk bookable keys — REQUIRED for live re-pricing
                  // and the basket/create reservation.
                  flightKeys: liveFlight.flightKeys || [],
                  // What this FARE actually includes, from the supplier. The extras step needs
                  // it to say "Included · 20 kg" against the right travellers instead of
                  // offering to sell a bag the ticket already carries. For a return trip
                  // Airtuerk's two options are merged by MIN, so it is the allowance that
                  // survives both legs.
                  baggage: liveFlight.baggage || null,
                  tripType: retLg.length ? 'roundtrip' : 'oneway', supplier: 'airtuerk',
                  // Two one-way tickets paired into a round trip (transformFlights): the server
                  // prices and books them key by key.
                  oneWayPair: !!liveFlight.oneWayPair,
                }
              : null,
            // The airport transfer is added by the checkout's extras step (it fetches
            // availability against the arrival below and builds this same shape), so nothing
            // is sent from here. The flight identity it needs for the supplier's
            // transferDetails travels on `flight.legs` above.
            transfer: null,
          },
        },
      },
    });
  };

  // The one amber row for a room check that could not settle: it failed, or the rooms came back
  // without a rate. A timeout is the most common failure here and the one most likely to succeed
  // on a second attempt, so the retry sits in the row: nobody has to re-pick the day.
  const roomsAmber = roomsUnsettled ? (
    <div className="live-error">
      {ICON.warn}
      <span className="live-error-msg">{roomsMessage}</span>
      <button type="button" className="live-retry" onClick={checkAvailability}>{t('actions.tryAgain', 'Try again')}</button>
    </div>
  ) : null;

  // The other airports with a stored flight, read against the CURRENT registry: the master list can
  // land after they were read, and an airport it has since switched off is not offered again.
  const shownAlternatives = (liveFlights?.alternatives || []).filter((a) => activeAirports.has(a.code));

  // What another airport's package costs against the one on screen, for the whole party: the
  // same room with that airport's flight, margin and rounding included, minus the total shown
  // (Levent, 26 Nov 2026). Null without both package totals (the room is not in): a fare
  // difference never stands in for it (V2.1 REV D §2.3).
  const altPackageDiff = (alt) => {
    const altTotal = packageTotalWith(alt.total);
    if (altTotal == null || liveTotal == null) return null;
    return partyOn && ovTotal != null ? baseForParty(altTotal - ovPromoAmt, ovPax) - ovTotal : altTotal - liveTotal;
  };

  const barOnDesktop = !dayUnavailable && !adultsOnlyBlocked && (quoteLive || (barSeen && priceBusy));
  const barParty = [
    t('chips.adults', { count: Number(sAdults) || 2 }),
    Number(sChildren) > 0 ? t('overview.childrenCount', { count: Number(sChildren) }) : null,
  ].filter(Boolean).join(', ');
  // The other airports by what they really change (HD-06): a fare order is not a package-price
  // order. Without a difference yet (no room in) the order stays as it came.
  const altsByDiff = shownAlternatives
    .map((alt) => ({ alt, diff: altPackageDiff(alt) }))
    .sort((a, b) => (a.diff == null || b.diff == null ? 0 : a.diff - b.diff))
    .map((x) => x.alt);

  // The overview's "Change" links (HD-09.3) lead to the control that already does it: a field of the
  // bar, the flights or the chosen room. They change nothing themselves and ask no supplier.
  const changeLink = (what, onClick) => (
    <button type="button" className="overview-change" onClick={onClick}
      aria-label={`${t('overview.change', 'Change')}: ${what}`}>{t('overview.change', 'Change')}</button>
  );
  const editStay = (field) => stayBarRef.current?.open(field);
  const goToChoice = (section, target) => {
    const el = document.querySelector(section);
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    const goal = document.querySelector(target) || el;
    if (goal.tabIndex < 0) goal.tabIndex = -1;   // a plain element can then take the focus
    goal.focus({ preventScroll: true });
  };
  const editRoom = () => {
    if (selGroupKey) flushSync(() => setRoomOpen((p) => ({ ...p, [selGroupKey]: true })));
    goToChoice(selGroupKey ? '.room-group.has-sel' : '.room-section', '.room-group.has-sel .room-option.selected');
  };

  // What taking another flight changes on the FINAL price (Levent, 23 Dec 2026): the holiday's total
  // with that flight minus the total with the flight it is compared to, package margin and rounding
  // included, so the difference shown is the difference charged. A bare fare difference left out the
  // margin's share. Before the room is in there is no total, so no difference (REV D §2.3).
  const chargedWith = (fare) => {
    const total = packageTotalWith(fare);
    return total == null ? null : baseForParty(total - ovPromoAmt, ovPax);
  };
  const flightPriceDiff = (fare, against) => {
    if (fare == null || against == null) return null;
    const [a, b] = [chargedWith(fare), chargedWith(against)];
    return a != null && b != null ? round2(a - b) : null;
  };

  // What a card in the flight dialog costs per person against the flight marked "Selected" there:
  // the one just picked, or the one they hold while nothing is picked.
  const comparedFare = draftIdx == null ? selectedFare : (allFlights[draftIdx]?.totalPrice ?? null);
  const diffPerPerson = (fare) => {
    const diff = flightPriceDiff(fare, comparedFare);
    return diff == null ? null : diff / paxCount;
  };

  // The page's ONE headline flight card, for whichever flight the page is holding. The banner
  // says whose choice it is: the page's own default says it was picked automatically, and only
  // a flight the traveller clicked says "Your choice" (it used to say so for any fare that was
  // not the cheapest, including ones the page had picked itself). `isCheapest` is null when it
  // cannot be known, for a pick the current answer no longer contains. `notice` is the amber
  // line inside the card when that choice no longer fits; no price gap is quoted beside it.
  const renderHeldFlight = (f, { explicit, isCheapest, notice = null, canChange = false }) => {
    const overCheapest = cheapestFare == null || isCheapest ? 0 : flightPriceDiff(f.totalPrice, cheapestFare);
    const gap = !notice && isCheapest === false && overCheapest > 0 ? pc(Math.round(overCheapest)) : null;
    const count = liveFlights?.flights?.length || 0;
    return (
      <FlightCard
        f={{ ...f, price: Math.round(f.totalPrice), delta: overCheapest, warning: notice }}
        selected
        banner={{
          badge: explicit ? t('flights.banner.yourChoice', 'Your choice') : (isCheapest ? t('flights.banner.bestPrice', 'Best price') : null),
          title: t('flights.banner.yourFlights', 'Your flights'),
          sub: !explicit ? t('flights.banner.autoSelected', 'Automatically selected for your travel dates.')
            : isCheapest === false ? t('flights.banner.pickedOverCheapest', 'You picked this one over the cheapest fare.')
              : t('flights.banner.pickedByYou', 'You chose this flight yourself.'),
          note: gap == null ? null
            : t('flights.banner.moreThanCheapest', { amount: gap, defaultValue: `${gap} more than the cheapest option for these dates.` }),
        }}
        onSelect={() => {}}
        {...(canChange && count > 0 ? {
          onChange: () => openFlightModal(),
          changeLabel: t('flights.chooseAnother', { count, defaultValue: `Choose another flight · ${count} options` }),
        } : {})}
      />
    );
  };

  if (hotelOff) {
    return (
      <div className="sd" ref={pageRef}>
        <div style={{ maxWidth: 640, margin: '120px auto 80px', padding: '0 16px', textAlign: 'center' }}>
          <h1 style={{ fontSize: 'var(--fs-page-title)', marginBottom: 12 }}>{t('unavailable.title', 'This hotel is not available')}</h1>
          {realName && <p style={{ fontWeight: 600, marginBottom: 8 }}>{realName}</p>}
          <p style={{ opacity: 0.75, marginBottom: 24 }}>
            {t('unavailable.body', 'It cannot be booked at the moment. Please choose another hotel.')}
          </p>
          <button type="button" className="fc-cta" onClick={() => navigate(-1)}>
            {t('unavailable.back', 'Back to results')}
          </button>
        </div>
      </div>
    );
  }

  // "Hotel in het kort": label and value, under the hotel's introduction in the same card
  // (Hotel Detail V1.1, HD-10.1). The board is absent until a stay has actually been priced:
  // `info.boards` is empty on every hotel in the catalogue, so a default would be invented.
  const checkInText = checkTimeText(checkTimeOf(info?.checkTimes, 'checkIn'), t);
  const checkOutText = checkTimeText(checkTimeOf(info?.checkTimes, 'checkOut'), t);
  const hotelFacts = [
    stars > 0 && { label: t('info.glance.category', 'Category'), value: t('info.glance.starValue', { count: Math.min(stars, 5), defaultValue: `${Math.min(stars, 5)}-Star` }) },
    glance.rooms && { label: t('info.glance.rooms', 'Rooms'), value: glance.rooms },
    liveBoard && { label: t('info.glance.board', 'Board'), value: liveBoard },
    glance.floors && { label: t('info.glance.floors', 'Floors'), value: glance.floors },
    glance.renovated && { label: t('info.glance.renovated', 'Renovated'), value: glance.renovated },
    !glance.renovated && glance.built && { label: t('info.glance.built', 'Built'), value: glance.built },
    // Check-in / check-out as Hotelbeds states them (Remarks Filter V1.2 §9): only
    // when the hotel record carries a reliable time, never a default (utils/checkTimes).
    checkInText && { label: t('info.glance.checkIn', 'Check-in'), value: checkInText },
    checkOutText && { label: t('info.glance.checkOut', 'Check-out'), value: checkOutText },
  ].filter(Boolean);
  const aboutText = !!(description || aboutHasRateInfo);
  const factsBlock = hotelFacts.length >= 2 ? (
    <div className="hi-factsblock">
      <h3 className="hi-card-title">{t('info.glance.title', 'Hotel at a glance')}</h3>
      <dl className="hi-facts">
        {hotelFacts.map((fact) => (
          <div className="hi-fact" key={fact.label}>
            <dt>{fact.label}</dt>
            <dd>{fact.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  ) : null;

  return (
    <div className="sd" ref={pageRef}>
      {/* Hero — blends into the transparent app navbar; mosaic lives inside it */}
      <header className="sd-hero">
        <div className="sd-hero-bg">
          <span className="sd-hero-glow2" />
          <span className="sd-hero-grid" />
        </div>
        <div className="sd-hero-inner">
          <div className="sd-hero-top">
            <div className="bc">
              {/* The current page was hardcoded to #fff — a leftover from when this hero was dark
                  navy. On the light sky that is ~1.3:1, so the hotel's own name was the one
                  unreadable thing in the breadcrumb. Colour now comes from the stylesheet, which
                  is the only place that knows what the background currently is. */}
              <Link to="/">{t('common:nav.home', 'Home')}</Link><span className="bc-sep">›</span>
              <a onClick={() => navigate(-1)}>{t('breadcrumb.results', 'Results')}</a><span className="bc-sep">›</span>
              <span className="bc-now">{nameLoading ? <span className="hhn-skel bc-skel" aria-hidden="true" /> : hotelName}</span>
            </div>
            <div className="hha">
              <ShareSheet
                url={shareUrl}
                title={hotelName}
                text={shareText}
                subject={`${hotelName} — ${locLabel}`}
                meta={shareMeta}
                image={heroImage}
                buttonClassName="hhb"
                buttonIcon={ICON.share}
                onCopy={() => showToast(t('share.copySuccess', 'Link copied — ready to paste'), 'success')}
                onError={() => showToast(t('share.copyError', 'Couldn’t copy the link. Select it and copy manually.'), 'error')}
              />
              <button className={`hhb${saved ? ' saved' : ''}`} onClick={handleSave}>
                {ICON.heart} {saved ? t('save.saved', 'Saved') : t('save.save', 'Save')}
              </button>
            </div>
          </div>

          <div className="sd-hero-main">
            <div className="sd-hero-left">
              <div className="sd-hero-eyebrow">
                <span className="sd-eb-verified">{ICON.seal}{t('verifiedStay', 'Verified stay')}</span>
                {ratingLabel(dispRating) && <span className="sd-eb-cat">{ratingLabel(dispRating)}</span>}
              </div>
              <h1 className="hhn">{nameLoading
                ? <span className="hhn-skel" role="status" aria-label={t('loadingHotelName', 'Loading hotel name')} />
                : hotelName}</h1>
              <div className="hhm">
                <span className="hhs"><RatingMarks rating={dispRating} keySize={16} /></span>
                {(locLabel || zoneLabel) && (
                  <span className="hhl">
                    {ICON.pin}
                    {zoneLabel && <><span className="hhl-zone">{zoneLabel}</span><span className="hhl-dot">·</span></>}
                    {locLabel}
                  </span>
                )}
                {/* TripAdvisor rating, /10. From the harvested store (info.review) — no live
                    call — with the live one as a fallback for a not-yet-harvested hotel.
                    Renders nothing at all for an unrated hotel. */}
                <GuestRating review={info?.review ?? review} />
              </div>
              <span className="sd-hero-rule" />
              <div className="sd-hero-chips">
                {shownBoard && <span className="sd-chip">{ICON.board} {shownBoard}</span>}
                <span className="sd-chip">{ICON.sun} {tripDayLabel}</span>
                <span className="sd-chip">{ICON.users} {t('chips.adults', { count: Number(sAdults) || 2, defaultValue: `${Number(sAdults) || 2} adult${(Number(sAdults) || 2) > 1 ? 's' : ''}` })}{Number(sChildren) > 0 ? t('chips.childrenSuffix', { count: Number(sChildren), defaultValue: `, ${sChildren} child${Number(sChildren) > 1 ? 'ren' : ''}` }) : ''}</span>
                {fromPP != null && <span className="sd-chip sd-chip-price">{ICON.tag} {stayOnly
                  ? t('chips.fromStayTotal', { amount: pc(fromPP), defaultValue: 'from {{amount}} total stay' })
                  : t('chips.fromPP', { amount: pc(fromPP), defaultValue: `from ${pc(fromPP)} p.p.` })}</span>}
              </div>
              <div className="sd-hero-trust">
                <span className="sd-hc-item">{ICON.check} {t('trust.securePayment', 'Secure online payment')}</span>
                <span className="sd-hc-item">{ICON.check} {t('trust.noBookingFees', 'No booking fees')}</span>
                <span className="sd-hc-item">{ICON.check} {t('trust.instantConfirmation', 'Instant confirmation')}</span>
              </div>
            </div>

            <div className={`sd-hero-photos${soloPhoto ? ' sd-hero-photos-solo' : ''}`}>
              {photosLoading ? (
                /* the record is still in flight — hold the mosaic's shape */
                <>
                  <div className="gi gi-hero gi-skel" />
                  {[0, 1, 2, 3].map((i) => <div className="gi gi-skel" key={i} />)}
                </>
              ) : !hasPhotos ? (
                /* no photo anywhere for this hotel: illustrated panel, never stock photography */
                <div className="gi gi-hero gi-empty">
                  <HotelPhotoFallback name={hotelName} location={zoneLabel ? `${zoneLabel} · ${locLabel}` : locLabel} seed={hotelCode} />
                </div>
              ) : (
                <>
                  <div className="gi gi-hero" onClick={() => openLightbox(images, 0)}>
                    <HeroPhoto src={images[0]} seed={hotelCode} onFail={markDead} size="bigger" alt={hotelName} fetchPriority="high" />
                    <span className="gi-zoom"><S size={18} sw={2}><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></S></span>
                  </div>
                  {images.slice(1, 5).map((src, i) => (
                    <div className="gi" key={i} onClick={() => (i === 3 && photoCats && photoCount > 5 ? openExplorer('ALL') : openLightbox(images, i + 1))}>
                      {/* eager, not lazy: these four sit inside the hero, so lazy only delayed
                          the moment a dead source could report itself and collapse the mosaic */}
                      <HeroPhoto src={src} seed={`${hotelCode}-${i}`} onFail={markDead} size="bigger" alt={`${hotelName} ${i + 2}`} />
                      {i === 3 && photoCount > 5 && <span className="gi-more">+{photoCount - 5}</span>}
                      <span className="gi-zoom"><S size={18} sw={2}><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></S></span>
                    </div>
                  ))}
                </>
              )}
              {hasPhotos && (
                <button className="ga" onClick={() => (photoCats ? openExplorer('ALL') : openLightbox(images, 0))}>
                  {ICON.gallery} {photoCount === 1 ? t('gallery.viewPhoto', 'View photo') : t('gallery.viewAllPhotos', { count: photoCount, defaultValue: `View all ${photoCount} photos` })}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="pg">
        <div className="grid">
          <div>
            {/* Tabs */}
            <SectionTabs
              tabs={TABS}
              sectionRefs={sectionRefs}
              renderLabel={(tab) => <>{TAB_ICON[tab]} {t(`tabs.${tab.toLowerCase()}`, tab)}</>}
            />

            {/* ── PRICES ── (the three sections follow each other on one page; see SectionTabs) */}
            <div className="tp act" id="prijzen" ref={(el) => { sectionRefs.current.Prices = el; }}>
              <div className="section-title"><span className="st-step">1</span>{' '}
                {liveOnly
                  ? t('prices.checkLivePriceTitle', 'Check the live price')
                  : t('prices.compareLowestPrices', 'Compare the lowest prices')}
              </div>

              <StayBar
                ref={stayBarRef}
                checkIn={pkgMode ? tripFrom : pickedIso} formatDate={niceDate}
                adults={Number(sAdults) || 1} children={Number(sChildren) || 0} childAges={sChildAges}
                childDobs={sChildDobs}
                rooms={Number(sRooms) || 1}
                occupancy={sOccupancy}
                board={boardPref} boardOptions={boardOptions}
                boardHint={boardsKnown
                  ? t('prices.boardHintKnown', 'Meal plans this hotel offers on the dates you checked.')
                  : dateBoards?.length
                    ? t('prices.boardHintOnDate', { day: pd?.day || '', date: pd?.date || niceDate(pickedIso) || '', defaultValue: `Meal plans this hotel sells on ${pd?.day || ''} ${pd?.date || niceDate(pickedIso) || ''}`.trim() + '.' })
                    : boardsFailed
                      ? t('prices.boardHintUnavailable', 'We couldn’t check this hotel’s meal plans just now. Run the check below to see what is really on offer.')
                      : t('prices.boardHintUnknown', 'Check a date to see which meal plans this hotel actually offers.')}
                origin={origin} originAny={originAny && !originGone} originOptions={originCodes} originLabel={airportName} destination={destination}
                searchedOrigins={searchedOrigins}
                airportsTicked={originAny ? [] : poolRaw ? searchedOrigins : [origin]}
                originNotes={originNotes}
                transport={transport}
                nights={nights}
                // Flight + Hotel: the length the strip prices (an overnight flight has a night less).
                travelDays={pkgMode && useMatrix ? matrixTravelDays : null}
                isUnavailable={departureUnavailable}
                durationUnavailable={durationUnavailable}
                earliestAvailable={staySummary?.earliest ?? null}
                availableCount={staySummary?.count ?? null}
                touched={filtersTouched}
                onChange={(patch) => applyFilter(withFlyingLength(patch))}
                onBoardChange={applyBoard}
                onChildAges={(csv) => applyFilter({ childAges: csv })}
                onChildDobs={(csv) => applyFilter({ childDobs: csv })}
                onReset={resetFilters}
                onDateOpen={() => setCalendarOpened(true)}
              />
              {/* Said with the party still on screen, before and after a check, in place of a
                  plain "not available" (Levent, 23 Dec 2026, point 22). */}
              {adultsOnlyBlocked && (
                <p className="hd-adults-only" role="alert">{t('common:hotelInfo.adultsOnlyChildren', 'This accommodation cannot be booked with children or travellers under 18. Choose another accommodation or change your travel party.')}</p>
              )}

              {/* Flight + Hotel without package dates in the cache: the bars are the hotel's own
                  prices, and the flight is priced by the live check. Said, so a hotel price is
                  never read as a holiday price. */}
              {pkgNoDates && (
                <div className="fc-unavail" role="status">
                  <div className="fc-unavail-head">
                    <span className="fc-unavail-dot" aria-hidden="true" />
                    <div className="fc-unavail-msg">
                      <div className="fc-unavail-title">{t('prices.noPackageDatesHere', 'No holiday with flights around these dates.')}</div>
                      <div className="fc-unavail-sub">
                        {cheapestPkg.state === 'none'
                          ? t('prices.noPackageAtAll', 'We found no package with flights for this hotel. You can still book the hotel only.')
                          : t('prices.tryCheapestPackage', 'Jump to this hotel’s cheapest holiday with flights, or choose other dates.')}
                      </div>
                    </div>
                  </div>
                  <div className="fc-act">
                    {cheapestPkg.state !== 'none' && (
                      <button type="button" className="fc-cta" disabled={cheapestPkg.state === 'asking'} onClick={() => landOnCheapestPackage(true)}>
                        {t('prices.showCheapestPackage', 'Show cheapest holiday with flights')}
                      </button>
                    )}
                    <button type="button" className="fc-cta fc-cta-ghost" onClick={() => applyFilter({ transport: 'hotel_only' })}>
                      {t('chips.hotelOnly', 'Hotel only')}
                    </button>
                  </div>
                </div>
              )}
              {/* Opened without a usable date: said, and the choice is the traveller's (HD-05). */}
              {!pkgNoDates && mustPickDay && (autoLand === 'missed' || ownDayMissing) && (
                <div className="fc-estimate" role="note">
                  <span className="fc-estimate-ico" aria-hidden="true">{ICON.info}</span>
                  <span className="fc-estimate-text">
                    {ownDayMissing
                      ? t('prices.ownDateNoPackage', { date: calDate(paramCheckIn), defaultValue: 'We have no holiday with flights for {{date}}. Choose another departure date.' })
                      : t('prices.noCheapestDate', 'We could not find a lowest price in advance for this hotel. Choose a date yourself and check the price.')}
                  </span>
                </div>
              )}
              {/* No cached prices exist for this hotel on these dates, so say so plainly and put
                  the check in front of the traveller rather than a week of empty bars. */}
              {liveOnly && (
                <div className="fc-estimate" role="note">
                  <span className="fc-estimate-ico" aria-hidden="true">{ICON.info}</span>
                  <span className="fc-estimate-text">
                    <b>{t('prices.livePricedTitle', 'This stay is priced live.')}</b>{' '}
                    {t('prices.livePricedText', 'We don’t hold a cached price for these dates — check below and the supplier quotes the real price for your party.')}
                  </span>
                </div>
              )}

              {/* The arrows live OUTSIDE the three states below so they stay reachable on a week
                  that came back empty — otherwise a blank week is a dead end with no way back. */}
              {/* Several airports compete per date: which one the offer on screen leaves from. */}
              {(originAny || poolSize > 1) && activeFrom && (
                <p className="fc-active" role="status">
                  {t('prices.activeOffer', { airport: `${airportName(activeFrom)} (${activeFrom})`, defaultValue: 'Active offer: {{airport}}' })}
                </p>
              )}
              {!liveOnly && (
              <div className="fc-week">
                {(useMatrix ? usingLive : winStart) && (
                  <button type="button" className="fc-arrow" onClick={() => stripStep(-1)}
                    disabled={!stripCanBack}
                    title={useMatrix ? t('prices.earlierDates', 'Earlier dates') : canPageBack ? t('prices.oneDayEarlier', 'One day earlier') : t('prices.earliestDatesBookable', 'These are the earliest dates you can still book')}
                    aria-label={useMatrix ? t('prices.showEarlierDates', 'Show earlier dates') : t('prices.showOneDayEarlier', 'Show one day earlier')}>
                    <S sw={2.5}><path d="M15 18l-6-6 6-6" /></S>
                  </button>
                )}
                <div className="fc-weekmain">
              {(stripLoading || w2mChecking) && !usingLive ? (
                <div className="fc-strip">
                  {[62, 78, 50, 88, 58, 72, 46].map((h, i) => (
                    <div key={i} className="fc-col fc-skel">
                      <div className="fc-barzone"><div className="fc-bar" style={{ height: `${h}%` }} /></div>
                      <div className="fc-under"><span className="fc-line" /><span className="fc-line sm" /></div>
                      <span className="fc-tail" aria-hidden="true" />
                    </div>
                  ))}
                </div>
              ) : !usingLive ? (
                /* No invented week here. Each case gets the answer that is actually true,
                   and a way forward: pick dates, retry the service, or widen the search. */
                <div className="fc-blank">
                  <span className="fc-blank-ico">{calState === 'failed' ? ICON.warn : ICON.cal}</span>
                  {calState === 'nodates' ? (
                    <>
                      <p className="fc-blank-title">{t('prices.chooseYourDates', 'Choose your dates to see live prices')}</p>
                      <p className="fc-blank-sub">{t('prices.setDepartureDate', 'Set a departure date and party size above and we’ll price this hotel for real.')}</p>
                    </>
                  ) : calState === 'failed' ? (
                    <>
                      <p className="fc-blank-title">{t('prices.couldNotLoadPrices', 'We couldn’t load live prices')}</p>
                      <p className="fc-blank-sub">{t('prices.priceServiceDidntAnswer', 'The price service didn’t answer. Your dates are still saved.')}</p>
                      <button type="button" className="fc-blank-btn" onClick={stripReload}>{t('actions.tryAgain', 'Try again')}</button>
                    </>
                  ) : (
                    <>
                      {/* The shared wording (UI-11), not this page's own phrasing of it. The
                          line under it still says what to do next. */}
                      <p className="fc-blank-title">{t('common:availability.nonePeriod', 'No available stay found within the current search period')}</p>
                      <p className="fc-blank-sub">{t('prices.nothingOnOfferFor', { date: niceDate(baseCheckIn) || t('prices.yourDates', 'your dates'), defaultValue: `This hotel has nothing on offer for ${niceDate(baseCheckIn) || 'your dates'}. Try another date or a different length of stay.` })}</p>
                    </>
                  )}
                </div>
              ) : (
                <>
                  {/* A flat week gets a shorter canvas. When every day costs the same the bar
                      heights carry no information, so the 212px the strip reserves for a price
                      profile is 70px of dead air between the estimate notice and the bars — the
                      chart looked like it had failed to draw. Nothing is lost: there is no
                      profile to show and no "Lowest price" tag to leave room for. */}
                  <div className={`fc-strip${priceVaries ? '' : ' fc-flat'}`} ref={setFcStripEl}>
                    {priceDays.map((p, i) => {
                      // Which airport this date leaves from, shown only when the week actually
                      // holds more than one (UI-03). Printing the same code under all seven
                      // columns is noise; printing it when they differ is the only way to see
                      // that Tuesday is cheaper because it goes from Amsterdam.
                      const showFrom = airportsVary && p.from;
                      const hasPrice = Number(p.price) > 0;
                      // Flight + Hotel checked with no flight: the selected day is "Not available" in
                      // the same grey as a sold-out day, not left in the selection blue (Levent,
                      // 28 Nov 2026). Same rule as the "This trip is not available" card.
                      const tripGone = pickedIdx === i && transport === 'package' && packageNoFlight;
                      const isEmpty = checkedEmpty.has(emptyKey(p.iso)) || p.state === 'NO_VALID_COMBINATION' || tripGone;
                      /* UI-11: one vocabulary for the three ways a bar can carry no price, which
                         the strip used to say with two words between them.

                           a live check came back empty   → "Not available". A confirmed negative.
                           NO_VALID_COMBINATION           → "Not available for your selection":
                                                            the flights and the hotel both exist,
                                                            no pairing of them makes this trip.
                           SOURCE_ERROR                   → "Price temporarily unavailable". We
                                                            failed to ASK. Reading that as "not
                                                            available" tells a traveller a
                                                            holiday is gone when nobody ever
                                                            looked, which is the one mistake this
                                                            vocabulary exists to stop.             */
                      // A filler column (no package that day, only there to keep seven columns) is plainly
                      // "Not available", not "for your selection".
                      const notForSelection = !checkedEmpty.has(emptyKey(p.iso)) && p.state === 'NO_VALID_COMBINATION' && !p.filler;
                      const priceFailed = p.state === 'SOURCE_ERROR';
                      // Is THIS the day the traveller has picked. Referenced by isLoading, the
                      // `sel` class and aria-pressed below; losing it throws a ReferenceError on
                      // every render and blanks the whole page, so it must stay above isLoading.
                      const sel = pickedIdx === i;
                      const isLoading = sel && checkShown && priceBusy;
                      // Live came back with rooms for THIS day — the only point in the flow where
                      // availability is a fact rather than a cached guess, so it gets its own
                      // colour. Every clause matters: still loading, an error, or zero rooms are
                      // all "not confirmed", and painting any of them green would promise a room
                      // we have not actually been offered.
                      // One state now carries every one of those clauses: AVAILABLE is reached
                      // only from rates that came back with a real price, so a check still
                      // running, a failure, a room with no rate and an empty answer are all
                      // excluded by construction rather than by remembering to list them.
                      // Flight + Hotel: green only when the TRIP is available, i.e. a flight was found
                      // too. The room alone turned the day green above "This trip is not available"
                      // (Suncanarias La Chocita 21 Feb, cached CGN price, no live flight; Levent
                      // 28 Nov 2026). Same rule as the "not available" card below, so the two can
                      // never disagree.
                      const tripLive = !packageNoFlight;
                      // Not while a check is still running: a re-check (the flight leg, today's
                      // rate) left the day green with a spinner in it, "confirmed" and "checking"
                      // at once (client, phone, 4 Dec 2026). Green waits for the answer.
                      const isLiveOk = sel && liveChecked && !isLoading && roomsAv?.state === AVAILABILITY.AVAILABLE && tripLive;
                      const frac = hasPrice && priceVaries ? (shownPP(p) - pMin) / (pMax - pMin) : 0.55;
                      // A flat week fills its (shorter) canvas: with no profile to draw, a bar
                      // stopping two-thirds up is just a gap, not a reading.
                      const h = priceVaries ? Math.round(44 + 44 * frac) : 100;
                      // The "Cheapest" badge ON SCREEN, and only the first day at that price.
                      // The API flags the lowest of whichever week it answered, which would
                      // badge several days at once now that the strip stitches weeks together.
                      const isLow = priceVaries && i === lowIdx;
                      // EVERY figure on this strip is per person. The calendar prices a whole
                      // stay for the whole party, so a family of four read a bar four times
                      // the number they would compare against anywhere else they shop.
                      // `h` above is computed from this same printed figure (shownPP), so two
                      // bars that print the same price stand at the same height.
                      // A matrix date carries its own p.p. price (÷ travellers who are not infants).
                      const pp = hasPrice ? (p.pp ?? ppOf(p.price)) : 0;
                      // The live answer, shown on the day it was checked and on this strip's
                      // own per-person basis — never the party total, which would look like a
                      // sudden jump the size of the party rather than a price change.
                      const liveHere = isLiveOk && nowPP != null;
                      // The checked day names the airport its live flight is FROM (the cache's
                      // airport can have no flight and be replaced: CRL on the tile, CGN flown,
                      // Levent 5 Nov 2026). Shown whenever it differs from the cache's.
                      const cellFrom = liveHere && liveFlights?.from && (liveFlights.flights || []).length ? liveFlights.from : p.from;
                      const showCellFrom = !!cellFrom && (showFrom || cellFrom !== p.from);
                      return (
                        // Keyed by POSITION, not by date. Reusing the same node for slot i is what
                        // makes a one-day step read as motion: each bar animates to its
                        // neighbour's height through the transition .fc-bar already carries, so
                        // the whole price profile glides sideways. Keying by date would unmount
                        // all seven and snap.
                        <button type="button" key={i}
                          className={`fc-col${sel ? ' sel' : ''}${isLiveOk ? ' fc-ok' : ''}${isEmpty ? ' fc-empty' : !hasPrice ? ' fc-nopr' : ''}`}
                          onClick={() => pickDay(p.iso, p)}
                          disabled={isEmpty}
                          aria-pressed={sel}
                          aria-label={(isEmpty ? (notForSelection
                              ? t('prices.dayNotForSelection', { day: p.day, date: p.date, defaultValue: `${p.day} ${p.date}, not available for your selection` })
                              : t('prices.dayNotAvailable', { day: p.day, date: p.date, defaultValue: `${p.day} ${p.date}, not available` }))
                            : liveHere ? t(stayOnly ? 'prices.dayLiveTotalLabel' : 'prices.dayLivePriceLabel', { day: p.day, date: p.date, amount: pc(nowPP), moveNote: ppMoved != null ? t('prices.dayMoveNote', { delta: pc(Math.abs(ppMoved)), direction: ppMoved < 0 ? t('prices.lower', 'lower') : t('prices.higher', 'higher'), wasAmount: pc(wasPP), defaultValue: `, ${pc(Math.abs(ppMoved))} ${ppMoved < 0 ? 'lower' : 'higher'} than the earlier price of ${pc(wasPP)}` }) : '', nights: cellDayLabel(p), defaultValue: `${p.day} ${p.date}, live price ${pc(nowPP)} per person${ppMoved != null ? `, ${pc(Math.abs(ppMoved))} ${ppMoved < 0 ? 'lower' : 'higher'} than the earlier price of ${pc(wasPP)}` : ''}, ${cellDayLabel(p)}` })
                            : hasPrice ? t(stayOnly ? 'prices.dayFromTotalLabel' : 'prices.dayFromPriceLabel', { day: p.day, date: p.date, amount: pc(pp), nights: cellDayLabel(p), defaultValue: `${p.day} ${p.date}, from ${pc(pp)} per person, ${cellDayLabel(p)}` })
                            : priceFailed ? t('prices.dayPriceUnavailable', { day: p.day, date: p.date, defaultValue: `${p.day} ${p.date}, price temporarily unavailable` })
                            : p.state === 'PRICE_UNKNOWN' ? `${p.day} ${p.date}, ${t('actions.checkPriceAvailability', 'Check price & availability')}`
                            : t('prices.dayCheckLivePrice', { day: p.day, date: p.date, defaultValue: `${p.day} ${p.date}, check live price` }))
                            // The departure airport is rendered as a bare code in the column;
                            // aria-label replaces the button's inner text, so without this a
                            // screen reader would never learn that this date leaves elsewhere.
                            + (showCellFrom ? t('prices.dayFromAirport', { code: cellFrom, defaultValue: `, departing from ${cellFrom}` }) : '')}>
                          <span className="fc-barzone">
                            {/* Only one flag fits above a bar. Once a day has been checked, how
                                its price MOVED is newer and more useful than whether it was the
                                cheapest guess of the week, so the move takes the slot. */}
                            {liveHere && ppMoved != null ? (
                              <span className={`fc-movetag${ppMoved < 0 ? ' down' : ' up'}`}>
                                {ppMoved < 0 ? ICON.arrowDown : ICON.arrowUp}
                                {pc(Math.abs(ppMoved))}
                                {/* Dropped on a phone, where a column is 78px wide and the
                                    whole pill will not fit inside one. The arrow already
                                    carries the direction; the card below spells it out in
                                    words at any width. */}
                                <span className="fc-movetag-w"> {ppMoved < 0 ? t('prices.lower', 'lower') : t('prices.higher', 'higher')}</span>
                              </span>
                            ) : isLow ? <span className="fc-lowtag">{t('prices.lowestPrice', 'Lowest price')}</span> : null}
                            <span className="fc-bar" style={{ height: `${h}%` }}>
                              {/* The BAR is reused so its height can animate; its wording is keyed
                                  to the date so the figures cross-fade instead of snapping to a
                                  different day's price mid-glide. */}
                              <span className="fc-barin" key={p.iso}>
                                {isEmpty ? (
                                  <span className="fc-check">{t('prices.notAvailable', 'Not available')}</span>
                                ) : isLoading && hasPrice ? (
                                  /* Checking a day that has a price: the price stays, with a small
                                     spinner where "from" sits. A day that emptied into a lone
                                     spinner looked broken next to its priced neighbours, and the
                                     bar at the bottom of the phone still quoted the figure
                                     (client, 4 Dec 2026). */
                                  <>
                                    {/* Spinner only, at every width: "Bezig met controleren…" beside it
                                        was cut off in the 88px iPad column (4 Dec 2026), and the card
                                        under the strip already says the check is running. */}
                                    <span className="fc-check fc-checking fc-checking-row">
                                      <span className="fc-spin fc-spin-sm" aria-hidden="true" />
                                    </span>
                                    <span className="fc-amt">{pcCard(pp)}</span>
                                    <span className="fc-pp">{stayOnly ? t('prices.stayTotal', 'total') : 'p.p.'}</span>
                                    <span className="fc-nts">{cellDayLabel(p)}</span>
                                  </>
                                ) : isLoading ? (
                                  /* A spinner, with the word beside it only where the column is wide
                                     enough. On a phone the column is ~78px and "Bezig met
                                     controleren…" was hyphenated as "controle-ren…" (client, 27 Nov
                                     2026); the card under the strip already says the check is running. */
                                  <span className="fc-check fc-checking">
                                    <span className="fc-spin" aria-hidden="true" />
                                    <span className="fc-checking-w">{t('prices.checking', 'Checking…')}</span>
                                  </span>
                                ) : liveHere ? (
                                  /* Checked. The live figure is the authoritative one for this
                                     day and takes the price slot; the estimate it replaced stays
                                     above it, struck through, because the traveller picked this
                                     day off that number and is owed an explanation of where it
                                     went. Both are per person — same basis, same strip. */
                                  <>
                                    {/* No "from" here: this day has been checked, so it is not
                                        quoting a starting price any more. Dropping the label is
                                        also what buys the two extra rows their space without
                                        putting a floor under the bar and flattening the chart. */}
                                    {ppMoved != null && <span className="fc-was">{pc(wasPP)}</span>}
                                    <span className="fc-amt fc-amt-live">{pcCard(nowPP)}</span>
                                    <span className="fc-livetag">{t('prices.livePrice', 'Live price')}</span>
                                    <span className="fc-nts">{cellDayLabel(p)}</span>
                                  </>
                                ) : hasPrice ? (
                                  <>
                                    <span className="fc-from">{t('prices.from', 'from')}</span>
                                    <span className="fc-amt">{pcCard(pp)}</span>
                                    <span className="fc-pp">{stayOnly ? t('prices.stayTotal', 'total') : 'p.p.'}</span>
                                    <span className="fc-nts">{cellDayLabel(p)}</span>
                                  </>
                                ) : (
                                  /* A date that still needs the live check (client design,
                                     Nov 2026): the calendar-and-clock mark, "Check
                                     availability" and the trip length. No price and no
                                     "from" on it, because there is no figure to quote; the
                                     button's aria-label carries the full sentence. A day the
                                     source failed to answer keeps its own words: "Check
                                     availability" would be wrong there, we already tried. */
                                  <>
                                    <span className="fc-nopr-ico" aria-hidden="true">{ICON.calClock}</span>
                                    <span className="fc-check">{priceFailed
                                      ? t('prices.priceUnavailableShort', 'Price unavailable')
                                      : <>
                                        <span className="fc-long">{t('prices.checkAvailabilityCell', 'Check availability')}</span>
                                        {/* "beschikbaarheid" is wider than a phone column at any readable size. */}
                                        <span className="fc-short">{t('prices.checkAvailabilityCellShort', 'Check price')}</span>
                                      </>}</span>
                                    <span className="fc-nts">{cellDayLabel(p)}</span>
                                  </>
                                )}
                              </span>
                            </span>
                          </span>
                          <span className="fc-under" key={p.iso}>
                            <span className="fc-wk">{(p.day || '').substring(0, 3)}</span>
                            <span className="fc-date">{p.date}</span>
                            {showCellFrom && <span className="fc-from">{cellFrom}</span>}
                            <span className="fc-dot" aria-hidden="true" />
                          </span>
                          <span className="fc-tail" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
                </div>
                {(useMatrix ? usingLive : winStart) && (
                  <button type="button" className="fc-arrow" onClick={() => stripStep(1)}
                    disabled={!stripCanForward}
                    title={useMatrix ? t('prices.laterDates', 'Later dates') : t('prices.oneDayLater', 'One day later')} aria-label={useMatrix ? t('prices.showLaterDates', 'Show later dates') : t('prices.showOneDayLater', 'Show one day later')}>
                    <S sw={2.5}><path d="M9 18l6-6-6-6" /></S>
                  </button>
                )}
              </div>
              )}

              {/* The check, directly under the cards (HD-03.1). */}
              {(usingLive || liveOnly) && (pd ? (
                    <div className={`fc-pop${(dayUnavailable || packageNoFlight) ? ' fc-pop-unavail' : !checkShown ? ' fc-pop-act' : ''}`}>
                      {(dayUnavailable || packageNoFlight) ? (
                        /* The honest counterpart of the green card: the supplier was asked and
                           said no. Grey, not red (client design, Nov 2026): nothing went
                           wrong, this date simply has nothing to sell, and the way on is
                           named in the second line. The criteria grid and the dead "Not
                           available" button that used to sit here went with the redesign;
                           the strip above stays live for picking a different day, and the
                           overview card below says the same thing in its own frame. */
                        <div className="fc-unavail" role="status">
                          <span className="fc-unavail-mark" aria-hidden="true">{ICON.circleX}</span>
                          <div className="fc-unavail-title">{t('prices.tripNotAvailable', 'This trip is not available')}</div>
                          {adultsOnlyBlocked
                            ? <p className="fc-unavail-sub">{t('common:hotelInfo.adultsOnlyChildren', 'This accommodation cannot be booked with children or travellers under 18. Choose another accommodation or change your travel party.')}</p>
                            : <>
                          <p className="fc-unavail-sub">{t('prices.notAvailableForPeriod', 'This holiday is currently not available for the chosen travel period.')}</p>
                          <p className="fc-unavail-sub">{t('prices.otherDatesMayBeAvailable', 'Other departure dates or travel periods may be available. Check the calendar and try another date or trip length.')}</p>
                            </>}
                        </div>
                      ) : !checkShown ? (
                        <div className="fc-act">
                          <div className="fc-act-info">
                            <span className="fc-act-date">
                              {postLive
                                ? t('prices.pickOtherDate', 'Choose an available departure date. The price is then checked automatically.')
                                : mustPickDay
                                ? (pkgMode ? t('prices.pickDateFirst', 'Choose a departure date in the calendar first.') : t('prices.pickStayDateFirst', 'Choose a check-in date in the calendar first.'))
                                : pd.iso
                                ? `${calDay(tripFrom)} ${calDate(tripFrom)} – ${calDay(tripTo)} ${calDate(tripTo)} · ${tripDayLabel}`
                                : `${pd.day} ${pd.date} · ${tripDayLabel}`}
                            </span>
                          </div>
                          {!postLive && (
                          <button type="button" className="fc-cta" onClick={checkAvailability} disabled={mustPickDay}>
                            {t('actions.checkPriceAvailability', 'Check price & availability')}
                            <span className="fc-cta-arrow" aria-hidden="true">{ICON.arrow}</span>
                          </button>
                          )}
                        </div>
                      ) : (roomsFailed && !liveBusy) ? (
                        /* The room check itself could not be made: a timeout, an outage, an
                           answer we could not read. Amber, never grey or red (client design,
                           Nov 2026): nothing is known about this date either way, so neither
                           "available" nor "not available" may be drawn, and the one thing to
                           offer is the same check again. A package whose FLIGHT check failed
                           is not routed here: its rooms are in, and the flight section below
                           carries that failure and its own retry. */
                        <div className="fc-res failed">
                          <div className="av-card av-card-error" role="alert">
                            <span className="av-mark av-mark-warn" aria-hidden="true">{ICON.warnDisc}</span>
                            <div className="avail-text">{t('prices.liveCheckFailedTitle', 'Availability cannot be checked right now')}</div>
                            <p className="av-error-text">{t('prices.liveCheckFailedText', 'We cannot check the price and availability of this holiday at the moment. Please try again in a few moments.')}</p>
                            <button type="button" className="av-retry" onClick={retryCheck}>
                              {ICON.refresh}
                              {t('actions.checkAgain', 'Check again')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className={`fc-res${roomsChecking ? ' checking' : ''}${roomsUnsettled ? ' failed' : ''}`}>
                          <div className="av-card">
                            <div className="av-main">
                              {/* The mark says only what the check has actually established.
                                  A green tick used to be printed the moment this block mounted —
                                  while the supplier request was still in flight — so "Checking live
                                  availability…" was announced underneath a confirmation badge, and
                                  anyone reading the icon rather than the sentence was told the
                                  holiday was available before anybody knew it was. In progress is a
                                  spinner, a failed check is amber, and the tick is earned only once
                                  rooms have actually come back. */}
                              {priceBusy ? (
                                <span className="fc-res-mark fc-res-mark-busy" aria-hidden="true" />
                              ) : (roomsUnsettled || packageNoFlight || roomNeedsChoice) ? (
                                <svg className="fc-res-mark" width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#66768B" /><path d="M12 7.4v5.2" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" /><circle cx="12" cy="16.4" r="1.35" fill="#fff" /></svg>
                              ) : (
                                <svg className="fc-res-mark" width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#147D4B" /><path d="M8 12l3 3 5-5" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                              )}
                              <div className="av-head">
                                <div className="avail-text">
                                  {priceBusy ? t('prices.checkingLiveAvailability', 'Checking live availability…')
                                    : packageNoFlight ? t('prices.noFlightThisDay', 'No flight on this day — pick another date or airport')
                                    : roomNeedsChoice ? t('rooms.chooseAgain', 'Choose a room')
                                    : roomsPriceUnknown ? t('prices.priceStillToCheck', 'Price still to be checked')
                                    : roomsFailed ? (pdEstimate ? t('prices.showingEstimatedPrice', 'Showing estimated price') : t('prices.livePriceUnavailable', 'Live price unavailable'))
                                    : t('prices.holidayAvailable', 'Your holiday is available!')}
                                </div>
                                {/* The badge states what has been established, and nothing more:
                                    a price that came back from the supplier is confirmed, an
                                    estimate off the cache is not, and neither is a check still
                                    running. */}
                                <div className={`av-confirm${roomsUnsettled || roomNeedsChoice ? ' warn' : ''}${priceBusy ? ' busy' : ''}`}>
                                  <i className="av-dot" />
                                  {priceBusy ? t('prices.askingHotelForRate', 'Asking the hotel for today’s rate')
                                    : roomNeedsChoice ? t('rooms.chosenGone', 'The room you chose is not available for this selection. Choose another room.')
                                    : roomsPriceUnknown ? t('prices.roomsWithoutPrice', 'Rooms are open, no price came back')
                                    : roomsFailed ? (pdEstimate ? t('prices.estimatedNotConfirmed', 'Estimated price — not confirmed') : t('prices.couldNotReachHotel', 'Could not reach the hotel'))
                                    : t('prices.liveAvailabilityConfirmed', 'Live availability and price confirmed')}
                                </div>
                                {quoteLive && (
                                  <p className="av-auto">{t('prices.autoRecheck', 'If you change something, we check the price again automatically.')}</p>
                                )}

                              </div>
                            </div>

                            <div className={`av-price${boxMovedShown != null && !priceBusy ? (boxMovedShown < 0 ? ' avail-moved-down' : ' avail-moved-up') : ''}`}>
                              {/* A lavender day has no estimate — €0 is not a price and must
                                  never be printed as one. A quiet dash says "nothing to quote". */}
                              {/* While the live check runs, the figure under it is the last known (cached,
                                  indicative) price: never labelled "live" before it is (Ch 1 §8A).
                                  A confirmed price carries no label at all (client design, Nov 2026):
                                  the pill above already says it is live, and the figure is the news. */}
                              {/* No price at all while the check runs, not even the last known one
                                  (Levent, 6 Dec 2026): the figure appears once flight and hotel are
                                  both confirmed. The spinner below holds its place. */}
                              {!priceBusy && !liveRoom && (
                                <div className="av-price-label">{pdEstimate ? t('prices.estimatedPrice', 'Estimated price') : ''}</div>
                              )}
                              {/* PER PERSON is the headline, because that is the figure the fare
                                  strip beside it quotes and the one travellers compare on. The
                                  party total sits directly under it in words, so the number they
                                  actually pay is never left to be worked out. */}
                              <div className="av-price-row">
                                <span className="avail-price-val">
                                  {priceBusy
                                    ? <span className="avail-spin" />
                                    : (boxNow != null || pdEstimate)
                                      ? <><small>{ccy}</small>{NBSP}{formatAmount(boxShown != null ? boxShownPP : ppOf(Number(pd.price)), 'compact')}<em>{stayOnly ? t('prices.stayTotal', 'total') : 'p.p.'}</em></>
                                      : <span className="avail-price-none">—</span>}
                                </span>
                              </div>
                              <div className="av-price-rule" />
                              {/* Amber, not red, when it rises. The holiday IS available — that is
                                  what the tick says — and the only thing that changed is the price.
                                  Stated per person, to match the figure above it. */}
                              {boxPPMovedShown != null && !priceBusy && (
                                <div className={`avail-move${boxPPMovedShown < 0 ? ' down' : ' up'}`}>
                                  {boxPPMovedShown < 0 ? ICON.arrowDown : ICON.arrowUp}
                                  <span><b>{pc(Math.abs(boxPPMovedShown))}{stayOnly ? '' : ' p.p.'}</b> {boxPPMovedShown < 0 ? t('prices.lowerAfterCheck', 'lower after live check') : t('prices.higherAfterCheck', 'higher after live check')}</span>
                                </div>
                              )}
                              {!priceBusy && checkedBagDropped && (
                                <div className="avail-move up avail-bag-dropped" role="status">
                                  {ICON.checkedBag}
                                  <span>{t('prices.checkedBagNotSoldLive', 'Checked baggage is no longer included: no fare with checked baggage is sold live for this trip anymore. You can choose another flight below.')}</span>
                                </div>
                              )}
                              {!priceBusy && (liveRoom || pdEstimate) && (() => {
                                // Who the sum covers, in the words the rest of the page uses.
                                const party = t('chips.adults', { count: availAdults, defaultValue: `${availAdults} adult${availAdults === 1 ? '' : 's'}` })
                                  + (availChildren > 0 ? t('rooms.childrenSuffixDot', { count: availChildren, defaultValue: ` · ${availChildren} child${availChildren === 1 ? '' : 'ren'}` }) : '');
                                // A confirmed price is captioned for what it IS (client design,
                                // Nov 2026): the live package price when the flight is in the
                                // figure (the matrix strip), the live price of the stay when the
                                // room IS the holiday, and the live ROOM price on a package whose
                                // figure is the room alone. Calling that last one a package
                                // price would be a straight untruth: the Book card quotes a
                                // bigger number. Anything not yet confirmed keeps the plain
                                // "total for 2 adults", because "live" is a claim that only a
                                // supplier answer may make.
                                const confirmed = liveRoom && !priceBusy && boxNow != null;
                                const caption = !confirmed
                                  ? t('prices.totalForAdults', { count: availAdults, defaultValue: `total for ${availAdults} adult${availAdults === 1 ? '' : 's'}` })
                                    + (availChildren > 0 ? t('rooms.childrenSuffixDot', { count: availChildren, defaultValue: ` · ${availChildren} child${availChildren === 1 ? '' : 'ren'}` }) : '')
                                  : transport === 'hotel_only'
                                    ? t('prices.totalLivePriceFor', { party, defaultValue: `Total live price for ${party}` })
                                    : (useMatrix || pkgBoxTotal != null) && liveTotal != null
                                      ? t('prices.totalLivePackagePriceFor', { party, defaultValue: `Total live package price for ${party}` })
                                      : t('prices.totalLiveRoomPriceFor', { party, defaultValue: `Total live room price for ${party}` });
                                return (
                                  <div className={`av-price-total${priceBusy ? ' av-price-known' : ''}${confirmed ? ' av-price-confirmed' : ''}`}>
                                    <span className="avail-forpax">{caption}</span>
                                    <span className="av-price-total-amt">
                                      {/* The estimate stays on screen struck through: the traveller
                                          chose this day off that number and is owed an account of
                                          where it went. */}
                                      {boxMovedShown != null && <span className="avail-price-old">{pf(cacheWas)}</span>}
                                      <b>{pf(boxShown != null ? boxShown : Number(pd.price))}</b>
                                    </span>
                                  </div>
                                );
                              })()}
                              {/* Under the live price, not only in the Overview (UI-09): what the
                                  hotel collects on arrival for this rate, never part of the figure
                                  above. Not while a check runs: the rate it belongs to is not in. */}
                              {liveRoom && !priceBusy && <LocalCosts cost={liveLocalCost} className="av-local-costs" />}
                              {/* The state line, for every state but the confirmed one: there the
                                  caption above the total already says what the figure is, and the
                                  design ends the card on the amount. */}
                              {(priceBusy || !liveRoom) && (
                                <div className="avail-you-low">
                                  {priceBusy ? t('prices.checkingTodaysPrice', 'Checking today’s price…')
                                    : roomsPriceUnknown ? t('prices.priceUnknownRetry', 'No price came back for these dates, try the check again')
                                    : roomsFailed ? (pdEstimate ? t('prices.livePriceUnavailableEstimate', 'Live price unavailable — estimate shown') : t('prices.noEstimateTryAgain', 'No estimate for this day — try again'))
                                    : pdEstimate ? (pd?.lowest ? t('prices.lowestEstimatedPrice', 'Lowest estimated price') : t('prices.estimatedPrice', 'Estimated price'))
                                    : t('prices.noCachedEstimate', 'No cached estimate')}
                                </div>
                              )}
                            </div>
                          </div>

                          {/* The trip, spelled out (client design, Nov 2026): the period, its
                              length, and on a package the airport and the fare's baggage. The
                              room and board moved to the overview card's own trip summary,
                              where they sit with the price they belong to. Every value is
                              derived, never assumed: the dates are the ones the strip was
                              asked about, and the baggage is the supplier's own allowance. */}
                          <div className={`fc-facts${transport === 'hotel_only' ? ' fc-facts-stay' : ''}${transport === 'package' && (liveBusy || liveFlight?.baggage) ? ' fc-facts-bags' : ''}`}>
                            <div className="fc-facts-grid">
                              <div className="fcu-item">
                                <span className="fcu-ico">{ICON.cal}</span>
                                <span className="fcu-k">{t('prices.travelPeriod', 'Travel period')}</span>
                                {transport === 'hotel_only' ? (
                                  /* Hotel only names each end: a stay has a check-in and a
                                     check-out, and "Departure" alone would imply a flight. */
                                  <span className="fcu-v fcu-period fcu-period-row">
                                    <span className="fcu-leg">
                                      <em>{t('prices.departure', 'Departure')}</em>
                                      {shortDate(tripFrom) || longDate(pd.iso)}
                                    </span>
                                    <span className="fcu-arrow" aria-hidden="true">{ICON.arrow}</span>
                                    <span className="fcu-leg">
                                      <em>{t('prices.returnShort', 'Return')}</em>
                                      {shortDate(tripTo) || longDate(addDaysISO(pd.iso, nights))}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="fcu-v fcu-period">
                                    <span>{shortDate(tripFrom) || longDate(pd.iso)}</span>
                                    <span className="fcu-arrow" aria-hidden="true">{ICON.arrow}</span>
                                    <span>{shortDate(tripTo) || longDate(addDaysISO(pd.iso, nights))}</span>
                                  </span>
                                )}
                              </div>
                              <div className="fcu-item">
                                <span className="fcu-ico">{ICON.sun}</span>
                                <span className="fcu-k">{t('prices.numberOfDays', 'Number of days')}</span>
                                <span className="fcu-v">{tripDayLabel}</span>
                              </div>
                              {transport !== 'hotel_only' && (
                                <div className="fcu-item">
                                  <span className="fcu-ico">{ICON.plane}</span>
                                  <span className="fcu-k">{t('prices.airport', 'Airport')}</span>
                                  <span className="fcu-v">{`${airportName(activeFrom || origin)} (${activeFrom || origin})`}</span>
                                </div>
                              )}
                              {/* Baggage, only when the supplier actually stated it. The fare
                                  carries its own allowance, and a traveller reading this total
                                  needs to know whether a hold bag is inside it or another forty
                                  euro at the airport. No allowance object means the supplier
                                  said nothing, and the tile stays away rather than guess. Each
                                  line is one thing the fare says: the hold allowance either way,
                                  the cabin bag only when it is stated or implied by a hold bag,
                                  the personal item on the same baseline the flight-details
                                  table already prints it on. */}
                              {/* While the check runs the tile is already there, saying so, so the
                                  strip has the same four places before and after (Levent, 6 Dec
                                  2026); the allowance itself appears only once it is verified. */}
                              {transport === 'package' && liveBusy && (
                                <div className="fcu-item fcu-bags">
                                  <span className="fcu-ico">{ICON.checkedBag}</span>
                                  <span className="fcu-k">{t('overview.baggage', 'Baggage')}</span>
                                  <span className="fcu-v fcu-v-pending">{t('prices.baggageBeingChecked', 'Being checked…')}</span>
                                </div>
                              )}
                              {transport === 'package' && !liveBusy && liveFlight?.baggage && (() => {
                                const checked = checkedAllowance(liveFlight.baggage);
                                const cabin = cabinAllowance(liveFlight.baggage);
                                const personal = personalAllowance(liveFlight.baggage);
                                const included = t('baggage.included', 'Included');
                                return (
                                  <div className="fcu-item fcu-bags">
                                    <span className="fcu-ico">{ICON.checkedBag}</span>
                                    <span className="fcu-k">{t('overview.baggage', 'Baggage')}</span>
                                    <span className="fcu-v fcu-bag-list">
                                      <span className="fcu-bag">
                                        {ICON.checkedBag}
                                        <span className="fcu-bag-name">{t('baggage.checkedBaggage', 'Checked baggage')}:{checked.ok ? ` ${checked.sub}` : ''}</span>
                                        <b className={checked.ok ? 'fcu-bag-ok' : 'fcu-bag-off'}>{checked.ok ? included : checked.main}</b>
                                      </span>
                                      {cabin.ok && (
                                        <span className="fcu-bag">
                                          {ICON.checkedBag}
                                          <span className="fcu-bag-name">{t('baggage.cabinBag', 'Cabin bag')}:{liveFlight.baggage.handKg > 0 ? ` ${liveFlight.baggage.handKg} kg` : ''}</span>
                                          <b className="fcu-bag-ok">{included}</b>
                                        </span>
                                      )}
                                      {personal.ok && (
                                        <span className="fcu-bag">
                                          {ICON.bag}
                                          <span className="fcu-bag-name">{t('baggage.personalItemRow', 'Personal item')}:</span>
                                          <b className="fcu-bag-ok">{included}</b>
                                        </span>
                                      )}
                                    </span>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="fc-hint">{t('prices.pickDepartureDayHint', 'Pick a departure day to check live prices')}</div>
                  ))}

              {/* What the cards mean, under the check, then the note on the prices (HD-03.1). A price state and the selection are
                  separate things: the picked date is a teal outline with a check, on whatever
                  colour its price gives it. Only beside real cards, never over a skeleton. */}
              {usingLive && (
                <div className="fc-legend">
                  <span className="fc-legend-items">
                    <span className="fc-legend-item">
                      <span className="fc-legend-swatch fc-legend-from" aria-hidden="true" />
                      {t('prices.legend.from', 'From price')}
                    </span>
                    <span className="fc-legend-item">
                      <span className="fc-legend-swatch fc-legend-nopr" aria-hidden="true" />
                      {t('prices.legend.priceCheck', 'Check price')}
                    </span>
                    {/* Only when a card carries the marker: a week at one price has no lowest. */}
                    {priceVaries && lowIdx >= 0 && (
                      <span className="fc-legend-item">
                        <span className="fc-legend-swatch fc-legend-low" aria-hidden="true" />
                        {t('prices.legend.lowestPrice', 'Lowest price')}
                      </span>
                    )}
                    <span className="fc-legend-item">
                      <span className="fc-legend-swatch fc-legend-sel" aria-hidden="true" />
                      {t('prices.legend.selected', 'Selected')}
                    </span>
                    <span className="fc-legend-item">
                      <span className="fc-legend-swatch fc-legend-out" aria-hidden="true" />
                      {t('prices.legend.notAvailable', 'Not available')}
                    </span>
                  </span>
                </div>
              )}

              {/* Says the quiet part out loud: these bars are cached estimates, and the live
                  price is the one that gets booked. Worded as a fact about the prices rather
                  than an apology about our cache — a traveller does not care that we are
                  warming an index, they care whether the number they are looking at is the
                  number they will pay, and what to do about it. */}
              {usingLive && pkgMode && !useMatrix && (
                <div className="fc-estimate fc-estimate-hotel" role="note">
                  <span className="fc-estimate-ico" aria-hidden="true">{ICON.info}</span>
                  <span className="fc-estimate-text">{t('prices.hotelOnlyStripNote', 'These are hotel prices. Flights are added when you check a date.')}</span>
                </div>
              )}
              {usingLive && (
                <div className="fc-estimate" role="note">
                  <span className="fc-estimate-ico" aria-hidden="true">{ICON.info}</span>
                  <span className="fc-estimate-text">
                    <Trans i18nKey={stayOnly ? 'hotelDetail:prices.estimateNoteStay' : 'hotelDetail:prices.estimateNote'} t={t}>
                      <b>Prices from per person</b> The displayed prices are based on previously
                      stored rates and may change. Click “Check price &amp; availability” to see the
                      current availability and the final total price of your holiday.
                    </Trans>
                  </span>
                </div>
              )}

              {/* Flights. Own transport renders a statement, not a search — the traveller
                  said on the results page they don't want to fly, so no supplier is asked.
                  The affordance to change their mind keeps the live ROOM prices (see
                  applyFilter: transport edits don't drop them). Revealed only once a date
                  has been CHECKED (liveChecked) — like the rooms — so no flight list
                  appears for dates nobody priced. Hidden again while the picked day is
                  UNAVAILABLE: flights for a stay with no room are not a package anyone
                  can book, and every section below the red card would contradict it. */}
              {/* Hidden entirely while the live search runs: the single "Finding your rooms"
                  animation below is the ONE loader for the whole package, so no flight
                  skeleton competes with it. The section reappears — flights already loaded —
                  the moment both results are in. */}
              {checkShown && !dayUnavailable && !liveBusy && (
              <div className="flight-section reveal vis">
                <div className="section-title"><span className="st-step">2</span> {t('flights.yourFlights', 'Your flights')}</div>
                {transport === 'hotel_only' ? (
                  <div className="own-transport">
                    <div className="own-transport-row">
                      {ICON.bed}
                      <div className="own-transport-text">
                        <div className="own-transport-title">{t('flights.hotelOnlyTitle', 'Hotel only — no flights included')}</div>
                        <div className="own-transport-sub">{t('flights.hotelOnlySub', "You're arranging your own way there. The price above is the stay alone.")}</div>
                      </div>
                    </div>
                    <button type="button" className="own-transport-add"
                      onClick={() => applyFilter(poolRaw ? { transport: 'package' } : { transport: 'package', origin })}>
                      {ICON.plane} {t('flights.addFlightsFrom', { airport: airportName(origin), defaultValue: `Add flights from ${airportName(origin)}` })}
                    </button>
                  </div>
                ) : liveFlights ? (
                  flightsFailed ? (
                    <>
                      {/* A flight the traveller chose stays on screen while the check of it has
                          failed: the failure says nothing about the flight, and their choice is
                          still theirs. No price is quoted for it, and nothing can be booked, until
                          the retry below comes back. */}
                      {pick?.flight && renderHeldFlight(pick.flight, { explicit: true, isCheapest: null })}
                      <div className="live-error">
                        {ICON.warn}
                        <span className="live-error-msg">{flightsMessage}</span>
                        <button type="button" className="live-retry"
                          onClick={() => fetchFlights(pd?.iso || baseCheckIn, pd?.iso ? addDaysISO(pd.iso, nights) : baseCheckOut)}>
                          {t('actions.tryAgain', 'Try again')}
                        </button>
                      </div>
                    </>
                  ) : liveFlights.flights?.length ? (
                    <>
                      {/* The airport the fares were REALLY searched from — this line used to
                          hardcode Brussels while quoting Eindhoven prices. */}
                      <div className="flight-note">{ICON.clock} {t('flights.liveFaresFrom', { airport: airportName(liveFlights.from || origin), defaultValue: `Live fares from ${airportName(liveFlights.from || origin)} for your selected travel dates.` })}</div>
                      {/* The package's own flight could not be held: the supplier no longer sells
                          it, or it could not be checked. Said, because the price is not the
                          card's any more. (A check that failed is never "sold out".) */}
                      {!pick && liveFlights.pkgStatus === PACKAGE_FLIGHT.NOT_AVAILABLE && (
                        <div className="flight-note flight-note-pkg" role="status">{ICON.info} {t('flights.packageFlightGone', 'The flight of this package is no longer on sale. The best available flight is selected instead, at its live price.')}</div>
                      )}
                      {!pick && liveFlights.pkgStatus === PACKAGE_FLIGHT.UNKNOWN && (
                        <div className="flight-note flight-note-pkg" role="status">{ICON.info} {t('flights.packageFlightUnchecked', 'We could not check the flight of this package just now. The best available flight is selected, at its live price.')}</div>
                      )}
                      {/* ONE flight on the page, every other option behind "Change flight".
                          Two cards side by side asked a traveller to compare before they had
                          been told what they were comparing, and the second was whichever fare
                          happened to sit next in the list — not a considered alternative. The
                          cheapest is chosen for them and SAID to be chosen, in words, at the
                          top of the card; the full list, with its filters and sorting, is one
                          click away and is the right place to shop. */}
                      {/* The chosen flight is never swapped for another one. When the
                          traveller's own pick has gone from a fresh answer, or their filters
                          now exclude it, it stays on the card as their choice with a notice
                          inside it, and the way on is the list: choose again, or change the
                          filters. Only the page's own default follows the filters by itself. */}
                      {(() => {
                        if (pickLost) {
                          return renderHeldFlight(pick.flight, {
                            explicit: true, isCheapest: null, canChange: true,
                            notice: t('flights.choice.gone', 'The selected flight option is no longer available. Choose another flight.'),
                          });
                        }
                        const held = liveFlights.flights[selectedFlight];
                        if (!held) return null;
                        const notice = !flightOffFilters ? null
                          : pick || modalFlights.length ? t('flights.choice.offFilters', 'Your chosen flight no longer matches your filters. Choose another flight or change the filters.')
                            : t('flights.choice.noneMatch', 'No flight matches your filters. Change the filters to choose a flight.');
                        return renderHeldFlight(held, {
                          explicit: !!pick, isCheapest: selectedFlight === 0, notice,
                          canChange: liveFlights.flights.length > 1 || !!notice,
                        });
                      })()}

                      {/* ── Or fly from another airport? ──
                          What the popular alternatives cost, as a DIFFERENCE per person from
                          the fare above. A traveller weighing an hour's extra drive against
                          the price needs the gap, not two absolute numbers to subtract; and a
                          minus sign is as honest as a plus, so a cheaper airport says so
                          instead of being quietly re-ordered to the front and left unlabelled.
                          Every figure comes from our stored flights and is indicative: the
                          airport is checked live when it is clicked (V2.1 REV D). */}
                      {liveFlights.probing || liveFlights.checkingAirport ? (
                        <div className="alt-airports alt-airports-muted">
                          <div className="alt-airports-label">
                            <span className="live-spin" /> {t('flights.checkingOtherAirports', 'Checking prices from other airports…')}
                          </div>
                        </div>
                      ) : shownAlternatives.length ? (
                        <div className="alt-airports">
                          <div className="alt-airports-title">{t('flights.flyFromAnotherTitle', 'Fly from another airport')}</div>
                          <div className="alt-airports-label">{t('flights.indicativeDiffNote', 'Indicative price differences per person, checked live when you choose.')}</div>
                          <div className="alt-airport-chips">
                            {altsByDiff.map((alt) => {
                              // Per person, against the CONFIRMED package price (Levent, 26 Nov
                              // 2026): the same room with that airport's flight, margin and
                              // rounding included, minus the total shown. Before the room is in
                              // there is no package total to compare: "Check price".
                              // With the whole-euro rules on, as charged: each total rounded for the party.
                              const diff = altPackageDiff(alt);
                              const delta = diff == null ? null : Math.round((diff / paxCount) * 100) / 100;
                              return (
                                <button type="button" key={alt.code} className="alt-chip alt-chip-priced"
                                  onClick={() => applyAlternative(alt.code)}>
                                  <span className="alt-chip-name">{airportName(alt.code)}</span>
                                  <span className="alt-chip-code">{alt.code}</span>
                                  <span className={`alt-chip-delta${delta != null && delta < 0 ? ' down' : ''}`}>
                                    {delta == null ? t('rooms.checkPrice', 'Check price')
                                      : delta === 0 ? t('flights.samePricePP', 'same price p.p.')
                                      : t('flights.deltaPP', { amount: pc(delta, { sign: true }), defaultValue: `${pc(delta, { sign: true })} p.p.` })}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : (flightsNone || flightsPriceUnknown) ? (
                    <>
                      {/* The traveller's own pick stays visible here too. If the answer really
                          had no flights it is gone, and the card says so; if the fares only
                          came back unpriced, it is simply kept, unpriced and unbookable. */}
                      {pick?.flight && renderHeldFlight(pick.flight, {
                        explicit: true, isCheapest: null,
                        notice: pickLost ? t('flights.choice.gone', 'The selected flight option is no longer available. Choose another flight.') : null,
                      })}
                      {/* Two different answers, and they used to share one sentence. "No
                          flights from Brussels for these dates" is a fact the supplier told
                          us; fares that arrived with no price are not that fact, and saying
                          so would talk a traveller out of a route that does fly. The
                          alternative airports below are worth offering either way. */}
                      <div className="live-empty">
                        {ICON.plane} {flightsPriceUnknown
                          ? t('flights.faresWithoutPrice', { airport: airportName(liveFlights.from || origin), defaultValue: `Flights from ${airportName(liveFlights.from || origin)} came back without a price. Try the check again, or compare another airport.` })
                          : (holdCardAirport && (liveFlights.from || origin) === cardFrom)
                            ? t('flights.cardAirportGone', { airport: airportName(cardFrom), defaultValue: `The offer from ${airportName(cardFrom)} is no longer available for these dates. Choose another airport below.` })
                            // Flights exist, only none with times that make this hotel stay.
                            : liveFlights.noStayMatch
                              ? t('flights.noStayMatchFrom', { airport: airportName(liveFlights.from || origin), defaultValue: `No flight from ${airportName(liveFlights.from || origin)} matches the dates of this hotel stay.` })
                            : t('flights.noFlightsFrom', { airport: airportName(liveFlights.from || origin), defaultValue: `No flights from ${airportName(liveFlights.from || origin)} for these dates.` })}
                      </div>
                      {liveFlights.probing || liveFlights.checkingAirport ? (
                        <div className="live-loading"><span className="live-spin" /> {t('flights.checkingNearbyAirports', 'Checking nearby departure airports…')}</div>
                      ) : shownAlternatives.length ? (
                        <div className="alt-airports">
                          <div className="alt-airports-label">{t('flights.theseAirportsFly', 'These airports do fly this route — indicative prices, cheapest first:')}</div>
                          <div className="alt-airport-chips">
                            {shownAlternatives.map((alt) => {
                              // The holiday's price p.p. from that airport (the room on screen with
                              // that flight, as the total would be), not the flight's alone: "from
                              // € 129 p.p." for Cologne became € 210,40 p.p. once picked (Taksim
                              // Maxwell 5 Dec, 26 Nov 2026). Until the room is in: "Check price".
                              const altTotal = packageTotalWith(alt.total);
                              const altPP = altTotal != null
                                ? Math.round((baseForParty(altTotal, ovPax) / paxCount) * 100) / 100
                                : null;
                              return (
                                <button type="button" key={alt.code} className="alt-chip alt-chip-priced"
                                  onClick={() => applyAlternative(alt.code)}>
                                  <span className="alt-chip-name">{airportName(alt.code)}</span>
                                  <span className="alt-chip-code">{alt.code}</span>
                                  <span className="alt-chip-price">{altPP == null ? t('rooms.checkPrice', 'Check price') : t('flights.fromPP', { amount: pc(altPP), defaultValue: `from ${pc(altPP)} p.p.` })}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ) : (flightsNone && liveFlights.alternatives && !liveFlights.airportsUnknown) ? (
                        // Probed, and NOBODY flies it on these dates. An honest dead end with
                        // two real ways forward — not an empty panel. Only said when the stored
                        // flights really answered "none": when they could not say, or this
                        // airport's own fares arrived unpriced, we do not know that.
                        <div className="alt-airports">
                          <div className="alt-airports-label">
                            {/* Flights exist here, only not on times that make this stay: say that. */}
                            {liveFlights.noStayMatch
                              ? t('flights.noneMatchStay', 'None of our departure airports has a flight that matches the dates of this hotel stay. Try different dates — or continue with the hotel only.')
                              : t('flights.noneFlyThisRoute', 'None of our departure airports fly this route on these dates. Try different dates — or continue with the hotel only.')}
                          </div>
                          <button type="button" className="own-transport-add"
                            onClick={() => applyFilter({ transport: 'hotel_only' })}>
                            {ICON.car} {t('flights.continueWithoutFlights', 'Continue without flights')}
                          </button>
                        </div>
                      ) : null}
                      {/* No list of airports that were never asked ("Of zoek een andere luchthaven"):
                          only airports proven to fly this route are offered (Levent, 28 Nov 2026). */}
                    </>
                  ) : (
                    <div className="live-empty">{ICON.plane} {t('flights.noLiveFlights', 'No live flights found for these dates.')}</div>
                  )
                ) : (
                  <>
                    {/* This used to print two hardcoded TUI fly / Transavia itineraries under
                        the heading "We have selected the cheapest flight for you" — real-looking
                        flight numbers and times for flights that were never searched, and which
                        the checkout hand-off then carried through as the booked itinerary. */}
                    <div className="live-empty">
                      {ICON.plane}
                      {destination
                        ? t('flights.pickDeparturePrompt', 'Pick a departure date above and check availability to see live fares.')
                        : t('flights.addDestinationPrompt', 'Add a destination to your search to see live fares.')}
                    </div>
                    {/* One-click departure-airport switch — the same action as the Transport
                        field in the search bar, so picking one re-runs the flight search from
                        there. These used to be inert <div>s quoting invented "+€ N p.p."
                        deltas from the design mock; a real delta would cost one live supplier
                        search per airport, so the price line is gone rather than faked. */}
                    <div className="alt-airports">
                      {originGone && (
                        <p className="alt-airports-label" role="status">
                          {t('flights.originGone', { airport: airportName(origin), defaultValue: 'No package from {{airport}} for this hotel and these dates. Choose another airport.' })}
                        </p>
                      )}
                      <div className="alt-airports-label">{t('flights.flyingFromAnother', 'Flying from another airport?')}</div>
                      <div className="alt-airport-chips">
                        {originCodes.map((code) => (
                          <button type="button" key={code}
                            className={`alt-chip${origin === code ? ' act' : ''}`}
                            aria-pressed={origin === code}
                            onClick={() => applyFilter({ origin: code })}>
                            <span className="alt-chip-name">{airportName(code)}</span>
                            <span className="alt-chip-code">{code}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
              )}

              {/* The airport transfer is no longer sold here. It is bought at the checkout, in
                  the extras step, where the flight is already fixed so the pickup can be timed to
                  the arrival that will actually be booked — and where every other paid extra is
                  chosen. This page prices the holiday; the checkout sells the additions. */}

              {/* Rooms — live availability, revealed once the traveller checks a date.
                  An unavailable day has no rooms by definition — the red card already
                  says so, a "Choose your room: none found" section under it would nag. */}
              {checkShown && !dayUnavailable && (
              <div className="room-section reveal vis">
                {!liveBusy && <div className="section-title"><span className="st-step">3</span> {roomChosen
                  ? t('rooms.yourRoom', { count: roomsCount, defaultValue: roomsCount > 1 ? 'Your rooms' : 'Your room' })
                  : t('rooms.chooseYourRooms', { count: roomsCount, defaultValue: roomsCount > 1 ? 'Choose your rooms' : 'Choose your room' })}</div>}
                {(liveRooms || recheckPending) ? (
                  liveBusy ? (
                    <RoomsLoading />
                  ) : (roomsFailed || (roomsUnsettled && !listGroups.length)) ? (
                    /* ONE amber row for both things a check can leave unsettled: it failed, or
                       it came back with rooms and no rates. The traveller's next move is the
                       same either way and neither is a sold-out hotel. The second case used
                       to read "No live rooms found for these dates." When those unpriced rooms
                       can be listed, they are, under this same row (the list branch below). */
                    roomsAmber
                  ) : boardFilterHidAll ? (
                    <div className="live-empty">
                      {ICON.board} {(() => { const bp = BOARD_PREFS.find((b) => b.id === boardPref); const label = bp ? boardPrefLabel(bp.id, bp.label) : ''; return t('rooms.noBoardRate', { board: label.toLowerCase(), defaultValue: `No ${label.toLowerCase()} rate at this hotel for these dates.` }); })()}
                      <button type="button" className="filter-reset" style={{ marginLeft: 10 }} onClick={() => applyBoard('')}>{t('rooms.showAllMealPlans', 'Show all meal plans')}</button>
                    </div>
                  ) : listGroups.length ? (
                    <>
                    {/* Rooms that all came back without a rate: the amber row says so and offers
                        the retry, and the rooms themselves are still listed under it, each one
                        marked "Check price". Null whenever the check settled. */}
                    {roomsAmber}
                    <div className="stay-block">
                      <div className="stay-header">
                        <div className="stay-icon">{ICON.bed}</div>
                        <div className="stay-title">
                          {t('rooms.availableRooms', 'Available rooms')}
                          <span className="stay-guests">
                            ({t('rooms.roomTypeCount', { count: listGroups.length, defaultValue: `${listGroups.length} room type${listGroups.length === 1 ? '' : 's'}` })}
                            {nBoards > 1 ? t('rooms.boardOptionsSuffix', { count: nBoards, defaultValue: ` · ${nBoards} board options` }) : ''}{roomGroups.length ? ` · ${t('rooms.livePrices', 'live prices')}` : ''})
                          </span>
                        </div>
                      </div>

                      {/* One card per ROOM TYPE; inside it, every board that room can be booked
                          on, cheapest first. Boards were previously invisible: the flat list was
                          sorted by price, so the cheapest board crowded out all the others. A
                          board that came back without a rate follows the priced ones, and a room
                          with no priced board at all follows every room that has one. */}
                      {visibleGroups.map((g) => {
                        const open = isRoomOpen(g.key);
                        const hasSel = optionsOf(g).some((b) => b.index === liveIndex && !b.unpriced);
                        // A folded room still says what opening it costs: its cheapest priced
                        // board against the rate the page quotes, the same figure its first row
                        // would show.
                        const head = !open && g.cheapest && g.cheapest.price != null
                          ? roomDelta({ rowPrice: g.cheapest.price, basePrice: liveRatePrice, rooms: roomsCount, pax: ppPax })
                          : null;
                        return (
                        <div className={`room-group${open ? ' open' : ''}${hasSel ? ' has-sel' : ''}`} key={g.key}>
                          {/* No room code chip. "DBL.ST" is the supplier's identifier, not
                              anything a traveller books on. It still travels on the rate for the
                              booking hand-off; it is just not shown. */}
                          <button
                            type="button"
                            className="room-group-head"
                            aria-expanded={open}
                            onClick={() => setRoomOpen((p) => ({ ...p, [g.key]: !open }))}
                          >
                            <span className="room-group-id">
                              <span className="room-group-name">{readableRoomName(g.name)}</span>
                              {g.fullName && <span className="room-group-full">{readableRoomName(g.fullName)}</span>}
                            </span>
                            {/* Fixed tracks: count, price or state, chevron (HD-08.2). The middle
                                cell is there on every card, also when it has nothing to say, so a
                                card without a price does not move the others. */}
                            <span className="room-group-from">
                              <span className="rgf-count">{t('rooms.optionCount', { count: g.boards.length, defaultValue: `${g.boards.length} options` })}</span>
                              <span className="rgf-cell">
                                {hasSel ? (
                                  <span className="room-group-sel">{t('common:offer.selected', 'Selected')}</span>
                                ) : head && (
                                  head.perPerson == null ? (
                                    <span className="rgf-price">{pc(head.rowTotal)}</span>
                                  ) : head.perPerson === 0 ? (
                                    <span className="rgf-price rgf-same">{t('common:offer.samePrice', 'Same price')}</span>
                                  ) : (
                                    <span className={`rgf-price${head.diff < 0 ? ' cheaper' : ''}`}>
                                      {pc(head.diff < 0 ? -Math.abs(head.perPerson) : Math.abs(head.perPerson), { sign: true })} <em>{stayOnly ? t('prices.stayTotal', 'total') : 'p.p.'}</em>
                                    </span>
                                  )
                                )}
                              </span>
                              <span className="rgf-chev" aria-hidden="true">
                                <S sw={2.5}><path d="M6 9l6 6 6-6" /></S>
                              </span>
                            </span>
                          </button>
                          <div className="room-group-body" hidden={!open}>

                          {/* Said once, on the room that actually holds the cheapest rate, rather
                              than as a badge repeated down every list. The rows below are already
                              in price order; this explains that ordering instead of decorating
                              the row it produced. */}
                          {g.boards.some((b) => b.index === cheapestIndex) && (
                            <div className="room-best-note">
                              <span className="rbn-ico">{ICON.tag}</span>
                              <div className="rbn-text">
                                <div className="rbn-title">{t('rooms.bestPricedTitle', 'Best-priced option in this room')}</div>
                                <div className="rbn-sub">{t('rooms.bestPricedSub', 'The cheapest available option is shown first.')}</div>
                              </div>
                            </div>
                          )}

                          {g.boards.map((lead) => {
                            const row = (b) => {
                              const d = rateInfo.get(b.index);
                              // Non-refundable: the supplier says so (W2M NonRefundable, Hotelbeds NRF),
                              // or the full charge already applies today. rateDetails decides it.
                              // Never a label here (Levent, 31 Dec 2026, BE-018 Rev 1.2): the condition
                              // itself is shown and accepted in the checkout.
                              const nonRefundable = d?.cancel.kind === 'none' || d?.nonRefundable === true;
                              // Not non-refundable, but cancelling already costs part of the price today.
                              const feeNow = !b.offer && !nonRefundable && d?.cancel.kind === 'partial';
                              // A rate the supplier returned WITHOUT a price (PRICE_UNKNOWN). It is
                              // there, so it is listed, but it is not an offer: no radio to tick, no
                              // click, no figure of any kind, just "Check price" where the price
                              // would be. It can never be the selected, the cheapest or the booked
                              // rate, because it has no index into the priced list at all.
                              if (b.unpriced) {
                                return (
                                  <div key={b.index} className="room-option" aria-disabled="true" style={{ cursor: 'default' }}>
                                    <div className="room-radio" aria-hidden="true" style={{ visibility: 'hidden' }} />
                                    <div className="room-info">
                                      <div className="room-name">{d?.board.label || b.boardLabel}</div>
                                      {d?.board.gloss && <div className="room-cap">{d.board.gloss}</div>}
                                    </div>
                                    <div className="room-terms">
                                      {feeNow && (
                                        <span className="rchip rchip-nr">{ICON.lock} {t('rooms.cancellationFee', 'Cancellation fee applies')}</span>
                                      )}
                                      {d?.packageRate && <span className="rchip rchip-mute">{t('rooms.packageRate', 'Package rate')}</span>}
                                    </div>
                                    <div className="room-cta">
                                      <div className="room-delta-vs">{t('rooms.checkPrice', 'Check price')}</div>
                                    </div>
                                  </div>
                                );
                              }
                              // Compared against the index the CARD is quoting, not against the
                              // raw pick, so the row ticked here is always the rate priced above.
                              const isSel = liveIndex === b.index;
                              const isCheapest = b.index === cheapestIndex;
                              // Signed against the rate the page is quoting right now, so the row
                              // answers "what does moving here cost me, from where I am?" — which
                              // means it can be a saving, and says so. See roomDelta.js.
                              const { diff, perPerson, rowTotal } = roomDelta({
                                rowPrice: b.price,
                                basePrice: liveRatePrice,
                                rooms: roomsCount,
                                pax: ppPax,
                              });
                              return (
                                <div
                                  key={b.index}
                                  className={`room-option${isSel ? ' selected' : ''}${isCheapest ? ' cheapest' : ''}`}
                                  onClick={() => {
                                    // Keep the room the selection is leaving open, so the list
                                    // does not jump under the traveller's pointer.
                                    if (selGroupKey && selGroupKey !== g.key) setRoomOpen((p) => (p[selGroupKey] === undefined ? { ...p, [selGroupKey]: true } : p));
                                    pickRoom(b);
                                  }}
                                >
                                  <div className="room-radio" />
                                  <div className="room-info">
                                    <div className="room-name">{d?.board.label || b.boardLabel}</div>
                                    {d?.board.gloss && <div className="room-cap">{d.board.gloss}</div>}
                                  </div>

                                  {/* Rate terms as their own column so the pill lines up in the
                                      same place on every row rather than trailing the board name
                                      at whatever width it happens to end. Cancellation FIGURES are
                                      still deliberately absent — see the earlier commit — because
                                      the amount moves with the date and the party, and printing
                                      it on a row that hasn't been booked reads as a charge. */}
                                  <div className="room-terms">
                                    {feeNow && (
                                      <span className="rchip rchip-nr">{ICON.lock} {t('rooms.cancellationFee', 'Cancellation fee applies')}</span>
                                    )}
                                    {d?.packageRate && <span className="rchip rchip-mute">{t('rooms.packageRate', 'Package rate')}</span>}
                                  </div>

                                  {/* Right-hand action column — what the row's state makes true:
                                        quoted rate → the green button, reading "Included" until the
                                          traveller has chosen anything and "Selected" once they have,
                                          because before a choice nothing has been selected BY them;
                                          either way no figure, since this is the price already shown
                                        dearer / cheaper → the signed per-person difference from it
                                        same price → said in words; "+€0 p.p." is not an answer
                                        no baseline → its own total, the only honest thing left */}
                                  <div className="room-cta">
                                    {isSel ? (
                                      <button type="button" className="room-select-btn" aria-pressed="true">
                                        {ICON.check}
                                        <span>
                                          {/* `common:` because this page's `t` is bound to the
                                              hotelDetail namespace and these strings live in
                                              common.json, where the contract puts offer.*. Without
                                              the prefix they silently fall back to the English
                                              default and a Dutch traveller reads "Included". */}
                                          {selectedRoom.live == null
                                            ? t('common:offer.included', 'Included')
                                            : t('common:offer.selected', 'Selected')}
                                        </span>
                                      </button>
                                    ) : perPerson == null ? (
                                      <div className="room-price-pill">
                                        {pc(rowTotal)}
                                      </div>
                                    ) : perPerson === 0 ? (
                                      <div className="room-delta-vs">{t('common:offer.samePrice', 'Same price')}</div>
                                    ) : (
                                      /* The currency comes from `ccy`, not from the € baked into
                                         offer.diffUp / offer.diffDown: those strings assume euros and
                                         a hotel priced in another currency would be mislabelled. */
                                      <div className={`room-delta-pill${diff < 0 ? ' cheaper' : ''}`}>
                                        {pc(diff < 0 ? -Math.abs(perPerson) : Math.abs(perPerson), { sign: true })}
                                        <em>{stayOnly ? t('prices.stayTotal', 'total') : 'p.p.'}</em>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            };
                            const others = lead.others || [];
                            if (!others.length) return row(lead);
                            const othersKey = `${g.key}|${lead.offer?.board}`;
                            const showOthers = othersOpen[othersKey] ?? others.some((b) => b.index === liveIndex);
                            return (
                              <Fragment key={othersKey}>
                                {row(lead)}
                                <button
                                  type="button"
                                  className={`room-others${showOthers ? ' open' : ''}`}
                                  aria-expanded={showOthers}
                                  onClick={() => setOthersOpen((p) => ({ ...p, [othersKey]: !showOthers }))}
                                >
                                  {t('rooms.otherOffers', 'Other offers')} ({others.length})
                                  <S sw={2.5}><path d="M6 9l6 6 6-6" /></S>
                                </button>
                                {showOthers && others.map(row)}
                              </Fragment>
                            );
                          })}
                          </div>
                        </div>
                        );
                      })}

                      {listGroups.length > ROOMS_STEP && (
                        <button type="button" className="room-more" onClick={() => setRoomsShown((n) => (n < listGroups.length ? n + ROOMS_STEP : ROOMS_STEP))}>
                          {ICON.bed}
                          {roomsLeft
                            ? t('rooms.showNextRooms', { count: Math.min(ROOMS_STEP, roomsLeft), left: roomsLeft, defaultValue: 'Show {{count}} more rooms – {{left}} left' })
                            : t('rooms.showFewerRooms', 'Show fewer rooms')}
                        </button>
                      )}
                    </div>
                    </>
                  ) : (
                    /* Reached only on a CONFIRMED empty answer now: a supplier that named
                       itself and said "none". Anything we could not settle took the amber row
                       above, with a retry. */
                    <div className="live-empty">{ICON.bed} {t('rooms.noLiveRooms', 'No live rooms found for these dates.')}</div>
                  )
                ) : (
                  /* Was a hardcoded pair of "Stay 1 / Stay 2" blocks listing four invented
                     room types with fabricated scarcity ("Only 2 available!", "Only 1 room
                     available!") and four meal plans at made-up prices. None of it was
                     searched, it ignored the real party size, and the selected room + meal
                     were carried into the checkout summary. */
                  <div className="live-empty">
                    {ICON.bed} {t('rooms.pickDatePrompt', 'Pick a departure date above and check availability to see this hotel’s real rooms and board options.')}
                  </div>
                )}
              </div>
              )}

              {/* ── Overview ──────────────────────────────────────────────────
                  The card used to open on a gold band carrying the hotel, the party and the
                  dates together, then run a dashed list of rows, then close on a second gold
                  band with the total. Two coloured bands around a list is a lot of furniture
                  for a summary, and the party sizes sat inside the header, where they read as
                  part of the hotel's address rather than as the booking being made.
                  It reads top to bottom now: WHAT was booked — the hotel in its own frame,
                  then the three facts of the stay on one strip — and then WHAT IT COSTS, each
                  figure with the per-person share under it, because a party total is agreed
                  per head and checked as a whole. */}
              <div className="overview-section reveal vis">
                <div className="section-title"><span className="st-step">4</span> {t('overview.title', 'Overview of your holiday')}</div>
                <div className="overview-lead">{t('overview.lead', 'Check your travel details and total price')}</div>
                <div className="overview-card">
                  <div className="overview-head">
                    <div className="overview-head-main">
                    <div className="overview-hotel">{hotelName}</div>
                    <div className="overview-stars">{'★'.repeat(Math.min(stars, 5))}</div>
                    <div className="overview-loc">{ICON.pin} <span>{overviewLoc}</span></div>
                    <div className="overview-dates">{ICON.cal} <span>
                      {(() => {
                        const ci = tripFrom;
                        const co = tripTo;
                        // No invented April dates when the search carries none.
                        return (niceDate(ci) && niceDate(co)) ? `${niceDate(ci)} – ${niceDate(co)}` : t('overview.datesNotSelected', 'Dates not selected yet');
                      })()}
                      {tripDayLabel && <em>· {tripDayLabel}</em>}
                    </span>{changeLink(t('overview.changePeriod', 'travel period'), () => editStay('date'))}</div>
                    </div>
                  </div>

                  {dayUnavailable ? (
                    /* A date the supplier confirmed as empty (client design, Nov 2026): the
                       hotel stays in its frame above, and the rest of the card is one grey
                       panel saying so, with the way on. No trip summary, no price rows and
                       no button: every one of them would be about a holiday that cannot be
                       booked, and a disabled "Continue" under a list of prices read as a
                       card that had broken rather than a date that is full. */
                    <div className="overview-unavail" role="status">
                      <span className="overview-unavail-mark" aria-hidden="true">{ICON.bangDisc}</span>
                      <div className="overview-unavail-title">{t('overview.selectionNotAvailable', 'This selection is currently not available')}</div>
                      <p className="overview-unavail-sub">{t('overview.selectionNotAvailableHint', 'Other travel periods may be available. Use the calendar or the date matrix on this page to look at another period.')}</p>
                    </div>
                  ) : (
                    <>
                  {/* What is being booked (client design, Nov 2026): the flights, the rooms
                      and the baggage, each on its own labelled row. Every figure below is
                      priced off these, and they were readable nowhere on this card: someone
                      who changed the party size two screens ago had no way to check the
                      total was priced for the party they meant. The flight and its allowance
                      come from the fare the live check returned, the board from the live
                      rate that produced the price, so nothing here is stated without data
                      behind it. */}
                  <div className="overview-body overview-trip">
                    <div className="overview-body-title">{t('overview.tripSummary', 'Trip summary')}</div>
                    <div className="overview-trip-table">
                      <div className="overview-trip-row">
                        <span className="overview-trip-k">{pkgMode ? ICON.plane : ICON.bed}<span>{t('chips.transport', 'Transport')}</span></span>
                        <span className="overview-trip-v">
                          <b>{pkgMode ? t('home:hero.transport.inclFlight', 'Incl. flight') : t('chips.hotelOnly', 'Hotel only')}</b>
                          {/* The airport of the offer; none while no date has been chosen. */}
                          {activeFrom && <em>{airportName(activeFrom) === activeFrom ? activeFrom : `${airportName(activeFrom)} (${activeFrom})`}</em>}
                        </span>
                        {changeLink(t('chips.transport', 'Transport'), () => editStay('origin'))}
                      </div>
                      <div className="overview-trip-row">
                        <span className="overview-trip-k">{ICON.users}<span>{t('overview.travellers', 'Travellers')}</span></span>
                        <span className="overview-trip-v">
                          <b>{barParty}</b>
                          <em>{t('overview.roomsCount', { count: availRooms, defaultValue: `${availRooms} ${availRooms === 1 ? 'room' : 'rooms'}` })}</em>
                        </span>
                        {changeLink(t('overview.travellers', 'Travellers'), () => editStay('pax'))}
                      </div>
                      {liveFlight && (() => {
                        const out = liveFlight.outLegs || [];
                        const ret = liveFlight.retLegs || [];
                        if (!out.length) return null;
                        const a = out[0]; const z = out[out.length - 1];
                        // "Düsseldorf (DUS)" where the airport is known, the bare code where
                        // it is not: never "AYT (AYT)".
                        const port = (code) => (airportName(code) === String(code || '').toUpperCase() ? code : `${airportName(code)} (${code})`);
                        return (
                          <div className="overview-trip-row">
                            <span className="overview-trip-k">{ICON.plane}<span>{t('overview.flights', 'Flights')}</span></span>
                            <span className="overview-trip-v">
                              <b>{port(a.from)} – {port(z.to)}</b>
                              <em>{ret.length ? t('overview.roundTrip', 'Outbound and return flight') : t('overview.oneWay', 'One-way flight')}</em>
                            </span>
                            {changeLink(t('overview.flights', 'Flights'), () => goToChoice('.flight-section', '.flight-section button'))}
                          </div>
                        );
                      })()}
                      {/* The room is known once checked; until then the row above says how many. */}
                      {checkShown && (
                      <div className="overview-trip-row">
                        <span className="overview-trip-k">{ICON.bed}<span>{t('overview.rooms', 'Rooms')}</span></span>
                        <span className="overview-trip-v">
                          {/* One block per room: the live rate is for this room type, and the
                              party books `availRooms` of it. Before a check only the count
                              is known, and the name is not invented. */}
                          {liveRoom ? Array.from({ length: Math.max(1, availRooms) }, (_, i) => (
                            <span className="overview-trip-room" key={i}>
                              <b>{t('overview.roomN', { n: i + 1, defaultValue: `Room ${i + 1}` })}</b>
                              {/* Each room its own name, not the offer's label once per room. */}
                              <em>{readableRoomName(shownRoomNames(liveRoom, i18n.language)?.[i] || shownRoomName(liveRoom, i18n.language))}</em>
                              {(() => {
                                const all = fullRoomNames(liveRoom, i18n.language);
                                const full = all ? all[i] : fullRoomName(liveRoom, i18n.language);
                                return full ? <em className="overview-trip-full">{full}</em> : null;
                              })()}
                              {liveBoard && <em>{liveBoard}</em>}
                            </span>
                          )) : (
                            <span className="overview-trip-room">
                              <b>{t('overview.roomsCount', { count: availRooms, defaultValue: `${availRooms} ${availRooms === 1 ? 'room' : 'rooms'}` })}</b>
                              <em>{t('overview.chosenBelow', 'Chosen below')}</em>
                            </span>
                          )}
                        </span>
                        {liveRoom && !liveBusy && changeLink(t('overview.rooms', 'Rooms'), editRoom)}
                      </div>
                      )}
                      {liveFlight?.baggage && (() => {
                        const checked = checkedAllowance(liveFlight.baggage);
                        const cabin = cabinAllowance(liveFlight.baggage);
                        const personal = personalAllowance(liveFlight.baggage);
                        const inc = t('baggage.included', 'Included').toLowerCase();
                        // "Persoonlijk item: ✓ inbegrepen · Handbagage: ✓ inbegrepen · Ruimbagage:
                        // ✓ 20 kg inbegrepen" (Levent, batch 4). The green tick and "inbegrepen" only
                        // where the fare includes it; a hold bag that is not stays grey, no tick.
                        const handKg = liveFlight.baggage.handKg > 0 ? liveFlight.baggage.handKg : 0;
                        const parts = [
                          personal.ok && { key: 'personal', label: t('baggage.personalItemRow', 'Personal item'), ok: true, value: inc },
                          cabin.ok && { key: 'cabin', label: t('baggage.cabinBag', 'Cabin bag'), ok: true, value: handKg ? `${handKg} kg ${inc}` : inc },
                          { key: 'checked', label: t('baggage.checkedBaggage', 'Checked baggage'), ok: checked.ok, value: checked.ok ? `${checked.sub} ${inc}` : checked.main.toLowerCase() },
                        ].filter(Boolean);
                        return (
                          <div className="overview-trip-row">
                            <span className="overview-trip-k">{ICON.checkedBag}<span>{t('overview.baggage', 'Baggage')}</span></span>
                            <span className="overview-trip-v overview-trip-bags">
                              {parts.map((p, i) => (
                                <span key={p.key} className="overview-bag">
                                  {i > 0 && <i className="overview-trip-dot" aria-hidden="true">·</i>}
                                  <span className="overview-bag-k">{p.label}:</span>{' '}
                                  <span className={p.ok ? 'overview-bag-ok' : 'overview-bag-off'}>{p.ok && ICON.check}{p.value}</span>
                                </span>
                              ))}
                            </span>
                          </div>
                        );
                      })()}
                    </div>
                    {/* Below the baggage, or the last detail of a hotel stay, before the prices. */}
                    {liveRoom && <NoCoolingOff className="overview-cooling" />}
                  </div>

                  {/* Before the first check nothing is confirmed: the date's own "from" price, said to
                      be indicative, and no price details, total or payment terms (HD-09.1). */}
                  {!checkShown && (
                    <div className="overview-from">
                      <b>{fromPP != null && !mustPickDay
                        ? (stayOnly
                          ? t('overview.fromPriceStay', { price: pc(fromPP), defaultValue: 'From {{price}} for the whole stay' })
                          : t('overview.fromPrice', { price: pc(fromPP), defaultValue: 'From {{price}} p.p.' }))
                        : t('overview.notPricedYet', 'not priced yet')}</b>
                      <span>{fromPP != null && !mustPickDay
                        ? t('overview.indicative', 'Indicative. Check the current price and availability for the chosen date.')
                        : t('overview.checkToKnow', 'Choose a date and check the current price and availability.')}</span>
                    </div>
                  )}
                  {checkShown && (
                  <div className="overview-body">
                    <div className="overview-body-title">{t('overview.priceDetails', 'Price details')}</div>
                    {/* Was a hardcoded "4 × €361 p.p. — €1,444" for any hotel with no live
                        rate yet: a quote for a party size and a price nobody had asked for. */}
                    {shownBase != null ? (
                      <>
                        <div className="overview-row overview-row-tight">
                          <span className="overview-row-label">{t('overview.travellersCount', 'Number of travellers')}</span>
                          <span className="overview-leader" />
                          <span className="overview-row-val overview-row-val-plain">{ovPax}</span>
                        </div>
                        <div className="overview-row overview-row-tight">
                          <span className="overview-row-label">{t('overview.tripPrice', 'Trip price')}</span>
                          <span className="overview-leader" />
                          <span className="overview-row-val overview-row-val-plain">{pf(ovTrip)}</span>
                        </div>
                        {ovPromo && (
                          <div className="overview-row overview-row-tight overview-row-promo" data-testid="promotion-line">
                            <span className="overview-row-label">{ovPromo.name}</span>
                            <span className="overview-leader" />
                            <span className="overview-row-val overview-row-val-plain">{formatDiscount(ovPromo.amount)}</span>
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="overview-row">
                        <span className="overview-row-label">{t('overview.tripPrice', 'Trip price')}</span>
                        <span className="overview-leader" />
                        <span className="overview-row-val" style={{ color: 'var(--text-light)' }}>{t('overview.notPricedYet', 'not priced yet')}</span>
                      </div>
                    )}
                    {/* Not "not included" — that reads as unavailable. It is available, on the
                        next page, priced against the flight being booked. */}
                    {transport === 'package' && transferOffered === true && (
                      <div className="overview-row overview-row-tight">
                        <span className="overview-row-label">{t('overview.airportTransfer', 'Airport transfer')}</span>
                        <span className="overview-leader" />
                        <span className="overview-row-val overview-row-val-soft">{t('overview.transferOptional', 'Optional, book at checkout')}</span>
                      </div>
                    )}
                    <div className="overview-extras">
                      {/* "Hand luggage included" was here; the baggage row of the trip overview
                          above says it, per bag (Levent, batch 4). */}
                      {/* Only once there is a live price (Levent, 28 Oct 2026): before the
                          check there is no amount for "included" to belong to. */}
                      {shownBase != null && (
                        <div className="overview-extra">
                          {ICON.check}<span>{t('trust.noBookingFees', 'No booking fees')}</span><b>{t('baggage.included', 'Included')}</b>
                        </div>
                      )}
                    </div>
                  </div>
                  )}
                  {/* The supplier's remarks for the checked rate, in full, between the price
                      details and the total (Levent, 20 Nov 2026). Only after a live check: before
                      it there is no rate for them to belong to. */}
                  {/* "Belangrijke informatie van het hotel": the agreed specific information only. The
                      supplier's original remarks are internal (Levent, 27 Nov 2026). */}
                  {/* Since 5 Dec 2026 (Levent) the box and the rate's remarks are in the "Read
                      more" dialog of the Information section, not above the total. Kept here only
                      for an Adults Only hotel with a child in the party: that one blocks the
                      booking, and the reason must be where the traveller is. */}
                  {aboutRateInfo && adultsOnlyBlocked && (
                    <HotelInfoBox info={hotelInfo} localCharges={liveCharges} partyHasChildren={partyHasChildren} className="overview-hotel-info" />
                  )}
                  {checkShown && (
                  <div className="overview-total">
                    <span className="overview-total-label">
                      <span className="overview-total-name">
                        {t('overview.totalToPay', 'Total trip price to pay to SUNSKY')}
                        <FilterHint text={t('overview.totalToPayHint', 'The full amount of this holiday for all travellers, including taxes. Costs you pay locally are not included.')} />
                      </span>
                      {shownBase != null && (
                        <em>{t('overview.forParty', {
                          party: t('chips.adults', { count: availAdults, defaultValue: `${availAdults} adult${availAdults === 1 ? '' : 's'}` })
                            + (availChildren > 0 ? t('rooms.childrenSuffixDot', { count: availChildren, defaultValue: ` · ${availChildren} child${availChildren === 1 ? '' : 'ren'}` }) : ''),
                          defaultValue: `For ${availAdults} adult${availAdults === 1 ? '' : 's'}`,
                        })}</em>
                      )}
                    </span>
                    <span className="overview-total-val">
                      {shownTotal != null
                        ? pf(shownTotal)
                        : '—'}
                    </span>
                  </div>
                  )}
                  {/* The average per person directly under the total, after any discount (Price
                      Display brief, 26 Nov 2026): the total ÷ the adults and
                      children (never babies: Levent, 31 Dec 2026), to the cent. */}
                  {shownTotal != null && ovPax > 0 && (
                    <div className="overview-pay overview-pay-avg">
                      <div className="overview-row overview-row-tight overview-row-avg" data-testid="average-per-person">
                        <span className="overview-row-label">
                          {t('overview.averagePerPerson', 'Average per person')}
                          <FilterHint text={t('overview.averagePerPersonHint', 'The total above divided by the adults and children, discounts included. Babies under 2 are in the total but not counted here.')} />
                        </span>
                        <span className="overview-leader" />
                        <span className="overview-row-val overview-row-val-plain">{pf(Math.round((shownTotal / paxCount) * 100) / 100)} p.p.</span>
                      </div>
                    </div>
                  )}
                  {/* How the total is paid, only when the deposit rule splits it: the deposit
                      the checkout will take now and the balance it leaves. Both computed by the
                      checkout's own arithmetic, so the two pages can never disagree. */}
                  {shownDeposit && (
                    <div className="overview-pay">
                      <div className="overview-row overview-row-pay">
                        <span className="overview-row-label overview-row-label-stack">
                          <b>
                            {t('overview.deposit', 'Deposit')}
                            <FilterHint text={shownDeposit.type === 'fixed'
                              ? t('overview.depositHintFixed', 'A fixed deposit for the whole booking, payable when you book. You can also pay everything at once.')
                              : shownDeposit.type === 'perPerson'
                                ? t('overview.depositHintPerPerson', 'A deposit per traveller, payable when you book. You can also pay everything at once.')
                                : t('overview.depositHint', { percent: shownDeposit.percent, defaultValue: `${shownDeposit.percent}% of the trip price, payable when you book.` })} />
                          </b>
                          <em>{t('overview.depositSub', 'When completing your booking')}</em>
                        </span>
                        <span className="overview-row-val overview-row-val-plain">{pf(shownDeposit.amount)}</span>
                      </div>
                      <div className="overview-row overview-row-pay">
                        <span className="overview-row-label overview-row-label-stack">
                          <b>
                            {t('overview.balance', 'Remaining balance to SUNSKY')}
                            <FilterHint text={t('overview.balanceHint', 'The amount left after the deposit, payable before departure under the payment terms.')} />
                          </b>
                          <em>{ovDueDate
                            ? t('overview.balanceDueBy', { date: ovDueDate, defaultValue: 'Payable by {{date}}' })
                            : t('overview.balanceSub', 'Payable under the payment terms')}</em>
                        </span>
                        <span className="overview-row-val overview-row-val-plain">{pf(shownDeposit.balance)}</span>
                      </div>
                    </div>
                  )}
                  {/* What is NOT in the figure above (UI-09): the local tax this rate leaves to
                      be paid at the hotel, to the cent, between the price and the button. A
                      rate without a known amount gets the general line instead (client design,
                      Nov 2026): the charge is named as possible, never as a figure. */}
                  {shownBase != null && (liveLocalCost
                    ? (liveLocalCost.kind === 'known' ? (
                      // A known amount sits in a row like the others, label left and amount right
                      // (26 Nov 2026: printed right-aligned under the average, it read as a footnote
                      // of that line). Another currency is named after the amount, never converted.
                      <div className="overview-pay overview-pay-local overview-local-row" data-local-costs="known">
                        <div className="overview-row overview-row-pay">
                          <span className="overview-row-label overview-row-label-stack">
                            <b>
                              {t('localCosts.mandatoryLocal', { ns: 'common', defaultValue: 'Mandatory payment locally' })}
                              <FilterHint text={t('overview.localTaxesHint', 'Some destinations charge a tourist tax that you pay to the hotel on the spot. It is not part of the trip price.')} />
                            </b>
                          </span>
                          <span className="overview-row-val overview-row-val-plain">
                            {liveLocalCost.currency === 'EUR' ? pf(liveLocalCost.amount) : `${formatAmount(liveLocalCost.amount, 'full')}${NBSP}${liveLocalCost.currency}`}
                          </span>
                        </div>
                      </div>
                    ) : <LocalCosts cost={liveLocalCost} className="overview-local-costs" />)
                    : (
                      <div className="overview-pay overview-pay-local">
                        <div className="overview-row overview-row-pay">
                          <span className="overview-row-label overview-row-label-stack">
                            <b>
                              {t('overview.localTaxes', 'Taxes and charges payable locally')}
                              <FilterHint text={t('overview.localTaxesHint', 'Some destinations charge a tourist tax that you pay to the hotel on the spot. It is not part of the trip price.')} />
                            </b>
                          </span>
                          <span className="overview-row-val overview-row-val-quiet">{t('overview.ifApplicableLocally', 'If applicable, paid locally')}</span>
                        </div>
                      </div>
                    ))}
                  <div className="overview-book-wrap">
                    <button className="overview-book-btn" onClick={goCheckout} disabled={priceBusy}>
                      {priceBusy ? <>{t('prices.priceBeingChecked', 'Price is being checked…')}</>
                        : roomNeedsChoice ? <>{t('rooms.chooseAgain', 'Choose a room')} {ICON.arrow}</>
                        : flightNeedsChoice ? <>{t('flights.choice.chooseFlight', 'Choose a flight')} {ICON.arrow}</>
                        : ovBase == null ? <>{t('actions.checkAvailability', 'Check availability')} {ICON.arrow}</>
                        : <>{t('overview.continueToCheckout', 'Continue to checkout')} {ICON.arrow}</>}
                    </button>
                  </div>
                  {/* The "Local taxes and charges" note under the button is gone (Levent, batch
                      4): the row "Taxes and charges payable locally" above already says it. */}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* ── INFORMATION ── */}
              <div className="tp act" id="informatie" ref={(el) => { sectionRefs.current.Information = el; }}>
                {/* ── About + photo collage ───────────────────────────────────
                    No invented prose fallback. The old one described every hotel as "a
                    stunning boutique hotel nestled on the pristine shores of…", which for
                    the 3% of records with no description was fiction with a hotel's name
                    on it. Nothing to say → the block does not render. */}
                {(description || hasPhotos || aboutHasRateInfo) && (
                  <section className="hi-card hi-about">
                    {aboutText && (
                      <div className="hi-about-copy">
                        <div className="hi-card-head">
                          <div className="hi-card-icon">{ICON.info}</div>
                          <h3 className="hi-card-title">{t('info.about', { hotelName, defaultValue: `About ${hotelName}` })}</h3>
                        </div>
                        {description && <div className="hi-desc">{description}</div>}
                        {/* "Read more" opens the full description with the checked rate's
                            information (Levent, 5 Dec 2026), so it is offered whenever there is
                            more to read than the six lines shown. */}
                        {(description.length > 260 || aboutHasRateInfo) && (
                          <button type="button" className="hi-link" onClick={() => setAboutOpen(true)} aria-haspopup="dialog">
                            {t('actions.readMore', 'Read more')}
                            <S size={14} sw={2.5}><path d="M9 6l6 6-6 6" /></S>
                          </button>
                        )}
                        {factsBlock}
                      </div>
                    )}

                    {hasPhotos && (
                      <div className="hi-gallery">
                        <button
                          className="hi-gallery-hero"
                          onClick={() => (photoCats ? openExplorer('ALL') : openLightbox(images, 0))}
                          aria-label={t('info.viewAllPhotosOf', { count: photoCount, hotelName, defaultValue: `View all ${photoCount} photos of ${hotelName}` })}
                        >
                          <HotelImg src={images[0]} size="bigger" alt={`${hotelName}`} />
                          <span className="hi-gallery-cta">
                            <S size={15} sw={2}><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></S>
                            {t('info.seePhotos', { count: photoCount, defaultValue: `See photos (${photoCount})` })}
                          </span>
                        </button>
                        {images.length > 1 && (
                          <div className="hi-gallery-strip">
                            {images.slice(1, 6).map((src, i) => (
                              <button
                                key={src}
                                className="hi-gallery-thumb"
                                onClick={() => openLightbox(images, i + 1)}
                                aria-label={t('info.photoNOf', { number: i + 2, hotelName, defaultValue: `Photo ${i + 2} of ${hotelName}` })}
                              >
                                <HotelImg src={src} size="bigger" alt="" loading="lazy" onError={(e) => { e.currentTarget.closest('button').style.display = 'none'; }} />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* ── The authored SEO text ───────────────────────────────────
                    Immediately under the Hotelbeds description and photos, above "Hotel in
                    het kort", exactly where the approved mock-up puts it (08.21.09 V1.0).
                    Renders nothing at all when the CMS has no text for this hotel. */}
                <HotelSeoBlock block={seoBlock} hotelName={hotelName} icon={ICON.info} />

                {!aboutText && factsBlock && <section className="hi-card">{factsBlock}</section>}

                {/* ── Location & surroundings ─────────────────────────────── */}
                {(info?.address || info?.latitude) && (
                  <section className="hi-card">
                    <div className="hi-card-head">
                      <div className="hi-card-icon hi-card-icon--loc">{ICON.pin}</div>
                      <h3 className="hi-card-title">{t('info.location.title', 'Location & Surroundings')}</h3>
                    </div>
                    <div className="hi-loc">
                      {info?.latitude && info?.longitude && (
                        <div className="hi-map">
                          <iframe
                            title={t('info.location.mapOf', { hotelName, defaultValue: `Map of ${hotelName}` })}
                            loading="lazy"
                            src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(info.longitude) - 0.008},${Number(info.latitude) - 0.006},${Number(info.longitude) + 0.008},${Number(info.latitude) + 0.006}&layer=mapnik&marker=${info.latitude},${info.longitude}`}
                          />
                        </div>
                      )}

                      <div className="hi-loc-side">
                        {info?.address && (
                          <div className="hi-row">
                            <span className="hi-row-icon">{ICON.pin}</span>
                            <span className="hi-row-body">
                              <span className="hi-row-label">{t('info.location.address', 'Address')}</span>
                              <span className="hi-row-value">{info.address}</span>
                            </span>
                          </div>
                        )}
                        {zoneLabel && (
                          <div className="hi-row">
                            <span className="hi-row-icon">{FAC_SVG.city}</span>
                            <span className="hi-row-body">
                              <span className="hi-row-label">{t('info.location.area', 'Area')}</span>
                              <span className="hi-row-value">{zoneLabel}</span>
                            </span>
                          </div>
                        )}
                        {(info?.cityName || info?.city) && (
                          <div className="hi-row">
                            <span className="hi-row-icon">{FAC_SVG.harbour}</span>
                            <span className="hi-row-body">
                              <span className="hi-row-label">{t('info.location.destination', 'Destination')}</span>
                              <span className="hi-row-value">{info.cityName || info.city}</span>
                            </span>
                          </div>
                        )}

                        {nearby.length > 0 && (
                          <div className="hi-nearby">
                            <div className="hi-nearby-title">{t('info.location.nearby', 'Nearby')}</div>
                            {nearby.map((n) => (
                              <div className="hi-nearby-row" key={n.key || n.label}>
                                <span className="hi-nearby-icon">{FAC_SVG[n.icon] || FAC_SVG.check}</span>
                                <span className="hi-nearby-label">{t(`info.location.nearbyPlace.${n.key}`, n.label)}</span>
                                <span className="hi-nearby-dist">{n.text}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {info?.latitude && info?.longitude && (
                          <>
                            <div className="hi-coords">
                              <span className="hi-row-body">
                                <span className="hi-row-label">{t('info.location.coordinates', 'Coordinates')}</span>
                                <span className="hi-row-value">
                                  {Number(info.latitude).toFixed(4)}° N, {Number(info.longitude).toFixed(4)}° E
                                </span>
                              </span>
                              <button
                                className="hi-copy"
                                onClick={() => copyValue(`${Number(info.latitude).toFixed(6)}, ${Number(info.longitude).toFixed(6)}`, 'coords')}
                                aria-label={t('info.location.copyCoordinates', 'Copy coordinates')}
                              >
                                {copied === 'coords'
                                  ? <>{FAC_SVG.check}<span>{t('info.location.copied', 'Copied')}</span></>
                                  : <>{COPY_SVG}<span>{t('info.location.copy', 'Copy')}</span></>}
                              </button>
                            </div>
                            <a
                              className="hi-maplink"
                              href={`https://www.openstreetmap.org/?mlat=${info.latitude}&mlon=${info.longitude}#map=15/${info.latitude}/${info.longitude}`}
                              target="_blank"
                              rel="noreferrer noopener"
                            >
                              {t('info.location.openLargerMap', 'Open larger map')}
                              <S size={14} sw={2}><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" /><polyline points="15 3 21 3 21 9" /><line x1="10" y1="14" x2="21" y2="3" /></S>
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  </section>
                )}

                {/* ── Weather & climate ──────────────────────────────────────
                    Live, from the hotel's own coordinates, proxied through our API so the
                    WeatherAPI key stays on the server. The block is absent — not empty, not
                    a placeholder — whenever the lookup fails or the hotel has no coordinates.
                    Note what is NOT here: the reference design's "typical weather in
                    <month>" panel (average daytime, sunshine hours, rainy days per month).
                    Those are climate normals; this feed does not publish them and nothing
                    else in the estate holds them, so the third panel shows what the feed
                    genuinely knows instead of a table of plausible-looking numbers. */}
                {weather?.data && (() => {
                  const w = weather.data;
                  const dayName = (iso, i) => {
                    if (i === 0) return t('info.weather.today', 'Today');
                    // Parse the Y-M-D parts directly: `new Date('2026-08-14')` is UTC midnight,
                    // which reads as the previous day for anyone west of Greenwich.
                    const [y, m, d] = String(iso).split('-').map(Number);
                    return new Date(y, m - 1, d).toLocaleDateString(i18n.language === 'nl' ? 'nl-BE' : 'en-GB', { weekday: 'short' });
                  };
                  // The marine feed answers for ANY coordinate by snapping to the nearest
                  // water, so a Paris hotel comes back with a sea temperature from the
                  // Channel. Only show it where the hotel itself is evidence of a coast:
                  // a beach within reach, or a beach facility of its own.
                  const nearBeach = nearby.some((n) => n.label === 'Beach' && n.metres <= 20000);
                  const hasBeach = (rawFacilities || []).some((f) => /beach/i.test(f?.facilityName || ''));
                  const showSea = w.sea != null && (nearBeach || hasBeach);

                  const facts = [
                    showSea && { label: t('info.weather.seaTemperature', 'Sea temperature'), value: `${w.sea}°C`, icon: 'wave' },
                    w.today?.uv != null && { label: t('info.weather.uvIndex', 'UV index'), value: uvLabel(w.today.uv, t), icon: 'uv' },
                    w.today?.sunrise && { label: t('info.weather.sunrise', 'Sunrise'), value: tidyTime(w.today.sunrise), icon: 'sunrise' },
                    w.today?.sunset && { label: t('info.weather.sunset', 'Sunset'), value: tidyTime(w.today.sunset), icon: 'sunset' },
                  ].filter(Boolean);

                  return (
                    <section className="hi-card">
                      <div className="hi-card-head">
                        <div className="hi-card-icon hi-card-icon--wx">{WX_SVG.sun}</div>
                        <h3 className="hi-card-title">{t('info.weather.title', 'Weather & Climate')}</h3>
                      </div>

                      <div className="hi-wx">
                        {/* now */}
                        <div className="hi-wx-panel">
                          <div className="hi-wx-panel-title">{t('info.weather.currentWeather', 'Current weather')}</div>
                          <div className="hi-wx-now">
                            <div className="hi-wx-now-left">
                              <div className="hi-wx-now-icon">
                                {WX_SVG[weatherIcon(w.current.code, w.current.isDay)] || WX_SVG.cloud}
                              </div>
                              <div className="hi-wx-now-temp">{w.current.tempC}°<span>C</span></div>
                              {/* The feed's own words are English ("Sunny"): named from the same
                                  code as the icon, in the page's language. */}
                              <div className="hi-wx-now-cond">{w.current.code != null
                                ? t(`info.weather.cond.${weatherIcon(w.current.code, w.current.isDay)}`, w.current.condition)
                                : w.current.condition}</div>
                              {w.current.feelsLikeC != null && (
                                <div className="hi-wx-now-feels">{t('info.weather.feelsLike', { temp: w.current.feelsLikeC, defaultValue: `Feels like ${w.current.feelsLikeC}°C` })}</div>
                              )}
                            </div>
                            <dl className="hi-wx-stats">
                              {w.current.minC != null && w.current.maxC != null && (
                                <div><dt>{t('info.weather.minMax', 'Min / Max')}</dt><dd>{w.current.minC}° / {w.current.maxC}°</dd></div>
                              )}
                              {w.current.humidity != null && (
                                <div><dt>{t('info.weather.humidity', 'Humidity')}</dt><dd>{w.current.humidity}%</dd></div>
                              )}
                              {w.current.windKph != null && (
                                <div><dt>{t('info.weather.wind', 'Wind')}</dt><dd>{w.current.windKph} km/h</dd></div>
                              )}
                              {w.current.rainChance != null && (
                                <div><dt>{t('info.weather.rainChance', 'Rain chance')}</dt><dd>{w.current.rainChance}%</dd></div>
                              )}
                            </dl>
                          </div>
                        </div>

                        {/* next few days */}
                        {w.forecast?.length > 1 && (
                          <div className="hi-wx-panel">
                            <div className="hi-wx-panel-title">{t('info.weather.dayForecast', { count: w.forecast.length, defaultValue: `${w.forecast.length}-day forecast` })}</div>
                            <div className="hi-wx-days">
                              {w.forecast.map((d, i) => (
                                <div className="hi-wx-day" key={d.date}>
                                  <div className="hi-wx-day-name">{dayName(d.date, i)}</div>
                                  <div className="hi-wx-day-icon" title={d.code != null ? t(`info.weather.cond.${weatherIcon(d.code, true)}`, d.condition || '') : (d.condition || '')}>
                                    {WX_SVG[weatherIcon(d.code, true)] || WX_SVG.cloud}
                                  </div>
                                  <div className="hi-wx-day-max">{d.maxC}°</div>
                                  <div className="hi-wx-day-min">{d.minC}°</div>
                                  <div className="hi-wx-day-rain">
                                    <S size={11} sw={2}><path d="M12 2.7S6 9.4 6 13.2a6 6 0 0012 0C18 9.4 12 2.7 12 2.7z" /></S>
                                    {d.rainChance}%
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* conditions the feed actually knows */}
                        {facts.length > 0 && (
                          <div className="hi-wx-panel">
                            <div className="hi-wx-panel-title">{t('info.weather.conditionsToday', 'Conditions today')}</div>
                            <div className="hi-wx-facts">
                              {facts.map((f) => (
                                <div className="hi-wx-fact" key={f.label}>
                                  <span className="hi-wx-fact-icon">{WX_FACT_SVG[f.icon]}</span>
                                  <span className="hi-wx-fact-label">{f.label}</span>
                                  <span className="hi-wx-fact-value">{f.value}</span>
                                </div>
                              ))}
                            </div>
                            {w.location?.localtime && (
                              <div className="hi-wx-foot">
                                {t('info.weather.localTimeAtHotel', { time: String(w.location.localtime).slice(11), defaultValue: `Local time at the hotel ${String(w.location.localtime).slice(11)}` })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })()}

                {/* ── Contact ─────────────────────────────────────────────────
                    Hotelbeds files the same number under several types, so the raw list
                    renders three identical cards. De-duplicated by number, first label wins. */}
                {(() => {
                  const LABELS = {
                    PHONEHOTEL: t('info.contact.hotel', 'Hotel'),
                    PHONEBOOKING: t('info.contact.booking', 'Booking'),
                    PHONEMANAGEMENT: t('info.contact.management', 'Management'),
                    FAXNUMBER: t('info.contact.fax', 'Fax'),
                  };
                  // Sort before de-duplicating so that when the hotel files one number under
                  // several types — which it usually does — the surviving card is labelled
                  // "Hotel" rather than whichever type happened to come back first.
                  const RANK = ['PHONEHOTEL', 'PHONEBOOKING', 'PHONEMANAGEMENT', 'FAXNUMBER'];
                  const seen = new Set();
                  const phones = [...(info?.phones || [])]
                    .sort((a, b) => {
                      const ra = RANK.indexOf(a?.phoneType); const rb = RANK.indexOf(b?.phoneType);
                      return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
                    })
                    .filter((p) => {
                      const n = String(p?.phoneNumber || '').replace(/\s+/g, '');
                      if (!n || seen.has(n)) return false;
                      seen.add(n);
                      return true;
                    });
                  return phones.length > 0 && (
                    <section className="hi-card">
                      <div className="hi-card-head">
                        <div className="hi-card-icon hi-card-icon--contact">{PHONE_SVG}</div>
                        <h3 className="hi-card-title">{t('info.contact.title', 'Contact')}</h3>
                      </div>
                      <div className="hi-contacts">
                        {phones.map((p) => (
                          <div className="hi-contact" key={p.phoneNumber}>
                            <div className="hi-contact-icon">
                              {p.phoneType === 'FAXNUMBER' ? FAX_SVG : PHONE_SVG}
                            </div>
                            <div className="hi-contact-body">
                              <div className="hi-contact-type">{LABELS[p.phoneType] || t('info.contact.phone', 'Phone')}</div>
                              <a className="hi-contact-number" href={`tel:${String(p.phoneNumber).replace(/\s+/g, '')}`}>
                                {p.phoneNumber}
                              </a>
                            </div>
                            <button
                              className="hi-copy hi-copy--icon"
                              onClick={() => copyValue(p.phoneNumber, `tel-${p.phoneNumber}`)}
                              aria-label={t('info.contact.copyNumber', { label: (LABELS[p.phoneType] || t('info.contact.phone', 'Phone')).toLowerCase(), defaultValue: `Copy ${(LABELS[p.phoneType] || 'phone').toLowerCase()} number` })}
                            >
                              {copied === `tel-${p.phoneNumber}` ? FAC_SVG.check : COPY_SVG}
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  );
                })()}

                {/* ── Room types ──────────────────────────────────────────────
                    Room NAMES only exist on the live-availability path — the content
                    catalogue ships codes and occupancy, nothing else. So a searched stay
                    shows "Sea View Double", a cold visit shows the code, and neither
                    invents the other. Photos come from the image rows the supplier tagged
                    with a roomCode. */}
                {(() => {
                  const rooms = info?.rooms || [];
                  if (!rooms.length) return null;
                  const imagesByRoom = new Map();
                  for (const im of info?.images || []) {
                    if (!im?.roomCode || !im?.url) continue;
                    if (!imagesByRoom.has(im.roomCode)) imagesByRoom.set(im.roomCode, im.url);
                  }
                  // `liveRooms` is {rooms[], cheapest}, not an array — reading it as one both
                  // lost every supplier name and would have thrown the moment a stay was priced.
                  const nameByCode = new Map();
                  for (const lr of liveRooms?.rooms || []) {
                    if (lr?.roomCode && lr?.name && !nameByCode.has(lr.roomCode)) nameByCode.set(lr.roomCode, { name: shownRoomName(lr, i18n.language), full: fullRoomName(lr, i18n.language) });
                  }
                  // Hotelbeds files a row per room/characteristic combination, so a large resort
                  // arrives with ~180 of them. Everything past the first dozen is noise in a
                  // strip the guest scrolls sideways, so the rest are counted, not rendered.
                  const ROOMS_SHOWN = 12;
                  const all = rooms
                    .filter((rm, i, arr) => arr.findIndex((r) => r.roomCode === rm.roomCode) === i)
                    .map((rm) => ({
                      code: rm.roomCode,
                      // A searched stay carries the supplier's own room name; without one the
                      // code is decoded as far as it can be vouched for. Never invented.
                      name: nameByCode.get(rm.roomCode)?.name || roomNameFromCode(rm.roomCode, i18n.language),
                      fullName: nameByCode.get(rm.roomCode)?.full || null,
                      img: imagesByRoom.get(rm.roomCode) || null,
                      minPax: rm.minPax,
                      maxPax: rm.maxPax,
                    }))
                    // The ones we can actually show a picture of lead.
                    .sort((a, b) => (b.img ? 1 : 0) - (a.img ? 1 : 0));
                  const cards = all.slice(0, ROOMS_SHOWN);
                  const hiddenRooms = all.length - cards.length;
                  return (
                    <section className="hi-card">
                      <div className="hi-card-head">
                        <div className="hi-card-icon hi-card-icon--room">{ICON.bed}</div>
                        <h3 className="hi-card-title">{t('info.rooms.title', 'Room Types')}</h3>
                        {photoCats?.some((c) => c.code === 'HAB') && (
                          <button className="hi-roomsall" onClick={() => openExplorer('HAB')}>
                            {t('info.rooms.viewAllRoomTypes', 'View room photos')}
                          </button>
                        )}
                      </div>
                      <div className="hi-rooms-wrap">
                        <button
                          className="hi-rail-nav hi-rail-nav--prev"
                          onClick={() => roomRailRef.current?.scrollBy({ left: -440, behavior: 'smooth' })}
                          aria-label={t('info.rooms.previousRoomTypes', 'Previous room types')}
                        >
                          <S size={16} sw={2.5}><path d="M15 18l-6-6 6-6" /></S>
                        </button>
                        <div className="hi-rooms" ref={roomRailRef}>
                          {cards.map((rm) => (
                            <div className="hi-room" key={rm.code}>
                              <div className="hi-room-body">
                                <div className="hi-room-name">{rm.name || rm.code}</div>
                                {rm.fullName && <div className="hi-room-full">{rm.fullName}</div>}
                                {rm.name && <div className="hi-room-code">{rm.code}</div>}
                                {rm.maxPax != null && (
                                  <div className="hi-room-pax">
                                    <S size={13} sw={2}><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /></S>
                                    {/* A single room sleeps "1 guest", not "1–1 guests". */}
                                    {rm.minPax != null && rm.minPax !== rm.maxPax
                                      ? t('info.rooms.guestsRange', { min: rm.minPax, max: rm.maxPax, defaultValue: `${rm.minPax}–${rm.maxPax} guests` })
                                      : t('info.rooms.guestsCount', { count: rm.maxPax, defaultValue: `${rm.maxPax} guest${rm.maxPax === 1 ? '' : 's'}` })}
                                  </div>
                                )}
                              </div>
                              <div className="hi-room-photo">
                                {rm.img
                                  ? <HotelImg src={rm.img} size="bigger" alt={rm.name || rm.code} loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                                  : <span className="hi-room-nophoto">{FAC_SVG.bed}</span>}
                              </div>
                            </div>
                          ))}
                        </div>
                        <button
                          className="hi-rail-nav hi-rail-nav--next"
                          onClick={() => roomRailRef.current?.scrollBy({ left: 440, behavior: 'smooth' })}
                          aria-label={t('info.rooms.moreRoomTypes', 'More room types')}
                        >
                          <S size={16} sw={2.5}><path d="M9 18l6-6-6-6" /></S>
                        </button>
                      </div>
                      {hiddenRooms > 0 && (
                        <div className="hi-rooms-more">
                          {t('info.rooms.furtherRooms', { count: hiddenRooms, defaultValue: `+ ${hiddenRooms} further room ${hiddenRooms === 1 ? 'type' : 'types'} — search your dates to see the ones available for your stay.` })}
                        </div>
                      )}
                    </section>
                  );
                })()}
              </div>

            {/* ── FACILITIES ── */}
              <div className="tp act" id="voorzieningen" ref={(el) => { sectionRefs.current.Facilities = el; }}>
                {facCategories.length > 0 ? (() => {
                  const CARDS_COLLAPSED = 6;
                  const overflow = facCategories.length > CARDS_COLLAPSED;
                  const shown = showAllFac ? facCategories : facCategories.slice(0, CARDS_COLLAPSED);
                  const anyPaid = facCategories.some((c) => c.items.some((i) => i.isPaid));
                  return (
                    <>
                      <div className="hf-head">
                        <div className="hf-head-icon">{TAB_ICON.Facilities}</div>
                        <div>
                          <h3 className="hf-title">{t('facilities.title', 'Hotel Facilities')}</h3>
                          <div className="hf-sub">
                            {t('facilities.amenitiesAcross', { amenities: facTotal, categories: facCategories.length, defaultValue: `${facTotal} amenities across ${facCategories.length} ${facCategories.length === 1 ? 'category' : 'categories'}` })}
                          </div>
                        </div>
                      </div>

                      {popularFacs.length > 0 && (
                        <section className="hf-section">
                          <h4 className="hf-section-title">{t('facilities.popularFacilities', 'Popular facilities')}</h4>
                          <div className="hf-pop">
                            {popularFacs.map((p) => (
                              <div className="hf-pop-tile" key={p.key}>
                                <div className="hf-pop-icon">{FAC_SVG[p.icon] || FAC_SVG.check}</div>
                                <div className="hf-pop-label">{t(`facilities.popular.${p.key}`, p.label)}</div>
                                {p.count != null && <div className="hf-pop-meta">{p.count}</div>}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      <section className="hf-section">
                        <div className="hf-section-head">
                          <h4 className="hf-section-title">{t('facilities.allFacilities', 'All facilities')}</h4>
                          {overflow && (
                            <button className="hf-toggle" onClick={() => setShowAllFac((v) => !v)}>
                              {showAllFac ? t('actions.showLess', 'Show less') : t('facilities.showAllCategories', { count: facCategories.length, defaultValue: `Show all ${facCategories.length} categories` })}
                              <S size={14} sw={2.5}><path d={showAllFac ? 'M18 15l-6-6-6 6' : 'M6 9l6 6 6-6'} /></S>
                            </button>
                          )}
                        </div>

                        <div className="hf-grid">
                          {shown.map((cat) => {
                            const open = openCats.has(cat.key);
                            return (
                              /* One row per category; its head opens the whole list (HD-10.2). */
                              <div className={`hf-card hf-card--${cat.key}${open ? ' open' : ''}`} key={cat.key}>
                                <h5 className="hf-card-title">
                                  <button type="button" className="hf-card-head" aria-expanded={open} aria-controls={`hf-${cat.key}`} onClick={() => toggleCat(cat.key)}>
                                    <span className="hf-card-icon">{FAC_SVG[cat.icon] || FAC_SVG.check}</span>
                                    <span className="hf-card-name">{t(`facilities.category.${cat.key}`, cat.title)}</span>
                                    <span className="hf-card-count">{cat.items.length}</span>
                                    <span className="hf-card-chev" aria-hidden="true"><S size={16} sw={2.5}><path d="M6 9l6 6 6-6" /></S></span>
                                  </button>
                                </h5>
                                <ul className="hf-list" id={`hf-${cat.key}`} hidden={!open}>
                                  {cat.items.map((item) => (
                                    <li className="hf-item" key={item.key || item.name}>
                                      <span className="hf-item-tick">{FAC_SVG.check}</span>
                                      <span className="hf-item-name">
                                        {item.name}{item.count ? ` (${item.count})` : ''}
                                      </span>
                                      {item.isPaid && <span className="hf-chip hf-chip--paid">{t('facilities.paid', 'Paid')}</span>}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {anyPaid && (
                        <div className="hf-note">
                          <span className="hf-note-icon">{FAC_SVG.info}</span>
                          {t('facilities.paidNotePrefix', 'Facilities marked')} <span className="hf-chip hf-chip--paid">{t('facilities.paid', 'Paid')}</span> {t('facilities.paidNoteSuffix', 'are available at an additional charge, settled with the hotel.')}
                        </div>
                      )}
                    </>
                  );
                })() : (
                  <div className="hf-empty">
                    <div className="hf-empty-icon">{TAB_ICON.Facilities}</div>
                    <h3 className="hf-title">{t('facilities.notListedYet', 'Facilities not listed yet')}</h3>
                    <p className="hf-empty-text">
                      {infoSettled
                        ? t('facilities.noListYetText', { hotelName, defaultValue: `We don't hold a facility list for ${hotelName} yet. Ask us and we'll confirm directly with the hotel.` })
                        : t('facilities.loadingFacilities', 'Loading this hotel’s facilities…')}
                    </p>
                  </div>
                )}
              </div>

            {/* ── WEATHER (commented out for now) ──
            <div className={`tp${activeTab === 'Weather' ? ' act' : ''}`}>
              <h3 className="section-title">
                {TAB_ICON.Weather} Climate
              </h3>
              <div className="ws">
                {WEATHER.map((w) => (
                  <div className={`wc${w.hl ? ' hl' : ''}`} key={w.m}>
                    <div className="wm">{w.m}</div>
                    <div className="wi">{w.i}</div>
                    <div className="wt">{w.t}°</div>
                    <div className="wd">☀ {w.s}h · 🌧 {w.r}d</div>
                  </div>
                ))}
              </div>
            </div>
            */}

            {/* ── MAP (commented out for now) ──
            <div className={`tp${activeTab === 'Map' ? ' act' : ''}`}>
              {info?.latitude && info?.longitude ? (
                <iframe
                  className="map-embed"
                  title="Hotel location"
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(info.longitude) - 0.01},${Number(info.latitude) - 0.008},${Number(info.longitude) + 0.01},${Number(info.latitude) + 0.008}&layer=mapnik&marker=${info.latitude},${info.longitude}`}
                  style={{ width: '100%', height: 400, border: 'none', borderRadius: 16 }}
                />
              ) : (
                <div className="mc">
                  <div className="mp"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--blue)" strokeWidth="1.5" strokeLinecap="round" className="mpin"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></svg></div>
                  <div className="mi"><span className="ml">{ICON.pin} {locLabel}</span></div>
                </div>
              )}
              <div className="map-address">
                {ICON.pin} {info?.address ? `${info.address}, ${info?.city || ''}` : locLabel}
              </div>
            </div>
            */}

            {/* ── REVIEWS (commented out for now) ──
            <div className={`tp${activeTab === 'Reviews' ? ' act' : ''}`}>
              <div className="rs reveal">
                <div className="rb">9.3</div>
                <div><div className="rl">Fantastic</div><div className="rn">Based on 247 verified reviews</div></div>
                <div className="rbs">
                  {RATINGS.map((r) => (
                    <div className="rr" key={r.l}>
                      <span className="rrl">{r.l}</span>
                      <div className="rrt"><div className="rrf" style={{ width: reviewsSeen ? `${r.v * 10}%` : 0 }} /></div>
                      <span className="rrv">{r.v}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rvl">
                {REVIEWS.map((r) => (
                  <div className="rv" key={r.n}>
                    <div className="rvt">
                      <div className="rva">{r.init}</div>
                      <div><div className="rvna">{r.n}</div><div className="rvd">{r.d}</div></div>
                      <div className="rvs">{r.s}</div>
                    </div>
                    <div className="rvx">{r.t}</div>
                  </div>
                ))}
              </div>
            </div>
            */}
          </div>

        </div>
      </div>

      {/* The one price bar: always on phones and tablets, on a wide screen once a live price is
          confirmed (HD-07.1). Same total and same button action as the overview above. */}
      <div className={`mbar${barOnDesktop ? ' mbar-live' : ''}`}>
        <div className={`mbi${priceBusy ? ' mbi-busy' : ''}`}>
          <div className="mbt">
            <b>{hotelName}</b>
            <span>{[niceDate(tripFrom) && niceDate(tripTo) ? `${niceDate(tripFrom)} – ${niceDate(tripTo)}` : null, tripDayLabel, barParty].filter(Boolean).join(' · ')}</span>
          </div>
          {/* No price at all while the live check runs, not even the last known one (Levent,
              6 Dec 2026): the bar says what is happening, as the check panel does. */}
          {priceBusy ? (
            <div className="mbp mbp-busy"><small>{t('prices.checkingTodaysPrice', 'Checking today’s price…')}</small></div>
          ) : (
          <div className="mbp"><small>{liveTotal != null ? t('sidebar.tripTotal', 'Total trip price') : fromPP != null ? (stayOnly ? t('sidebar.stayTotalFrom', 'total stay from') : t('sidebar.perPersonFrom', 'per person from')) : t('sidebar.noPriceYet', 'no price yet')}</small>{liveTotal != null
            ? pf(ovTotal ?? liveTotal) : fromPP != null ? pc(fromPP) : '—'}
            {/* The deposit, when the live total can be paid with one: the smaller number a
                traveller weighing the trip on a phone most wants to see. */}
            {liveTotal != null && ovDeposit && (
              <span className="mbp-dep">{t('sidebar.orDeposit', { amount: pf(ovDeposit.amount), defaultValue: 'or {{amount}} deposit' })}</span>
            )}
          </div>
          )}
          <button className="mbc" onClick={goCheckout} disabled={priceBusy || dayUnavailable}>
            {priceBusy ? t('sidebar.checkingShort', 'Checking…') : dayUnavailable ? t('sidebar.notAvailableShort', 'Not available') : `${roomNeedsChoice ? t('rooms.chooseAgain', 'Choose a room') : flightNeedsChoice ? t('flights.choice.chooseFlight', 'Choose a flight') : liveTotal != null ? t('sidebar.continueBooking', 'Continue booking') : t('sidebar.checkPrice', 'Check price')}`}{!priceBusy && !dayUnavailable && <span className="mbc-arrow" aria-hidden="true"> →</span>}
          </button>
        </div>
      </div>

      {/* Categorized photo explorer — the admin dashboard's image categories
          (General, Rooms, Pool, Beach…) as a full-screen light gallery. */}
      {explorer && photoCats && (
        <div ref={explorerRef} className="px-overlay" role="dialog" aria-modal="true" aria-label={t('gallery.photosOf', { hotelName, defaultValue: `${hotelName} photos` })}>
          <div className="px-head">
            <div className="px-title">
              <span className="px-eyebrow">{t('gallery.photoGallery', 'Photo gallery')}</span>
              <h2 className="px-name hd">{hotelName}</h2>
            </div>
            <span className="px-count hd">{t('gallery.photoCount', { count: photoCount, defaultValue: `${photoCount} photos` })}</span>
            <button className="px-close" onClick={() => setExplorer(false)} aria-label={t('gallery.closeGallery', 'Close gallery')} autoFocus>
              <S size={20} sw={2.2}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>
            </button>
          </div>

          <div className="px-cats">
            <button className={`px-cat${explorerCat === 'ALL' ? ' active' : ''}`} onClick={() => setExplorerCat('ALL')}>
              {ICON.gallery} {t('gallery.allPhotos', 'All photos')} <em>{photoCount}</em>
            </button>
            {photoCats.map((c) => (
              <button key={c.code} className={`px-cat${explorerCat === c.code ? ' active' : ''}`} onClick={() => setExplorerCat(c.code)}>
                {PHOTO_TYPE_ICONS[c.code]} {t(`gallery.photoType.${c.code}`, c.label)} <em>{c.imgs.length}</em>
              </button>
            ))}
          </div>

          {/* Keyed on the active category so switching chips starts at the top,
              not wherever the previous (longer) list was scrolled to. */}
          <div className="px-body" key={explorerCat}>
            {(explorerCat === 'ALL' ? photoCats : photoCats.filter((c) => c.code === explorerCat)).map((c) => (
              <section className="px-sec" key={c.code}>
                <div className="px-sec-head">
                  <span className="px-sec-ic">{PHOTO_TYPE_ICONS[c.code]}</span>
                  <h3 className="px-sec-title hd">{t(`gallery.photoType.${c.code}`, c.label)}</h3>
                  <em className="px-sec-count">{t('gallery.photoCountShort', { count: c.imgs.length, defaultValue: `${c.imgs.length} photo${c.imgs.length === 1 ? '' : 's'}` })}</em>
                  <span className="px-sec-rule" />
                </div>
                <div className="px-grid">
                  {c.imgs.map((src, i) => {
                    const catLabel = t(`gallery.photoType.${c.code}`, c.label);
                    return (
                    <button
                      className="px-ph" key={`${c.code}-${i}`}
                      onClick={() => openLightbox(c.imgs, i, catLabel)}
                      style={{ animationDelay: `${Math.min(i * 0.045, 0.45)}s` }}
                      aria-label={t('gallery.categoryPhotoN', { category: catLabel, number: i + 1, defaultValue: `${catLabel} photo ${i + 1}` })}
                    >
                      <HotelImg src={src} size="bigger" alt={`${hotelName} — ${catLabel} ${i + 1}`} loading="lazy" onError={(e) => { e.currentTarget.closest('button').style.display = 'none'; }} />
                      <span className="px-zoom"><S size={15} sw={2.2}><path d="M15 3h6v6" /><path d="M9 21H3v-6" /><path d="M21 3l-7 7" /><path d="M3 21l7-7" /></S></span>
                    </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {/* Photo lightbox */}
      {lightbox && (
        <div ref={lightboxRef} className="lb-overlay" role="dialog" aria-modal="true" aria-label={t('gallery.photosOf', { hotelName, defaultValue: `${hotelName} photos` })} onClick={closeLightbox}>
          <div className="lb-counter">{lightbox.i + 1} / {lightbox.imgs.length}{lightbox.label ? ` · ${lightbox.label}` : ''}</div>
          <button className="lb-close" onClick={closeLightbox} aria-label={t('actions.close', 'Close')}>
            <S size={22} sw={2.2}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>
          </button>
          <button className="lb-nav lb-prev" onClick={prevImg} aria-label={t('gallery.previous', 'Previous')}>
            <S size={26} sw={2.2}><path d="M15 18l-6-6 6-6" /></S>
          </button>
          <div className="lb-stage" onClick={(e) => e.stopPropagation()}>
            {/* Full-screen inspection — request `original` (2048x1365), the sharpest source. If
                a given image lacks it, HotelImg steps down (bigger → default) rather than
                failing to open, which is what happened before for some hotels. */}
            {/* …and when even `default` 404s, the stage shows the illustration rather than
                an empty black frame. */}
            <div className="lb-frame">
              <HeroPhoto className="lb-img" key={`${lightbox.label}-${lightbox.i}`} src={lightbox.imgs[lightbox.i]} seed={`${hotelCode}-lb`} size="original" alt={t('gallery.hotelPhotoN', { hotelName, number: lightbox.i + 1, defaultValue: `${hotelName} photo ${lightbox.i + 1}` })} />
            </div>
          </div>
          <button className="lb-nav lb-next" onClick={nextImg} aria-label={t('gallery.next', 'Next')}>
            <S size={26} sw={2.2}><path d="M9 18l6-6-6-6" /></S>
          </button>
          <div className="lb-thumbs" onClick={(e) => e.stopPropagation()}>
            {lightbox.imgs.map((src, i) => (
              <button key={i} className={`lb-thumb${i === lightbox.i ? ' active' : ''}`} onClick={() => setLightbox((lb) => ({ ...lb, i }))}>
                {/* The strip thumbnails are ~64px — `small` is all they need. A dead thumb
                    hides rather than showing a torn-image glyph. */}
                <HotelImg src={src} size="small" alt="" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {aboutOpen && (
        <HotelAboutModal
          title={t('info.about', { hotelName, defaultValue: `About ${hotelName}` })}
          description={description}
          rateLabel={aboutHasRateInfo ? [withFullName(shownRoomName(liveRoom, i18n.language), fullRoomName(liveRoom, i18n.language)), liveRoom?.board || liveBoard].filter(Boolean).join(' · ') : ''}
          onClose={() => setAboutOpen(false)}
        >
          {aboutHasRateInfo ? (
            <>
              {aboutHasBox && <HotelInfoBox info={hotelInfo} localCharges={liveCharges} partyHasChildren={partyHasChildren} className="about-dlg-info" />}
              {aboutRemarks && <SupplierRemarks text={aboutRemarks} className="about-dlg-remarks" />}
            </>
          ) : null}
        </HotelAboutModal>
      )}

      {/* Flight modal — every control here acts on the live result set. The groups are built
          from `facets`, which only offers a filter that can actually change the list, so a
          one-way search shows no return-time group and an all-direct set shows no stopover box. */}
      <div className={`modal-overlay${modalOpen ? ' show' : ''}`} onClick={(e) => { if (e.target === e.currentTarget) setModalOpen(false); }}>
        <div ref={flightModalRef} className="modal" role="dialog" aria-modal="true" aria-labelledby="cfm-title">
          <div className="modal-head">
            {/* The title says what to do; the line under it says how much there is to do it
                with, and drops to "6 of 14" the moment a filter narrows the list — so the
                rail's effect is legible without scrolling down to count cards. */}
            <div className="modal-head-main">
              <span className="modal-head-mark" aria-hidden="true">{ICON.plane}</span>
              <div className="modal-head-text">
                <h2 className="modal-title" id="cfm-title">{t('flightModal.chooseYourFlights', 'Choose your flights')}</h2>
                <div className="modal-subtitle">
                  {modalFlights.length === allFlights.length
                    ? t('flightModal.flightOptions', { count: allFlights.length, defaultValue: `${allFlights.length} flight option${allFlights.length === 1 ? '' : 's'}` })
                    : t('flightModal.nOfMOptions', { n: modalFlights.length, m: allFlights.length, defaultValue: `${modalFlights.length} of ${allFlights.length} flight options` })}
                </div>
              </div>
            </div>
            {/* On a phone the filter rail is a sheet, so it needs a way in. The count says
                whether anything is currently narrowing the list. */}
            <button type="button" className={`modal-filter-toggle${activeFilterCount ? ' on' : ''}`}
              aria-expanded={filterSheet} aria-controls="cfm-filters"
              onClick={() => setFilterSheet((v) => !v)}>
              <S size={15} sw={2.2}><path d="M4 6h16M7 12h10M10 18h4" /></S>
              {t('flightModal.filters', 'Filters')}{activeFilterCount ? ` · ${activeFilterCount}` : ''}
            </button>
            <div className="modal-sort">
              <span id="fsort-label">{t('flightModal.sort', 'Sort:')}</span>
              <span className="modal-sort-field">
                <SelectMenu id="fsort" triggerClassName="modal-sort-btn" ariaLabelledBy="fsort-label" value={fSort}
                  onChange={setFSort} chevron align="end"
                  options={SORTS.map((s) => ({ value: s.id, label: t(`flightModal.sort_${s.id}`, s.label) }))} />
              </span>
            </div>
            <button className="modal-close" ref={modalCloseRef} onClick={() => setModalOpen(false)} aria-label={t('actions.close', 'Close')}>
              <S sw={2.5}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>
            </button>
          </div>
          <div className={`modal-body${filterSheet ? ' filters-open' : ''}${railOpen ? ' rail-open' : ''}`}>
            {/* Folded away, the rail is a tab down the left edge rather than a control in
                the header: it stays where the rail itself was, so opening it does not make
                the traveller look for where it went. Desktop only — on a phone the rail is
                a sheet and the header's Filters button opens it. */}
            <button type="button" className="modal-rail-tab"
              aria-expanded={false} aria-controls="cfm-filters"
              onClick={() => setRailOpen(true)}>
              <S size={20} sw={2}>
                <line x1="4" y1="7" x2="20" y2="7" /><line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="17" x2="20" y2="17" />
                <circle cx="9" cy="7" r="2.2" /><circle cx="15" cy="12" r="2.2" /><circle cx="8" cy="17" r="2.2" />
              </S>
              <span>{t('flightModal.filters', 'Filters')}{activeFilterCount ? ` · ${activeFilterCount}` : ''}</span>
            </button>
            <div className="modal-sidebar" id="cfm-filters">
              <div className="modal-filter-head">
                <span className="modal-filter-heading">{t('flightModal.filters', 'Filters')}</span>
                <button type="button" className="modal-rail-fold"
                  aria-expanded aria-controls="cfm-filters"
                  onClick={() => setRailOpen(false)} aria-label={t('flightModal.hideFilters', 'Hide filters')}>
                  <S size={17} sw={2.4}><path d="M15 18l-6-6 6-6" /></S>
                </button>
              </div>

              {facets.type && (
                <div className="modal-filter-group">
                  <div className="modal-filter-title">
                    {t('flightModal.flightType', 'Connections')}
                    <FilterHint text={t('flightModal.directFlightsHint', 'Non-stop flights have no stop in either direction. Where the destination allows it, a flight may have one connection; never more.')} />
                  </div>
                  {/* ONE box with two states (UI-12, §12B.9). It was two — "Non-stop" and
                      "With one connection" — which is three options once you count leaving both
                      alone, and the spec is explicit that the customer is never offered three.
                      The engine still distinguishes NONSTOP, THROUGH_STOP and CONNECTION; the
                      traveller is asked one question.

                      Unticked is "every route this destination allows", which is not the same as
                      every route: the destination's Flight Connection Policy has already decided
                      what can appear in this list at all, so clearing the box returns to what the
                      backend permitted and can never widen past it.

                      Always there with its count, also at (0): ticked then, the list shows its
                      "no flights match" message and the chosen flight stays (V2.1 REV D §5.1A). */}
                  <label className={`modal-filter-opt${fType === 'direct' ? ' checked' : ''}`}>
                    <input
                      type="checkbox"
                      className="mf-input"
                      checked={fType === 'direct'}
                      onChange={() => setFType((v) => (v === 'direct' ? 'all' : 'direct'))}
                    />
                    <span className="modal-filter-cb" aria-hidden="true">
                      {fType === 'direct' && <S size={11} sw={3}><path d="M20 6L9 17l-5-5" /></S>}
                    </span>
                    <span className="mfo-label">{t('flightModal.nonstopBothWays', 'Direct outbound and return only')}</span>
                    <span className="mfo-count">{facets.type.direct}</span>
                  </label>
                </div>
              )}

              {facets.baggage && (
                <div className="modal-filter-group">
                  <div className="modal-filter-title">
                    {t('flightModal.baggage', 'Baggage')}
                    <FilterHint text={t('flightModal.baggageHint', 'Checked baggage in the fare. Every fare here allows a cabin bag.')} />
                  </div>
                  {[
                    { id: 'included', label: t('flightModal.includeBaggage', 'Include baggage'), count: facets.baggage.included },
                    { id: 'excluded', label: t('flightModal.excludeBaggage', 'Exclude baggage'), count: facets.baggage.excluded },
                  ].map((o) => (
                    <label key={o.id} className={`modal-filter-opt${fBaggage === o.id ? ' checked' : ''}`}>
                      <input type="checkbox" className="mf-input" checked={fBaggage === o.id}
                        onChange={() => setFBaggage((v) => (v === o.id ? 'any' : o.id))} />
                      <span className="modal-filter-cb" aria-hidden="true">
                        {fBaggage === o.id && <S size={11} sw={3}><path d="M20 6L9 17l-5-5" /></S>}
                      </span>
                      <span className="mfo-label">{o.label}</span>
                      <span className="mfo-count">{o.count}</span>
                    </label>
                  ))}
                </div>
              )}

              {/* Each direction names the airport it leaves from, and a direction where every option
                  leaves at the same minute says so instead of dropping out: with only the return
                  slider on screen, a 07:30-09:30 window looked broken next to the 19:30 outbound
                  time printed first on each card (Deepak, 20 Dec 2026). */}
              {!outSpan && facets.outboundFixed != null && (
                <FixedTimeNote
                  title={t('flightModal.departureTimeOutbound', 'Departure time - Outbound')}
                  fromLabel={facets.outboundFrom ? t('flightModal.fromCity', { city: airportName(facets.outboundFrom), defaultValue: `from ${airportName(facets.outboundFrom)}` }) : null}
                  text={t('flightModal.allLeaveAt', { time: fmtClock(facets.outboundFixed), defaultValue: `All flights leave at ${fmtClock(facets.outboundFixed)}` })}
                />
              )}
              {outSpan && (
                <TimeRangeFilter
                  title={t('flightModal.departureTimeOutbound', 'Departure time - Outbound')}
                  fromLabel={facets.outboundFrom ? t('flightModal.fromCity', { city: airportName(facets.outboundFrom), defaultValue: `from ${airportName(facets.outboundFrom)}` }) : null}
                  hint={t('flightModal.outboundTimeHint', 'The time your outbound flight leaves, local to the departure airport.')}
                  span={outSpan}
                  value={outRange}
                  onChange={setFOutRange}
                />
              )}

              {!retSpan && facets.returnFixed != null && (
                <FixedTimeNote
                  title={t('flightModal.departureTimeReturn', 'Departure time - Return')}
                  fromLabel={facets.returnFrom ? t('flightModal.fromCity', { city: airportName(facets.returnFrom), defaultValue: `from ${airportName(facets.returnFrom)}` }) : null}
                  text={t('flightModal.allLeaveAt', { time: fmtClock(facets.returnFixed), defaultValue: `All flights leave at ${fmtClock(facets.returnFixed)}` })}
                />
              )}
              {retSpan && (
                <TimeRangeFilter
                  title={t('flightModal.departureTimeReturn', 'Departure time - Return')}
                  fromLabel={facets.returnFrom ? t('flightModal.fromCity', { city: airportName(facets.returnFrom), defaultValue: `from ${airportName(facets.returnFrom)}` }) : null}
                  hint={t('flightModal.returnTimeHint', 'The time your return flight leaves the destination.')}
                  span={retSpan}
                  value={retRange}
                  onChange={setFRetRange}
                />
              )}

              {/* Arrival airport: only for a destination whose flights land at two or more airports
                  (Istanbul IST / SAW) — the same rule as the results page's arrival filter. */}
              {facets.arrivals.length > 1 && (
                <div className="modal-filter-group">
                  <div className="modal-filter-title">
                    {t('flightModal.arrivalAirport', 'Arrival airport')}
                    <FilterHint text={t('flightModal.arrivalAirportHint', 'The airport your outbound flight lands at.')} />
                  </div>
                  {facets.arrivals.map((a) => (
                    <label key={a.code} className={`modal-filter-opt${fArrivals.includes(a.code) ? ' checked' : ''}`}>
                      <input type="checkbox" className="mf-input" checked={fArrivals.includes(a.code)}
                        onChange={() => setFArrivals((prev) => (prev.includes(a.code) ? prev.filter((c) => c !== a.code) : [...prev, a.code]))} />
                      <span className="modal-filter-cb" aria-hidden="true">
                        {fArrivals.includes(a.code) && <S size={11} sw={3}><path d="M20 6L9 17l-5-5" /></S>}
                      </span>
                      <span className="mfo-airline">{airportName(a.code)} ({a.code})</span>
                      <span className="mfo-count">{a.count}</span>
                    </label>
                  ))}
                </div>
              )}

              {facets.airlines.length > 0 && (
                <div className="modal-filter-group">
                  <div className="modal-filter-title">
                    {t('flightModal.airlines', 'Airlines')}
                    <FilterHint text={t('flightModal.airlinesHint', 'A flight is kept when any of its legs is flown by a ticked airline.')} />
                    <button type="button" className="mf-link"
                      onClick={() => setFAirlines(fAirlines.length === facets.airlines.length
                        ? [] : facets.airlines.map((a) => a.code))}>
                      {fAirlines.length === facets.airlines.length ? t('flightModal.clear', 'Clear') : t('flightModal.selectAll', 'Select all')}
                    </button>
                  </div>
                  {(showAllAirlines ? facets.airlines : facets.airlines.slice(0, AIRLINES_COLLAPSED)).map((a) => (
                    <label key={a.code} className={`modal-filter-opt${fAirlines.includes(a.code) ? ' checked' : ''}`}>
                      <input type="checkbox" className="mf-input" checked={fAirlines.includes(a.code)}
                        onChange={() => toggleAirline(a.code)} />
                      <span className="modal-filter-cb" aria-hidden="true">
                        {fAirlines.includes(a.code) && <S size={11} sw={3}><path d="M20 6L9 17l-5-5" /></S>}
                      </span>
                      <span className="mfo-airline">
                        <AirlineMark code={a.code} className="mfo-airmark" nameClassName="mfo-airname" />
                      </span>
                      <span className="mfo-count">{a.count}</span>
                    </label>
                  ))}
                  {facets.airlines.length > AIRLINES_COLLAPSED && (
                    <button type="button" className="mf-more" onClick={() => setShowAllAirlines((v) => !v)}>
                      {showAllAirlines ? t('actions.showLess', 'Show less') : t('flightModal.showMoreN', { count: facets.airlines.length - AIRLINES_COLLAPSED, defaultValue: `Show more (${facets.airlines.length - AIRLINES_COLLAPSED})` })}
                      <S size={13} sw={2.4} className={showAllAirlines ? 'mf-more-up' : ''}><path d="M6 9l6 6 6-6" /></S>
                    </button>
                  )}
                </div>
              )}

              {!facets.type && !facets.baggage && !facets.airlines.length && !outSpan && !retSpan && (
                <div className="modal-filter-none">
                  {t('flightModal.nothingToFilter', { count: allFlights.length, defaultValue: `All ${allFlights.length} flight${allFlights.length === 1 ? '' : 's'} share the same times, stops, airline and baggage, so there is nothing to filter on.` })}
                </div>
              )}

              {/* The list filters as you tick, so this is not an "apply" — it says what the
                  current filters have left, and on a phone it closes the filter sheet. */}
              <div className="modal-filter-foot">
                <div className="mf-found" aria-live="polite">
                  {modalFlights.length === allFlights.length
                    ? t('flightModal.flightsFound', { count: allFlights.length, defaultValue: `${allFlights.length} flight${allFlights.length === 1 ? '' : 's'} found` })
                    : t('flightModal.nOfMMatch', { n: modalFlights.length, m: allFlights.length, defaultValue: `${modalFlights.length} of ${allFlights.length} flights match` })}
                </div>
                <button type="button" className="mf-reset" onClick={clearFlightFilters}
                  disabled={!activeFilterCount}>
                  <S size={14} sw={2.3}><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5" /></S>
                  {t('flightModal.resetAllFilters', 'Reset all filters')}
                </button>
                <button type="button" className="mf-apply" onClick={() => setFilterSheet(false)}>
                  {t('flightModal.showNFlights', { count: modalFlights.length, defaultValue: `Show ${modalFlights.length} flight${modalFlights.length === 1 ? '' : 's'}` })}
                </button>
              </div>
            </div>

            {/* The main column: the held flight on top, the list under it. Both MUST sit in this
                column. .modal-body is a horizontal flex row (rail tab | filters | this), so when the
                held flight was a direct child of it, it became a third column of its own: its wide
                card took most of the modal and squeezed every option into a narrow strip at the
                right edge. */}
            <div className="modal-main">
              {/* The flight the traveller is holding, on its own ABOVE the list and outside it
                  (§12B.9, UI-24). It is not one of the choices, it is the thing the choices are
                  measured against, so it stays on screen while they compare without sitting
                  among them. Absent when the pick was lost or the filters now exclude it, which
                  the notice inside the list explains instead. */}
              {heldFlight && (
                <div className="modal-held">
                  <div className="modal-held-label">
                    {t('flightModal.yourFlight', 'The flight you have now')}
                  </div>
                  <FlightCard
                    f={{ ...heldFlight, price: Math.round(heldFlight.totalPrice), delta: cheapestFare == null ? null : heldFlight.totalPrice - cheapestFare }}
                    // Selected only while nothing else is picked in this dialog: a new pick (not
                    // yet saved) is the one marked, never both (Levent, 27 Oct 2026).
                    selected={draftIdx == null || draftIdx === heldFlight.idx}
                    cheapest={heldFlight.idx === 0}
                    // Against the flight just picked, not a fixed "Same price": the cheaper fare
                    // picked below makes this one the dearer of the two (Levent, 24 Dec 2026).
                    option={{ perPerson: diffPerPerson(heldFlight.totalPrice) }}
                    onSelect={() => armFlight(null)}
                  />
                </div>
              )}
              <div className="modal-flights">
                {/* What the figures on these cards are, said once at the top rather than
                    guessed at per card. The headline on each card is per person, because that
                    is the figure a traveller carries; the fare itself is the whole party's. */}
                <div className="modal-price-note">
                  {ICON.info}
                  <span>
                    <Trans i18nKey="hotelDetail:flightModal.priceNote" t={t}>
                      Price differences are shown <b>per person</b>, compared with your selected
                      flight. The fare on each card is for <b>all travellers</b>, taxes and fees included.
                    </Trans>
                  </span>
                </div>
                {/* The traveller's own pick is not in the list below: the filters they have just
                    set exclude it, or the latest answer no longer has it. Said here, where the
                    choosing happens, because nothing is swapped in for it. */}
                {(pickLost || flightOffFilters) && (
                  <div className="modal-price-note" role="status">
                    {ICON.warn}
                    <span>
                      {pickLost
                        ? t('flights.choice.gone', 'The selected flight option is no longer available. Choose another flight.')
                        : t('flights.choice.offFilters', 'Your chosen flight no longer matches your filters. Choose another flight or change the filters.')}
                    </span>
                  </div>
                )}
                {modalFlights.length ? (
                  <>
                    {/* The flight they are holding is shown apart, above, and left out here
                        (§12B.9, UI-24). Listing it again asks the traveller to find their own
                        choice among the alternatives and work out which row is already theirs;
                        every card below is something they could switch TO. The counts above
                        still describe the whole matching set, because the held flight matches
                        the filters too and has not disappeared, it has moved. */}
                    {listedFlights.slice(0, shownFlights).map((f) => (
                      <FlightCard
                        key={f.idx}
                        f={{ ...f, price: Math.round(f.totalPrice), delta: cheapestFare == null ? null : f.totalPrice - cheapestFare }}
                        selected={draftIdx != null ? draftIdx === f.idx : selectedFlight === f.idx}
                        // `flights` is sorted cheapest-first and `idx` is the position in THAT
                        // array, so it survives the modal's own sorting and filtering — the green
                        // frame stays on the genuinely cheapest fare, not on whatever is top.
                        cheapest={f.idx === 0}
                        option={{ perPerson: diffPerPerson(f.totalPrice) }}
                        // Arms the choice; Save commits it. What gets stored on Save is an
                        // EXPLICIT pick, by identity and trip, so no later filter or re-fetch of
                        // the list can quietly put another flight in its place.
                        onSelect={() => armFlight(f.idx)}
                      />
                    ))}
                    {/* A charter weekend can come back with forty fares. The first handful is
                        what gets compared; the rest are there for whoever asks.

                        Counted over the LISTED flights, not the matching ones: the held flight
                        is above the list, so counting it would promise one more card than a
                        press can produce and leave the button there with nothing left to add.
                        The pager still keys off `modalFlights`, which is what resets the page
                        when the filters change. */}
                    {listedFlights.length > shownFlights && (
                      <button type="button" className="show-more-flights"
                        onClick={() => setPager({ list: modalFlights, n: shownFlights + MODAL_PAGE })}>
                        <S size={15} sw={2.4}><path d="M6 9l6 6 6-6" /></S>
                        {t('flightModal.showMoreFlights', 'Show more flights')}
                        <em>{t('flightModal.nMore', { count: listedFlights.length - shownFlights, defaultValue: `${listedFlights.length - shownFlights} more` })}</em>
                      </button>
                    )}
                  </>
                ) : (
                  <div className="live-empty">
                    {ICON.plane} {t('flightModal.noFlightsMatch', 'No flights match these filters.')}
                    <button type="button" className="modal-filter-clear" onClick={clearFlightFilters}>{t('flightModal.clearAllFilters', 'Clear all filters')}</button>
                  </div>
                )}
              </div>
            </div>
          </div>
          {/* Choosing a card arms it; this bar commits it. Applying on click gave a mis-click
              the weight of a booking change, with the list already gone when it registered. */}
          {saveCheck?.status === 'changed' && (
            <div className="modal-save-check" role="alert">
              <strong>{saveCheck.changes.priceMoved
                ? t('flightModal.check.priceTitle', 'The price has changed')
                : saveCheck.changes.lostBag
                  ? t('flightModal.check.lostBagTitle', 'This flight includes less checked baggage')
                : t('flightModal.check.termsTitle', 'The conditions have changed')}</strong>
              <ul>
                {saveCheck.changes.price && (
                  <li>{t('flightModal.check.price', 'Package total for all travellers')}: <s>{pf(saveCheck.changes.price.was)}</s> <b>{pf(saveCheck.changes.price.now)}</b></li>
                )}
                {saveCheck.changes.baggage && (
                  <li>{t('flightModal.check.baggage', 'Checked baggage')}: {bagText(saveCheck.changes.baggage.was)} → <b>{bagText(saveCheck.changes.baggage.now)}</b></li>
                )}
                {saveCheck.changes.cancellation && (
                  <li>{t('flightModal.check.cancellation', 'Cancelling the hotel')}: {cancelText(saveCheck.changes.cancellation.was)} → <b>{cancelText(saveCheck.changes.cancellation.now)}</b></li>
                )}
              </ul>
            </div>
          )}
          <div className="modal-foot">
            <div className={`modal-foot-note${saveFailed ? ' warn' : ''}`} role={saveFailed ? 'alert' : 'status'}>
              {saveCheck?.status === 'checking' && <span className="live-spin" aria-hidden="true" />}
              {saveCheck?.status === 'checking' ? t('flightModal.check.checking', 'We are checking the flight, the hotel and the price live. One moment.')
                : saveCheck?.status === 'changed' && saveCheck.changes.lostBag && !saveCheck.changes.priceMoved ? t('flightModal.check.acceptLostBag', 'Agree to choose this flight with less checked baggage, or keep the flight you have now.')
                : saveCheck?.status === 'changed' ? t('flightModal.check.accept', 'Accept the change to choose this flight, or keep the flight you have now.')
                  : saveCheck?.status === 'flight-gone' ? t('flightModal.check.flightGone', 'This flight is no longer available. The flight you had is kept. Choose another one if you like.')
                    : saveCheck?.status === 'room-gone' ? t('flightModal.check.roomGone', 'Your room is no longer available for these dates. The flight you had is kept. Check the price and availability again.')
                      : saveCheck?.status === 'failed' ? t('flightModal.check.failed', 'We could not check this flight just now. The flight you had is kept. Please try again.')
                        : draftIdx == null
                          ? t('flightModal.pickToChange', 'Select a flight to change your choice.')
                          : t('flightModal.pickArmed', 'New flight selected. Save to apply it.')}
            </div>
            <button type="button" className="modal-foot-cancel" onClick={() => setModalOpen(false)}>
              {saveCheck?.status === 'changed' ? t('flightModal.check.keep', 'Keep my current flight') : t('actions.cancel', 'Cancel')}
            </button>
            <button type="button" className="modal-foot-save"
              disabled={draftIdx == null || ['checking', 'flight-gone', 'room-gone'].includes(saveCheck?.status)}
              onClick={saveFlight}>
              {ICON.check} {saveCheck?.status === 'checking' ? t('flightModal.check.busy', 'Checking…')
                : saveCheck?.status === 'changed' ? t('flightModal.check.acceptButton', 'Accept and save')
                  : t('flightModal.saveFlight', 'Save flight')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
