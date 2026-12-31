import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { filterDefaults } from './filterDefaults';
import { useSearchParams, useNavigate, useLocation, useNavigationType, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { facetName } from '../../utils/facetName';
import { localLabel } from '../../utils/englishLabel';
import useFavouriteHearts from '../../hooks/useFavouriteHearts';
import useApi from '../../hooks/useApi';
import useIsPhone from '../../hooks/useIsPhone';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { ENDPOINTS } from '../../api/endpoints';
// The admin through the site's own client (VITE_API_URL): utils/ip's BASE_URL is localhost in the
// committed copy, so a fetch on it failed on the live site (23 Oct).
import axiosInstance from '../../services/axiosInstance';
import { withHolidayThemes, themeRulesOf } from '../../utils/holidayThemes';
import { fetchFacets, fetchCountries, fetchDestinations, fetchZones, fetchArrivalAirports, fetchPackages, fetchHotelOrder, fetchDestinationCountries, fetchUndatedStay } from '../../api/filters';
import {
  packageBody, chunkDestinations, chunkSizeFor, mapPackage, mergePackages, groupsToExtend, unknownDestinations, mergeBoardFacets, mergePromoFacets, mergeAirportFacets, mergeDestinationCounts, PACKAGE_CONCURRENCY, isoAddDays,
  packageTotal, cheapestPackage,
} from './packageResults';
import { readSearchState, writeSearchState } from './searchState';
import { zoneKey, scopeLeaves, singleDestination } from '../../utils/scopeLeaves';
import HotelImg from '../../components/HotelImg/HotelImg';
import { hotelImageChain, cardPhotoVariant } from '../../utils/hotelImage';
import HotelPhotoFallback from '../../components/HotelPhotoFallback/HotelPhotoFallback';
import ScopePicker from '../../components/ScopePicker/ScopePicker';
import { formatReview, scoreWord } from '../../utils/reviewBadge';
import RatingMarks from '../../components/RatingMarks/RatingMarks';
import SelectMenu from '../../components/SelectMenu/SelectMenu';
import { ratingLabel, ratingValue } from '../../utils/rating';
import { topFacilities } from '../../utils/topFacilities';
import { showPairs, themeAmenities } from '../../utils/themeInfo';
import { flagUrl } from '../../utils/countryFlag';
import { countryName, geoCountryName } from '../../utils/countryName';
import { toTitleCase } from '../../utils/textCase';
import {
  DURATION_BANDS, bandByLabel, bandForNights, stayDaysToNights as daysToNights, stayNightsToDays as nightsToDays,
  stayNights, stayCheckOut, withinStayNightLimit, MAX_TRAVEL_DAYS, stayDays, packageTravelDays,
} from '../../utils/durations';
import { trackSearch, searchSignature } from '../../analytics';
import { sellingEuros } from '../../utils/tripPrice';
import { moneyCompact, formatAmount } from '../../utils/money';
import { localCostOfCacheRow } from '../../utils/localCosts';
import { extrasOf } from '../../utils/promoExtras';
import LocalCosts from '../../components/LocalCosts/LocalCosts';
import { fromFailure, isRetryable, messageKey } from '../../utils/availability';
import { dobsMatchAges, ageAtCheckIn, allDobsValid, cleanChildDobs, cleanChildAges } from '../../utils/childDob';
import DateCalendar from '../../components/DateCalendar/DateCalendar';
import DobPicker from '../../components/DobPicker/DobPicker';
import { loadPax, savePax, hasPaxParams, validOccupancy, roomsFromOccupancy } from '../../utils/paxStore';
import { earliestCheckInISO, lastDateFor } from '../../utils/leadTime';
import { normaliseOrigin, parseOrigins, airportCity } from '../../utils/airports';
import { useDepartureAirports } from '../../hooks/useDepartureAirports';
import { usePackageAirports } from '../../hooks/usePackageAirports';
import { useAirportClash, scopeDestinationCodes } from '../../hooks/useDestinationFeasibility';
import AirportClashPanel from '../../components/AirportClashPanel/AirportClashPanel';
import { usePackageDepartureDates, makeIsUnavailable, departureSummary } from '../../hooks/usePackageDepartureDates';

// How far ahead the calendar asks about flyable departure dates. The endpoint takes 31 days per
// request, so a quarter costs three; the full twelve-month horizon would cost twelve every time
// the panel opens. Days beyond this are left selectable rather than greyed on no evidence.
const DEPARTURE_LOOKAHEAD_DAYS = 92;
import { fetchUnpricedHotels } from '../../api/unpricedHotels';
import { roundHotelStay, perPersonFrom } from '../../utils/priceRounding';
import { perPersonHeads } from '../../utils/fareTypes';
import { sortHotels, isContentSort } from '../../utils/resultSort';
import styles from './Results.module.css';
import { defaultSearchContext } from '../../utils/searchDefaults';
import { packageParams } from '../../utils/packageHandoff';
import { hotelGallery } from '../HotelDetail/hotelGallery';
import { EMPTY_SEARCH_FALLBACK_MS } from './emptySearchFallback';
import { countState, CALCULATING } from './resultCount';
import { entryOf, appliedSummary, allInclusiveOnly, LAST_MINUTE, ALL_INCLUSIVE } from '../../utils/entryRules';
import { resultsHeading, customHeading } from '../../utils/resultsHeading';
import { withBaseQuery } from '../../utils/landingQuery';
import SeoText from '../../components/SeoText/SeoText';
import useGeneralSeo, { GENERAL_TYPE } from './useGeneralSeo';
import { resultSeed } from '../../utils/resultSeed';
import { priceScale, priceFloorOf } from './priceScale';
import { permanentHotelHref, useHotelPaths } from '../../utils/hotelPaths';

const CONTRACTS_API = import.meta.env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be';
const PAGE_SIZE = 20;
// Stable empty list: the on-request hotels feed a useMemo, and a fresh [] each render would
// invalidate it on every pass.
const EMPTY_ON_REQUEST = [];
// Card photos: the first render's cards load their photo straight away (the top ones first);
// cards added by infinite scroll stay lazy. Which SIZE to ask for lives in utils/hotelImage
// beside the variant table it reasons about, and is tested there.
const EAGER_PHOTOS = PAGE_SIZE;
const PRIORITY_PHOTOS = 6;
const cardPhotoSize = () => cardPhotoVariant();
// The card's arrows: once the photo on screen has loaded, the next and previous ones are fetched
// quietly (low priority, each URL once), so a click shows them at once instead of a shimmer.
const prefetchedPhotos = new Set();
function prefetchPhoto(url, size) {
  const src = hotelImageChain(url, size)[0];   // exactly what <HotelImg> will ask for first
  if (!src || prefetchedPhotos.has(src) || typeof Image === 'undefined') return;
  prefetchedPhotos.add(src);
  const img = new Image();
  img.fetchPriority = 'low';
  img.decoding = 'async';
  img.src = src;
}
// Default age used for a newly-added child until the traveller picks one. Hotelbeds requires
// an age per child; without it a family search 400s, so we never send a childless-age.
const CHILD_AGE_DEFAULT = 8;
// Above these sizes the cheapest request goes as a POST (JSON body) instead of a GET, because a
// whole-country content-filter set (thousands of hotelCodes) is far too long for a URL.
const LARGE_CODES = 150;
const MANY_DESTINATIONS = 8;
// Stable empty geo lists — a fresh [] each render would re-run every memo that reads them.
const NO_GEO = { key: '', list: [] };


// Photo URLs are kept CANONICAL (default size); each <HotelImg> requests the size its box
// needs (`bigger` for a card, `original` for the lightbox) and falls back if that size is
// missing — many Hotelbeds images lack the larger variants (`xl` 403s), which is what left
// gallery frames blank. The card box is ~360px (720 on a 2x screen); the lightbox is full.
//
// A card's photo URLs, for its slider, its counter and the lightbox: the hotel page's own gallery
// (hotelGallery: at most 40 photos, one per room type, no duplicates, master image first), so the
// card never announces another number of photos than the page it opens. Worked out once per hotel
// record, not on every render of the list.
const NO_PHOTOS = [];
const cardPhotoCache = new WeakMap();
const cardPhotos = (images) => {
  if (!Array.isArray(images) || images.length === 0) return NO_PHOTOS;
  let urls = cardPhotoCache.get(images);
  if (!urls) {
    urls = hotelGallery(images).photos.map((im) => im.url);
    cardPhotoCache.set(images, urls);
  }
  return urls;
};

// The empty search (no place chosen) searches EVERY destination with inventory (spec I.1 §2:
// "Without a destination, all active SUNSKY destinations are searched"), listed by the cache's
// /contracts/destinations. These popular sun destinations are only the fallback for when that
// list cannot be loaded, and still lead the Where-picker (POPULAR_SCOPE below).
const DEFAULT_DESTINATIONS = ['PMI', 'TFS', 'AGP', 'AYT', 'RAK', 'LPA', 'HRG', 'ALC'];

// What the Where-picker floats to the top of its lists, above the alphabetical rest.
// The cities are the same curated set as the empty-search fallback above, and the
// countries are the ones those cities sit in plus the two the homepage leads on, so
// there is one list to keep current rather than two that can drift apart. Countries the
// dashboard does not sell simply never appear — the picker intersects this with the
// live country list rather than trusting it.
const POPULAR_SCOPE = {
  countries: ['ES', 'TR', 'EG', 'MA', 'GR', 'IT'],
  cities: DEFAULT_DESTINATIONS,
};

// Board codes → human labels. Names are Hotelbeds' OFFICIAL board dictionary
// (/hotel-content-api/1.0/types/boards), covering every code that occurs in our cache — so no
// raw code (e.g. "CB") ever leaks to the UI. getBoardLabel() falls back to the code for anything
// not listed (rare).
const BOARD_LABELS = {
  RO: 'Room Only',            SC: 'Self Catering',        BB: 'Bed & Breakfast',
  CB: 'Continental Breakfast', AB: 'American Breakfast',   DB: 'Buffet Breakfast',
  GB: 'English Breakfast',    IB: 'Irish Breakfast',      SB: 'Scottish Breakfast',
  LB: 'Light Breakfast',      B2: 'Breakfast (2 guests)',
  HB: 'Half Board',           MB: 'Half Board + Drinks',
  FB: 'Full Board',           PB: 'Full Board + Drinks',
  CE: 'Dinner Included',      CO: 'Lunch Included',
  AI: 'All Inclusive',        AS: 'All Inclusive Premium', TL: 'All Inclusive Soft',
  AIL: 'All Inclusive Light', // SUNSKY board code (admin Board Mapping): W2M "TL" arrives as AIL
  UAI: 'Ultra All Inclusive', TI: 'All Inclusive+',       DO: 'Dinner & B&B',
};   // the English above is the FALLBACK; results:board.<code> is what shows

const SORT_OPTIONS = [
  // The default (final contract, Ch 1 §2). Flight + Hotel: the stable random order of this
  // session (resultSeed); Hotel only: price low to high, as before (a random order there would
  // need every hotel of a destination priced before page 1).
  { value: 'recommended', label: 'Recommended' },
  { value: 'price_asc',  label: 'Price: Low to High' },   // labels below are t() fallbacks
  { value: 'price_desc', label: 'Price: High to Low' },
  // Name + star sorts. Applied CLIENT-SIDE over the loaded results (the price cache orders by
  // price, not name/stars); they reorder what's loaded and re-settle as more pages come in.
  { value: 'name_asc',   label: 'Name: A to Z' },
  { value: 'name_desc',  label: 'Name: Z to A' },
  { value: 'stars_desc', label: 'Stars: 5 to 1' },
  { value: 'stars_asc',  label: 'Stars: 1 to 5' },
  // Distance sorts. Applied CLIENT-SIDE using the distances from the admin content API (the
  // cache prices by price and does not know distances). Only reorders the hotels already loaded.
  { value: 'distance_beach',  label: 'Distance to beach' },
  { value: 'distance_centre', label: 'Distance to centre' },
];
// How the traveller gets there. Two jobs ride on this one choice:
//   1. the cache `searchType` (see buildRequest) — PACKAGE unlocks Hotelbeds' opaque
//      rates, the ones only sellable bundled with a flight;
//   2. whether the hotel page searches flights at all, and from which airport.
//
// The second label used to read "Flight + hotel", which was a promise the page did not keep:
// picking it changed which hotel rates were legal to quote and nothing else — no flight was
// ever priced into the total. It now names what it actually does, and the airport picker
// below it is what turns it into a real flight search on the hotel page.
const TRANSPORT_OPTIONS = [
  { value: 'hotel_only', label: 'Hotel only' },
  { value: 'package',    label: 'Incl. flight' },
];
const PRICE_STEP = 50;
const PRICE_CEILING_FALLBACK = 1000;

// Content facets narrow the hotelCodes via the admin API; price facets go straight to the cache.
const EMPTY_FILTERS = {
  boards: [], minPrice: '', maxPrice: '',
  // Offers inside the shown price (Levent, 12 Nov 2026): EARLY_BOOKING / CHILD_DISCOUNT. Sent to
  // the cache and the admin as `offers`; called promos here because `offer*` already names the
  // priced results this page counts over.
  promos: [],
  // Room facilities (Theme Holiday: PRIVATE_POOL, HOT_TUB): the priced room must have it, so the
  // cache prices each hotel at such a room. Sent to the cache and the admin as `roomFeatures`.
  roomFeatures: [],
  priceBasis: 'total', refundable: 'any', sortBy: 'recommended',
  // Content facets (resolved against the admin content API into a hotelCode set for the cache).
  themes: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [],           // accommodation type (group 20), kids amenities
  maxBeach: '', maxCentre: '',           // max distance (m) to beach / city centre
  // Minimum guest rating, on the 10-point scale the cards already show ('' = no preference).
  // One value rather than a list: the bands are thresholds ("8,0 and better"), so picking two
  // would only ever mean the lower one.
  minRating: '',
  adultsOnly: false,                     // "Only Adults" hotels (facility 203/group 85)
  // Set only by a homepage Theme Holiday card (no sidebar control): hotel segments, the card's
  // "Match any" group as the raw `any` param, and "exclude Adults Only".
  segments: [], any: '', excludeAdultsOnly: false,
  // Holiday Themes ticked (ids, category Theme; Levent 17-18 Nov 2026): each theme's rule is
  // merged into what is SEARCHED (utils/holidayThemes.js), never into these boxes.
  hthemes: [],
  // Transport type. 'hotel_only' → cache searchType=HOTEL_ONLY; 'package' → PACKAGE.
  transport: 'hotel_only',
  // Departure airports, carried to the hotel page's flight search. Only meaningful while
  // transport === 'package'; kept when the traveller toggles back so switching to own
  // transport and back doesn't lose the airports they already chose. EMPTY = No preference:
  // every active departure airport (spec 3.2), each card naming whichever one prices it
  // cheapest. Several ticked = OR, compared the same way.
  origins: [],
  // Arrival airports (IATA) the traveller wants to fly INTO. Empty = no preference. Unlike
  // the departure airport, these really filter: each maps to the destinations it serves and
  // the search is narrowed to their union (see arrivalDestinations). A LIST because a country
  // search can have several usable airports and "Rhodes or Kos" is a real answer; the flight
  // fares endpoint has always taken a list of arrivals, so nothing downstream needed changing.
  arrivals: [],
  // Build order, step 13: only non-stop flights in the package price. Narrows what the
  // destination airport's connection policy allows; it can never widen it (the backend applies
  // the policy first). The only routing choice worth having on a list of from-prices.
  nonstop: false,
};

const MONTHS_EN = 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec';
const months = () => i18n.t('results:months', MONTHS_EN).split(',');
// Display symbol for the headline price only — fine print keeps the ISO code.
const CCY_SYMBOLS = { EUR: '€', USD: '$', GBP: '£', TRY: '₺' };

/* A supplier code turned into words. The CODE stays the stored value — it is what
   the cache is asked for and what the filter checkbox is keyed on — so only the
   word is translated, and an unknown code still falls back to itself rather than
   leaking a missing-key string. */
const getBoardLabel = (code) =>
  (code && BOARD_LABELS[code] ? i18n.t(`results:board.${code}`, BOARD_LABELS[code]) : code || '');
// The offers a price can carry and the site names (SunSkyCache offersOf); Last Minute is internal.
const PROMO_CODES = ['EARLY_BOOKING', 'CHILD_DISCOUNT', 'FIRST_CHILD_FREE', 'SECOND_CHILD_FREE', 'FREE_NIGHTS', 'VALUE_ADDED'];
const PROMO_LABELS = { EARLY_BOOKING: 'Early Booking', CHILD_DISCOUNT: 'Child discount', FIRST_CHILD_FREE: 'First child free', SECOND_CHILD_FREE: 'Second child free', FREE_NIGHTS: 'Free nights', VALUE_ADDED: 'Extra included' };
const promoLabel = (code) => i18n.t(`results:promo.${code}`, PROMO_LABELS[code] || code);
// Room facilities the cache can price on (SunSkyCache room-features.service.js).
const ROOM_FEATURE_CODES = ['PRIVATE_POOL', 'HOT_TUB'];
const ROOM_FEATURE_LABELS = { PRIVATE_POOL: 'Private pool', HOT_TUB: 'In-room hot tub' };
const roomFeatureLabel = (code) => i18n.t(`results:roomFeature.${code}`, ROOM_FEATURE_LABELS[code] || code);
const cap = (s) => (s ? String(s).charAt(0).toUpperCase() + String(s).slice(1) : s);
const metresLabel = (m) => (m >= 1000 ? `≤ ${m / 1000} km` : `≤ ${m} m`);

// How many filters the user has actively changed — drives the sidebar count pill. Transport is
// not one of them: it is chosen in the search bar, and the sidebar's count is for the sidebar.
const countActiveFilters = (f) =>
  f.boards.length + (f.promos?.length || 0) + (f.roomFeatures?.length || 0) +
  (f.themes?.length || 0) + (f.stars?.length || 0) +
  (f.facilities?.length || 0) + (f.activities?.length || 0) +
  (f.accommodation?.length || 0) + (f.kids?.length || 0) +
  (f.maxBeach !== '' ? 1 : 0) + (f.maxCentre !== '' ? 1 : 0) +
  (f.adultsOnly ? 1 : 0) + (f.minRating !== '' ? 1 : 0) +
  (f.segments?.length || 0) + (f.any ? 1 : 0) + (f.excludeAdultsOnly ? 1 : 0) +
  (f.hthemes?.length || 0) +
  (f.minPrice !== '' ? 1 : 0) + (f.maxPrice !== '' ? 1 : 0) +
  (f.priceBasis !== 'total' ? 1 : 0) + (f.refundable !== 'any' ? 1 : 0) +
  // Non-stop only acts on flights, so it is not counted while the search is hotel-only (its box
  // is not shown then either): a count must never name a filter nobody can see to untick.
  (f.arrivals?.length || 0) + (f.nonstop && f.transport === 'package' ? 1 : 0);

// Any content facet active means the cache must be restricted to the resolved hotelCodes.
const hasContentFacet = (f) =>
  (f.themes?.length || 0) + (f.stars?.length || 0) +
  (f.facilities?.length || 0) + (f.activities?.length || 0) +
  (f.accommodation?.length || 0) + (f.kids?.length || 0) +
  (f.maxBeach !== '' ? 1 : 0) + (f.maxCentre !== '' ? 1 : 0) +
  (f.adultsOnly ? 1 : 0) + (f.minRating !== '' ? 1 : 0) +
  (f.segments?.length || 0) + (f.any ? 1 : 0) + (f.excludeAdultsOnly ? 1 : 0) > 0;

const fmtDate = (iso) => {
  if (!iso) return '';
  const [, m, d] = iso.split('-');
  return `${parseInt(d)} ${months()[parseInt(m) - 1]}`;
};
// The card's travel date carries its year ("6 okt 2027"): a from-price can sit a year out, and
// the day and month alone read as this year's.
const fmtDateYear = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${parseInt(d)} ${months()[parseInt(m) - 1]} ${y}`;
};

const csv = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : []);

const Icon = ({ d, size = 14, sw = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);

// The card's own glyphs (the approved design draws these solid, not as the stroked chip icons).
const PlaneIcon = ({ size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" />
  </svg>
);
const CalendarIcon = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" />
    <path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" strokeWidth="2.6" />
  </svg>
);
const HotelIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 21V4a1 1 0 011-1h14a1 1 0 011 1v17M2 21h20M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2M10 21v-3.5h4V21" />
  </svg>
);
const HouseIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3.2l9.5 8.1-1.3 1.5L19 11.8V20a1 1 0 01-1 1h-4v-5h-4v5H6a1 1 0 01-1-1v-8.2l-1.2 1-1.3-1.5z" />
  </svg>
);
const CabinBagIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M8 7V6a4 4 0 018 0v1h1a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3v-8a3 3 0 013-3zm2 0h4V6a2 2 0 00-4 0zm-1 5h6v2H9z" />
  </svg>
);
const CheckedBagIcon = ({ size = 16 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" aria-hidden="true">
    <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2h2a3 3 0 013 3v10a3 3 0 01-3 3H7a3 3 0 01-3-3V9a3 3 0 013-3zm2 0h2V5h-2zM8 10v8h2v-8zm6 0v8h2v-8z" />
  </svg>
);

// ── Result-card helpers ──────────────────────────────────────────────────────

// Hotelbeds accommodation types (content API /types/accommodations) the card can name. The card
// view of /hotels/bulk does not carry the code yet; until it does, the chip falls back to the
// classification the rating already draws (stars = hotel, keys = apartment), which is the same
// Hotelbeds datum read the other way. An unlisted code shows nothing rather than a bare letter.
const ACCOMMODATION_LABELS = { H: 'Hotel', A: 'Apartment', T: 'Aparthotel', V: 'Villa', R: 'Resort', C: 'Campsite' };
const ACCOMMODATION_WORDS = { HOTEL: 'H', APARTMENT: 'A', APARTMENTS: 'A', APARTHOTEL: 'T', VILLA: 'V', RESORT: 'R', CAMPING: 'C', CAMPSITE: 'C' };
const accommodationTypeKey = (info, rating) => {
  const raw = String(info?.accommodationTypeCode || info?.accommodationType || '').trim().toUpperCase();
  const code = ACCOMMODATION_WORDS[raw] || raw;
  if (ACCOMMODATION_LABELS[code]) return code;
  if (rating?.kind === 'key' && ratingValue(rating) > 0) return 'A';
  if (rating?.kind === 'star' && ratingValue(rating) > 0) return 'H';
  return null;
};
const accommodationLabel = (code) => i18n.t(`results:accommodation.${code}`, ACCOMMODATION_LABELS[code]);

/**
 * PURE. Stops in one direction of a cached package flight: the direction's own count when it
 * carries one, else counted from its legs. null when it states neither: an unknown routing is
 * not a direct one.
 */
const directionStops = (dir) => {
  if (dir?.stops != null && Number.isFinite(Number(dir.stops))) return Number(dir.stops);
  if (Array.isArray(dir?.legs) && dir.legs.length) return dir.legs.length - 1;
  return null;
};
/**
 * PURE. Is the package direct out AND back? true / false, or null when the cached offer does not
 * say (the card then claims nothing). The combined `stops` the engine sends is the two directions
 * added up, so a 0 there is both directions direct even when neither direction is spelled out.
 */
const packageIsDirect = (flight) => {
  if (!flight) return null;
  const out = directionStops(flight.outbound);
  const back = directionStops(flight.inbound);
  if (out != null && back != null) return out === 0 && back === 0;
  if (flight.stops != null && Number.isFinite(Number(flight.stops))) return Number(flight.stops) === 0;
  return null;
};
/**
 * PURE. Hold baggage in one direction, from the fare's allowance ({ checkedKg, checkedPieces }):
 * true when kilos or pieces are stated above zero, false when the feed said "0", null when it
 * said nothing (unknown is not "none", and not "included" either).
 */
const directionChecked = (dir) => {
  const b = dir?.baggage;
  if (!b) return null;
  if (b.checkedKg > 0 || b.checkedPieces > 0) return true;
  if (b.checkedKg === 0 || b.checkedPieces === 0) return false;
  return null;
};
/**
 * PURE. What the package's fares include for the WHOLE journey: a line is earned only when both
 * directions include it. The cabin bag follows the hotel page's rule (fareInclusions there): a
 * stated cabin allowance counts, and so does a fare with hold baggage, since no airline sells a
 * hold allowance and refuses the cabin bag. A fare that states nothing earns neither line.
 */
const packageBaggage = (flight) => {
  const dirs = [flight?.outbound, flight?.inbound];
  const checked = dirs.every((d) => directionChecked(d) === true);
  const cabin = dirs.every((d) => (d?.baggage?.handKg > 0) || directionChecked(d) === true);
  return { cabin, checked };
};

// How many amenities a result card lists: two columns of four, which fits the space between
// the chips and the foot of the card without making the card taller (Levent, 6 Dec 2026).
const CARD_FACILITIES = 8;

// 12px line icons for the curated facility chips — one 24×24 stroke path per topFacilities()
// icon key, rendered through the existing <Icon>. `fallback` covers any future ladder key.
const FAC_ICON_D = {
  pool:        'M2 17c1.7-1.4 3.3-1.4 5 0s3.3 1.4 5 0 3.3-1.4 5 0 3.3 1.4 5 0M13 14V6a2 2 0 012-2M18 14V6a2 2 0 012-2M13 8h5M13 11.5h5',
  wifi:        'M5 12.55a11 11 0 0114 0M8.5 15.5a6.5 6.5 0 017 0M12 19h.01',
  spa:         'M7.5 8c0-1.6.8-2.4.8-3.6S7.5 2.5 7.5 2.5M12 8c0-1.6.8-2.4.8-3.6S12 2.5 12 2.5M16.5 8c0-1.6.8-2.4.8-3.6s-.8-1.9-.8-1.9M4 13h16a8 8 0 01-16 0z',
  gym:         'M6.5 6.5v11M17.5 6.5v11M3 9.5v5M21 9.5v5M6.5 12h11',
  restaurant:  'M8 2v20M5 2v5.5a3 3 0 006 0V2M17 2v20M17 2c-2.4 1.6-3.4 4.4-3.4 8H17',
  bar:         'M5 3h14l-7 8-7-8zM12 11v8M8.5 21h7M7.4 5.8h9.2',
  beach:       'M2 21h20M12 3a8.5 8.5 0 00-8.5 8.5h17A8.5 8.5 0 0012 3zM12 11.5V21',
  parking:     'M7 21V3h6a5 5 0 010 10H7',
  shuttle:     'M5 17V6a2 2 0 012-2h10a2 2 0 012 2v11M5 17h14M5 11h14M7.5 19.5h.01M16.5 19.5h.01',
  ac:          'M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17',
  kids:        'M12 21a9 9 0 100-18 9 9 0 000 18zM8.7 10h.01M15.3 10h.01M8.5 14.5a4.6 4.6 0 007 0',
  'room-service': 'M3 17h18M5 17a7 7 0 0114 0M12 10V8M10.5 8h3',
  reception:   'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.2 2.4',
  terrace:     'M12 22V12M12 12C12 7 9.2 4.8 4.2 4.8c0 5 2.8 7.2 7.8 7.2zM12 12c0-5 2.8-7.2 7.8-7.2 0 5-2.8 7.2-7.8 7.2z',
  pets:        'M8.3 8.2a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM15.7 8.2a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM4.6 12.4a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM19.4 12.4a1.6 1.6 0 100-3.2 1.6 1.6 0 000 3.2zM12 11.2c-3 0-5.8 2.6-5.8 5.4 0 1.9 1.5 2.9 3 2.4l2.8-1 2.8 1c1.5.5 3-.5 3-2.4 0-2.8-2.8-5.4-5.8-5.4z',
  accessible:  'M12 5.5a1.75 1.75 0 100-3.5 1.75 1.75 0 000 3.5zM12 7.5V13h5l2.6 5.4M12 10.5H8.6M9.4 9.6a6 6 0 107.4 8.6',
  fallback:    'M12 3l1.9 5.8L20 10.4l-6.1 1.6L12 18l-1.9-6L4 10.4l6.1-1.6z',
};

// Country flag with a broken-image fallback: flagcdn PNG when it loads, a quiet globe glyph
// when the code is unknown to flagUrl() or the CDN image 404s.
function CountryFlag({ code }) {
  const [broken, setBroken] = useState(false);
  if (!code) return null;
  const src = flagUrl(code);
  if (!src || broken) {
    return (
      <span className={styles.rcFlagFallback} aria-hidden="true">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3a14.5 14.5 0 010 18M12 3a14.5 14.5 0 000 18" />
        </svg>
      </span>
    );
  }
  return (
    <img
      className={styles.rcFlag}
      src={src}
      alt=""
      width="18"
      height="14"
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}

/* Every section starts closed (Levent, 6 Dec 2026), except Total trip price, which his
   screenshot shows open, and any section that already holds a ticked filter (a theme link,
   a shared URL): a filter that is on but folded away is a filter nobody can find to undo.
   Opened or closed by hand, a section stays that way. */
function FilterSection({ title, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen || filterDefaults.allOpen);
  return (
    <div className={`${styles.filterSection} ${open ? styles.filterOpen : ''}`}>
      <div className={styles.filterHeader} onClick={() => setOpen(!open)}>
        <h3>{title}</h3>
        <svg className={styles.filterArrow} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </div>
      {open && <div className={styles.filterBody}>{children}</div>}
    </div>
  );
}

function FilterCheck({ label, checked, onChange }) {
  return (
    <label className={styles.filterCheck}>
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span>{label}</span>
    </label>
  );
}

// A capped facet list: shows the first `limit` rows and a "Show all (N) / Show less" toggle,
// on EVERY filter section with more than six options (Levent, 6 Dec 2026),
// so a long facet (dozens of facilities/activities) doesn't turn the sidebar into an endless
// scroll. Any currently-CHECKED row beyond the cap is pulled into the visible set, so a picked
// filter never hides itself.
function FacetList({ items, limit = 6, isChecked, render }) {
  const { t } = useTranslation('results');
  const [expanded, setExpanded] = useState(filterDefaults.allOpen);
  let shown = items;
  if (!expanded && items.length > limit) {
    const head = items.slice(0, limit);
    const checkedTail = isChecked ? items.slice(limit).filter(isChecked) : [];
    shown = [...head, ...checkedTail];
  }
  return (
    <>
      {shown.map(render)}
      {items.length > limit && (
        <button type="button" className={styles.facetMore} onClick={() => setExpanded((e) => !e)}>
          {expanded
            ? t('filters.showLess', 'Show less')
            : t('filters.showAll', { count: items.length, defaultValue: 'Show all {{count}}' })}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: expanded ? 'rotate(180deg)' : 'none' }}>
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      )}
    </>
  );
}

function Segmented({ options, value, onChange, ariaLabel }) {
  return (
    <div className={styles.segRow} role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`${styles.segBtn} ${value === o.value ? styles.segBtnActive : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * One list of airports: searchable once it is long enough to need it, grouped under the
 * country the airport is in, each row carrying the city, the airport's own name and its IATA
 * code — the shape the client's design asks for, and the shape a traveller scans.
 *
 * `multiple` is the whole difference between the two ends of the flight. The DEPARTURE airport
 * is where the fare is priced from, and a fare has one origin, so that list is a single choice.
 * The ARRIVAL airports narrow the search, and "Rhodes or Kos" is a perfectly good answer, so
 * that one is a set — with nothing ticked meaning "any airport", which is why it needs no row
 * of its own for that.
 */
function AirportList({ rows, selected, onPick, multiple, name, language, unavailableNote, showCode = true }) {
  const { t } = useTranslation('results');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const LIMIT = 6;

  const q = query.trim().toLowerCase();
  const matches = q
    ? rows.filter((a) => `${a.code} ${a.city} ${a.label} ${a.places || ''}`.toLowerCase().includes(q))
    : rows;
  // A picked airport is never hidden by the cap — a filter that conceals itself cannot be undone.
  const shown = (!q && !expanded && matches.length > LIMIT)
    ? [...matches.slice(0, LIMIT), ...matches.slice(LIMIT).filter((a) => selected.includes(a.code))]
    : matches;

  // Country headings appear only once the list is OPEN, which is what the client's design
  // draws: the short list is the handful of airports most people leave from, in the order the
  // dashboard ranks them, and grouping that by country would push Amsterdam below every
  // Belgian regional field. Opened (or searched), the full list is grouped, and a country
  // gathers ALL of its airports rather than starting a second heading each time the ranking
  // interleaves them.
  const grouped = expanded || Boolean(q);
  const groups = [];
  if (!grouped) {
    groups.push({ label: '', rows: shown });
  } else {
    const byCountry = new Map();
    for (const a of shown) {
      const label = countryName(a.countryIso, language, a.countryIso || '');
      if (!byCountry.has(label)) byCountry.set(label, []);
      byCountry.get(label).push(a);
    }
    for (const [label, rows] of byCountry) groups.push({ label, rows });
  }

  return (
    <>
      {rows.length > LIMIT && (
        <input
          type="search"
          className={styles.apSearch}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('filters.airportSearch', 'Search airport or city')}
          aria-label={t('filters.airportSearch', 'Search airport or city')}
        />
      )}
      {groups.map((g) => (
        <div key={g.label} className={styles.apGroup}>
          {g.label && <p className={styles.apCountry}>{g.label}</p>}
          {g.rows.map((a) => {
            const on = selected.includes(a.code);
            // A proven "no flight" greys the row out and says why rather than hiding it
            // (spec 3.7). A row already picked stays clickable, so it can be taken off again.
            const off = !!a.unavailable && !on;
            return (
              <label key={a.code} className={`${styles.apRow} ${on ? styles.apRowOn : ''} ${a.unavailable ? styles.apRowOff : ''}`}>
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={name}
                  checked={on}
                  disabled={off}
                  onChange={() => onPick(a.code)}
                />
                <span className={styles.apText}>
                  <span className={styles.apCity}>{a.city}</span>
                  {a.label && a.label !== a.city && <span className={styles.apName}>{a.label}</span>}
                  {a.unavailable && (a.reason || unavailableNote) && <span className={styles.apReason}>{a.reason || unavailableNote}</span>}
                </span>
                {showCode && <span className={styles.apCode}>{a.code}</span>}
              </label>
            );
          })}
        </div>
      ))}
      {shown.length === 0 && (
        <p className={styles.filterEmpty}>{t('filters.noAirportMatch', 'No airport matches that.')}</p>
      )}
      {!q && matches.length > LIMIT && (
        <button type="button" className={styles.facetMore} onClick={() => setExpanded((e) => !e)}>
          {expanded ? t('filters.showLess', 'Show less') : t('filters.showAll', { count: matches.length, defaultValue: 'Show all {{count}}' })}
        </button>
      )}
    </>
  );
}

/**
 * `baseQuery` / `seo`: the page is an SEO landing page (/zonvakanties/turkije, SeoLanding). Its
 * search is `baseQuery`, the one the holiday type's card links to, under whatever the address
 * itself adds; `seo` is the resolved SEO page, whose H1, intro and main content it shows when an
 * author published them (Levent, 10 Dec 2026).
 */
function ResultsSearch({ baseQuery = null, seo = null }) {
  const { t, i18n: i18nInstance } = useTranslation('results');
  // A hotel card opens a second tab on a desktop and navigates in place on a phone: see the
  // card's CTA below for why.
  const phone = useIsPhone();
  // Admin overrides for the results heading (Homepage Settings → Results page headings).
  // Same shared call as useHomepageConfig (api/index), made through useApi directly.
  const { data: cmsConfig } = useApi(ENDPOINTS.homepageConfig, {
    immediate: true,
    shared: true,
    transformResponse: (res) => (res?.success ? res.data.homepageConfig : null),
  });
  // Thousands separators follow the reader: 12,456 in English is 12.456 in Dutch,
  // and a comma there reads as a decimal point.
  const numberLocale = i18nInstance.language === 'nl' ? 'nl-BE' : 'en-GB';
  // Used in three places each, and both take a number, so they are worth naming.
  // Memoised on t: a fresh arrow every render would bust the memos that use them,
  // and t only changes identity when the language does.
  const daysLabel = useCallback((d) => t('filters.days', { count: d, defaultValue: '{{count}} days' }), [t]);
  const starLabel = useCallback(
    (n) => (
      /* §12B.5: zero is a category, not a rating. The backend sends `stars: 0` for a hotel that
         is POSITIVELY unclassified, officially without a star rating, which is a different
         statement from an apartment graded in keys or from a rating we simply do not hold.
         "0-star" would read as the worst hotel on the list rather than an unrated one. */
      n === 0
        ? t('filters.starsUnclassified', 'No official classification')
        : t('filters.stars', {
          count: n,
          defaultValue_one: '{{count}}-star',
          defaultValue_other: '{{count}}-star',
        })
    ),
    [t]
  );
  // The option lists are module constants, so their labels resolve here.
  const transportOptions = TRANSPORT_OPTIONS.map((o) => ({ ...o, label: t(`transport.${o.value}`, o.label) }));
  const [urlParams] = useSearchParams();
  const params = useMemo(() => withBaseQuery(baseQuery, urlParams), [baseQuery, urlParams]);
  // The sort a landing page opens on: Lowest price on a Cheap Holiday page (/goedkope-vakanties,
  // Levent 16 Dec 2026), the normal Recommended everywhere else.
  const pageSort = seo?.pageType === 'CHEAP_HOLIDAY' ? 'price_asc' : null;
  // A theme's informational amenities (`?show=70:574,…`, doc §3 / §9): named on the cards of
  // hotels that have them. Deliberately NOT a filter: kept out of `filters`, so no search, count
  // or cache request ever reads it.
  const [themeShow] = useState(() => showPairs(params.get('show')));
  const navigate = useNavigate();
  // The search this history entry was left with (searchState.js). Only for the entry the page
  // opened on: a place picked here is a new entry, whose address carries its own search.
  const location = useLocation();
  const [opened] = useState(() => ({ key: location.key, kept: readSearchState() }));
  const kept = opened.key === location.key ? opened.kept : null;
  const keptFp = kept?.fetchParams ?? null;

  // ── SCOPE (multi-country / multi-destination) ──────────────────────────────────
  // The search is defined by a scope of countries and/or destinations (union). Seeded from the
  // URL and editable in the sidebar. Back-compat: a legacy `?destination=AYT` becomes a
  // single-destination scope, so existing links keep working.
  const urlCountries    = params.get('countries')    || '';
  const urlDestinations = params.get('destinations') || '';
  // The home destination picker (Hero + DestinationModal) sends chosen CITIES as `cities`
  // (Hotelbeds destination codes) — treat them as scope destinations, same as `destinations`.
  const urlCities       = params.get('cities')       || '';
  const urlZones        = params.get('zones')        || '';
  const legacyDest      = singleDestination(params.get('destination'), csv(urlCountries));
  const urlLabel        = params.get('destinationLabel') || params.get('label') || '';
  // A holiday type's "Show all" (Zonvakanties, Stedentrips…): the type travels by name and its
  // places are looked up here, so nothing appears ticked in the Where filter (Levent 23 Oct:
  // "Show all" opened with 96 cities preselected). A place the traveller picks narrows it.
  const urlHolidayType  = params.get('holidayType') || '';
  // A specific hotel picked from the home typeahead → restrict results to just that hotel.
  const urlHotelCode    = params.get('hotelCode') || '';

  // Every destination the cache has inventory for, loaded only for the empty search (null until
  // then). If the list cannot be loaded, the empty search falls back to DEFAULT_DESTINATIONS.
  const [allDestinations, setAllDestinations] = useState(null);
  const emptySearch = !csv(urlCountries).length && !csv(urlDestinations).length && !csv(urlCities).length && !legacyDest;
  useEffect(() => {
    if (!emptySearch || allDestinations) return;
    let live = true;
    fetch(`${CONTRACTS_API}/contracts/destinations`)
      .then((r) => { if (!r.ok) throw new Error(`API ${r.status}`); return r.json(); })
      .then((d) => {
        const codes = (d?.destinations ?? []).map((x) => x?.code).filter(Boolean);
        if (live) setAllDestinations(codes.length ? codes : DEFAULT_DESTINATIONS);
      })
      .catch(() => { if (live) setAllDestinations(DEFAULT_DESTINATIONS); });
    return () => { live = false; };
  }, [emptySearch, allDestinations]);

  const [typeScope, setTypeScope] = useState(null);
  const [typeScopeError, setTypeScopeError] = useState(false);
  useEffect(() => {
    setTypeScope(null); setTypeScopeError(false);
    if (!urlHolidayType) return;
    let live = true;
    axiosInstance.get(ENDPOINTS.holidayTypeScope(urlHolidayType))
      .then((r) => r.data)
      .then((d) => { if (live) setTypeScope(d?.data ?? { destinations: [], zones: [] }); })
      .catch(() => { if (live) setTypeScopeError(true); });
    return () => { live = false; };
  }, [urlHolidayType]);
  // The type's places, or null while they load. A failed lookup searches every destination
  // rather than leaving the page empty.
  const typePlaces = useMemo(() => {
    if (!urlHolidayType) return null;
    if (typeScopeError) return { everywhere: true };
    if (!typeScope) return null;
    // A type with no places of its own (Last Minute, All Inclusive: a date and a board, not a
    // place) searches every destination; its door applies the rest.
    if (!typeScope.destinations?.length && !typeScope.zones?.length) return { everywhere: true };
    return {
      destinations: typeScope.destinations ?? [],
      zones: (typeScope.zones ?? []).map((z) => ({ d: z.destination, z: z.zone })),
      countryOf: typeScope.destinationCountries ?? {},
    };
  }, [urlHolidayType, typeScope, typeScopeError]);

  const { scope, usingDefaultScope, pickedScope } = useMemo(() => {
    // destinations = explicit `destinations` ∪ home-picker `cities`; fall back to the legacy
    // single `destination` only when neither is present (old links still work).
    const dests = [...new Set([...csv(urlDestinations), ...csv(urlCities)])];
    const countries = csv(urlCountries);
    const zones = csv(urlZones);
    const explicit = dests.length ? dests : (legacyDest ? [legacyDest] : []);
    // EMPTY SEARCH → no country and no destination chosen (e.g. the traveller clicked Search on
    // the home page without picking a place): every destination with inventory, cheapest first.
    // While that list loads the scope is empty, and the price-scope step waits for it.
    const picked = { countries, destinations: explicit, zones };
    // HOLIDAY TYPE: its places are the search; the Where filter shows only what was picked.
    // Countries picked on top keep the type's places inside them (Zonvakanties in Spain); a
    // destination picked is the traveller's own choice and wins.
    // Everywhere (Last Minute, All Inclusive): exactly the empty search below, including its
    // fall-back to the popular destinations when every destination takes too long.
    if (urlHolidayType && !explicit.length && !zones.length && !typePlaces?.everywhere) {
      const tp = typePlaces || { destinations: [], zones: [], countryOf: {} };
      const inCountry = (d) => !countries.length || countries.includes(tp.countryOf[d]);
      const dests = tp.destinations.filter(inCountry);
      const typeZones = tp.zones.filter((z) => inCountry(z.d));
      // A country with none of the type's places: search the country, never an empty page.
      if (countries.length && !dests.length && !typeZones.length) {
        return { scope: picked, usingDefaultScope: false, pickedScope: picked };
      }
      return {
        scope: { countries: [], destinations: dests, zones: [...new Set(typeZones.map((z) => z.z))] },
        usingDefaultScope: false, pickedScope: picked,
      };
    }
    if (!countries.length && !explicit.length) {
      return { scope: { countries: [], destinations: allDestinations ?? [], zones: [] }, usingDefaultScope: true, pickedScope: picked };
    }
    return { scope: picked, usingDefaultScope: false, pickedScope: picked };
  }, [urlCountries, urlDestinations, urlCities, urlZones, legacyDest, allDestinations, urlHolidayType, typePlaces]);
  // Places still being looked up (every destination, or a holiday type's): searches wait.
  const scopeLoading = (usingDefaultScope && !allDestinations) || (!!urlHolidayType && !typePlaces);
  const scopeKey  = `${scope.countries.join(',')}|${scope.destinations.join(',')}|${scope.zones.join(',')}`;
  // Always have a scope now (the default fills it), so the results page is never blank.
  // The empty search always has a scope (every destination), even while its list is loading.
  const hasScope  = usingDefaultScope || !!urlHolidayType || scope.countries.length > 0 || scope.destinations.length > 0 || scope.zones.length > 0;

  // 30 days out, 7 nights, in UTC (utils/searchDefaults) — the same stay the hotel page and the
  // "Show all" warmer use. Adding local days and printing UTC landed a day off around DST.
  // Fixed for the life of the page: recomputed on every render, a tab left open past midnight (UTC)
  // no longer matched its own search dates, and its undated search turned into a slow DATED one
  // (four destinations per request, all computed live) the next time a filter changed (23 Nov 2026).
  const [{ checkIn: defaultCheckIn, checkOut: defaultCheckOut }] = useState(() => defaultSearchContext());

  const initCheckIn  = (!kept?.undated && keptFp?.checkIn) || params.get('checkIn') || defaultCheckIn;
  // 29 travel days is the ceiling everywhere (spec 3.4), so at most 28 nights between these two
  // dates. A link asking for longer is cut to the longest trip SUNSKY sells rather than priced
  // as one nobody may book; one with no usable length gets the default week.
  const initCheckOut = (() => {
    const asked = (!kept?.undated && keptFp?.checkOut) || params.get('checkOut') || defaultCheckOut;
    const n = stayNights(initCheckIn, asked);
    if (n == null) return stayCheckOut(initCheckIn, 8) || defaultCheckOut;
    return withinStayNightLimit(n) ? asked : stayCheckOut(initCheckIn, MAX_TRAVEL_DAYS);
  })();
  // The party last committed anywhere on the site, kept for 8 days (utils/paxStore), used
  // only when the link itself does not say who is travelling — a results URL that carries an
  // occupancy is a search someone chose, whether they built it here or were sent it.
  const storedPax = keptFp ? null : hasPaxParams(params) ? null : loadPax();
  const initAdults   = keptFp?.adults   || params.get('adults')   || storedPax?.adults   || '2';
  const initChildren = keptFp?.children || params.get('children') || storedPax?.children || '0';
  const initRooms    = keptFp?.rooms    || params.get('rooms')    || storedPax?.rooms    || '1';
  // Ages are not restored from the store: the dates are, and the age is derived from them
  // below against the check-in actually being searched. A stored age would be the answer to a
  // departure date that has since moved.
  // An age of 18 or more is not a child's (an old or edited link): never priced as one.
  const childAges    = cleanChildAges(keptFp ? keptFp.childAges : params.get('childAges'), CHILD_AGE_DEFAULT);
  // The children's birthdays as typed in the search. The results page prices on the AGES —
  // that is all the supplier takes — and only carries the dates through to the hotel page and
  // the checkout, which book on the date. Handed on ONLY while the two still agree (see
  // `dobsMatchAges`): a stale date next to an edited age is worse than no date at all.
  const childDobs    = cleanChildDobs(keptFp ? keptFp.childDobs : (params.get('childDobs') || storedPax?.childDobs), initCheckIn);
  // Who sleeps in which room ("2-1,1-0"), from the link or the stored party; '' when unknown or
  // when it does not add up to the party above, and the rooms are then spread as before.
  const initOccupancy = validOccupancy(
    keptFp ? keptFp.occupancy : hasPaxParams(params) ? params.get('occupancy') : storedPax?.occupancy,
    parseInt(initAdults, 10) || 0, parseInt(initChildren, 10) || 0, Math.max(1, parseInt(initRooms, 10) || 1),
  );

  // Travel-time (duration) filter — the day-range band chosen on the home page (e.g. "6-10 days")
  // plus its night bounds, so the results page can offer each individual length within the band
  // (like the reference site's "Travel time" filter) and re-price the search when one is picked.
  const urlDuration  = params.get('duration') || '';
  // The ± days the traveller allowed around their date on the home page (0-3). The cache still
  // prices ONE exact stay, so while any flexibility was asked for, a Hotel Only card names the
  // stay its price belongs to (spec 3.9) instead of letting "±3 days" imply a range of prices.
  const urlFlex = Math.min(3, Math.max(0, parseInt(params.get('flex'), 10) || 0));
  /**
   * UI-21 (Ch1 §12B.3): the departure window a homepage card arrived with. It constrains the
   * travel START only, so a return may fall after it.
   *
   * Only ever a starting point. The moment the traveller picks a date of their own it is their
   * choice that counts, which `packageBody` enforces by preferring `checkIn` over this. Both
   * ends are required: half a window would narrow the search in a direction nobody chose.
   */
  const cardWindow = useMemo(() => {
    const from = params.get('startFrom') || '';
    const to = params.get('startTo') || '';
    const ok = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    return ok(from) && ok(to) && to >= from ? { from, to } : null;
  }, [params]);
  // The stay length currently searched (nights) — derived from the committed check-in/out so the
  // matching Travel-time option is highlighted.
  const nightsBetween = (ci, co) => {
    if (!ci || !co) return null;
    const n = Math.round((new Date(co + 'T00:00:00Z') - new Date(ci + 'T00:00:00Z')) / 86400000);
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // Compute in UTC (parse as Z, add in UTC, format from UTC) so the result never shifts a day in
  // a positive-offset timezone — `new Date('..T00:00:00')` is LOCAL and toISOString() is UTC, which
  // silently lands the checkout a day early for e.g. Belgian users.
  const checkOutForNights = (ci, n) => {
    const d = new Date(ci + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().split('T')[0];
  };

  // Sidebar draft state (not yet fetched)
  const [localCheckIn,  setLocalCheckIn]  = useState(initCheckIn);
  const [localCheckOut, setLocalCheckOut] = useState(initCheckOut);

  // THE TRAVEL DURATION CATEGORY (§5). One of the five SUNSKY bands, and the only thing that
  // decides which exact lengths are offered below it (§6) — the band no longer comes from
  // whatever minNights/maxNights happened to be in the URL, because the customer can now
  // change the category here and the two would immediately disagree.
  //
  // Seeded from the link they arrived on: its duration label if it carries one, otherwise the
  // band the dates themselves fall into, so a hand-built URL still lands somewhere truthful.
  const [selectedBand, setSelectedBand] = useState(() => (
    kept?.band ? bandByLabel(kept.band) : urlDuration ? bandByLabel(urlDuration) : bandForNights(nightsBetween(initCheckIn, initCheckOut))
  ));

  // Exact lengths, in NIGHTS, for the chosen category. The band is worded in days and a stay is
  // counted in nights (N days = N-1 nights), so the conversion happens once, here.
  const dayOptions = useMemo(() => {
    const minN = daysToNights(selectedBand.minDays);
    const maxN = daysToNights(selectedBand.maxDays);
    return Array.from({ length: maxN - minN + 1 }, (_, i) => minN + i);
  }, [selectedBand]);

  // Which panel is open, and whether Save has been pressed yet — an unfinished date of birth
  // is not an error until something has asked for it.
  // Which search-bar field has its panel open (key of barPanels), or null.
  const [barOpen, setBarOpen] = useState(null);
  // Phones only (CSS): whether the folded search bar has been opened to its fields.
  const [barExpanded, setBarExpanded] = useState(false);
  const barPopRef = useRef(null);
  const barRef = useRef(null);
  useDialogFocus(barPopRef, barOpen, { modal: false, enter: false, onClose: () => setBarOpen(null) });
  const barSummaryRef = useRef(null);
  // The rooms of the last saved search, for closing the bar without saving (closeBar).
  const savedRoomsRef = useRef(null);
  // Closing the opened bar only folds it (HD-15.1): what was already applied stays applied,
  // travellers changed but not saved go back, and nothing is searched again. Escape closes a
  // field's own panel first, then the bar.
  const closeBar = () => {
    if (travellersDirty && savedRoomsRef.current) { setRoomsConfig(savedRoomsRef.current); setSaveAttempted(false); }
    setBarOpen(null);
    setBarExpanded(false);
    setTimeout(() => barSummaryRef.current?.focus({ preventScroll: true }));
  };
  useDialogFocus(barRef, barExpanded, { modal: false, enter: false, onClose: closeBar });
  const mainRef = useRef(null);
  const [saveAttempted, setSaveAttempted] = useState(false);

  // PER-ROOM occupancy. One entry per room, each with its own adults + children and a DATE OF
  // BIRTH per child. The flat totals the cache needs — including the ages — are DERIVED below.
  //
  // Dates, not ages, for one reason: the checkout books on the date. While this panel edited
  // ages directly, an edit here left the date behind, and the checkout was then handed an
  // empty, unguarded field where the child's birthday should have been — the one place a
  // holiday quoted for a 10-year-old could quietly be booked for an adult. The date is now the
  // only thing anybody edits, and the age is derived from it wherever a supplier needs one.
  const [roomsConfig, setRoomsConfig] = useState(() => {
    const nRooms    = Math.max(1, parseInt(initRooms, 10) || 1);
    const nAdults   = Math.max(1, parseInt(initAdults, 10) || 2);
    const nChildren = Math.max(0, parseInt(initChildren, 10) || 0);
    const dobs = childDobs ? childDobs.split(',') : [];
    const ages = childAges ? childAges.split(',').map((a) => parseInt(a, 10)).filter((a) => Number.isFinite(a)) : [];
    // The rooms as the traveller arranged them, when that is known (Levent, 2 Dec 2026).
    const arranged = roomsFromOccupancy(initOccupancy, dobs.join(','));
    if (arranged && arranged.length <= 5) {
      let k = 0;
      return arranged.map((r) => ({ ...r, ages: r.dobs.map(() => ages[k++] ?? CHILD_AGE_DEFAULT) }));
    }
    const rooms = Array.from({ length: nRooms }, () => ({ adults: 0, children: 0, dobs: [], ages: [] }));
    for (let i = 0; i < nAdults; i++) rooms[i % nRooms].adults++;
    let ci = 0;
    for (let i = 0; i < nChildren; i++) {
      const r = rooms[i % nRooms];
      r.children++;
      r.dobs.push(dobs[ci] || '');
      // The age is a fallback for an older link that carried ages and no dates; once a date is
      // present it wins, because it is what the booking will be made on.
      r.ages.push(ages[ci] ?? CHILD_AGE_DEFAULT);
      ci++;
    }
    for (const r of rooms) if (r.adults < 1) r.adults = 1;   // every room needs ≥1 adult
    return rooms;
  });

  // Derived flat totals (what the cache query actually uses).
  useEffect(() => { savedRoomsRef.current ??= roomsConfig; }, [roomsConfig]);
  const totalAdults        = roomsConfig.reduce((s, r) => s + r.adults, 0);
  const totalChildren      = roomsConfig.reduce((s, r) => s + r.children, 0);
  const roomsN             = roomsConfig.length;
  // A date always wins over a carried age: it is what the checkout will book on, so the price
  // has to be asked for the age that date implies, not the age a stale link mentioned.
  const allChildDobs       = roomsConfig.flatMap((r) => r.dobs);
  const allChildAges       = roomsConfig.flatMap((r, ri) => r.dobs.map((dob, ci) => {
    const fromDob = ageAtCheckIn(dob, localCheckIn);
    return fromDob != null ? fromDob : (roomsConfig[ri].ages[ci] ?? CHILD_AGE_DEFAULT);
  }));
  const maxAdultsPerRoom   = Math.max(1, ...roomsConfig.map((r) => r.adults));
  const maxChildrenPerRoom = Math.max(0, ...roomsConfig.map((r) => r.children));

  const changeRoomAdults = (i, delta) => setRoomsConfig((rc) =>
    rc.map((r, idx) => (idx === i ? { ...r, adults: Math.max(1, Math.min(6, r.adults + delta)) } : r)));
  const changeRoomChildren = (i, delta) => setRoomsConfig((rc) =>
    rc.map((r, idx) => {
      if (idx !== i) return r;
      const n = Math.max(0, Math.min(4, r.children + delta));
      const ages = r.ages.slice(0, n);
      const dobs = r.dobs.slice(0, n);
      while (ages.length < n) ages.push(CHILD_AGE_DEFAULT);
      while (dobs.length < n) dobs.push('');
      return { ...r, children: n, ages, dobs };
    }));
  const setChildDob = (i, ci, dob) => setRoomsConfig((rc) =>
    rc.map((r, idx) => (idx === i ? { ...r, dobs: r.dobs.map((d, j) => (j === ci ? dob : d)) } : r)));
  const addRoom    = () => setRoomsConfig((rc) => (rc.length < 5 ? [...rc, { adults: 2, children: 0, ages: [], dobs: [] }] : rc));
  const removeRoom = (i) => setRoomsConfig((rc) => (rc.length > 1 ? rc.filter((_, idx) => idx !== i) : rc));

  // Committed params that drive the API fetch
  const [fetchParams, setFetchParams] = useState(() => ({
    checkIn: initCheckIn, checkOut: initCheckOut,
    adults: initAdults, children: initChildren, rooms: initRooms,
    // A known room allocation is priced as arranged from the first search, exactly as
    // "Update search" sends it, so the results match the rooms the panel shows.
    ...(initOccupancy && roomsConfig.length > 1 ? {
      occupancy: initOccupancy,
      maxAdultsPerRoom: String(Math.max(1, ...roomsConfig.map((r) => r.adults))),
      maxChildrenPerRoom: String(Math.max(0, ...roomsConfig.map((r) => r.children))),
    } : {}),
  }));

  // Filters can arrive in the URL — the homepage vacation-type cards link into pre-filtered
  // searches, one query param per sidebar filter:
  //   ?boards=AI          board code(s)              (vacation-type cards, popular-dest links)
  //   ?themes=12          holiday type id(s)         (popular-destination links)
  //   ?kids=340           kids amenity code(s)       ("Family Friendly" card)
  //   ?stars=5            star rating(s)
  //   ?facilities=574     facility code(s), group 70
  //   ?accommodation=2    accommodation type code(s), group 20
  //   ?activities=74:620  activity code(s), bare or group-qualified (see actCode)
  //   ?arrival=RHO,KGS    arrival airport(s) to fly into
  //   ?adultsOnly=1       only-adults hotels         ("Adults Only" card)
  //   ?maxBeach=500       max distance (m) to the beach / to the city centre
  //   ?minRating=8        minimum guest rating (/10)
  // Seeded once, on entry; from then on the sidebar owns them like any other filter.
  //
  // Every value is coerced to the type its facet list uses, because the sidebar checkboxes
  // compare by identity: a string "5" in `stars` still narrows the search but leaves the 5-star
  // box unticked — a half-applied filter the traveller can neither see nor undo.
  const seedFilters = () => {
    // A Cheap Holiday landing page opens on "Lowest price" (Levent, 16 Dec 2026); the visitor can
    // still change it. Every other page keeps Recommended.
    if (pageSort) return { ...seedFilterValues(), sortBy: pageSort };
    return seedFilterValues();
  };
  const seedFilterValues = () => {
    const nums = (name) => csv(params.get(name) || '').map((n) => Number(n)).filter((n) => Number.isFinite(n));
    // Distances are single-valued, and 0 metres is indistinguishable from "no bound".
    const metres = (name) => {
      const n = Number(params.get(name));
      return Number.isFinite(n) && n > 0 ? n : null;
    };
    const boards = csv(params.get('boards') || '')
      .map((c) => c.trim().toUpperCase())
      .filter(Boolean);
    // ?promos=EARLY_BOOKING — only the offers the site labels (Last Minute stays internal).
    const promos = csv(params.get('promos') || '')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => PROMO_CODES.includes(c));
    // ?roomFeatures=PRIVATE_POOL — a theme's room facility (the room priced must have it).
    const roomFeatures = csv(params.get('roomFeatures') || '')
      .map((c) => c.trim().toUpperCase())
      .filter((c) => ROOM_FEATURE_CODES.includes(c));
    const themes        = nums('themes');
    const kids          = nums('kids');
    const facilities    = nums('facilities');
    const accommodation = nums('accommodation');
    // A rating outside 1..5 (or a fractional one) has no facet row to tick, so it would narrow
    // the search from a checkbox that does not exist.
    const stars = nums('stars').filter((n) => Number.isInteger(n) && n >= 1 && n <= 5);
    // The activities array deliberately mixes both forms: a bare code searches every activity
    // group (legacy), "74:620" pins the group so a code reused across groups 73/74/90 cannot
    // over-match. Same grammar the content API parses, so anything else is dropped here.
    const activities = csv(params.get('activities') || '')
      .map((v) => v.match(/^(?:(\d+):)?(\d+)$/))
      .filter(Boolean)
      .map((m) => (m[1] ? `${m[1]}:${m[2]}` : Number(m[2])));
    const adultsOnly = ['1', 'true', 'yes'].includes((params.get('adultsOnly') || '').toLowerCase());
    const segments = nums('segments');
    const hthemes = nums('hthemes');
    // Passed to the content API as written; it parses and validates the tokens itself.
    const any = (params.get('any') || '').trim();
    const excludeAdultsOnly = ['1', 'true', 'yes'].includes((params.get('excludeAdultsOnly') || '').toLowerCase());
    const maxBeach  = metres('maxBeach');
    const maxCentre = metres('maxCentre');
    // A rating outside (0, 10] is not a bound the backend would honour, so it is dropped here
    // rather than sent — the same rule as the star seed, for the same reason.
    const ratingSeed = Number(params.get('minRating'));
    const minRating = Number.isFinite(ratingSeed) && ratingSeed > 0 && ratingSeed <= 10 ? ratingSeed : null;
    // Transport + departure airports arrive from the home search bar and from a shared link:
    // `origin` (the first) + `origins` (all of them). A code not on the dashboard's active list
    // is dropped rather than handed to the supplier (spec 3.6); none left is No preference.
    const transport = params.get('transport') === 'package' ? 'package' : null;
    const origins   = parseOrigins(params.get('origin'), params.get('origins'));
    // Arrivals are validated against the fetched list, not a hardcoded one, so they are taken
    // verbatim here — an airport that isn't in the list simply never matches and filters
    // nothing (see arrivalDestinations), which is the safe failure. One code or several:
    // ?arrival=RHO and ?arrival=RHO,KGS both work, and older links keep working.
    const arrivals  = csv(params.get('arrival') || '').map((c) => c.trim().toUpperCase()).filter(Boolean);
    // ?routing=nonstop. Anything else is no constraint: a URL can narrow, never widen.
    const nonstop   = csv(params.get('routing') || '').some((r) => ['nonstop', 'non-stop', 'direct'].includes(r.toLowerCase()));
    const seed = {
      ...(boards.length        ? { boards } : {}),
      ...(promos.length        ? { promos } : {}),
      ...(roomFeatures.length  ? { roomFeatures } : {}),
      ...(themes.length        ? { themes } : {}),
      ...(kids.length          ? { kids } : {}),
      ...(stars.length         ? { stars } : {}),
      ...(facilities.length    ? { facilities } : {}),
      ...(accommodation.length ? { accommodation } : {}),
      ...(activities.length    ? { activities } : {}),
      ...(adultsOnly           ? { adultsOnly: true } : {}),
      ...(segments.length      ? { segments } : {}),
      ...(hthemes.length       ? { hthemes } : {}),
      ...(any                  ? { any } : {}),
      ...(excludeAdultsOnly    ? { excludeAdultsOnly: true } : {}),
      ...(maxBeach  != null    ? { maxBeach } : {}),
      ...(maxCentre != null    ? { maxCentre } : {}),
      ...(minRating != null    ? { minRating } : {}),
      ...(transport            ? { transport } : {}),
      ...(origins.length       ? { origins } : {}),
      ...(arrivals.length      ? { arrivals } : {}),
      ...(nonstop              ? { nonstop: true } : {}),
    };
    // Deriving the guard from the seed itself means a filter added above can never be left out
    // of it and silently ignored.
    return Object.keys(seed).length ? { ...EMPTY_FILTERS, ...seed } : EMPTY_FILTERS;
  };

  // Result filters. `filters` drives the UI (instant); `applied` is the debounced copy.
  // The seed is kept as well, so the "applied from this card" summary can take back off exactly
  // what the URL put on.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const seeded = useMemo(() => seedFilters(), []);
  const [filters, setFilters] = useState(() => (kept ? { ...EMPTY_FILTERS, ...kept.filters } : seeded));
  const [applied, setApplied] = useState(filters);
  // The active holiday types AND themes (GET /website/holiday-types), loaded once: a ticked theme
  // searches its rule (withHolidayThemes, themes only), and a ticked option whose count dropped to
  // 0 keeps its name in the sidebar. null until loaded — a theme ticked from a link then adds
  // nothing until its rule is known, and the commit below re-runs then.
  const [themeList, setThemeList] = useState(null);
  useEffect(() => {
    let live = true;
    axiosInstance.get(ENDPOINTS.holidayTypes)
      .then((r) => { if (live) setThemeList(Array.isArray(r?.data?.data) ? r.data.data : []); })
      .catch(() => { if (live) setThemeList([]); });
    return () => { live = false; };
  }, []);
  const themeRules = useMemo(() => themeRulesOf(themeList), [themeList]);

  // ── FACETS (from the admin content API over the scope) ──────────────────────────
  // holiday / stars / facilities / activities, each with a hotel count. `facetsStatus`:
  // 'loading' | 'ok' | 'error'. attrMap = hotelCode → attributes (stars, distances).
  // The catalogue counts for the searched area (GET /facets); `facets` below is what the sidebar
  // shows, which for Flight + Hotel are the counts over the results only.
  const [scopeFacetsRaw, setFacets]   = useState({ holiday: [], stars: [], facilities: [], activities: [], accommodation: [], kids: [], beachDistance: [], centreDistance: [], review: [] });
  // Flight + Hotel: the sidebar counts over only the hotels with a package in this search
  // (Unified Results §9.3; Levent 23 Oct: "5 stars (859)" above 319 results). { key, facets }.
  const [offerFacets, setOfferFacets] = useState(null);
  const [offerCodes, setOfferCodes]   = useState(null);   // { key, codes } once every group answered
  const [facetsStatus, setFacetsStatus] = useState('loading');
  const [attrMap, setAttrMap]         = useState({});

  // PRICE SCOPE — what the cache actually prices: the matched destinations, plus a hotelCodes
  // restriction when a content facet is active (null = whole scope). Set by the facets
  // resolution below; the price fetch is gated on it.
  const [priceScope, setPriceScope]   = useState(null);

  // ── DEPARTURE AIRPORTS ("Flying from") ──────────────────────────────────────────
  // §25 master list from the admin dashboard (terminals.isDeparture), never hard-coded.
  // Which of them fly to the chosen arrival airport is checked once the flight cache holds
  // data for it. One with no flight stays in the list, greyed out with the reason (spec 3.7),
  // never hidden; until the check proves it, nothing is greyed out.
  const {
    popular: popularAirports, other: otherAirports,
    available: departureAvailable, validity: departureValidity,
  } = useDepartureAirports({
    // A question with ONE answer: with several arrivals picked there is no single destination
    // to check against, so every airport stays selectable rather than being judged by one.
    destination: applied.arrivals.length === 1 ? applied.arrivals[0] : undefined,
    checkIn: fetchParams.checkIn,
    checkOut: fetchParams.checkOut,
    adults: fetchParams.adults,
  });

  // "Incl. flight" (Levent, 6 Oct 2026): complete packages only, from the admin's package search.
  // The groups of destinations asked (packageResults.js) and how many packages are shown; the
  // destinations whose packages cannot be calculated yet (missing cache data, not "no flights").
  const pkgRef = useRef({ reqId: 0, groups: [], shown: PAGE_SIZE, body: null });
  const [pkgUnknown, setPkgUnknown] = useState([]);
  // The airports the package answers prove (mergeAirportFacets): null = not proven either way.
  const [pkgProven, setPkgProven] = useState({ origins: null, arrivals: null });
  // Destinations whose package request FAILED (timeout, outage): not "no packages", unknown.
  const [pkgFailed, setPkgFailed] = useState([]);
  // Flight + Hotel: the count from the groups' result snapshots (Ch 1 §2); null = not known yet.
  const [pkgTotal, setPkgTotal] = useState(null);
  // Hotel only: the exact total of a random-order search (the cache priced every hotel); null =
  // price order, where the cache prices only what the page needs and the count shows "+".
  const [cacheTotal, setCacheTotal] = useState(null);
  // Flight + Hotel: each group's answer per destination, for the "no flights to …" notice.
  const [pkgStatusGroups, setPkgStatusGroups] = useState([]);
  const [pkgLoadingGroups, setPkgLoadingGroups] = useState(0);
  // Card photos that could not be loaded at any size: those cards show the no-photo tile.
  const [failedPhotos, setFailedPhotos] = useState(() => new Set());

  // ── ARRIVAL AIRPORTS ("Flying to") ──────────────────────────────────────────────
  // Fetched, never hardcoded: the admin endpoint only returns airports linked to a
  // destination that actually has hotels, so every option narrows to something real.
  const [arrivalAirports, setArrivalAirports] = useState([]);

  // Scope selection UI — the cascading picker drafts internally and hands back a
  // committed { countries, destinations, zones } on Apply.
  const [countryOptions, setCountryOptions]   = useState([]);
  const [countriesStatus, setCountriesStatus] = useState('loading');

  const [loading, setLoading]         = useState(true);
  // True from the moment "Update search" is pressed until the results it asked for land. It is
  // not the same thing as `loading`, which is also true for a filter tick or a sort — the
  // button may only show a spinner for the search IT started.
  const [pendingSearch, setPendingSearch] = useState(false);
  const [filtering, setFiltering]     = useState(false);
  const [fetchingMore, setFetchingMore] = useState(false);
  // A failed price call is SOURCE_ERROR (spec 2.1), never "No results found": we do not know
  // there is nothing, we only know we could not ask. `retryTick` re-runs the page-1 fetch.
  const [searchError, setSearchError] = useState(null);
  const [moreError, setMoreError] = useState(null);
  const [retryTick, setRetryTick] = useState(0);
  const [hasMore, setHasMore]         = useState(true);
  const [allHotels, setAllHotels]     = useState([]);
  // The search whose list is in the order of the whole search, and the search now running.
  const rankRef = useRef(null);
  const [rankedReq, setRankedReq] = useState(null);
  const [shownReq, setShownReq]   = useState(0);
  // Hotels the cache had no price for that World2Meet can still sell. Fetched once, when the
  // priced list has run out, and shown after it without a price.
  //
  // Held WITH the search it answers, not beside it: a new search changes the key, so the old
  // hotels stop being displayed without an effect having to clear them, and "still checking" is
  // simply "the key has not come back yet".
  const [onRequestData, setOnRequestData] = useState({ key: null, list: [] });
  const [nights, setNights]           = useState(0);
  const [cheapestCode, setCheapestCode] = useState(null);
  // Dynamic board facets from the cache: { boardCode: hotelCount } for THIS search.
  const [boardFacets, setBoardFacets] = useState({});
  // { EARLY_BOOKING: hotels, CHILD_DISCOUNT: hotels } for this search (the cache's offerFacets).
  const [promoFacets, setPromoFacets] = useState({});
  // UI-20: what the homepage door's default actually turned into, as the server reports it.
  // null whenever nothing was applied, which is the normal case once the traveller has chosen.
  const [entryApplied, setEntryApplied] = useState(null);
  // UI-13 (Ch1 §5): hotels per destination under every other filter, keyed by destination code.
  // null until a search answers, and null again whenever the answer is incomplete: a count that
  // is still settling must not be printed as if it were final.
  const [destCounts, setDestCounts] = useState(null);
  // Travel-time filter: { nights: priced-hotel count } for each day option (loaded in background).
  const [durationCounts, setDurationCounts] = useState({});
  // Set when page 1 of a search lands: { reqId }. The counts wait for it, so the
  // search the user is looking at never shares the server with five background searches.
  const [page1Done, setPage1Done] = useState(null);
  const { liked, toggleLike } = useFavouriteHearts();
  const [drawerOpen, setDrawerOpen]   = useState(false);
  // A typed budget outside the prices of this search: { key, low, high } (typedBound).
  const [priceError, setPriceError] = useState(null);
  const [priceBoxes, setPriceBoxes] = useState(0);

  // Per-card inline slider position: hotelCode → image index (defaults to 0).
  const [cardIdx, setCardIdx] = useState({});
  const cardGo = (code, len, delta) =>
    setCardIdx((m) => ({ ...m, [code]: (((m[code] || 0) + delta) % len + len) % len }));

  // Full-screen photo lightbox. null = closed; otherwise { name, images: string[], index }.
  const [lightbox, setLightbox] = useState(null);
  const openLightbox  = (name, images, startIdx = 0) => {
    if (!images || images.length === 0) return;
    setLightbox({ name, images, index: Math.max(0, Math.min(startIdx, images.length - 1)) });
  };
  const closeLightbox = () => setLightbox(null);
  const lbGo   = (idx) => setLightbox((lb) => (lb ? { ...lb, index: (idx + lb.images.length) % lb.images.length } : lb));
  const lbNext = () => setLightbox((lb) => (lb ? { ...lb, index: (lb.index + 1) % lb.images.length } : lb));
  const lbPrev = () => setLightbox((lb) => (lb ? { ...lb, index: (lb.index - 1 + lb.images.length) % lb.images.length } : lb));

  // Keyboard nav (← → Esc) + lock body scroll while the lightbox is open.
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e) => {
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') lbNext();
      else if (e.key === 'ArrowLeft') lbPrev();
    };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightbox]);
  const lightboxRef = useRef(null);
  useDialogFocus(lightboxRef, !!lightbox);
  const drawerRef = useRef(null);
  useDialogFocus(drawerRef, drawerOpen, { onClose: () => setDrawerOpen(false) });

  // Upper bound of the price sliders, in the currently-selected price basis. null = not
  // discovered yet. Reset to null (never merely lowered) when the search or basis changes.
  const [priceCeiling, setPriceCeiling] = useState(null);
  // Flight + Hotel: the complete totals' range over the whole answer (server, page 1 per group).
  const [pkgPriceRange, setPkgPriceRange] = useState(null);

  // Lazy hotel-info loading
  const [infoMap, setInfoMap]         = useState({});
  // Hotels whose info could not be loaded (after one retry): their card names them neutrally.
  const [infoFailed, setInfoFailed]   = useState(() => new Set());
  const infoLoadingRef = useRef(new Set());
  // Which search the hotel info belongs to: bumped where a new search resets the info, so an
  // answer for the previous search is never applied to this one.
  const infoGenRef = useRef(0);

  // Pagination state tracked in refs to avoid stale closures in async callbacks
  const paginationRef  = useRef({ page: 1, hasMore: true, fetching: false });
  const seenCodesRef   = useRef(new Set());

  // Debounce the UI filters into the committed set that actually drives fetching.
  // Hotel Only: `origins` is left out of the comparison, the departure airport never reaches
  // the cache, so a change of origin alone would re-fire an IDENTICAL search. Flight + Hotel
  // prices from the chosen airports, so there it is a real change (Levent 23 Oct: ticking
  // Charleroi left Düsseldorf packages on the page).
  useEffect(() => {
    const timer = setTimeout(() => setApplied((prev) => {
      const key = (f) => JSON.stringify(f, (k, v) => (k === 'origins' && f.transport !== 'package' ? undefined : v));
      // What is searched: the ticked Holiday Themes' rules on top of the boxes (utils/holidayThemes.js).
      const next = withHolidayThemes(filters, themeRules);
      return key(prev) === key(next) ? prev : next;
    }), 300);
    return () => clearTimeout(timer);
  }, [filters, themeRules]);

  // Load the country list once (only countries that actually have hotels).
  useEffect(() => {
    let live = true;
    fetchCountries()
      .then((c) => { if (live) { setCountryOptions(c); setCountriesStatus('ok'); } })
      .catch(() => { if (live) setCountriesStatus('error'); });
    return () => { live = false; };
  }, []);

  // Names + parentage for the codes in the scope. A results URL is shareable, so it carries
  // codes only ("countries=TR&destinations=AYT") — without the cascade's own lists the hero
  // would read "Stays in AYT" and would count Turkey and Antalya as two separate places.
  // Same two calls the picker makes, and only when the scope has something to resolve.
  const scopeCountryKey = scope.countries.join(',');
  const scopeCityKey    = scope.destinations.join(',');
  const scopeZoneKey    = scope.zones.join(',');
  // Each list is stamped with the scope key it was fetched for, so a scope change falls back to
  // codes immediately instead of labelling the new search with the old search's names.
  const [cityList, setCityList] = useState(NO_GEO);
  const [zoneList, setZoneList] = useState(NO_GEO);
  useEffect(() => {
    if (!scopeCountryKey) return;
    let live = true;
    fetchDestinations(scopeCountryKey.split(','))
      .then((d) => { if (live) setCityList({ key: scopeCountryKey, list: d }); })
      .catch(() => { if (live) setCityList({ key: scopeCountryKey, list: [] }); });
    return () => { live = false; };
  }, [scopeCountryKey]);
  useEffect(() => {
    if (!scopeZoneKey || !scopeCityKey) return;
    let live = true;
    fetchZones(scopeCityKey.split(','))
      .then((z) => { if (live) setZoneList({ key: scopeCityKey, list: z }); })
      .catch(() => { if (live) setZoneList({ key: scopeCityKey, list: [] }); });
    return () => { live = false; };
  }, [scopeCityKey, scopeZoneKey]);
  const scopeCities = cityList.key === scopeCountryKey ? cityList.list : NO_GEO.list;
  const scopeZones  = zoneList.key === scopeCityKey    ? zoneList.list : NO_GEO.list;
  // Destinations without package prices because their flight data is incomplete, that the
  // traveller PICKED themselves, by name (Levent, 16 Dec 2026). One reached through a country, a
  // holiday type or the default search is not named: the other results answer that search. Never
  // a code: a destination picked alone is named by the search's own label, and one whose name is
  // not loaded makes the message general ("your chosen destination").
  const askedUnknown = useMemo(
    () => pkgUnknown.filter((d) => pickedScope.destinations.includes(d)),
    [pkgUnknown, pickedScope]
  );
  const askedUnknownNames = useMemo(() => askedUnknown
    .map((d) => scopeCities.find((c) => c.code === d)?.name
      || (pickedScope.destinations.length === 1 && !urlHolidayType ? urlLabel : ''))
    .filter(Boolean), [askedUnknown, pickedScope, scopeCities, urlLabel, urlHolidayType]);
  // WHAT IS SEARCHED: a city picked inside a country NARROWS that country (Turkey + Istanbul =
  // Istanbul), as the heading already reads it (utils/scopeLeaves). The admin adds countries and
  // cities together, so sent as they are, "Istanbul" priced all of Turkey (Levent 23 Oct: Fethiye
  // and Izmir hotels under Istanbul, five Turkish arrival airports). Waits for the country's city
  // list, which says which country a city is in.
  const narrowReady = !(scope.countries.length && scope.destinations.length) || cityList.key === scopeCountryKey;
  const searchScope = useMemo(() => {
    if (!scope.countries.length || !scope.destinations.length) return scope;
    return { ...scope, countries: scopeLeaves(scope, scopeCities).countries };
  }, [scope, scopeCities]);
  // A city picked from a menu arrives without its country (?destinations=BCN). The Where filter
  // shows that country ticked too, as a country picked from a menu already does (Levent 28 Oct).
  // Display only: the search stays the city, so no second search runs.
  const [cityCountries, setCityCountries] = useState({ key: '', list: [] });
  const cityOnlyKey = !pickedScope.countries.length ? pickedScope.destinations.join(',') : '';
  useEffect(() => {
    if (!cityOnlyKey) return;
    let live = true;
    fetchDestinationCountries(cityOnlyKey.split(','))
      .then((d) => { if (live) setCityCountries({ key: cityOnlyKey, list: d }); })
      .catch(() => { /* the filter keeps showing just the city */ });
    return () => { live = false; };
  }, [cityOnlyKey]);
  const pickerValue = useMemo(() => {
    if (!cityOnlyKey || cityCountries.key !== cityOnlyKey) return pickedScope;
    const countries = [...new Set(cityCountries.list.map((d) => d.countryCode).filter(Boolean))];
    return countries.length ? { ...pickedScope, countries } : pickedScope;
  }, [pickedScope, cityOnlyKey, cityCountries]);
  const searchScopeKey = `${searchScope.countries.join(',')}|${searchScope.destinations.join(',')}|${searchScope.zones.join(',')}`;

  // "Flying to" options, fetched ONCE on mount and scoped afterwards in `arrivalOptions`.
  //
  // This deliberately does NOT key on the country: most searches arrive scoped by
  // DESTINATION only ("?destination=AYT" from the hero), which leaves `scope.countries`
  // empty — a country-keyed fetch never fired for them and the filter simply never appeared.
  // The whole list is ~10 rows and the endpoint caches for 10 minutes, so fetching it once
  // and filtering client-side is both cheaper and impossible to get wrong.
  useEffect(() => {
    let live = true;
    const ctrl = new AbortController();
    fetchArrivalAirports([], { signal: ctrl.signal })
      .then((a) => { if (live) setArrivalAirports(a); })
      // A failed lookup hides the filter rather than showing a stale one; the rest of the
      // search is unaffected.
      .catch(() => { if (live) setArrivalAirports([]); });
    return () => { live = false; ctrl.abort(); };
  }, []);

  // Only offer airports whose destinations are actually inside the current scope. Searching
  // "Bodrum" must not offer Dalaman just because both are Turkish — picking it could only
  // ever return nothing.
  const scopeDestSet = useMemo(
    () => new Set(scope.destinations.length ? scope.destinations : (priceScope?.destinations ?? [])),
    [scope.destinations, priceScope]
  );

  // Flight + Hotel: the departure and arrival airports with at least one valid package for this
  // scope and these dates (admin /feasibility, every package rule). Only these are offered: an
  // airport with no package here (Gazipasa: connections only; Eindhoven: no flight to Antalya)
  // could only ever answer "No results". Unknown (loading, failed): nothing is hidden.
  const pkgDated = !!params.get('checkIn');
  const pkgNights = nightsBetween(fetchParams.checkIn, fetchParams.checkOut);
  const pkgAirports = usePackageAirports({
    enabled: filters.transport === 'package',
    destinations: [...scopeDestSet],
    from: pkgDated ? isoAddDays(fetchParams.checkIn, -urlFlex) : null,
    to: pkgDated ? isoAddDays(fetchParams.checkIn, urlFlex) : null,
    travelDays: pkgDated && pkgNights ? pkgNights + 1 : null,
    adults: fetchParams.adults, children: fetchParams.children, childAges: fetchParams.childAges ?? childAges,
  });

  // UI-01 (Ch1 §7, §9A): the departure dates this search can actually fly, so the calendar can
  // grey the ones it cannot. Asked with the same destinations as the airport question above,
  // independently of it.
  //
  // We look a quarter ahead rather than the full twelve months: the endpoint takes 31 days per
  // request, and a year would be twelve requests every time the panel opens. Days past the window
  // were never judged, and makeIsUnavailable leaves them selectable.
  const pkgDateFrom = earliestCheckInISO();
  const pkgDates = usePackageDepartureDates({
    // Asked with the scope's destinations, so it no longer waits for the airport question to
    // come back first. That gate also meant a search wide enough to pass ten arrival airports
    // greyed nothing at all; the limit is sixty destinations now.
    enabled: filters.transport === 'package',
    destinations: [...scopeDestSet],
    from: pkgDateFrom,
    to: isoAddDays(pkgDateFrom, DEPARTURE_LOOKAHEAD_DAYS),
    // Only when the traveller has fixed an exact length. A duration BAND (6-10 days) must not be
    // narrowed to one number here, or days that fly at 7 nights get greyed because 9 does not.
    travelDays: pkgDated && pkgNights ? pkgNights + 1 : null,
    adults: fetchParams.adults, children: fetchParams.children, childAges: fetchParams.childAges ?? childAges,
  });
  const pkgSummary = useMemo(() => departureSummary(pkgDates.dates), [pkgDates.dates]);
  const departureUnavailable = useMemo(
    () => makeIsUnavailable(pkgDates.dates, urlFlex, pkgDates.range),
    [pkgDates.dates, pkgDates.range, urlFlex]
  );
  // Both lists reach AirportList in ONE shape, so the component never has to know which end
  // of the flight it is drawing. The departure registry calls the flag `country` and the admin's
  // arrival rows call it `flag`; the city is what a traveller recognises, the airport's own name
  // is the confirmation under it.
  // Results-page strictness (Ch 1 §9A, ResultFacetFeasibility): an airport is offered when it has a
  // valid package round trip (feasibility) and, once the package answers are complete, at least
  // one hotel left under the other filters has a package through it. Unknown hides nothing.
  // An airport a loaded card is priced from is proven by that card: always offered, whatever the
  // airport checks answered (7 Oct 2026: cards "from Keulen" under an empty airport list).
  const pricedAirports = useMemo(() => {
    const origins = new Set();
    const arrivals = new Set();
    for (const h of allHotels) {
      const pk = h.pkg;
      if (!pk) continue;
      for (const o of pk.origins?.length ? pk.origins : [pk.departureAirport]) if (o) origins.add(o);
      for (const a of pk.arrivals?.length ? pk.arrivals : [pk.arrivalAirport]) if (a) arrivals.add(a);
    }
    return { origins, arrivals };
  }, [allHotels]);
  const packageOrigin = (code) => pricedAirports.origins.has(code)
    || ((!pkgAirports.origins || pkgAirports.origins.has(code)) && (!pkgProven.origins || pkgProven.origins.has(code)));
  const packageArrival = (code) => pricedAirports.arrivals.has(code)
    || ((!pkgAirports.arrivals || pkgAirports.arrivals[code]?.trips > 0) && (!pkgProven.arrivals || pkgProven.arrivals.has(code)));
  const choiceGoneNote = t('filters.airportChoiceGone', 'Not available for this search. Untick it or choose another airport.');
  const departureRows = useMemo(
    () => [...popularAirports, ...otherAirports]
      // Flight + Hotel: only airports with a package here. A chosen one always stays: when it no
      // longer works it says so, and only the traveller unticks it (never replaced silently).
      .filter((a) => packageOrigin(a.code) || filters.origins.includes(a.code))
      .map((a) => {
        const gone = filters.transport === 'package' && filters.origins.includes(a.code) && !packageOrigin(a.code);
        return {
          code: a.code, city: localLabel(a.city || a.label), label: a.label, countryIso: a.countryIso || '',
          // Proven to have no flight to the one arrival airport picked: shown, greyed, with why.
          unavailable: gone || departureAvailable?.[a.code] === false,
          reason: gone ? choiceGoneNote : undefined,
        };
      }),
    // packageOrigin reads pkgAirports.origins and pkgProven.origins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [popularAirports, otherAirports, departureAvailable, pkgAirports.origins, pkgProven.origins, pricedAirports, filters.origins, filters.transport, choiceGoneNote]
  );

  // The departure airports a package search prices from (spec 3.2, 3.6). The chosen ones that
  // are still on the dashboard's active list; with none chosen (No preference), every active
  // airport the flight cache has not proven to have no flight.
  const activeOrigins = useMemo(() => {
    const known = new Set(departureRows.map((a) => a.code));
    return filters.origins.filter((c) => known.has(c));
  }, [filters.origins, departureRows]);
  const noOriginPreference = activeOrigins.length === 0;
  const toggleOriginFilter = (code) => setFilter('origins', activeOrigins.includes(code)
    ? activeOrigins.filter((c) => c !== code)
    : [...activeOrigins, code]);

  /**
   * UI-06 (Ch1 §9A, Ch3 §4A): a Where pick held back while we check it against the ticked
   * departure airports, asked with exactly the inputs `pkgAirports` above uses, so the panel's
   * answer is the one the airport list would give once the pick lands.
   *
   * Asked with ONE airport ticked as well as several, unlike the homepage. There, UI-05 greys a
   * destination the single airport cannot reach before it can be picked; this picker has no
   * such greying, so without the question a lone Antwerp would take Antalya and then sit in
   * the list as "Not available for this search". With one airport the verdict is 'all', which
   * offers no removal: the destination is not taken until the airport changes.
   */
  const scopeClash = useAirportClash({
    selected: filters.transport === 'package' ? activeOrigins : [],
    query: {
      from: pkgDated ? isoAddDays(fetchParams.checkIn, -urlFlex) : null,
      to: pkgDated ? isoAddDays(fetchParams.checkIn, urlFlex) : null,
      travelDays: pkgDated && pkgNights ? pkgNights + 1 : null,
      adults: fetchParams.adults, children: fetchParams.children, childAges: fetchParams.childAges ?? childAges,
    },
  });

  const arrivalOptions = useMemo(() => {
    if (!arrivalAirports.length || !scopeDestSet.size) return [];
    return arrivalAirports
      .filter((a) => a.destinations.some((d) => scopeDestSet.has(d)))
      // Flight + Hotel: only arrival airports with a package here (a chosen one stays).
      .filter((a) => packageArrival(a.code) || filters.arrivals.includes(a.code));
    // packageArrival reads pkgAirports.arrivals and pkgProven.arrivals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arrivalAirports, scopeDestSet, pkgAirports.arrivals, pkgProven.arrivals, pricedAirports, filters.arrivals]);

  // No more "holiday type follows the cities" (23 Oct): Levent, 18 Nov 2026 — never replace or
  // clear a traveller's selection. A ticked Zonvakanties stays ticked on Athens; its count shows
  // what it matches there (0 if nothing), and the traveller changes it themselves.

  // THE WHERE FILTER'S NUMBERS. The search's own counts cover only what it searched, so once a city
  // is picked every other city would read 0. The country's numbers from before a city was picked
  // are kept for the others; a city covered by neither shows no number (ScopePicker).
  const countryCountsRef = useRef(new Map());
  const pickedCountryKey = pickedScope.countries.join(',');
  const pickedNoCity = !pickedScope.destinations.length && !pickedScope.zones.length;
  useEffect(() => {
    if (destCounts && pickedCountryKey && pickedNoCity) countryCountsRef.current.set(pickedCountryKey, destCounts);
  }, [destCounts, pickedCountryKey, pickedNoCity]);
  const pickerCounts = useMemo(() => {
    if (!destCounts) return null;
    const out = { ...(pickedNoCity ? {} : countryCountsRef.current.get(pickedCountryKey) || {}) };
    for (const d of priceScope?.destinations ?? []) out[d] = destCounts[d] ?? 0;
    for (const [d, n] of Object.entries(destCounts)) out[d] = n;
    return out;
  }, [destCounts, priceScope, pickedCountryKey, pickedNoCity]);

  // Arrival airports are a choice within ONE city (Levent 23 Oct): a whole country, or two
  // cities, shows no Arrival airport block. Read from what the traveller picked, not from the
  // search's own places (a holiday type searches many).
  const oneCityPicked = useMemo(() => {
    const l = scopeLeaves(pickedScope, scopeCities);
    const cities = new Set([...l.destinations, ...l.zones.map((z) => String(z).split(':')[0])]);
    return l.countries.length === 0 && cities.size === 1;
  }, [pickedScope, scopeCities]);
  const showArrivals = filters.transport === 'package' && oneCityPicked && arrivalOptions.length > 1;
  // A choice made for a city that is no longer the only one picked would narrow the search
  // from a block nobody can see: dropped.
  useEffect(() => {
    if (!oneCityPicked && filters.arrivals.length) setFilters((f) => ({ ...f, arrivals: [] }));
  }, [oneCityPicked, filters.arrivals.length]);

  const arrivalRows = useMemo(
    () => arrivalOptions.map((a) => ({
      code: a.code,
      // The same layout as the departure list: the airport's city in bold (the part of its own
      // name before the comma), its full name under it, the code on the right — "Alanya /
      // Alanya, Gazipasa Airport / GZP". Not the destinations it serves ("Turkse Riviera",
      // "Kalkan, Kas, Turkse Riviera"), Levent 27 Oct 2026.
      city: localLabel(String(a.name || a.code).split(',')[0].trim()),
      label: a.name || '',
      places: a.cityNames?.length ? a.cityNames.join(', ') : '',
      countryIso: a.countryCode || '',
      ...(filters.transport === 'package' && filters.arrivals.includes(a.code) && !packageArrival(a.code)
        ? { unavailable: true, reason: choiceGoneNote } : {}),
    })),
    // packageArrival reads pkgAirports.arrivals and pkgProven.arrivals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arrivalOptions, filters.arrivals, filters.transport, pkgAirports.arrivals, pkgProven.arrivals, pricedAirports, choiceGoneNote]
  );


  // The destinations the chosen arrival airport narrows the search to, intersected with the
  // scope the traveller already picked. `null` = no arrival filter. An EMPTY array is
  // meaningful and distinct: the airport serves nothing inside this scope, so the search must
  // return nothing rather than silently widening back to the whole scope.
  const arrivalDestinations = useMemo(() => {
    /* UI-22 (Ch1 §12B.4): an arrival airport is a FLIGHT choice, so it narrows nothing in
       Hotel only.

       This already held before the line below existed, but only as a side effect: the airport
       list is fetched with `enabled: transport === 'package'`, so switching empties it, the
       lookup below finds no match and returns null. That is a true answer reached by accident.
       Give the hook a cache of its last result, which is an ordinary optimisation someone
       could add tomorrow, and the narrowing would quietly come back on a control the traveller
       can no longer see, because the Arrival airport block renders for a package only.

       So the rule is stated where the decision is made. The choice itself is KEPT in
       `applied.arrivals`, exactly as the departure airports are, so switching back restores
       what they picked: the spec asks for both halves, ignored for Hotel only and kept for the
       switch back. */
    if (applied.transport !== 'package') return null;
    if (!applied.arrivals.length) return null;
    const picked = arrivalAirports.filter((a) => applied.arrivals.includes(a.code));
    if (!picked.length) return null;                      // list not loaded yet — don't filter
    // The UNION: two airports mean "either will do", never "both at once", which would
    // intersect to nothing whenever they serve different cities.
    const served = [...new Set(picked.flatMap((a) => a.destinations || []))];
    if (!scopeDestSet.size) return served;
    return served.filter((d) => scopeDestSet.has(d));
  }, [applied.transport, applied.arrivals, arrivalAirports, scopeDestSet]);
  // Identity of the narrowing, for effect deps. `null` and `[]` are different states (no
  // filter vs. filter that matches nothing), so they must not collapse to the same key.
  const arrivalKey = arrivalDestinations === null ? '' : `arr:${arrivalDestinations.join(',')}`;
  // loadMore (the "Show more" button) reads the committed values through refs; without this,
  // page 2 would be built from whatever narrowing was in scope when the callback was created
  // and could silently widen the search between pages.
  const arrivalDestRef = useRef(arrivalDestinations);
  // Keyed on `arrivalKey`, not the array identity: the memo returns a fresh array every time
  // its inputs re-evaluate, which would make an identity dep fire on every render.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { arrivalDestRef.current = arrivalDestinations; }, [arrivalKey]);

  // ── FACETS RESOLUTION ──────────────────────────────────────────────────────────
  // When the scope OR the selected content facets change, ask the admin content API for the
  // facet counts + the matching hotelCodes (narrowed by the selected facets) + the matched
  // destinations. Sets `facets` (counts stay scope-level so options never vanish), `attrMap`
  // (for distance sorts) and `priceScope` (what the cache prices). Keyed on a STRING of the
  // content facets so it can't loop.
  const EMPTY_FACETS = { holiday: [], stars: [], facilities: [], activities: [], accommodation: [], kids: [], beachDistance: [], centreDistance: [], review: [] };
  const contentKey = [
    applied.themes.join(','), applied.stars.join(','), applied.facilities.join(','), applied.activities.join(','),
    applied.accommodation.join(','), applied.kids.join(','), applied.maxBeach, applied.maxCentre,
    applied.adultsOnly ? '1' : '', applied.minRating,
    applied.segments.join(','), applied.any, applied.excludeAdultsOnly ? '1' : '',
  ].join('|');
  // What this request actually needs back (the response is ~1 MB with both for a country
  // search, ~7 KB with neither):
  //   codes — only when a content facet is on; that is the only time the cache is restricted
  //           to a hotelCode set. A pinned ?hotelCode= supplies its own single code.
  //   attrs — only for a distance sort, the one thing computed client-side from them.
  // A ZONE scope must restrict the priced set, not just the facet counts: with hotelCodes left
  // null the cache prices the whole city, so picking the area "Side" would quietly return every
  // hotel in Antalya. The admin narrows the codes by the (destination, zone) pair for us.
  const needCodes = hasContentFacet(applied) || scope.zones.length > 0;
  const needAttrs = applied.sortBy === 'distance_beach' || applied.sortBy === 'distance_centre';
  // Split in two so pricing never waits for the sidebar: (A) below resolves only WHAT to price
  // (facets?counts=0 — the same calculation, minus the nine facet-count queries) and starts page 1;
  // (B) further down loads the sidebar's counts in parallel. The counts are scope-level, so (B)
  // does not re-run when a box is ticked.
  useEffect(() => {
    if (!hasScope) return;   // nothing to resolve; the page-1 effect handles the empty state
    if (scopeLoading || !narrowReady) return;   // places still loading (see searchScope)
    let live = true;
    const ctrl = new AbortController();
    const selected = {
      themes: applied.themes, stars: applied.stars,
      facilities: applied.facilities, activities: applied.activities,
      accommodation: applied.accommodation, kids: applied.kids,
      maxBeach: applied.maxBeach, maxCentre: applied.maxCentre,
      adultsOnly: applied.adultsOnly, minRating: applied.minRating,
      segments: applied.segments, any: applied.any, excludeAdultsOnly: applied.excludeAdultsOnly,
    };
    fetchFacets(searchScope, selected, { codes: needCodes, attrs: needAttrs, counts: false, signal: ctrl.signal })
      .then((r) => {
        if (!live) return;
        // An admin that predates counts=0 still sends the counts: use them rather than wait for (B).
        if (r.facets) { setFacets(r.facets); setFacetsStatus('ok'); }
        // Keep the previous map when this request didn't ask for attributes — clearing it
        // would drop the distances a still-open distance sort is ordering by.
        if (r.attributes) setAttrMap(r.attributes);
        else if (!needAttrs) setAttrMap({});
        const dests = (r.matchedDestinations && r.matchedDestinations.length)
          ? r.matchedDestinations
          : scope.destinations;                        // fallback if admin returned none
        setPriceScope({
          destinations: dests,
          // A specific hotel (typeahead) pins the result to just that hotel. Otherwise restrict
          // the cache to the resolved hotelCodes when a content facet is active, or when the
          // admin says this search must be priced by hotel (restrictToHotelCodes: Cyprus and
          // Noord-Cyprus, where three North Cyprus hotels are filed under Cyprus; admin geoMoves.js).
          hotelCodes: urlHotelCode ? [urlHotelCode] : ((needCodes || r.restrictToHotelCodes) ? (r.hotelCodes || []) : null),
          // Every search prices both sources. The empty search was external-only while a combined
          // search ran its slow half live; both are answered from the snapshots now.
          source: 'combined',
        });
      })
      .catch((err) => {
        // A superseded request was cancelled on purpose — not an error, and the newer one owns
        // the state now.
        if (!live || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
        setAttrMap({});
        // Admin down: still price the scope's explicit destinations (content facets can't apply).
        setPriceScope({
          destinations: scope.destinations,
          hotelCodes: urlHotelCode ? [urlHotelCode] : (needCodes ? [] : null),
          source: 'combined',
        });
      });
    return () => { live = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchScopeKey, narrowReady, scopeLoading, contentKey, urlHotelCode, needCodes, needAttrs]);

  // (B) The sidebar's facet counts. Scope-level ("what is in the searched area"), so they do not
  // depend on the ticked boxes and are fetched once per scope, in parallel with pricing.
  useEffect(() => {
    if (!hasScope) return;
    if (scopeLoading || !narrowReady) return;   // places still loading (see searchScope)
    let live = true;
    const ctrl = new AbortController();
    setFacetsStatus('loading');
    fetchFacets(searchScope, {}, { codes: false, attrs: false, signal: ctrl.signal })
      .then((r) => {
        if (!live) return;
        setFacets(r.facets || EMPTY_FACETS);
        setFacetsStatus('ok');
      })
      .catch((err) => {
        if (!live || err?.name === 'CanceledError' || err?.name === 'AbortError') return;
        setFacets(EMPTY_FACETS);
        setFacetsStatus('error');
      });
    return () => { live = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchScopeKey, narrowReady, scopeLoading]);

  // Refs so loadMore always sees latest values
  const fetchParamsRef = useRef(fetchParams);
  const childAgesRef   = useRef(childAges);
  const childDobsRef   = useRef(childDobs);
  const appliedRef     = useRef(applied);
  const priceScopeRef  = useRef(priceScope);
  useEffect(() => { fetchParamsRef.current = fetchParams; }, [fetchParams]);
  useEffect(() => { childAgesRef.current   = childAges; },   [childAges]);
  useEffect(() => { childDobsRef.current   = childDobs; },   [childDobs]);
  useEffect(() => { appliedRef.current     = applied; },     [applied]);
  useEffect(() => { priceScopeRef.current  = priceScope; },  [priceScope]);
  // NO DATE CHOSEN. The search runs on the default window (30 days out, a week), but that window
  // is not the traveller's choice: the summary says "Any date" and no date or length shows as
  // picked. Worked out once here because three things need the same answer: the package body
  // (which then asks the admin for its 12-month search), the Hotel Only week below, and the chips.
  const undatedSearch = !params.get('checkIn') && fetchParams.checkIn === defaultCheckIn && fetchParams.checkOut === defaultCheckOut;

  // Keep the search as it stands with this history entry, for a refresh and for Back.
  useEffect(() => {
    writeSearchState({
      fetchParams: {
        ...fetchParams,
        childAges: fetchParams.childAges ?? childAges,
        childDobs: fetchParams.childDobs ?? childDobs,
        occupancy: fetchParams.occupancy ?? initOccupancy,
      },
      filters,
      band: selectedBand?.label,
      undated: undatedSearch,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the party of the link is fixed per entry
  }, [location.key, fetchParams, filters, selectedBand, undatedSearch]);

  // HOTEL ONLY WITHOUT A DATE: price the destination's season, not the default week.
  //
  // Flight + Hotel asks the admin, which answers an undated search from its 12-month search and
  // so finds the season by itself. Hotel Only goes straight to the price cache for one named
  // week, and in winter that week is the two or three hotels a summer destination keeps open:
  // Bodrum All Inclusive showed ONE hotel in December and twenty-eight for the same party in
  // June (Levent, 14 Dec 2026). The admin names the week from the months its stored package
  // answers sit in, and names none at all whenever the near dates are good enough, so a
  // year-round destination keeps today's dates and the cheap week that comes with them.
  //
  // Only the REQUEST moves. `fetchParams` keeps the default dates, so the summary still says
  // "Any date", nothing shows as chosen, and each card still shows the stay it was priced for.
  const seasonKey = undatedSearch && applied.transport !== 'package'
    ? [...(priceScope?.destinations ?? [])].sort().join(',')
    : '';
  const [season, setSeason] = useState({ key: '', stay: null });
  useEffect(() => {
    if (!seasonKey) { setSeason({ key: '', stay: null }); return undefined; }
    let live = true;
    fetchUndatedStay(seasonKey.split(','))
      .then((stay) => { if (live) setSeason({ key: seasonKey, stay }); })
      .catch(() => { if (live) setSeason({ key: seasonKey, stay: null }); });   // keep the default week
    return () => { live = false; };
  }, [seasonKey]);
  // `undefined` while the answer is on its way: the page-1 fetch waits for it rather than
  // searching the default week and then searching again.
  const undatedStay = season.key === seasonKey ? season.stay : undefined;
  const undatedStayKey = undatedStay === undefined ? '?' : (undatedStay?.checkIn ?? '');
  // What every cache request is built from. The only difference from `fetchParams` is the week.
  const searchParams = undatedStay
    ? { ...fetchParams, checkIn: undatedStay.checkIn, checkOut: undatedStay.checkOut }
    : fetchParams;
  const searchParamsRef = useRef(searchParams);
  useEffect(() => { searchParamsRef.current = searchParams; }, [fetchParams, undatedStayKey]);   // eslint-disable-line react-hooks/exhaustive-deps

  // Only ever *raise* the slider ceiling, and only from a price-unfiltered response.
  const growCeiling = (amounts) => {
    if (!amounts.length) return;
    const rounded = Math.ceil(Math.max(...amounts) / PRICE_STEP) * PRICE_STEP;
    setPriceCeiling((prev) => Math.max(prev ?? 0, rounded, PRICE_STEP));
  };

  // Build the cheapest request. Returns { url, opts } for fetch(). Uses POST (JSON body) when
  // the hotelCodes set or the destination list would make the URL too long; else GET.
  // `over` overrides fields for the Travel-time count queries: { checkOut, pageSize }.
  const buildRequest = (fp, ps, ca, page, f, over = {}) => {
    const roomsCount = Math.max(1, parseInt(fp.rooms, 10) || 1);
    const maxA = fp.maxAdultsPerRoom   ?? String(Math.ceil((parseInt(fp.adults, 10)   || 1) / roomsCount));
    const maxC = fp.maxChildrenPerRoom ?? String(Math.ceil((parseInt(fp.children, 10) || 0) / roomsCount));

    // The arrival airport narrows the priced destinations to the ones it serves. Done HERE,
    // the one place every cache request is built, so page 1, load-more and the duration
    // counts can never disagree about what is being searched. Read through the ref so the
    // observer-driven load-more sees the CURRENT narrowing, not the one it closed over.
    const arrDests = arrivalDestRef.current;
    const destinations = arrDests
      ? ps.destinations.filter((d) => arrDests.includes(d))
      : ps.destinations;

    const body = {
      destinations,
      checkIn:            fp.checkIn,
      checkOut:           over.checkOut ?? fp.checkOut,
      adults:             fp.adults,
      children:           fp.children,
      rooms:              String(roomsCount),
      limit:              String(over.pageSize ?? PAGE_SIZE),
      pageSize:           String(over.pageSize ?? PAGE_SIZE),
      page:               String(page),
      // 'combined' searches BOTH the external cache (Hotelbeds) and the internal supplier
      // (Diana, over SOAP). Diana is the slow half: an 8-destination combined search measured
      // ~17s COLD and tripped the cache gateway's timeout → the 502 on the empty-search
      // landing. The landing is a "popular deals" teaser, so it uses the external cache only
      // (~2s, reliable); a real, place-specific search keeps 'combined' for full coverage.
      source:             ps.source || 'combined',
      maxAdultsPerRoom:   maxA,
      maxChildrenPerRoom: maxC,
    };
    // Several rooms: the exact split per room (one room needs none, and leaving it out keeps the
    // default search on the cache entry the warmers fill).
    if (roomsCount > 1 && /^\d+-\d+(,\d+-\d+)*$/.test(fp.occupancy || '') && fp.occupancy.split(',').length === roomsCount) {
      body.occupancy = fp.occupancy;
    }
    const ages = fp.childAges || ca;
    if (ages) body.childAges = ages;

    if (f.boards.length)    body.boards    = f.boards;
    if (f.promos?.length)   body.offers    = f.promos;
    if (f.roomFeatures?.length) body.roomFeatures = f.roomFeatures;

    const min = f.minPrice === '' ? null : Number(f.minPrice);
    const max = f.maxPrice === '' ? null : Number(f.maxPrice);
    if (Number.isFinite(min) && min > 0)  body.minPrice = String(min);
    if (Number.isFinite(max) && max > 0 && !(min != null && max < min)) body.maxPrice = String(max);
    if (f.priceBasis !== 'total') body.priceBasis = f.priceBasis;
    // Page 1: also the hotels per board / offer, for the Holiday Themes counts (not for the
    // travel-time counts, which only need a number).
    if (page === 1 && !over.checkOut && !over.noFacetHotels) body.facetHotels = '1';
    if (f.refundable !== 'any')   body.refundable = f.refundable;
    if (f.sortBy === 'price_desc') body.sortBy = 'price_desc';
    // "Recommended": the stable random order of this session (Ch 1 §2). The cache applies it only
    // when switched on (RESULTS_RANDOM_HOTEL_ONLY); off, it answers in price order as before.
    // Same place as in the warmer (utils/warmSearches.js), so both still send the same search.
    // A name, star or distance sort too: that search prices every hotel and names them all, which
    // the order over the whole search needs (rankSearch); price order prices only the first page.
    else if (f.sortBy === 'recommended' || isContentSort(f.sortBy)) { body.sortBy = 'random'; body.resultRandomSeed = resultSeed(); }
    // Pages 2+ of a random-order search: cut from page 1's result snapshot.
    if (over.searchQueryId) body.searchQueryId = over.searchQueryId;
    if (f.transport === 'package') body.searchType = 'PACKAGE';
    // Hotel only: priced as SUNSKY sells a hotel alone — with the Margin Menu's Hotel Only margin
    // (the cache adds it only on this request; a package takes its margin in the admin).
    else body.sell = 'hotel';

    // Content-filter hand-off. An empty resolved set means "facets selected but nothing matched"
    // → send a sentinel so the cache returns nothing (rather than the whole scope). null = no
    // content filter → omitted.
    if (Array.isArray(ps.hotelCodes)) {
      body.hotelCodes = ps.hotelCodes.length ? ps.hotelCodes : ['__none__'];
    }

    // The arrival airport served nothing inside this scope. The cache REQUIRES at least one
    // destination, so an empty list would 400 and read as a broken search; the sentinel makes
    // it return nothing, which is the honest answer. Destinations are restored to the scope so
    // the request is still valid — `hotelCodes: ['__none__']` is what empties it.
    if (arrDests && destinations.length === 0) {
      body.destinations = ps.destinations;
      body.hotelCodes   = ['__none__'];
    }

    const codeCount = Array.isArray(body.hotelCodes) ? body.hotelCodes.length : 0;
    const usePost = codeCount > LARGE_CODES || body.destinations.length > MANY_DESTINATIONS;
    if (usePost) {
      return {
        url: `${CONTRACTS_API}/contracts/cheapest`,
        opts: { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
      };
    }
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) qs.set(k, Array.isArray(v) ? v.join(',') : v);
    return { url: `${CONTRACTS_API}/contracts/cheapest?${qs.toString()}`, opts: {} };
  };

  const mapContract = (c, label) => {
    // The cache returns `boardCode` on external results but `board` on internal ones.
    const bc = (c.boardCode ?? c.board ?? '') || '';
    return {
      id:           c.hotelCode,
      hotelCode:    c.hotelCode,
      // No "Hotel {code}" stand-in: the price cache carries codes only, and a code flashed on the
      // card until /hotels/bulk answered (7 Oct 2026). Without a name the card shows its name
      // skeleton; the real name comes from the info record.
      name:         c.hotelName ?? null,
      stars:        null,
      // Codes only — the words are resolved at render so they follow the language switch.
      boardCode:    bc,
      roomType:     c.roomType,
      characteristic: c.characteristic,
      classification: c.classification,
      refundable:   c.refundable,
      contractName: c.contractName,
      totalAmount:  c.totalAmount,
      perPerson:    c.perPerson,
      currency:     c.currency,
      nightlyBreakdown: c.nightlyBreakdown || [],
      // Taxes payable at the hotel, not in totalAmount (internal contracts only, UI-09).
      localCost:    localCostOfCacheRow(c),
      // Offers inside THIS price for this party (internal contracts): the card's labels.
      promos:       Array.isArray(c.offers) ? c.offers : [],
      // What the value-added extra is (VALUE_ADDED), by name: shown under the labels.
      extras:       extrasOf(c.extras),
      badge:        null,
      img:          null,
      loc:          label,
    };
  };

  // Scope label for the hero. Default (empty) search → "Popular destinations";
  // a single place → its name; otherwise "N places".
  //
  // Counts LEAVES, like the picker's badge: ticking Antalya inside Turkey keeps Turkey in the
  // scope, and picking the area "Side" keeps Antalya — one narrowed search, not two or three
  // places (utils/scopeLeaves). Names come from the cascade lists, falling back to the raw
  // code while they load, since a code still beats a blank hero.
  const scopeLabel = useMemo(() => {
    if (usingDefaultScope) {
      return allDestinations === DEFAULT_DESTINATIONS
        ? t('hero.popularDestinations', 'Popular destinations')
        : t('hero.allDestinations', 'All destinations');
    }
    if (urlLabel) return localLabel(urlLabel);
    const countryNames = countryOptions.reduce(
      (m, c) => { m[c.code] = geoCountryName(c.code, i18nInstance.language, c.name); return m; },
      {}
    );
    const cityName = scopeCities.reduce((m, c) => { m[c.code] = c.name; return m; }, {});
    const zoneName = scopeZones.reduce((m, z) => { m[zoneKey(z)] = z.name; return m; }, {});
    const leaves = scopeLeaves(scope, scopeCities);
    const parts = [
      ...leaves.countries.map((c) => countryNames[c] || c),
      ...leaves.destinations.map((d) => cityName[d] || d),
      ...leaves.zones.map((z) => zoneName[z] || cityName[String(z).split(':')[0]] || z),
    ];
    if (parts.length === 0) return '';
    if (parts.length === 1) return parts[0];
    return t('hero.places', { count: parts.length, defaultValue: '{{count}} places' });
  }, [usingDefaultScope, allDestinations, urlLabel, scope, countryOptions, scopeCities, scopeZones, t, i18nInstance.language]);

  // Geo Data's own country names by code, for the hotel cards: a card knows only its ISO code,
  // and on a Dutch page the country must read as the dashboard names it (geoCountryName).
  const geoCountryNames = useMemo(() => {
    const m = new Map();
    for (const c of countryOptions) {
      if (!c?.name) continue;
      for (const k of [c.code, c.isoCode]) if (k) m.set(String(k).toUpperCase(), c.name);
    }
    return m;
  }, [countryOptions]);

  /**
   * The ONE place this search is scoped to, or '' when it is not one place (§5, UI-08).
   *
   * `scopeLabel` above cannot answer this: it also returns "All destinations" for the default
   * scope and "3 places" for a multi-scope, and neither belongs after the word "in". The count
   * reads "624 holidays in Turkey" only when the search genuinely has a Turkey to name, and
   * "3,842 holidays found" otherwise. The branches mirror the memo above so the two can only
   * disagree if both are changed.
   */
  const scopeOnePlace = useMemo(() => {
    if (usingDefaultScope) return '';
    if (urlHolidayType && !pickedScope.countries.length && !pickedScope.destinations.length) return '';
    if (urlLabel) return localLabel(urlLabel);
    const leaves = scopeLeaves(scope, scopeCities);
    const n = leaves.countries.length + leaves.destinations.length + leaves.zones.length;
    return n === 1 ? scopeLabel : '';
  }, [usingDefaultScope, urlLabel, scope, scopeCities, scopeLabel, urlHolidayType, pickedScope]);

  /**
   * What the marketing layer is told about this search (Tracking Master §9).
   *
   * COUNTRY AND DESTINATION ARE SENT ONLY WHEN THE SEARCH HAS EXACTLY ONE. A scope of
   * "Turkey + Greece", or of three cities, has no single destination, and §18 forbids
   * inventing one; picking the first would quietly attribute a multi-country search to
   * whichever place happened to sort first.
   *
   * Names, not codes, and resolved in ENGLISH rather than the visitor's language. §7 requires
   * one canonical analytics value per place - if this followed `i18nInstance.language` the
   * same country would arrive as both "Turkey" and "Turkije" depending on who searched.
   *
   * `duration` comes from SUNSKY's own duration helpers, which differ by product: travel days
   * for a package, stay days for hotel only (§5 forbids the marketing layer calculating its
   * own).
   */
  const searchTracking = useMemo(() => {
    const leaves = scopeLeaves(scope, scopeCities);
    const oneCountry = leaves.countries.length === 1 && !leaves.destinations.length && !leaves.zones.length
      ? leaves.countries[0] : null;
    const oneDest = leaves.destinations.length === 1 && !leaves.countries.length && !leaves.zones.length
      ? leaves.destinations[0] : null;
    const isPackage = applied.transport === 'package';
    const { checkIn, checkOut } = fetchParams;

    return {
      transport: applied.transport,
      country: oneCountry ? countryName(oneCountry, 'en', oneCountry) : null,
      destination: oneDest
        ? (scopeCities.find((c) => c.code === oneDest)?.name || oneDest)
        : null,
      departureDate: checkIn,
      // Only when the traveller picked exactly one. Empty means "no preference" (every active
      // airport), which is not a departure airport and must not be reported as one.
      departureAirport: isPackage && applied.origins?.length === 1 ? applied.origins[0] : null,
      duration: checkIn && checkOut
        ? (isPackage ? packageTravelDays(checkIn, checkOut) : stayDays(checkIn, checkOut))
        : null,
      adults: fetchParams.adults,
      children: fetchParams.children,
      board: applied.boards?.length === 1 ? applied.boards[0] : null,
      // Everything else that narrows the result universe. Sort order is deliberately absent:
      // §9 rules it out as a search trigger, and this string is what decides whether a new
      // `search` event fires.
      filterSignature: JSON.stringify([
        fetchParams.rooms, applied.themes, applied.stars, applied.facilities, applied.activities,
        applied.accommodation, applied.kids, applied.arrivals, applied.origins,
        applied.minPrice, applied.maxPrice, applied.priceBasis, applied.refundable,
        applied.maxBeach, applied.maxCentre, applied.minRating, applied.adultsOnly,
        applied.segments, applied.any, applied.excludeAdultsOnly, applied.promos,
        ...(applied.roomFeatures?.length ? [applied.roomFeatures] : []),
      ]),
    };
  }, [scope, scopeCities, applied, fetchParams]);

  // "A different search" (vs. a different filter): scope or head-counts/dates changed.
  const searchKey = `${scopeKey}|${fetchParams.checkIn}|${fetchParams.checkOut}|${fetchParams.adults}|${fetchParams.children}|${fetchParams.rooms}|${fetchParams.childAges ?? childAges}|${fetchParams.occupancy || ''}`;
  const prevSearchKeyRef = useRef(null);
  // The last search reported to GA4. Separate from `prevSearchKeyRef`, which tracks "is this
  // a new search or a filter change" for the UI's loading state: a committed filter change IS
  // a new search as far as §9 is concerned, but a re-sort is not.
  const lastSearchSigRef = useRef(null);

  // A price bound is only meaningful for the search it was chosen in. Clear it on a search change
  // (adjusting state during render — React's documented pattern for reacting to changed inputs).
  const [priceSearchKey, setPriceSearchKey] = useState(searchKey);
  if (priceSearchKey !== searchKey) {
    setPriceSearchKey(searchKey);
    if (filters.minPrice !== '' || filters.maxPrice !== '') {
      const cleared = { ...filters, minPrice: '', maxPrice: '' };
      setFilters(cleared);
      setApplied(withHolidayThemes(cleared, themeRules));
    }
  }

  // Monotonic request id — a slow response from an earlier state must never overwrite a newer one.
  const reqIdRef = useRef(0);

  // Price-scope key so the fetch effect re-runs when the resolved scope changes.
  const priceScopeKey = priceScope
    ? `${priceScope.destinations.join(',')}|${priceScope.hotelCodes ? priceScope.hotelCodes.length + ':' + priceScope.hotelCodes.slice(0, 3).join(',') : 'all'}`
    : null;

  // ── The sidebar counts over the results (Flight + Hotel and Hotel Only) ─────────────────
  // The search the counts belong to, without the content boxes: a box ticked in an "either"
  // group (themes, stars, accommodation type, rating, distance) keeps that group's numbers from
  // before, so 4★ still shows its count after 5★ is ticked.
  const offerBaseKey = `${searchKey}|${applied.transport}|${(applied.origins || []).join(',')}|${(applied.boards || []).join(',')}|${(applied.arrivals || []).join(',')}`;
  useEffect(() => {
    if (!offerCodes) return;
    let live = true;
    axiosInstance.post('/hotel-filters/facets/offers', {
      ...searchScope, hotelCodes: offerCodes.codes,
      // Holiday Themes: the active themes with holidays among these hotels, and Adults only's count.
      withThemes: true,
      ...(offerCodes.boardHotels ? { boardHotels: offerCodes.boardHotels } : {}),
      ...(offerCodes.offerHotels ? { offerHotels: offerCodes.offerHotels } : {}),
    })
      .then((r) => {
        const data = r?.data?.data;
        const next = data?.facets && {
          ...data.facets,
          hthemes: Array.isArray(data.themes) ? data.themes : [],
          adultsOnlyCount: Number.isFinite(data.adultsOnly) ? data.adultsOnly : null,
        };
        if (!live || !next) return;
        setOfferFacets((prev) => {
          const keep = prev?.key === offerBaseKey ? prev.facets : null;
          const sticky = {
            holiday: applied.themes, stars: applied.stars, accommodation: applied.accommodation,
            review: applied.minRating ? [applied.minRating] : [], beachDistance: applied.maxBeach ? [1] : [], centreDistance: applied.maxCentre ? [1] : [],
          };
          const out = { ...next };
          if (keep) for (const [group, ticked] of Object.entries(sticky)) if (ticked?.length && keep[group]) out[group] = keep[group];
          return { key: offerBaseKey, facets: out };
        });
      })
      .catch(() => { /* the catalogue counts stay */ });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerCodes]);
  // A new search (place, dates, party, product): counts from an earlier one are never shown.
  useEffect(() => { setOfferFacets((prev) => (prev && prev.key !== offerBaseKey && !offerCodes ? null : prev)); }, [offerBaseKey, offerCodes]);

  // ── Holiday Types counts while types are ticked (Levent, 18 Nov 2026) ───────────────────
  // Holiday Types are OR: a type's count is the hotels it would ADD — this search with every other
  // filter, but WITHOUT the types filter (Stedentrips never counts hotels that are only
  // Zonvakanties, and does not shrink to the overlap with a ticked Zonvakanties). The results on
  // screen are already narrowed by the ticked types, so the same search is asked once more
  // without them, for its hotel list only, and the types are counted over that list. Same page size
  // as the page itself: for one destination the cache prices as many hotels as the page asks.
  const typeCountKey = applied.themes.length ? JSON.stringify([searchKey, { ...applied, themes: [] }]) : null;
  const [typeCounts, setTypeCounts] = useState(null);   // { key, holiday }
  useEffect(() => {
    if (!typeCountKey || !page1Done || page1Done.reqId !== reqIdRef.current || !hasScope) return undefined;
    let live = true;
    const ctrl = new AbortController();
    const sel = { ...applied, themes: [] };
    (async () => {
      const needCodes2 = hasContentFacet(sel) || scope.zones.length > 0;
      const content = {
        themes: [], stars: sel.stars, facilities: sel.facilities, activities: sel.activities,
        accommodation: sel.accommodation, kids: sel.kids, maxBeach: sel.maxBeach, maxCentre: sel.maxCentre,
        adultsOnly: sel.adultsOnly, minRating: sel.minRating, segments: sel.segments, any: sel.any,
        excludeAdultsOnly: sel.excludeAdultsOnly,
      };
      const r = await fetchFacets(searchScope, content, { codes: needCodes2, attrs: false, counts: false, signal: ctrl.signal });
      const hotelCodes = urlHotelCode ? [urlHotelCode] : ((needCodes2 || r.restrictToHotelCodes) ? (r.hotelCodes || []) : null);
      const dests = (r.matchedDestinations && r.matchedDestinations.length) ? r.matchedDestinations : scope.destinations;
      let codes = [];
      if (applied.transport === 'package') {
        const pk = pkgRef.current;
        const groups = chunkDestinations(dests, chunkSizeFor(pk.body || {}));
        const answers = await Promise.all(groups.map((d) => fetchPackages(
          { ...pk.body, ...(hotelCodes ? { hotelCodes } : { hotelCodes: undefined }), destinations: d, page: 1 },
          { signal: ctrl.signal },
        ).catch(() => null)));
        if (answers.some((a) => !Array.isArray(a?.resultHotelCodes))) return;   // incomplete: keep what is shown
        codes = [...new Set(answers.flatMap((a) => a.resultHotelCodes))];
      } else {
        const { url, opts } = buildRequest(searchParams, { ...priceScope, destinations: dests, hotelCodes }, childAges, 1, sel, { noFacetHotels: true });
        const res = await fetch(url, { ...opts, signal: ctrl.signal });
        const data = await res.json();
        if (!Array.isArray(data?.resultHotelCodes)) return;
        codes = data.resultHotelCodes;
      }
      const f = await axiosInstance.post('/hotel-filters/facets/offers', { ...searchScope, hotelCodes: codes }, { signal: ctrl.signal });
      const holiday = f?.data?.data?.facets?.holiday;
      if (live && Array.isArray(holiday)) setTypeCounts({ key: typeCountKey, holiday });
    })().catch(() => { /* the counts shown stay */ });
    return () => { live = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeCountKey, page1Done]);
  const facets = offerFacets && offerFacets.key === offerBaseKey ? offerFacets.facets : scopeFacetsRaw;
  // Holiday Themes: the counted list, plus any ticked theme it no longer names (name from the theme
  // list, no count) so the traveller can always untick it.
  const hthemeItems = (() => {
    const list = Array.isArray(facets.hthemes) ? facets.hthemes : [];
    // Its count is known to be 0 once the list has loaded (Levent: keep it visible and removable).
    const missing = (filters.hthemes || []).filter((id) => !list.some((x) => x.id === id))
      // A theme without a rule (Last Minutes) filters nothing itself: no count, not a false (0).
      .map((id) => ({ id, name: (themeList || []).find((x) => Number(x.id) === id)?.name, hotels: Array.isArray(facets.hthemes) && themeRules.get(id) !== null ? 0 : null }))
      .filter((x) => x.name);
    return [...list, ...missing];
  })();
  // "Holiday Types" lists HOLIDAY TYPES only (Zonvakanties, Stedentrips, …; Levent 17-18 Nov
  // 2026); the themes are their own group above. One still shows while ticked, so it can be
  // unticked. No category (an admin from before 18 Nov): a holiday type, as the facet always was.
  // Counts: while types are ticked, those of the search without the types filter (typeCounts, OR);
  // otherwise the results' own. A ticked type the counts no longer name stays, at 0.
  const typeSource = typeCounts && typeCounts.key === typeCountKey ? typeCounts.holiday : (facets.holiday || []);
  const themeFacets = (() => {
    const list = typeSource.filter((h) => (h.category ?? 'Holiday') === 'Holiday' || filters.themes.includes(h.id));
    const missing = filters.themes.filter((id) => !list.some((h) => h.id === id))
      .map((id) => ({ id, name: (themeList || []).find((x) => Number(x.id) === id)?.name, hotels: 0 }))
      .filter((x) => x.name);
    return [...list, ...missing];
  })();

  // ── "Incl. flight": show the package groups that have answered ──────────────────────────
  // Every group is asked at once (PACKAGE_CONCURRENCY at a time) and the list fills in as each
  // answers, so a country is not as slow as its slowest destination. Sorted as one list.
  const showPackages = (reqId) => {
    const pk = pkgRef.current;
    if (pk.reqId !== reqId || reqId !== reqIdRef.current) return;
    const sortBy = appliedRef.current.sortBy;
    const merged = mergePackages(pk.groups, sortBy);
    const pending = pk.groups.some((g) => !g.done);
    const more = merged.length > pk.shown || pk.groups.some((g) => g.hasMore);
    // A name, star or distance sort whose hotels are not all loaded: ordered over the whole search
    // once every group has answered. Until then the loaded ones show, sorted among themselves.
    const answered = pk.groups.filter((g) => Array.isArray(g.resultCodes));
    const allCodes = isContentSort(sortBy) && !pending ? [...new Set(answered.flatMap((g) => g.resultCodes.map(String)))] : [];
    const toRank = allCodes.length > merged.length && !pk.ranking;
    if (!toRank) {
      setAllHotels(merged.slice(0, pk.shown).map((p) => mapPackage(p, scopeLabel)));
      setHasMore(more || pending);
    } else {
      pk.ranking = true;
      answered.forEach((g) => { g.codeSet = new Set(g.resultCodes.map(String)); });
      rankSearch({
        reqId, codes: allCodes, cards: merged.map((p) => mapPackage(p, scopeLabel)),
        ask: askPackages(pk, pk.signal), signal: pk.signal,
      })
        .catch((err) => {
          if (pk.signal?.aborted || reqId !== reqIdRef.current) return;
          console.warn('[Results] the order over the whole search is not available:', err?.message);
          setAllHotels(merged.slice(0, pk.shown).map((p) => mapPackage(p, scopeLabel)));
          setHasMore(more);
        })
        .finally(() => {
          if (reqId !== reqIdRef.current) return;
          setLoading(false); setFiltering(false); setPendingSearch(false);
        });
    }
    // The price slider's range, on the same basis as the filter (package total or p.p.).
    const f = appliedRef.current;
    // The whole answer's range (page 1 of each group), not just the packages loaded so far:
    // the slider ran to €10,300 while the results went to €1,439 (Levent 23 Oct).
    const ranges = pk.groups.map((g) => g.priceRange).filter(Boolean);
    const whole = !pending && ranges.length === pk.groups.length && f.priceBasis !== 'perPerson'
      ? { min: Math.min(...ranges.map((r) => r.min)), max: Math.max(...ranges.map((r) => r.max)) } : null;
    if (f.minPrice === '' && f.maxPrice === '') {
      if (whole) {
        setPkgPriceRange(whole);
        setPriceCeiling(Math.max(PRICE_STEP, Math.ceil(whole.max / PRICE_STEP) * PRICE_STEP));
      } else {
        growCeiling(merged.map((p) => (f.priceBasis === 'perPerson' ? p.pricePerPerson : p.sunskyPayableTotalRounded)).filter((n) => Number.isFinite(n)));
      }
    }
    setBoardFacets(mergeBoardFacets(pk.groups));
    setPromoFacets(mergePromoFacets(pk.groups));
    // Every group was asked the same question, so the first that answered speaks for all.
    setEntryApplied(pk.groups.find((g) => g.entryApplied)?.entryApplied ?? null);
    setDestCounts(mergeDestinationCounts(pk.groups));
    setPkgProven(mergeAirportFacets(pk.groups, pk.body || {}));
    // Every group answered with its hotel list: the sidebar can now count over the results.
    if (pk.groups.length && pk.groups.every((g) => g.done && !g.error && Array.isArray(g.resultCodes))) {
      const codes = [...new Set(pk.groups.flatMap((g) => g.resultCodes))];
      // Hotels per board / offer of every group (Holiday Themes); null when a group sent none.
      const mergeLists = (key) => (pk.groups.every((g) => g[key]) ? pk.groups.reduce((acc, g) => {
        for (const [k, list] of Object.entries(g[key])) acc[k] = [...(acc[k] || []), ...list];
        return acc;
      }, {}) : null);
      setOfferCodes((prev) => (prev?.reqId === reqId ? prev : { reqId, codes, boardHotels: mergeLists('boardHotels'), offerHotels: mergeLists('offerHotels') }));
    }
    setPkgUnknown(unknownDestinations(pk.groups));
    setPkgFailed(pk.groups.filter((g) => g.done && g.error).flatMap((g) => g.dests));
    setPkgLoadingGroups(pk.groups.filter((g) => !g.done).length);
    setPkgTotal(packageTotal(pk.groups));
    setPkgStatusGroups(pk.groups.map((g) => ({ dests: g.dests, done: g.done, error: g.error, destinationStatus: g.destinationStatus })));
    if (!toRank && (merged.length || !pending)) { setLoading(false); setFiltering(false); setPendingSearch(false); }
    if (!pending) {
      // The badge claims a known cheapest price, so it comes from `cheapestPackage` in either
      // order. Under "low to high" that is the first card, unless no hotel has a from-price at
      // all: then `merged[0]` is a "View available dates" card, which this used to badge.
      setCheapestCode(sortBy === 'price_asc' || sortBy === 'recommended' ? (cheapestPackage(merged)?.hotelCode ?? null) : null);
      const failed = pk.groups.filter((g) => g.error);
      if (failed.length && failed.length === pk.groups.length) setSearchError(fromFailure(failed[0].error));
      paginationRef.current = { page: 2, hasMore: more, fetching: false };
      setPage1Done({ reqId });
    }
  };
  const runPackageGroups = async (groups, reqId, signal) => {
    let next = 0;
    const worker = async () => {
      while (next < groups.length) {
        const g = groups[next++];
        try {
          // Pages 2+ of a group come from the result snapshot of its page 1 (Ch 1 §2).
          const snap = g.page > 0 && g.searchId ? { searchQueryId: g.searchId } : {};
          const r = await fetchPackages({ ...pkgRef.current.body, ...snap, destinations: g.dests, page: g.page + 1 }, { signal });
          g.hotels = [...g.hotels, ...(r?.hotels || [])];
          if (r?.searchQueryId) g.searchId = r.searchQueryId;
          if (Number.isFinite(r?.count)) g.count = r.count;
          g.hasMore = !!r?.hasMore;
          g.page += 1;
          g.destinationStatus = { ...(g.destinationStatus || {}), ...(r?.destinationStatus || {}) };
          // `entryApplied` is the server's answer to "did the door's default survive the
          // traveller's own choices" (§12B.2, UI-20). Every group is asked the same question, so
          // the first page of any of them carries it.
          if (g.page === 1) { g.resultCodes = Array.isArray(r?.resultHotelCodes) ? r.resultHotelCodes : null; g.priceRange = r?.priceRange ?? null; g.boardFacets = r?.boardFacets || {}; g.promoFacets = r?.offerFacets || {}; g.airportFacets = r?.airportFacets || null; g.destinationFacets = r?.destinationFacets || null; g.entryApplied = r?.entryApplied ?? null; g.boardHotels = r?.boardHotels ?? null; g.offerHotels = r?.offerHotels ?? null; }
          g.error = null;
        } catch (err) {
          if (signal?.aborted || err?.name === 'CanceledError') return;
          console.warn('[Results] package search failed for', g.dests.join(','), err?.message);
          g.error = err;
          g.hasMore = false;
        }
        g.done = true;
        showPackages(reqId);
      }
    };
    await Promise.all(Array.from({ length: Math.min(PACKAGE_CONCURRENCY, groups.length) }, worker));
  };
  // ── Name, star and distance sorts over the WHOLE search (Levent, 23 Dec 2026, 04C-D.17) ──
  // The admin orders every hotel the search found, and the page loads them in that order, twenty
  // at a time. `cards` are the ones already priced; `ask` prices others by their code, with the
  // same search. When the order cannot be had, the loaded hotels are sorted as before.
  const showRanked = async (rank, shown) => {
    const wanted = rank.order.slice(0, shown);
    const missing = wanted.filter((c) => !rank.asked.has(c));
    if (missing.length) {
      for (const card of await rank.ask(missing)) rank.cards.set(String(card.hotelCode), card);
      missing.forEach((c) => rank.asked.add(c));
    }
    if (rank.reqId !== reqIdRef.current) return;
    rank.shown = shown;
    rankRef.current = rank;
    setAllHotels(wanted.map((c) => rank.cards.get(c)).filter(Boolean));
    setRankedReq(rank.reqId);
    setHasMore(shown < rank.order.length);
  };
  const rankSearch = async ({ reqId, codes, cards, ask, signal }) => {
    const order = await fetchHotelOrder(codes, appliedRef.current.sortBy, { signal });
    if (reqId !== reqIdRef.current) return;
    const known = new Map(cards.map((c) => [String(c.hotelCode), c]));
    await showRanked({ reqId, order, cards: known, asked: new Set(known.keys()), ask, shown: 0 }, PAGE_SIZE);
  };
  // The groups that hold these hotels, asked for exactly them: a view on the answer they already
  // gave, not a new calculation.
  const askPackages = (pk, signal) => async (codes) => {
    const lists = await Promise.all(pk.groups.map(async (g) => {
      const own = codes.filter((c) => g.codeSet?.has(c));
      if (!own.length) return [];
      const r = await fetchPackages({ ...pk.body, destinations: g.dests, hotelCodes: own, page: 1 }, { signal });
      return r?.hotels || [];
    }));
    return lists.flat().map((p) => mapPackage(p, scopeLabel));
  };

  // "Show more" with packages: 20 more from the merged list, after asking the next page of every
  // group that could still hold a package that sorts before them.
  const loadMorePackages = () => {
    const pk = pkgRef.current;
    const reqId = pk.reqId;
    if (reqId !== reqIdRef.current) return;
    pk.shown += PAGE_SIZE;
    const sortBy = appliedRef.current.sortBy;
    const extend = groupsToExtend(pk.groups, mergePackages(pk.groups, sortBy), pk.shown, sortBy);
    if (!extend.length) { showPackages(reqId); return; }
    for (const g of extend) g.done = false;
    setFetchingMore(true);
    runPackageGroups(extend, reqId).finally(() => { if (reqId === reqIdRef.current) setFetchingMore(false); });
  };

  // Page-1 fetch. Re-runs on a new search, on a committed filter change, and once the price
  // scope is resolved from the facets step.
  useEffect(() => {
    if (!hasScope) {
      setAllHotels([]); setHasMore(false); setLoading(false); setFiltering(false);
      return;
    }
    if (!priceScope) return;                       // wait for facets resolution
    if (!priceScope.destinations.length) {         // scope resolved to nothing to price
      setAllHotels([]); setBoardFacets({}); setPromoFacets({}); setDestCounts(null); setHasMore(false); setLoading(false); setFiltering(false);
      return;
    }

    // Hotel Only without a date: which week to price is still being asked (undatedStay above).
    // Waiting here keeps this to ONE search, instead of the default week and then the season.
    if (undatedStayKey === '?') return;

    const isNewSearch = prevSearchKeyRef.current !== searchKey;
    prevSearchKeyRef.current = searchKey;

    setSearchError(null);
    setMoreError(null);
    if (isNewSearch) {
      setLoading(true);
      setAllHotels([]);
      setInfoMap({});
      setInfoFailed(new Set());
      setPriceCeiling(null);
      setPkgPriceRange(null);
      infoLoadingRef.current = new Set();
      infoGenRef.current += 1;
    } else {
      setFiltering(true);
    }
    setHasMore(true);
    seenCodesRef.current  = new Set();
    paginationRef.current = { page: 1, hasMore: true, fetching: true };
    setCacheTotal(null);

    const reqId = ++reqIdRef.current;
    setShownReq(reqId);
    const { url, opts } = buildRequest(searchParams, priceScope, childAges, 1, applied);
    console.log('[Results] Page 1 fetch:', opts.method || 'GET', url);

    // GA4 `search` (Tracking Master §9). On the request, not the response: the traveller
    // performed a search whether or not the cache answers, and an event lost to a timeout
    // would under-report the top of the funnel.
    //
    // THE SIGNATURE IS WHAT KEEPS THE §9 PROMISE. This effect also re-runs when only the sort
    // order changed, and §9 lists "changes sorting" among the things that must NOT fire a
    // search. `searchSignature()` omits sort (and paging), so a re-sort recomputes an
    // identical signature and nothing is sent.
    const sig = searchSignature(searchTracking);
    if (sig && sig !== lastSearchSigRef.current) {
      lastSearchSigRef.current = sig;
      trackSearch(searchTracking);
    }

    if (applied.transport === 'package') {
      const ctrl = new AbortController();
      const arrDests = arrivalDestRef.current;
      const dests = arrDests ? priceScope.destinations.filter((d) => arrDests.includes(d)) : priceScope.destinations;
      // A search without dates of its own (a homepage link) asks the precalculated default.
      const undated = undatedSearch;
      const body = packageBody({
        fp: fetchParams, childAges, filters: applied, origins: applied.origins || [],
        hotelCodes: Array.isArray(priceScope.hotelCodes) ? priceScope.hotelCodes : null,
        // No dates and no duration chosen (the band then only mirrors the default dates): no
        // length either, so the admin answers from its 12-month search (Phase C, Ch 1 §8A).
        dated: !undated, flex: urlFlex, bandNights: undated && !urlDuration ? null : dayOptions, band: urlDuration || null, seed: resultSeed(),
        entry: entryOf(params.get('entry')),
        // UI-21: the window a homepage card brought with it. Ignored the moment the traveller
        // picks a date of their own, which packageBody enforces by preferring fp.checkIn.
        startWindow: cardWindow,
      });
      const groups = chunkDestinations(dests, chunkSizeFor(body)).map((d) => ({ dests: d, hotels: [], hasMore: false, page: 0, done: false, error: null }));
      pkgRef.current = { reqId, groups, shown: PAGE_SIZE, body, signal: ctrl.signal, ranking: false };
      setPkgUnknown([]);
      setOfferCodes(null);
      setPkgProven({ origins: null, arrivals: null });
      setPkgFailed([]);
      setPkgTotal(null);
      setPkgStatusGroups([]);
      setNights(nightsBetween(fetchParams.checkIn, fetchParams.checkOut) || 0);
      setCheapestCode(null);
      setBoardFacets({});
      setPromoFacets({});
      if (!groups.length) {
        setAllHotels([]); setHasMore(false); setLoading(false); setFiltering(false); setPendingSearch(false);
        return undefined;
      }
      setPkgLoadingGroups(groups.length);
      runPackageGroups(groups, reqId, ctrl.signal);
      return () => ctrl.abort();
    }

    const ctrl = new AbortController();
    // Hotel Only counts over its own results too (UR §9.3, T12/T25): none until page 1 answers.
    setOfferCodes(null);
    // The every-destination empty search may fall back to the popular destinations (see
    // EMPTY_SEARCH_FALLBACK_MS): on a failure, or when it has not answered in time.
    const canFallBack = usingDefaultScope && allDestinations !== DEFAULT_DESTINATIONS;
    let timedOut = false;
    const fallbackTimer = canFallBack
      ? setTimeout(() => { timedOut = true; ctrl.abort(); }, EMPTY_SEARCH_FALLBACK_MS)
      : null;
    fetch(url, { ...opts, signal: ctrl.signal })
      .then((r) => { if (!r.ok) throw Object.assign(new Error(`API ${r.status}`), { status: r.status }); return r.json(); })
      .then((data) => {
        clearTimeout(fallbackTimer);
        if (reqId !== reqIdRef.current) return;
        const results = data.results || [];
        setNights(data.nights || 0);
        setBoardFacets(data.boardFacets || {});
        setPromoFacets(data.offerFacets || {});
        // Hotel Only: the cache answers destinationCounts directly.
        setDestCounts(data.destinationCounts || null);
        // Every priced hotel of this search (page 1): the sidebar counts over the results, as for
        // Flight + Hotel — not over the catalogue (UR §9.3, T12/T25).
        if (Array.isArray(data.resultHotelCodes)) setOfferCodes({ reqId, codes: data.resultHotelCodes, boardHotels: data.boardHotels ?? null, offerHotels: data.offerHotels ?? null });
        setCheapestCode(applied.sortBy === 'price_asc' || applied.sortBy === 'recommended' ? (data.cheapest?.hotelCode ?? null) : null);

        const seen   = seenCodesRef.current;
        const mapped = [];
        for (const c of results) {
          if (!seen.has(c.hotelCode)) { seen.add(c.hotelCode); mapped.push(mapContract(c, scopeLabel)); }
        }
        if (applied.minPrice === '' && applied.maxPrice === '') {
          growCeiling(mapped.map((h) => (applied.priceBasis === 'perPerson' ? h.perPerson : h.totalAmount)).filter((n) => Number.isFinite(n)));
        }
        const more = data.hasMore ?? (results.length >= PAGE_SIZE);
        paginationRef.current = { page: 2, hasMore: more, fetching: false, searchQueryId: data.searchQueryId ?? null };
        // The random order prices the whole search, so its total is exact: shown without "+".
        setCacheTotal(data.randomOrder && Number.isFinite(data.total) ? data.total : null);
        const show = () => {
          setLoading(false);
          setFiltering(false);
          setPendingSearch(false);
          setPage1Done({ reqId });
        };
        const showLoaded = () => { setHasMore(more); setAllHotels(mapped); show(); };
        const allCodes = (data.resultHotelCodes || []).map(String);
        if (!isContentSort(applied.sortBy) || !data.randomOrder || allCodes.length <= mapped.length) { showLoaded(); return; }
        rankSearch({
          reqId, codes: allCodes, cards: mapped, signal: ctrl.signal,
          ask: async (codes) => {
            const one = buildRequest(searchParams, { ...priceScope, hotelCodes: codes }, childAges, 1, { ...applied, sortBy: 'price_asc' }, { pageSize: codes.length, noFacetHotels: true });
            const r = await fetch(one.url, { ...one.opts, signal: ctrl.signal });
            if (!r.ok) throw Object.assign(new Error(`API ${r.status}`), { status: r.status });
            return ((await r.json()).results || []).map((c) => mapContract(c, scopeLabel));
          },
        })
          .then(() => { if (reqId === reqIdRef.current) show(); })
          .catch((err) => {
            if (ctrl.signal.aborted || reqId !== reqIdRef.current) return;
            console.warn('[Results] the order over the whole search is not available:', err?.message);
            showLoaded();
          });
      })
      .catch((err) => {
        clearTimeout(fallbackTimer);
        if ((err.name === 'AbortError' && !timedOut) || reqId !== reqIdRef.current) return;
        if (canFallBack) {
          // Re-scoped to the popular destinations: the scope change re-runs this search, and the
          // page keeps loading meanwhile.
          console.warn('[Results] Every-destination search', timedOut ? 'timed out' : 'failed', '— showing the popular destinations');
          setAllDestinations(DEFAULT_DESTINATIONS);
          return;
        }
        console.error('[Results] Contracts API error:', err);
        setSearchError(fromFailure(err));
        setAllHotels([]); setHasMore(false); setLoading(false); setFiltering(false); setPendingSearch(false);
        paginationRef.current = { page: 1, hasMore: false, fetching: false };
      });

    return () => { clearTimeout(fallbackTimer); ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    // `arrivalKey` is a dep in its own right: the airport list loads asynchronously, so an
    // arrival seeded from the URL resolves to its destinations only AFTER `applied` has
    // settled. Without it, a shared link with an arrival airport would render the unfiltered
    // search and never correct itself.
  }, [scopeKey, fetchParams, applied, priceScopeKey, arrivalKey, retryTick, undatedStayKey]);

  // TRAVEL-TIME COUNTS. For each day option in the band, price the same scope at that stay length
  // (in the background) and record how many hotels come back — the number shown next to each
  // duration, like the reference site's "Travel time" filter. Non-blocking: options render
  // immediately and each count fills in as its request returns. Re-runs when the search context
  // (scope, departure, occupancy, filters) changes so the counts stay honest.
  //
  // They start only once page 1 of the CURRENT search has landed (`page1Done` carries that
  // search's reqId; the page-1 effect above runs first and bumps the ref, so a stale marker never
  // matches). Fired alongside page 1 they were five extra cold searches competing with the one
  // the user is waiting on.
  //
  // The selected stay length is still asked for, not read off page 1: for a single destination
  // the cache prices only pageSize hotels, so page 1's `total` is the short one and would sit
  // next to full totals for the other lengths.
  const appliedKey = JSON.stringify(applied);
  useEffect(() => {
    // Hotel-only counts next to package results would count hotels without a flight.
    if (applied.transport === 'package' || !priceScope || !priceScope.destinations.length || !dayOptions.length || !fetchParams.checkIn) {
      setDurationCounts({});
      return;
    }
    if (!page1Done || page1Done.reqId !== reqIdRef.current) {
      setDurationCounts({});
      return;
    }
    let live = true;
    setDurationCounts({});
    dayOptions.forEach((n) => {
      const { url, opts } = buildRequest(searchParams, priceScope, childAges, 1, applied, {
        checkOut: checkOutForNights(searchParams.checkIn, n), pageSize: 100,
      });
      fetch(url, opts)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => { if (live && data) setDurationCounts((prev) => ({ ...prev, [n]: data.total ?? 0 })); })
        .catch(() => { /* a single duration's count failing shouldn't break the filter */ });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceScopeKey, fetchParams.checkIn, fetchParams.adults, fetchParams.children, fetchParams.rooms, fetchParams.childAges, appliedKey, urlDuration, page1Done]);

  // Load next page from API
  const loadMore = useCallback(() => {
    const rank = rankRef.current;
    if (rank && rank.reqId === reqIdRef.current) {
      setFetchingMore(true);
      setMoreError(null);
      showRanked(rank, rank.shown + PAGE_SIZE)
        .catch((err) => { if (rank.reqId === reqIdRef.current) setMoreError(fromFailure(err)); })
        .finally(() => { if (rank.reqId === reqIdRef.current) setFetchingMore(false); });
      return;
    }
    if (appliedRef.current.transport === 'package') { loadMorePackages(); return; }
    const pg = paginationRef.current;
    if (!pg.hasMore || pg.fetching) return;
    const ps = priceScopeRef.current;
    if (!ps || !ps.destinations.length) return;

    paginationRef.current = { ...pg, fetching: true };
    setFetchingMore(true);
    setMoreError(null);

    const fp  = searchParamsRef.current;
    const ca  = childAgesRef.current;
    const f   = appliedRef.current;
    const reqId = reqIdRef.current;

    const { url, opts } = buildRequest(fp, ps, ca, pg.page, f, pg.searchQueryId ? { searchQueryId: pg.searchQueryId } : {});
    console.log('[Results] Load more (page=' + pg.page + '):', opts.method || 'GET', url);

    fetch(url, opts)
      .then((r) => { if (!r.ok) throw Object.assign(new Error(`API ${r.status}`), { status: r.status }); return r.json(); })
      .then((data) => {
        if (reqId !== reqIdRef.current) return;
        const results = data.results || [];
        const seen    = seenCodesRef.current;
        const newCards = [];
        for (const c of results) {
          if (!seen.has(c.hotelCode)) { seen.add(c.hotelCode); newCards.push(c); }
        }
        if (newCards.length > 0) {
          const mapped = newCards.map((c) => mapContract(c, scopeLabel));
          setAllHotels((prev) => [...prev, ...mapped]);
          if (f.minPrice === '' && f.maxPrice === '') {
            growCeiling(mapped.map((h) => (f.priceBasis === 'perPerson' ? h.perPerson : h.totalAmount)).filter((n) => Number.isFinite(n)));
          }
        }
        const more = data.hasMore ?? (results.length >= PAGE_SIZE);
        paginationRef.current = { page: pg.page + 1, hasMore: more, fetching: false, searchQueryId: data.searchQueryId ?? pg.searchQueryId ?? null };
        setHasMore(more);
        setFetchingMore(false);
      })
      .catch((err) => {
        if (reqId !== reqIdRef.current) return;
        console.error('[Results] Load more error:', err);
        paginationRef.current = { ...paginationRef.current, fetching: false };
        setMoreError(fromFailure(err));        // the cards already shown stay; the button retries
        setFetchingMore(false);
      });
  }, [scopeLabel]);

  // The count above the list (Ch 1 §2): Flight + Hotel from the result snapshots once every group
  // has answered; Hotel only from a random-order answer's exact total; otherwise the hotels loaded
  // (with "+").
  const shownTotal = applied.transport === 'package' ? pkgTotal : cacheTotal;

  // Client-side sorts (name / stars / distance) over the loaded results. Price sorts are done by
  // the cache; these reorder what's loaded, using the info/attribute data as it arrives.
  // The rules themselves (an unknown value sorts last in BOTH directions; equal values break on
  // the hotel code, not on the order the pages happened to arrive in) live in utils/resultSort.js
  // with their tests. They used to be inline here, where missing stars were read as 0 and so
  // opened "Stars: 1 to 5" with every hotel whose rating had not loaded yet.
  const hotels = useMemo(
    // Already in the order of the whole search (showRanked): kept as it is.
    () => (rankedReq === shownReq ? allHotels : sortHotels(allHotels, applied.sortBy, { info: infoMap, attrs: attrMap })),
    [allHotels, applied.sortBy, attrMap, infoMap, rankedReq, shownReq]
  );

  /* ── The count above the list (UI-08, Ch 1 §2, §5) ──────────────────────────────────────
     "3,842 holidays found", or "624 holidays in Turkey" when the search is scoped to one place.

     The hard part is not the wording, it is knowing when we are entitled to print a number at
     all. Two moments where the figure on screen is not the answer:

       • Flight + Hotel destinations answer group by group. Until the last group is in, the
         running total is simply the sum of whoever replied first — an exact-looking number that
         grows while the traveller watches it.
       • After a filter change the count still belongs to the previous filters.

     Both show the counting state instead. `hotels.length` is never dressed up as a total
     either: with Hotel only in price order the cache prices just what the page needs, so the
     count carries a "+" rather than claiming the list is all there is. */
  const count = countState({
    loading, filtering, transport: applied.transport, pkgLoadingGroups,
    shownTotal, loadedCount: hotels.length, hasMore,
  });

  // ── Hotels with no cached price, still sellable at World2Meet ──────────────
  // Asked for ONCE per search, when the priced list has ended: the traveller has seen everything
  // the cache holds, so this is the moment the extra hotels are worth a supplier call. It never
  // blocks or replaces the priced results — a failure just means no extra cards.
  //
  // TWO SHAPES of the same question:
  //   • a plain destination search — ask about that destination's W2M hotels;
  //   • a search already narrowed to specific hotels (a typeahead pick, or a content facet) —
  //     ask about EXACTLY those. Searching a hotel by name is the case that matters: with no
  //     cached price the page currently says "no stays found", which a traveller reads as "you
  //     do not sell this hotel" rather than "we could not price it". One hotel, one code, one
  //     fast call — and because such a search ends immediately, it fires straight away.
  //
  // Null when there is nothing to ask.
  const onRequestKey = useMemo(() => {
    if (loading || hasMore) return null;
    // Hotel only. With Incl. flight a hotel is listed only as a complete flight + hotel package
    // (contract Ch 3 §4); a W2M hotel without one is not a result there.
    if (applied.transport === 'package') return null;
    const dests = priceScope?.destinations ?? [];
    const codes = Array.isArray(priceScope?.hotelCodes) ? priceScope.hotelCodes : null;
    // `[]` means the narrowing resolved to nothing at all — there is no hotel to ask about.
    if (codes ? !codes.length : !dests.length) return null;
    // The PRICE facets — a min/max, a meal plan, a room type — are promises about every card on
    // the page, and these cards carry none of that: no price to hold against a bound, and only
    // the one cheapest rate W2M returned, which says nothing about whether the hotel sells the
    // meal plan or room type the traveller filtered for. So under any of them the extra hotels
    // are not offered at all, rather than offered in contradiction of the filter.
    if (applied.minPrice !== '' || applied.maxPrice !== ''
      || applied.boards.length || applied.promos.length || applied.roomFeatures?.length) return null;
    return JSON.stringify([dests, codes, fetchParams.checkIn, fetchParams.checkOut, fetchParams.adults,
      fetchParams.children, fetchParams.rooms, fetchParams.childAges ?? null, allHotels.length]);
  }, [loading, hasMore, priceScope, fetchParams, allHotels.length, applied.transport, applied.minPrice, applied.maxPrice, applied.boards, applied.promos, applied.roomFeatures]);

  const onRequest = useMemo(
    () => (onRequestData.key === onRequestKey ? onRequestData.list : EMPTY_ON_REQUEST),
    [onRequestData, onRequestKey],
  );
  const onRequestBusy = onRequestKey != null && onRequestData.key !== onRequestKey;

  useEffect(() => {
    if (!onRequestKey) return;
    const key = onRequestKey;
    const dests = priceScope?.destinations ?? [];
    const codes = Array.isArray(priceScope?.hotelCodes) ? priceScope.hotelCodes : null;
    const ctrl = new AbortController();
    let live = true;
    fetchUnpricedHotels({
      destinations: dests,
      hotelCodes: codes,
      checkIn: fetchParams.checkIn,
      checkOut: fetchParams.checkOut,
      adults: fetchParams.adults,
      children: fetchParams.children,
      childAges: fetchParams.childAges ?? childAgesRef.current,
      rooms: fetchParams.rooms,
      shownHotelCodes: allHotels.map((h) => h.hotelCode),
    }, { signal: ctrl.signal })
      .then((list) => {
        if (!live) return;
        const seen = seenCodesRef.current;
        const mapped = list
          .filter((x) => !seen.has(String(x.hotelCode)) && !seen.has(Number(x.hotelCode)))
          .map((x) => ({
            id: x.hotelCode,
            hotelCode: x.hotelCode,
            name: `Hotel ${x.hotelCode}`,
            stars: null,
            boardCode: x.boardCode || '',
            board: x.boardCode ? getBoardLabel(x.boardCode) : '',
            boardTags: x.boardCode ? [getBoardLabel(x.boardCode)] : [],
            roomLabel: x.roomName || '',
            refundable: x.refundable,
            nightlyBreakdown: [],
            loc: scopeLabel,
            // No price: this hotel was never in the cache's answer. The card offers a live check.
            onRequest: true,
          }));
        setOnRequestData({ key, list: mapped });
      })
      .catch(() => { if (live) setOnRequestData({ key, list: [] }); });

    return () => { live = false; ctrl.abort(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onRequestKey]);

  // What the list actually renders: priced hotels first, then the on-request ones. They stay at
  // the end under every sort — they have no price to sort by and are a different offer.
  //
  // A hotel searched BY NAME that nothing could price still gets its card, with "Price on
  // request" and the live check behind it. The price protection (20 Dec 2026) leaves a hotel
  // out of the cache's answer when its only price is far beyond its category (Mirage Park:
  // EUR 19,559 cached, EUR 532 live); Levent: no unrealistic price, the live check instead,
  // never "no results" for a hotel we sell. Destination searches are unchanged.
  const namedOnRequest = useMemo(() => {
    if (!urlHotelCode || loading || hasMore || onRequestBusy) return null;
    if (hotels.length || onRequest.length) return null;
    if (applied.minPrice !== '' || applied.maxPrice !== ''
      || applied.boards.length || applied.promos.length || applied.roomFeatures?.length) return null;
    const code = String(urlHotelCode);
    return {
      id: code, hotelCode: code, name: `Hotel ${code}`, stars: null,
      boardCode: '', board: '', boardTags: [], roomLabel: '', nightlyBreakdown: [],
      loc: scopeLabel, onRequest: true,
      // A package keeps its date strip on the hotel page: there "Check price" stands in for
      // each day, and the live check prices the flight with the hotel.
      keepStrip: applied.transport === 'package',
    };
  }, [urlHotelCode, loading, hasMore, onRequestBusy, hotels.length, onRequest.length, applied.minPrice,
    applied.maxPrice, applied.boards, applied.promos, applied.roomFeatures, applied.transport, scopeLabel]);
  const displayHotels = useMemo(() => {
    const extra = namedOnRequest ? [namedOnRequest] : onRequest;
    return extra.length ? [...hotels, ...extra] : hotels;
  }, [hotels, onRequest, namedOnRequest]);

  const countPending = count.kind === CALCULATING;
  // The "Price on request" cards are holidays on the list too: a search for one hotel by name
  // that shows its card must not say "0 holidays" above it.
  const countValue = (count.value ?? 0) + (displayHotels.length - hotels.length);
  const countApprox = count.approx;
  const countPhrase = useMemo(() => {
    const phrase = scopeOnePlace
      ? t('common:listing.countIn', { count: countValue, place: scopeOnePlace, defaultValue_one: '{{count}} holiday in {{place}}', defaultValue_other: '{{count}} holidays in {{place}}' })
      : t('common:listing.count', { count: countValue, defaultValue_one: '{{count}} holiday found', defaultValue_other: '{{count}} holidays found' });
    // The number sits INSIDE the sentence so the plural agrees with it in languages that
    // inflect, which rules out rendering it separately and prepending it. It is split back out
    // to be emphasised — and found by index rather than assumed to come first, since word order
    // is exactly the thing a translation is free to change. Not found: the sentence still reads,
    // just without the emphasis.
    const token = String(countValue);
    const at = phrase.indexOf(token);
    if (at < 0) return phrase;
    return (
      <>
        {phrase.slice(0, at)}
        <strong>{token}{countApprox ? '+' : ''}</strong>
        {phrase.slice(at + token.length)}
      </>
    );
  }, [scopeOnePlace, countValue, countApprox, t]);

  // Lazily load real hotel info (name/images/stars) for all visible hotels. A failed request is
  // tried once more; hotels still without a record after that are marked, so their card shows a
  // neutral name instead of a skeleton that never resolves (never the hotel code).
  useEffect(() => {
    const need = displayHotels.map((h) => String(h.hotelCode)).filter((code) => !infoMap[code] && !infoLoadingRef.current.has(code) && !infoFailed.has(code));
    if (need.length === 0) return;
    need.forEach((c) => infoLoadingRef.current.add(c));
    // NOT cancelled when the list changes. An answer that arrives after the list moved on (the
    // next destination group answered, a "Show more") is still these hotels' info, and the
    // hotels are marked as loading, so no later run asks for them again: throwing it away left
    // their cards as skeletons for good. Frequent with the random order (Ch 1 §2), where every
    // group that answers reshuffles the first 20 (9 Oct 2026). Only a NEW search drops it.
    const gen = infoGenRef.current;
    const stale = () => gen !== infoGenRef.current;
    const load = async () => {
      const res = await fetch(`${CONTRACTS_API}/hotels/bulk`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // Card view: only what a card reads (name, stars, place, photos, facility names,
        // review) — not every room, phone and description. The detail page asks for the
        // full record itself.
        body: JSON.stringify({ hotelCodes: need, view: 'card' }),
      });
      if (!res.ok) throw new Error(`hotels/bulk ${res.status}`);
      const data = await res.json();
      const add = {};
      for (const info of (data?.data ?? [])) add[String(info.hotelCode)] = info;
      return add;
    };
    (async () => {
      let add = null;
      for (let attempt = 0; attempt < 2 && !add && !stale(); attempt += 1) {
        try {
          add = await load();
        } catch (e) {
          console.warn('[Results] Hotel info bulk failed:', e);
          if (attempt === 0) await new Promise((r) => setTimeout(r, 1500));
        }
      }
      if (stale()) return;                       // a new search: its own runs load its hotels
      need.forEach((c) => infoLoadingRef.current.delete(c));
      if (add && Object.keys(add).length) setInfoMap((prev) => ({ ...prev, ...add }));
      const missing = need.filter((c) => !add?.[c]);
      if (missing.length) setInfoFailed((prev) => new Set([...prev, ...missing]));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayHotels]);

  // Pages of 20 come on request: a "Show more" button (spec 3.8), not infinite scroll.
  const retrySearch = useCallback(() => { setSearchError(null); setLoading(true); setRetryTick((n) => n + 1); }, []);

  // Deep link to the hotel/package detail page. The card opens it in a NEW TAB, and a new
  // tab can't receive react-router's in-memory `state` — so the whole search context rides
  // in the URL instead. HotelDetail reads these as its fallback and refetches the hotel
  // content itself, which also makes the detail page shareable/bookmarkable.
  // The permanent URL of each hotel on screen, so a card links to it rather than to
  // /hotel/<code> (08.21 §2). The query string below travels unchanged either way.
  const hotelPaths = useHotelPaths(useMemo(() => displayHotels.map((h) => h.hotelCode), [displayHotels]));

  const detailHref = (h, name, starsVal, dest, img, fareOrigin) => {
    // A package opens on ITS stay (the flights decide it), not the searched dates.
    const stay = h.pkg?.stay;
    // A Hotel Only card of a search without dates was priced for the destination's season week
    // (searchParams), so it opens on that week, not on the default one (HD-05).
    const asked = h.onRequest ? fetchParams : searchParams;
    const qs = new URLSearchParams({
      checkIn:  stay?.checkin  || asked.checkIn,
      checkOut: stay?.checkout || asked.checkOut,
      adults:   fetchParams.adults,
      children: fetchParams.children,
      rooms:    fetchParams.rooms,
      nights:   String(stay?.nights || nights || 7),
    });
    if (dest)       qs.set('destination', dest);
    if (name)       qs.set('name', name);
    if (img)        qs.set('img', img);
    if (h.loc)      qs.set('loc', h.loc);
    if (starsVal)   qs.set('stars', String(starsVal));
    if (h.currency) qs.set('currency', h.currency);
    // The ± days the search was made with (Unified Results T21, Ch1 §7). The hotel page prices
    // one departure date and has no control of its own for them, but they are still part of
    // the SearchContext it carries: left off here they were simply gone, from the hotel page's
    // address bar and from anything opened from it, so the flexibility could not stay.
    if (urlFlex > 0) qs.set('flex', String(urlFlex));
    if (Number.isFinite(Number(h.totalAmount))) qs.set('total', String(h.totalAmount));
    // No cached price behind this card: the hotel page must skip the price strip (every day of
    // which would be a guess) and go straight to the live check.
    if (h.onRequest && !h.keepStrip) qs.set('live', '1');
    // The COMMITTED search wins over the URL the page was opened with: a traveller who edited
    // a child's date of birth here and pressed Update Search must open the hotel with that
    // date, not the one the link arrived carrying.
    const ages = fetchParams.childAges ?? childAgesRef.current;
    if (ages) qs.set('childAges', ages);
    const dobs = fetchParams.childDobs ?? childDobsRef.current;
    if (dobs && dobsMatchAges(dobs, ages, fetchParams.checkIn)) qs.set('childDobs', dobs);
    // Who sleeps in which room, so the hotel page shows the rooms as arranged here.
    if (Number(fetchParams.rooms) > 1 && fetchParams.occupancy) qs.set('occupancy', fetchParams.occupancy);
    // How the traveller gets there, decided HERE and honoured on the hotel page: own
    // transport → the hotel page runs no flight search at all; incl. flight → it prices
    // flights from this airport first. Read from `filters` (the instant copy), not
    // `applied` — a click a moment after toggling must carry what the screen shows.
    // Both ride in the URL because the card opens in a NEW TAB: router state doesn't
    // survive that jump, the query string does.
    qs.set('transport', filters.transport === 'package' ? 'package' : 'hotel_only');
    // The routing choice follows the traveller to the hotel page (its "Non-stop" box).
    if (filters.transport === 'package' && filters.nonstop) qs.set('routing', 'nonstop');
    // An All Inclusive search opens the hotel page with its "All inclusive" meal plan chosen; the
    // traveller can change it there. Boards the traveller picked decide; with none picked, the All
    // Inclusive door decides (in the search, e.g. /all-inclusive/turkije whose ticked theme already
    // narrows to All Inclusive, or as the default the server applied).
    const aiSearch = filters.boards?.length
      ? allInclusiveOnly(filters.boards)
      : entryOf(params.get('entry')) === ALL_INCLUSIVE || appliedSummary(entryApplied)?.entry === ALL_INCLUSIVE;
    if (aiSearch) qs.set('board', 'AI');
    // The hotel page prices from ONE airport: the one that priced this card, else the single
    // airport chosen. With No preference and no fare yet none is sent, and the hotel page
    // falls back to its own default.
    const from = fareOrigin || (activeOrigins.length === 1 ? activeOrigins[0] : '');
    if (from) qs.set('origin', normaliseOrigin(from));
    // EVERY ticked airport travels, not only two or more (UI-03). The hotel page prices each
    // matrix date from whichever of them is cheapest, so the absence of this parameter has to
    // mean "no preference, let them all compete" — which it cannot if we send it only when
    // plural, because one ticked airport would then look exactly like none. `origin` above is
    // the airport that priced THIS card, which is the offer's starting point, not a filter.
    if (activeOrigins.length) qs.set('origins', activeOrigins.join(','));
    // The dates are the traveller's own: another hotel opened by name from there keeps them.
    if (!undatedSearch) qs.set('dated', '1');
    // The package this card priced: its flights, flight dates and arrival airport, so the hotel
    // page's live check confirms exactly that package (utils/packageHandoff).
    if (filters.transport === 'package' && h.pkg) {
      for (const [k, v] of Object.entries(packageParams(h.pkg))) qs.set(k, v);
    }
    return permanentHotelHref(`/hotel/${h.hotelCode}?${qs.toString()}`, hotelPaths);
  };

  // Toggle a code in one of the multi-select filter arrays (boards / stars / facilities / activities / themes).
  const toggleCode = (key, code) => setFilters((f) => ({
    ...f,
    [key]: f[key].includes(code) ? f[key].filter((x) => x !== code) : [...f[key], code],
  }));

  // An activities entry is either a bare code (620) or a group-qualified string ("74:620").
  const actCode = (v) => Number(String(v).split(':').pop());
  // Identity has to carry the group, because the activity groups REUSE codes: 620 is Spa centre
  // in group 74 and Waterpark in 73, 410 is Hot tub in 74 and Surfing in 90. Matching on the code
  // alone would tick Waterpark's box for a spa filter and, worse, make one click on that box strip
  // the spa filter the traveller never chose to remove. A bare entry is the legacy "this code in
  // any activity group", so it still matches every row sharing it.
  const actMatches = (entry, row) => (
    String(entry).includes(':')
      ? String(entry) === `${row.groupCode}:${row.code}`
      : actCode(entry) === row.code
  );

  // Ticking a row stores the QUALIFIED form whenever the facet knows its group, so the result set
  // finally agrees with the hotel count printed beside the box.
  const toggleActivity = (f) => setFilters((prev) => ({
    ...prev,
    activities: prev.activities.some((a) => actMatches(a, f))
      ? prev.activities.filter((a) => !actMatches(a, f))
      : [...prev.activities, f.groupCode ? `${f.groupCode}:${f.code}` : f.code],
  }));

  const setFilter = (key, value) => setFilters((f) => ({ ...f, [key]: value }));
  // Distance is single-select per type: re-picking the active bucket clears it ("Any distance").
  const setMaxDistance = (key, metres) => setFilter(key, filters[key] === metres ? '' : metres);


  const toggleArrival = (code) => setFilters((f) => ({
    ...f,
    arrivals: f.arrivals.includes(code) ? f.arrivals.filter((c) => c !== code) : [...f.arrivals, code],
  }));

  // The transport and departure airports live in the search bar now, so the sidebar's "Clear
  // all" leaves them as they are: it clears what the sidebar shows.
  const clearFilters = () => setFilters((f) => ({
    ...EMPTY_FILTERS, ...(pageSort ? { sortBy: pageSort } : {}), transport: f.transport, origins: f.origins,
  }));

  // ── "APPLIED FROM THIS CARD" ───────────────────────────────────────────────────
  // Which keys the entry URL seeded — every other key still holds its EMPTY_FILTERS value.
  const seededKeys = useMemo(
    // The sort is the page's, not a card filter (a Cheap Holiday page's Lowest price).
    () => Object.keys(EMPTY_FILTERS).filter((k) => k !== 'sortBy' && (
      Array.isArray(seeded[k]) ? seeded[k].length > 0 : seeded[k] !== EMPTY_FILTERS[k]
    )),
    [seeded]
  );
  // The card ships its own wording (`cardLabel` + `filterLabels`) so the results page never has
  // to fetch the facility catalogue just to say what it applied. Links written before those
  // params existed carry neither, hence the fallback to the facet lists — which can only name a
  // code once the facets have resolved, so the summary fills in rather than blocking.
  const cardSummary = useMemo(() => {
    if (!seededKeys.length) return null;
    const named = (list, code) => facetName(list.find((x) => x.code === code));
    const given = (params.get('filterLabels') || '').split('|').map((s) => s.trim()).filter(Boolean);
    const labels = given.length ? given : seededKeys.flatMap((k) => {
      const v = seeded[k];
      switch (k) {
        case 'boards':        return v.map(getBoardLabel);
        case 'promos':        return v.map(promoLabel);
        case 'roomFeatures':  return v.map(roomFeatureLabel);
        case 'stars':         return v.map((n) => `${'★'.repeat(n)} ${starLabel(n)}`);
        case 'themes':        return v.map((id) => localLabel(facets.holiday.find((h) => h.id === id)?.name));
        case 'hthemes':       return v.map((id) => localLabel((themeList || []).find((x) => Number(x.id) === id)?.name));
        case 'facilities':    return v.map((c) => named(facets.facilities, c));
        case 'accommodation': return v.map((c) => cap(named(facets.accommodation, c)));
        case 'kids':          return v.map((c) => named(facets.kids, c));
        case 'activities':    return v.map((a) => facetName(facets.activities.find((x) => actMatches(a, x))));
        case 'adultsOnly':    return [t('filters.adultsOnly', 'Adults only')];
        case 'maxBeach':      return [`${t('filters.toBeach', 'To the beach')} ${metresLabel(v)}`];
        case 'maxCentre':     return [`${t('filters.toCentre', 'To the city centre')} ${metresLabel(v)}`];
        default:              return [];
      }
    }).filter(Boolean);
    const title = params.get('cardLabel') || params.get('boardLabel') || '';
    return title || labels.length ? { title, labels } : null;
  }, [seededKeys, seeded, params, facets, t, starLabel]);
  // The summary must never claim a filter that is no longer on, so it disappears as soon as one
  // of the card's values is unticked — including via Clear all.
  const cardApplied = !!cardSummary && seededKeys.every((k) => (
    Array.isArray(seeded[k]) ? seeded[k].every((v) => filters[k].includes(v)) : filters[k] === seeded[k]
  ));
  // Removing it takes off exactly what the card applied; anything ticked since stays — so an array
  // key loses only the seeded values, not the whole group.
  const clearCardFilters = () => setFilters((f) => {
    const next = { ...f };
    for (const k of seededKeys) {
      if (!Array.isArray(seeded[k])) { next[k] = EMPTY_FILTERS[k]; continue; }
      next[k] = k === 'activities'
        ? f[k].filter((v) => !seeded[k].some((s) => actCode(s) === actCode(v)))
        : f[k].filter((v) => !seeded[k].includes(v));
    }
    return next;
  });

  // Which pair of words the basis toggle shows depends on what is in the price, so it is
  // built HERE, below the filter state it reads, not at the top of the component.

  const ceiling = priceCeiling ?? PRICE_CEILING_FALLBACK;
  // Typed bounds are NOT clamped to the slider's ceiling: that ceiling only grows as results
  // arrive, so clamping "3000" down to it on an early page would quietly change what was
  // asked for. An empty box means no bound, which is how the filter clears itself.
  //
  // An amount outside the prices of this search is refused IN SIGHT: it stays in the box with the
  // permitted range under it, and the results do not change. The box used to show the lowest price
  // instead of what was typed (Levent, 23 Dec 2026, 04C-D.19).
  const typedBound = (key, raw) => {
    const n = Number(String(raw).trim());
    if (String(raw).trim() === '' || !Number.isFinite(n) || n <= 0) { setPriceError(null); setFilter(key, ''); return; }
    const amount = Math.round(n);
    const { low, high } = typedRange(key);
    if ((low != null && amount < low) || (high != null && amount > high)) { setPriceError({ key, low, high }); return; }
    setPriceError(null);
    setFilter(key, String(amount));
  };
  const onTypedMin = (raw) => typedBound('minPrice', raw);
  const onTypedMax = (raw) => typedBound('maxPrice', raw);

  // Another search has other prices: what was wrong for the last one says nothing about this one.
  useEffect(() => {
    if (!priceError) return;
    /* eslint-disable react-hooks/set-state-in-effect -- a message about the previous search */
    setPriceError(null);
    setPriceBoxes((n) => n + 1);   // and the refused amount leaves the box with it
    /* eslint-enable react-hooks/set-state-in-effect */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey, fetchParams, filters.minPrice, filters.maxPrice, filters.priceBasis, filters.transport]);

  const activeCount = countActiveFilters(filters);
  const currency    = allHotels[0]?.currency || 'EUR';
  // House format, not the browser's: an English-language browser wrote "€ 1,200".
  // The compact SUNSKY notation (utils/money.js): € 500, not the currency code "EUR 500".
  const priceLabel  = (n) => moneyCompact(Math.round(n), { currency });

  // The prices this search actually returned, in the basis being shown. It is read off the
  // loaded results rather than the slider's bounds, which are a round-numbered ceiling that
  // only ever grows — so "€ 500 – € 3.850" on the track can sit either side of what exists.
  // Stated separately, nobody has to drag a handle to find out there is nothing down there.
  const shownBasis = filters.priceBasis;
  const availablePrices = useMemo(() => {
    if (applied.transport === 'package' && pkgPriceRange && shownBasis !== 'perPerson') return pkgPriceRange;
    const amounts = allHotels
      .map((h) => (shownBasis === 'perPerson' ? h.perPerson : h.totalAmount))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (!amounts.length) return null;
    return { min: Math.min(...amounts), max: Math.max(...amounts) };
  }, [allHotels, shownBasis, applied.transport, pkgPriceRange]);

  /* The slider (client remark, 26 Nov 2026): from the cheapest result to the dearest, not from
     EUR 0, and logarithmic over a wide spread (priceScale.js), so one EUR 38.800 villa no longer
     squeezes every other holiday into the first few percent of the track. The handles move in
     positions; the filters still hold prices. */
  // The left end is read only while no minimum is set: under a minimum the results start at
  // that minimum, and a floor taken from them would pin the handle there for good. (A maximum
  // never removes the cheapest result, so it does not matter here.)
  const floorRef = useRef(0);
  if (filters.minPrice === '') floorRef.current = priceFloorOf(availablePrices, ceiling, PRICE_STEP);
  const floorPrice = Math.min(floorRef.current, Math.max(0, ceiling - PRICE_STEP));
  const scale = priceScale(floorPrice, ceiling);
  const minValue = filters.minPrice === '' ? floorPrice : Math.min(Math.max(Number(filters.minPrice), floorPrice), ceiling);
  const maxValue = filters.maxPrice === '' ? ceiling : Math.min(Math.max(Number(filters.maxPrice), floorPrice), ceiling);
  const minPos = scale.toPos(minValue);
  const maxPos = scale.toPos(maxValue);
  // What may be typed: a maximum from the lowest price (or the chosen minimum), a minimum up to
  // the chosen maximum, or the highest price once every price of the search is known.
  const allPricesKnown = !loading && (applied.transport === 'package' ? !!pkgPriceRange : !hasMore);
  const typedRange = (key) => (key === 'maxPrice'
    ? { low: filters.minPrice !== '' ? Number(filters.minPrice) : availablePrices ? floorPrice : null, high: null }
    : { low: null, high: filters.maxPrice !== '' ? Number(filters.maxPrice) : availablePrices && allPricesKnown ? ceiling : null });
  const onMinPrice = (raw) => {
    const pos = Math.max(0, Math.min(Number(raw), maxPos - 1));
    let v = scale.toValue(pos);
    if (v >= maxValue) v = maxValue - PRICE_STEP;
    setFilter('minPrice', pos <= 0 || v <= floorPrice ? '' : String(v));
  };
  const onMaxPrice = (raw) => {
    const pos = Math.min(scale.steps, Math.max(Number(raw), minPos + 1));
    let v = scale.toValue(pos);
    if (v <= minValue) v = minValue + PRICE_STEP;
    setFilter('maxPrice', pos >= scale.steps || v >= ceiling ? '' : String(v));
  };

  const priceBounded = filters.minPrice !== '' || filters.maxPrice !== '';
  // The chosen window, said once: both ends, or "vanaf" / "tot" for one.
  const chosenRange = filters.minPrice !== '' && filters.maxPrice !== ''
    ? `${priceLabel(minValue)} – ${priceLabel(maxValue)}`
    : filters.minPrice !== ''
      ? t('filters.priceAtLeast', { amount: priceLabel(minValue), defaultValue: 'from {{amount}}' })
      : filters.maxPrice !== ''
        ? t('filters.priceAtMost', { amount: priceLabel(maxValue), defaultValue: 'up to {{amount}}' })
        : '';
  const clearPrice = () => { setPriceError(null); setFilters((f) => ({ ...f, minPrice: '', maxPrice: '' })); };

  const applySearch = () => {
    setPendingSearch(true);
    savedRoomsRef.current = roomsConfig;
    setFetchParams((prev) => ({
      ...prev,
      checkIn:  localCheckIn,
      checkOut: localCheckOut,
      adults:   String(totalAdults),
      children: String(totalChildren),
      rooms:    String(roomsN),
      childAges:          allChildAges.join(','),
      childDobs:          allChildDobs.filter(Boolean).length === allChildDobs.length ? allChildDobs.join(',') : '',
      maxAdultsPerRoom:   String(maxAdultsPerRoom),
      maxChildrenPerRoom: String(maxChildrenPerRoom),
      // Who sleeps in which room, "adults-children" per room: the cache prices each room for its
      // real party (Master Step 19/20) instead of N copies of the fullest room.
      occupancy:          roomsConfig.map((r) => `${r.adults}-${r.children}`).join(','),
    }));
    // Committed, so it is worth remembering for the next visit (8 days, utils/paxStore).
    // Only here, on the traveller's own "Update search" — arriving on a link somebody else
    // built is not a statement about who WE are travelling with.
    savePax({
      adults: String(totalAdults),
      children: String(totalChildren),
      rooms: String(roomsN),
      occupancy: roomsConfig.map((r) => `${r.adults}-${r.children}`).join(','),
      childAges: allChildAges.join(','),
      // Positional, blanks kept — unlike the search params above, which drop the whole list
      // unless every child has a date. Here a child still being asked for should come back as
      // an empty picker on their own row, not shift the next child's birthday up into it.
      childDobs: allChildDobs.join(','),
    });
  };

  // The stay length (nights) the current search is priced for — highlights the matching
  // Travel-time option.
  const searchedNights = nightsBetween(fetchParams.checkIn, fetchParams.checkOut);

  // Do the dates and travellers in the sidebar still describe the search that produced these
  // results? They are edited in place and committed only by the button, so the answer is No
  // for as long as somebody has changed one and not pressed it — and the results underneath
  // are then answering a question that is no longer being asked.
  //
  // Child ages compare against the same fallback the request builder uses (`fetchParams` only
  // carries them once a search has been committed, before that the URL's own value stands), so
  // simply arriving on a link with children on it is not a change.
  const searchedChildAges = String(fetchParams.childAges ?? childAges ?? '');
  // ONLY the travellers now (§15). The date and the two duration controls commit themselves the
  // moment they are touched, so they can never be sitting here uncommitted; pressing + on an
  // adult, though, must not fire a search per keystroke. The dates are deliberately not part of
  // this comparison any more — including them would light the button for a change that has
  // already been applied.
  const travellersDirty =
    String(totalAdults) !== String(fetchParams.adults) ||
    String(totalChildren) !== String(fetchParams.children) ||
    String(roomsN) !== String(fetchParams.rooms) ||
    allChildAges.join(',') !== searchedChildAges;

  // Travel-time filter: pick a specific stay length within the band → re-price at that duration
  // (keeps the check-out date picker in sync). Clicking the active length is a no-op.
  const applyDuration = (n) => {
    if (n === searchedNights) return;
    const checkOut = checkOutForNights(fetchParams.checkIn, n);
    setLocalCheckOut(checkOut);
    setFetchParams((prev) => ({ ...prev, checkOut }));
  };

  /**
   * DEPARTURE DATE (§2, §3). The customer picks when they leave; the return is worked out from
   * the exact duration they have chosen, and is never a second thing to pick. Applies itself —
   * §15 lists the date among the changes that recalculate without the Save button.
   *
   * The stay length is carried across unchanged, so moving the departure moves the whole trip
   * rather than silently stretching or shortening it.
   */
  const applyDeparture = (iso) => {
    if (!iso || iso === fetchParams.checkIn) return;
    const nights = searchedNights ?? daysToNights(selectedBand.days);
    const checkOut = checkOutForNights(iso, nights);
    setLocalCheckIn(iso);
    setLocalCheckOut(checkOut);
    setFetchParams((prev) => ({ ...prev, checkIn: iso, checkOut }));
  };

  /**
   * TRAVEL DURATION CATEGORY (§5). Changing it recalculates which exact lengths are on offer,
   * and applies one of them immediately so the results never sit under a category they do not
   * belong to.
   *
   * Which one: the length already searched if the new category happens to contain it, otherwise
   * that category's own representative length. The bands do not overlap, so in practice this is
   * always the representative one — the clamp is there so the rule stays true if they ever do.
   */
  const applyBand = (band) => {
    setSelectedBand(band);
    const minN = daysToNights(band.minDays);
    const maxN = daysToNights(band.maxDays);
    const keep = searchedNights != null && searchedNights >= minN && searchedNights <= maxN;
    applyDuration(keep ? searchedNights : daysToNights(band.days));
  };

  // Every child has a usable date of birth (§11). The gate on Save, not on typing.
  const dobsValid = allDobsValid(roomsConfig, localCheckIn);

  /**
   * SAVE CHANGES (§13, §14). Belongs to Travellers & Rooms and to nothing else: adults,
   * children, dates of birth, rooms and occupancy are edited together and applied together.
   * Every other active filter is left exactly as it is.
   */
  const saveTravellers = () => {
    setSaveAttempted(true);
    // Refused rather than sent with a guessed age: the date of birth is what classifies the
    // passenger, so a search built on a missing one would price a different child.
    if (!dobsValid) return;
    applySearch();
  };

  // Apply the picked scope — re-navigate the results page (keeps dates + occupancy, shareable URL).
  // Called on every pick now that the picker has no Apply button, so an empty scope is a
  // real instruction ("I took my last country off") rather than a half-finished draft to
  // ignore: it navigates with no place params, which lands back on the default sun
  // destinations. Refusing it here would leave the last chip un-removable.
  // `origins`, when given, replaces the airports the URL carried: UI-06's "Remove ANR and
  // continue" changes both at once, and a shared link must not bring ANR back.
  const applyScope = ({ countries, destinations, zones }, { origins } = {}) => {
    const qp = new URLSearchParams();
    if (countries.length)    qp.set('countries', countries.join(','));
    if (destinations.length) qp.set('destinations', destinations.join(','));
    if (zones.length)        qp.set('zones', zones.join(','));
    // The search context travels with the new place: the holiday type, its door, its card
    // window and the product. Dates only when the traveller chose some: an undated search stays
    // undated (Levent 23 Oct: picking Spain filled in a date, a duration and an exact length).
    ['holidayType', 'entry', 'startFrom', 'startTo', 'transport', 'origin', 'origins', 'duration', 'flex'].forEach((k) => {
      const v = params.get(k);
      if (v) qp.set(k, v);
    });
    if (origins) {
      qp.delete('origin');
      qp.delete('origins');
      // The home search bar's shape: the first as `origin`, all of them as `origins`.
      if (origins.length) qp.set('origin', origins[0]);
      if (origins.length > 1) qp.set('origins', origins.join(','));
    }
    if (urlHolidayType && !countries.length && !destinations.length && !zones.length && urlLabel) qp.set('destinationLabel', urlLabel);
    if (!undatedSearch) {
      qp.set('checkIn', fetchParams.checkIn);
      qp.set('checkOut', fetchParams.checkOut);
    }
    qp.set('adults', fetchParams.adults);
    qp.set('children', fetchParams.children);
    qp.set('rooms', fetchParams.rooms);
    const ages = fetchParams.childAges ?? childAges;
    const dobs = fetchParams.childDobs ?? childDobs;
    if (ages) qp.set('childAges', ages);
    if (dobs && dobsMatchAges(dobs, ages, fetchParams.checkIn)) qp.set('childDobs', dobs);
    const occupancy = fetchParams.occupancy ?? initOccupancy;
    if (Number(fetchParams.rooms) > 1 && occupancy) qp.set('occupancy', occupancy);
    // On an SEO landing page (/zonvakanties/turkije) another place is another search: the normal
    // results page, so the address never names one place while showing another.
    navigate(baseQuery ? `/results?${qp.toString()}` : { search: qp.toString() });
  };

  /**
   * What the Where picker calls on every pick (UI-06). With Flight + Hotel and airports ticked,
   * a pick we can check is HELD (useAirportClash) rather than navigated to; everything else
   * goes straight through as before. The picker is controlled by the URL, so while a pick is
   * held it simply keeps showing the scope that is still being searched.
   *
   * `cities` is the picker's own city list: what places a new city in its country, so Turkey +
   * Side is checked as Side and Spain + Side as "cannot say" (case 20, scopeDestinationCodes).
   * Our lists for the current scope fill in for a picker that has not loaded one.
   */
  const pickScope = (next, { cities = [] } = {}) => {
    const selected = filters.transport === 'package' ? activeOrigins : [];
    const codes = selected.length
      ? scopeDestinationCodes(next, [...cities, ...scopeCities, ...cityCountries.list])
      : null;
    if (!codes) {
      scopeClash.settle();
      applyScope(next);
      return;
    }
    const nameOf = new Map([...cityCountries.list, ...scopeCities, ...cities].map((c) => [String(c.code).toUpperCase(), c.name]));
    scopeClash.hold({ value: next, destinations: codes, names: codes.map((c) => nameOf.get(c) || c) });
  };

  // Nothing clashes, or the check could not say: the held pick goes through as it was made.
  // An effect because going through is a navigation, which must not happen during render.
  useEffect(() => {
    if (!scopeClash.clear) return;
    applyScope(scopeClash.pending.value);
    scopeClash.settle();
    // `clear` only turns true once per held pick; applyScope reads this render's URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeClash.clear]);

  // "Remove ANR and continue": exactly the airports that cannot fly there come off, in the
  // sidebar (this page keeps its own copy of the ticks) and in the URL, and the pick lands.
  const removeClashingAirports = () => {
    const drop = new Set(scopeClash.verdict.clashing);
    const kept = activeOrigins.filter((c) => !drop.has(String(c).toUpperCase()));
    setFilter('origins', kept);
    applyScope(scopeClash.pending.value, { origins: kept });
    scopeClash.settle();
  };

  const guestSummary = [
    t('guests.adults', {
      count: Number(fetchParams.adults),
      defaultValue_one: '{{count}} Adult',
      defaultValue_other: '{{count}} Adults',
    }),
    fetchParams.children !== '0'
      ? t('guests.children', {
          count: Number(fetchParams.children),
          defaultValue_one: '{{count}} Child',
          defaultValue_other: '{{count}} Children',
        })
      : '',
  ].filter(Boolean).join(', ');

  // What the door actually applied, or null when the traveller's own choices stood.
  const entrySummary = appliedSummary(entryApplied);
  const heroChips = [];
  if (undatedSearch) {
    heroChips.push({ icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', text: t('hero.anyDate', 'Any date') });
  } else if (fetchParams.checkIn && fetchParams.checkOut) {
    heroChips.push({ icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z', text: `${fmtDate(fetchParams.checkIn)} — ${fmtDate(fetchParams.checkOut)}` });
  }
  // DAYS, not nights, everywhere on this screen. The Travel-time filter beside it already
  // counts in days ("7 days (122)"), so a "6 nights" chip next to a ticked "7 days" row
  // described the same stay with two different numbers.
  if (nights > 0 && !undatedSearch) heroChips.push({ icon: 'M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z', text: daysLabel(nightsToDays(nights)) });
  heroChips.push({ icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75', text: guestSummary });
  /* What a homepage door applied on the traveller's behalf (§12B.2, UI-20).
     It belongs among the trip chips because it IS part of the search: Last Minute narrowed the
     dates, All Inclusive narrowed the board. Naming it is what makes it something they can
     replace, rather than a result they cannot account for. Absent whenever their own choices
     already stood, which is what the server reports by sending no `entryApplied`. */
  if (entrySummary?.entry === ALL_INCLUSIVE) {
    heroChips.push({
      door: true,
      icon: 'M12 2l2.4 7.4H22l-6 4.4 2.3 7.2-6.3-4.6L5.7 21 8 13.8 2 9.4h7.6z',
      text: t('hero.allInclusiveApplied', { boards: entrySummary.boards.join(', '), defaultValue: 'All Inclusive only ({{boards}})' }),
    });
  } else if (entrySummary?.entry === LAST_MINUTE) {
    heroChips.push({
      door: true,
      icon: 'M12 6v6l4 2M12 22a10 10 0 100-20 10 10 0 000 20z',
      text: t('hero.lastMinuteApplied', { from: fmtDate(entrySummary.from), to: fmtDate(entrySummary.to), defaultValue: 'Last minute · {{from}} — {{to}}' }),
    });
  }
  // Transport rides in the header only when it changes what the traveller will be shown —
  // "own transport" is the default and adds nothing worth a chip.
  if (filters.transport === 'package') {
    heroChips.push({ icon: 'M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-1 .1-1.1.6l-.1.5c-.1.4.1.9.5 1.1L9 11l-4 4H2l-1 2 4 1 1 4 2-1v-3l4-4 2.7 4.8c.2.4.7.6 1.1.5l.5-.1c.5-.1.7-.6.6-1.1z', text: noOriginPreference
      ? t('hero.inclFlightAny', 'Incl. flight · from any airport')
      : activeOrigins.length === 1
        ? t('hero.inclFlightFrom', { city: airportCity(activeOrigins[0]), defaultValue: 'Incl. flight · from {{city}}' })
        : t('hero.inclFlightAirports', { count: activeOrigins.length, defaultValue: 'Incl. flight · from {{count}} airports' }) });
  }

  // Why a departure row is greyed out: no flight to the one arrival airport picked.
  const departureNoFlightNote = applied.arrivals.length === 1
    ? t('filters.airportNoFlight', {
      place: arrivalRows.find((a) => a.code === applied.arrivals[0])?.city || applied.arrivals[0],
      defaultValue: 'No flight to {{place}} for these dates',
    })
    : '';

  // ═══════════ THE SEARCH BAR (client mock, 23/11/2026) ═══════════
  // One line above the results: Destination, Departure date, Travel duration, Travellers & rooms,
  // Transport, Departure airports, then "Search holidays". These are the controls that used to
  // open the sidebar; they now live only here, each in a panel under its field, and the sidebar
  // keeps what refines the results that came back.
  //
  // What applies when is unchanged (§15): the destination, the date, the two duration controls,
  // the transport and the airports apply the moment they are picked; the travellers are edited
  // as a whole and applied by their own button, which "Search holidays" also presses.
  const barPanels = {
    // DESTINATION — multi-country / multi-destination scope, applied on every pick.
    scope: (
      <>
        <ScopePicker
          countries={countryOptions}
          status={countriesStatus}
          value={pickerValue}
          popular={POPULAR_SCOPE}
          counts={pickerCounts}
          onApply={pickScope}
        />
        {/* UI-06: right under the picker that raised it. */}
        <AirportClashPanel
          className={styles.clashPanel}
          verdict={scopeClash.verdict}
          checking={scopeClash.checking}
          destinations={scopeClash.pending?.names || []}
          onRemove={removeClashingAirports}
          onKeep={scopeClash.settle}
        />
      </>
    ),

    // DEPARTURE DATE (§2, §7). One date; the return follows from the exact duration and is never
    // separately selectable: a date on a calendar is not proof a flight can be built back from it.
    date: (
      <DateCalendar
        value={localCheckIn}
        onChange={(iso) => { applyDeparture(iso); setBarOpen(null); }}
        min={earliestCheckInISO()}
        max={lastDateFor(filters.transport === 'package' ? 'package' : 'hotel')}
        months={1}
        legend
        isUnavailable={departureUnavailable}
        earliestAvailable={pkgSummary?.earliest ?? null}
        availableCount={pkgSummary?.count ?? null}
      />
    ),

    // TRAVEL DURATION: the five SUNSKY categories, one active (§5), then the exact lengths inside
    // the chosen one (§6), never an independent filter. The counts are for the current search.
    duration: (
      <>
        <div className={styles.bandGrid} role="radiogroup" aria-label={t('filters.travelDuration', 'Travel duration')}>
          {DURATION_BANDS.map((b) => {
            const on = b.key === selectedBand.key && (!undatedSearch || !!urlDuration);
            return (
              <button
                key={b.key}
                type="button"
                role="radio"
                aria-checked={on}
                className={`${styles.bandBtn} ${on ? styles.bandBtnOn : ''}`}
                onClick={() => applyBand(b)}
              >
                {t(`home:hero.durations.${b.key}`, b.label)}
              </button>
            );
          })}
        </div>
        {dayOptions.length > 0 && (
          <div className={styles.f1Block}>
            <span className={styles.f1Label}>
              {t('filters.exactDuration', 'Exact travel duration')}
              <em className={styles.f1LabelNote}>{t(`home:hero.durations.${selectedBand.key}`, selectedBand.label)}</em>
            </span>
            {dayOptions.map((n) => (
              <FilterCheck
                key={n}
                label={`${daysLabel(nightsToDays(n))}${durationCounts[n] != null ? ` (${durationCounts[n].toLocaleString(numberLocale)})` : ''}`}
                checked={!undatedSearch && searchedNights === n}
                onChange={() => { applyDuration(n); setBarOpen(null); }}
              />
            ))}
          </div>
        )}
      </>
    ),

    // TRAVELLERS & ROOMS. Each room keeps its own occupancy, and a child's date of birth stays
    // with the room it was entered in (§8, §12). Applied together, by the button (§13).
    travellers: (
      <>
        {roomsConfig.map((room, i) => (
          <div key={i} className={styles.roomBlock}>
            <div className={styles.roomHead}>
              <span className={styles.roomTitle}>{t('filters.room', { number: i + 1, defaultValue: 'Room {{number}}' })}</span>
              {roomsConfig.length > 1 && (
                <button type="button" className={styles.roomRemove} onClick={() => removeRoom(i)}>{t('filters.removeRoom', 'Remove')}</button>
              )}
            </div>
            <div className={styles.guestRow}>
              <span className={styles.guestLabel}>{t('filters.adults', 'Adults')}</span>
              <div className={styles.guestCounter}>
                <button className={styles.guestBtn} onClick={() => changeRoomAdults(i, -1)} aria-label={t('filters.fewerAdults', 'Fewer adults')}>−</button>
                <span className={styles.guestNum}>{room.adults}</span>
                <button className={styles.guestBtn} onClick={() => changeRoomAdults(i, +1)} aria-label={t('filters.moreAdults', 'More adults')}>+</button>
              </div>
            </div>
            <div className={styles.guestRow}>
              <span className={styles.guestLabel}>{t('filters.children', 'Children')}</span>
              <div className={styles.guestCounter}>
                <button className={styles.guestBtn} onClick={() => changeRoomChildren(i, -1)} aria-label={t('filters.fewerChildren', 'Fewer children')}>−</button>
                <span className={styles.guestNum}>{room.children}</span>
                <button className={styles.guestBtn} onClick={() => changeRoomChildren(i, +1)} aria-label={t('filters.moreChildren', 'More children')}>+</button>
              </div>
            </div>

            {/* One block per child under the Children selector (§10.2, §10.3), sliced to the
                count so fewer children take their pickers away with them (§12). */}
            {room.children > 0 && (
              <div className={styles.dobList}>
                {room.dobs.slice(0, room.children).map((dob, ci) => (
                  <DobPicker
                    key={ci}
                    id={`dob-r${i}-c${ci}`}
                    label={t('filters.childDobLabel', { number: ci + 1, defaultValue: 'Date of birth, child {{number}}' })}
                    value={dob}
                    onChange={(iso) => setChildDob(i, ci, iso)}
                    travelDate={localCheckIn}
                    showError={saveAttempted}
                  />
                ))}
              </div>
            )}
          </div>
        ))}

        {roomsConfig.length < 5 && (
          <button type="button" className={styles.addRoomBtn} onClick={addRoom}>{t('filters.addRoom', '+ Add room')}</button>
        )}

        <button
          className={styles.applyBtn}
          onClick={() => { if (dobsValid) setBarOpen(null); saveTravellers(); }}
          disabled={pendingSearch || !travellersDirty}
        >
          {pendingSearch ? (
            <>
              <span className={styles.applySpinner} aria-hidden="true" />
              {t('filters.searchingResults', 'Searching results…')}
            </>
          ) : t('filters.saveChanges', 'Save changes')}
        </button>
        {saveAttempted && !dobsValid && (
          <p className={styles.saveBlocked} role="alert">
            {t('filters.fixDobs', 'Please complete every date of birth above.')}
          </p>
        )}
      </>
    ),

    // TRANSPORT type.
    transport: (
      <Segmented
        options={transportOptions}
        value={filters.transport}
        onChange={(v) => { setFilter('transport', v); setBarOpen(null); }}
        ariaLabel={t('transport.aria', 'Transport type')}
      />
    ),

    // DEPARTURE AIRPORTS — where the fare is priced FROM; not a filter on the hotels. Nothing
    // ticked is No preference, every active airport (spec 3.2); several ticked are compared, and
    // each card names the airport that prices it cheapest. An airport with no flight to the one
    // arrival picked stays listed, greyed out with the reason (spec 3.7).
    origins: (
      <>
        <div role="group" aria-label={t('filters.departureAirport', 'Departure airport')}>
          <label className={`${styles.apRow} ${noOriginPreference ? styles.apRowOn : ''}`}>
            <input type="checkbox" checked={noOriginPreference} onChange={() => setFilter('origins', [])} />
            <span className={styles.apText}>
              <span className={styles.apCity}>{t('filters.noPreference', 'No preference')}</span>
              <span className={styles.apName}>{t('filters.allDepartureAirports', 'All departure airports')}</span>
            </span>
          </label>
          <AirportList
            rows={departureRows}
            selected={activeOrigins}
            onPick={toggleOriginFilter}
            multiple
            name="originAirport"
            language={i18nInstance.language}
            unavailableNote={departureNoFlightNote}
          />
        </div>
        {departureValidity === 'checking' && (
          <p className={styles.originNote}>{t('filters.airportsChecking', 'Checking which airports fly there…')}</p>
        )}
        {departureValidity === 'error' && (
          <p className={styles.originNote}>{t('filters.airportsCheckFailed', 'We couldn’t check which airports fly there just now, so every airport stays selectable.')}</p>
        )}
        <p className={styles.originNote}>
          {noOriginPreference
            ? t('filters.originNoteAny', 'Each hotel shows the departure airport that prices it cheapest. Tick airports to compare only those.')
            : t(
              'filters.originNote',
              'Flights are priced on the hotel page, from this airport first. If a route isn’t flown from here, we’ll show you the nearest airports that do.'
            )}
        </p>
      </>
    ),
  };

  const sidebar = (
    <>
      {/* ARRIVAL AIRPORTS — several, because each one carries the destinations it serves and
          "Rhodes or Kos" is a real answer. Nothing ticked means any airport, so the list needs
          no row for that. Rendered only when the scope HAS linked airports, so it never appears
          as an empty control promising a narrowing that cannot happen. */}
      {/* Only for one picked city with two or more arrival airports (Levent 23 Oct). */}
      {showArrivals && (
        <FilterSection title={t('filters.arrivalAirport', 'Arrival airport')} defaultOpen={filters.arrivals?.length > 0}>
          <p className={styles.apHint}>{t('filters.pickAirports', 'Choose one or more airports')}</p>
          {filters.arrivals.length > 0 && (
            <div className={styles.scopeChips}>
              {filters.arrivals.map((code) => (
                <span key={code} className={styles.scopeChip}>
                  {arrivalRows.find((a) => a.code === code)?.city || code} ({code})
                  <button type="button" className={styles.scopeChipX} onClick={() => toggleArrival(code)}
                    aria-label={t('filters.removeAirport', { code, defaultValue: 'Remove {{code}}' })}>×</button>
                </span>
              ))}
            </div>
          )}
          <AirportList
            rows={arrivalRows}
            selected={filters.arrivals}
            onPick={toggleArrival}
            multiple
            name="arrivalAirport"
            language={i18nInstance.language}
          />
        </FilterSection>
      )}

      {/* CONNECTIONS (build order, step 13) — non-stop only. Shown once it can change something:
          a priced flight has a stop (the airport allows one), or it is already ticked so it can be
          unticked. With every destination direct-only it would filter nothing, so it stays away. */}
      {filters.transport === 'package' && (filters.nonstop || allHotels.some((h) => (h.pkg?.flight?.stops || 0) > 0)) && (
        <FilterSection title={t('filters.connections', 'Connections')} defaultOpen={!!filters.nonstop}>
          {/* The same two states as the hotel page's flight list (UI-12, §12B.9): untouched is
              every route the destination allows, ticked is direct both ways. */}
          <FilterCheck
            label={t('filters.nonstopBothWays', 'Direct outbound and return only')}
            checked={filters.nonstop}
            onChange={() => setFilter('nonstop', !filters.nonstop)}
          />
          <p className={styles.originNote}>{t('filters.nonstopNote', 'Leave this off for every route the destination allows, which may include one connection. Tick it to price direct flights out and back only.')}</p>
        </FilterSection>
      )}

      {/* Price range on the total trip price (all travellers), also where cards show p.p. —
          the label says so (Levent's status list, 30 Nov 2026). */}
      <FilterSection title={t('filters.priceRange', 'Total trip price')} defaultOpen>
        {/* Typed bounds as well as the handles: a slider is fine for "roughly", useless for
            "under 900". Both write the same two filters, so they cannot disagree. Committed on
            blur and on Enter rather than per keystroke — mid-word a "9" of "900" is a real
            bound and would fire a search for it. */}
        <div className={styles.priceInputs}>
          <label className={styles.priceInput}>
            <span>{t('filters.priceFrom', 'From')}</span>
            <input
              type="number" inputMode="numeric" min={0} step={PRICE_STEP}
              defaultValue={filters.minPrice}
              aria-invalid={priceError?.key === 'minPrice' || undefined}
              key={`min-${filters.minPrice}-${priceBoxes}`}
              placeholder={Math.round(floorPrice).toLocaleString('nl-BE')}
              onBlur={(e) => onTypedMin(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              aria-label={t('filters.minPrice', 'Minimum price')}
            />
          </label>
          <label className={styles.priceInput}>
            <span>{t('filters.priceTo', 'To')}</span>
            <input
              type="number" inputMode="numeric" min={0} step={PRICE_STEP}
              defaultValue={filters.maxPrice}
              aria-invalid={priceError?.key === 'maxPrice' || undefined}
              key={`max-${filters.maxPrice}-${priceBoxes}`}
              placeholder={Math.round(ceiling).toLocaleString('nl-BE')}
              onBlur={(e) => onTypedMax(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              aria-label={t('filters.maxPrice', 'Maximum price')}
            />
          </label>
        </div>
        {priceError && (
          <p className={styles.priceError} role="alert">
            {priceError.key === 'maxPrice'
              ? t('filters.maxTooLow', { from: priceLabel(priceError.low), to: priceLabel(ceiling), defaultValue: 'No trips for this budget. Enter an amount between {{from}} and {{to}}.' })
              : t('filters.minTooHigh', { to: priceLabel(priceError.high), defaultValue: 'No trips from this amount. Enter an amount up to {{to}}.' })}
          </p>
        )}
        <div className={styles.priceSliderWrap}>
          <div className={styles.priceDual}>
            <div className={styles.priceDualTrack}>
              <div className={styles.priceDualFill} style={{ left: `${(minPos / scale.steps) * 100}%`, right: `${100 - (maxPos / scale.steps) * 100}%` }} />
            </div>
            <input type="range" className={`${styles.filterRange} ${styles.rangeDual}`} min={0} max={scale.steps} step={1} value={minPos} onChange={(e) => onMinPrice(e.target.value)} aria-label={t('filters.minPrice', 'Minimum price')} aria-valuetext={priceLabel(minValue)} data-floor={floorPrice} data-ceiling={ceiling} />
            <input type="range" className={`${styles.filterRange} ${styles.rangeDual}`} min={0} max={scale.steps} step={1} value={maxPos} onChange={(e) => onMaxPrice(e.target.value)} aria-label={t('filters.maxPrice', 'Maximum price')} aria-valuetext={priceLabel(maxValue)} data-floor={floorPrice} data-ceiling={ceiling} />
          </div>
          {/* The two ends are the prices this search returned (cheapest, dearest); the chosen
              window shows only once a bound is set. */}
          <div className={styles.priceSliderLabels}>
            <span>{priceLabel(floorPrice)}</span>
            <span>{priceLabel(ceiling)}</span>
          </div>
          {chosenRange && <div className={styles.priceSliderChosen}><span className={styles.priceSliderCurrent}>{chosenRange}</span></div>}
        </div>
        {priceBounded && (
          <button type="button" className={styles.filterClearLink} onClick={clearPrice}>
            {t('filters.clearPrice', 'Clear price range')}
          </button>
        )}
      </FilterSection>

      {/* Board Type — DYNAMIC from the cache: only boards that exist for this search, with counts. */}
      <FilterSection title={t('filters.boardType', 'Board Type')} defaultOpen={filters.boards?.length > 0}>
        {Object.keys(boardFacets).length === 0 ? (
          <p className={styles.filterEmpty}>{loading ? t('filters.loading', 'Loading…') : t('filters.noBoardData', 'No board data for this search.')}</p>
        ) : (
          <FacetList
            items={Object.entries(boardFacets).sort((a, b) => b[1] - a[1])}
            isChecked={([code]) => filters.boards.includes(code)}
            render={([code, n]) => (
              <FilterCheck key={code} label={`${getBoardLabel(code)} (${n})`} checked={filters.boards.includes(code)} onChange={() => toggleCode('boards', code)} />
            )}
          />
        )}
      </FilterSection>

      {/* Offers — only those inside a shown price for this search, with counts (Levent, 12 Nov
          2026). Hidden when the search has none; a ticked one stays so it can be unticked. */}
      {PROMO_CODES.some((c) => promoFacets[c] > 0 || filters.promos.includes(c)) && (
        <FilterSection title={t('filters.promos', 'Offers')} defaultOpen={filters.promos?.length > 0}>
          <FacetList
            items={PROMO_CODES.filter((c) => promoFacets[c] > 0 || filters.promos.includes(c))}
            isChecked={(c) => filters.promos.includes(c)}
            render={(c) => (
              <FilterCheck key={c} label={`${promoLabel(c)} (${promoFacets[c] || 0})`} checked={filters.promos.includes(c)} onChange={() => toggleCode('promos', c)} />
            )}
          />
        </FilterSection>
      )}

      {/* Room facilities — set by a theme link (no count yet), kept visible so they can be unticked. */}
      {filters.roomFeatures?.length > 0 && (
        <FilterSection title={t('filters.roomFeatures', 'Room')} defaultOpen>
          {ROOM_FEATURE_CODES.filter((c) => filters.roomFeatures.includes(c)).map((c) => (
            <FilterCheck key={c} label={roomFeatureLabel(c)} checked onChange={() => toggleCode('roomFeatures', c)} />
          ))}
        </FilterSection>
      )}

      {/* Star Rating — DYNAMIC from the admin facets, with counts. */}
      <FilterSection title={t('filters.starRating', 'Star Rating')} defaultOpen={filters.stars?.length > 0}>
        {facets.stars.length === 0 ? (
          <p className={styles.filterEmpty}>{facetsStatus === 'loading' ? t('filters.loading', 'Loading…') : t('filters.noStarData', 'No star data for this search.')}</p>
        ) : (
          <FacetList
            items={facets.stars}
            isChecked={(s) => filters.stars.includes(s.stars)}
            render={(s) => (
              <FilterCheck
                key={s.stars}
                // The stars as the hotel cards draw them: their size and their yellow (Levent,
                // 6 Dec 2026), then the words and the count in the filter's own text.
                label={(
                  <>
                    {s.stars > 0 && <span className={styles.filterStars} aria-hidden="true">{'★'.repeat(s.stars)}</span>}
                    {`${starLabel(s.stars)} (${s.hotels})`}
                  </>
                )}
                checked={filters.stars.includes(s.stars)}
                onChange={() => toggleCode('stars', s.stars)}
              />
            )}
          />
        )}
      </FilterSection>

      {/* Accommodation Type — DYNAMIC from the admin facets (group 20), with counts. OR-within
          (a hotel IS one type), so ticking several widens to "any of these". */}
      {/* GUEST RATING — the harvested TripAdvisor score, on the same /10 scale the cards show.
          Radios, not checkboxes: each row is a threshold ("8,0 and better"), so two ticked would
          only ever mean the lower one. The section appears only once the backend sends the facet,
          so an older admin build simply leaves it out rather than showing an empty box.

          A hotel with no harvested rating is not in any band, and picking one therefore hides it.
          That is what the filter says, but it is also why it clears in one click. */}
      {facets.review?.length > 0 && (
        <FilterSection title={t('filters.review', 'Guest rating')} defaultOpen={!!filters.minRating}>
          <div role="radiogroup" aria-label={t('filters.review', 'Guest rating')}>
            <FacetList
              items={facets.review}
              isChecked={(band) => Number(filters.minRating) === band.minRating}
              render={(band) => (
              <label key={band.minRating} className={styles.reviewRow}>
                <input
                  type="radio"
                  name="reviewBand"
                  checked={Number(filters.minRating) === band.minRating}
                  onChange={() => setFilter('minRating', band.minRating)}
                />
                <span className={styles.reviewScore}>
                  {band.minRating.toLocaleString(numberLocale, { minimumFractionDigits: 1 })}
                  <small>/10</small>
                </span>
                <span className={styles.reviewWord}>{scoreWord(band.minRating)}</span>
                <span className={styles.reviewCount}>({band.hotels.toLocaleString(numberLocale)})</span>
              </label>
              )}
            />
          </div>
          {filters.minRating !== '' && (
            <button type="button" className={styles.filterClearLink} onClick={() => setFilter('minRating', '')}>
              {t('filters.clearReview', 'Clear rating')}
            </button>
          )}
        </FilterSection>
      )}

      <FilterSection title={t('filters.accommodationType', 'Accommodation Type')} defaultOpen={filters.accommodation?.length > 0}>
        {facets.accommodation.length === 0 ? (
          <p className={styles.filterEmpty}>{facetsStatus === 'loading' ? t('filters.loading', 'Loading…') : t('filters.noAccommodationData', 'No accommodation data for this search.')}</p>
        ) : (
          <FacetList
            items={facets.accommodation}
            isChecked={(a) => filters.accommodation.includes(a.code)}
            render={(a) => (
              <FilterCheck key={a.code} label={`${cap(facetName(a))} (${a.hotels})`} checked={filters.accommodation.includes(a.code)} onChange={() => toggleCode('accommodation', a.code)} />
            )}
          />
        )}
      </FilterSection>

      {/* Holiday Type — DYNAMIC from the admin facets (only themes that apply to the scope, with counts). */}
      {/* Holiday Types (Levent, 17-18 Nov 2026): Zonvakanties, Stedentrips, … — category Holiday. */}
      <FilterSection title={t('filters.holidayType', 'Holiday Types')} defaultOpen={filters.themes?.length > 0}>
        {facetsStatus === 'error' ? (
          <p className={styles.filterEmpty}>{t('filters.holidayTypesUnavailable', 'Holiday types unavailable (content service unreachable).')}</p>
        ) : facetsStatus === 'loading' && facets.holiday.length === 0 ? (
          <p className={styles.filterEmpty}>{t('filters.loadingHolidayTypes', 'Loading holiday types…')}</p>
        ) : themeFacets.length === 0 ? (
          <p className={styles.filterEmpty}>{t('filters.noHolidayTypes', 'No holiday types for this search.')}</p>
        ) : (
          <FacetList
            items={themeFacets}
            isChecked={(type) => filters.themes.includes(type.id)}
            render={(type) => (
              <FilterCheck
                key={type.id}
                label={`${localLabel(type.name)} (${type.hotels})`}
                checked={filters.themes.includes(type.id)}
                onChange={() => toggleCode('themes', type.id)}
              />
            )}
          />
        )}
      </FilterSection>

      {/* Holiday Themes (Levent, 17-18 Nov 2026): the active themes (All Inclusive, Honeymoon, …)
          that have holidays in THIS search, with how many — counted by the admin over the results
          with each theme's rule. A ticked theme searches its rule (utils/holidayThemes.js); one no
          longer in the list stays shown so it can be unticked. */}
      <FilterSection title={t('filters.holidayThemes', 'Holiday Themes')} defaultOpen={filters.hthemes?.length > 0 || !!filters.adultsOnly}>
        {hthemeItems.length === 0 ? (
          <p className={styles.filterEmpty}>
            {facets.hthemes ? t('filters.noHolidayThemes', 'No holiday themes for this search.') : t('filters.loading', 'Loading…')}
          </p>
        ) : (
          <FacetList
            items={hthemeItems}
            isChecked={(th) => filters.hthemes.includes(th.id)}
            render={(th) => (
              <FilterCheck
                key={th.id}
                label={th.hotels != null ? `${localLabel(th.name)} (${th.hotels})` : localLabel(th.name)}
                checked={filters.hthemes.includes(th.id)}
                onChange={() => toggleCode('hthemes', th.id)}
              />
            )}
          />
        )}
        {/* The old "Adults Only" checkbox (§12B.5). Since 19 Nov 2026 the Adults Only THEME (Geo data,
            rule adultsOnly = true) is the one filter, so the checkbox showed the same option twice
            (Levent). It now appears only while ticked, from an older link (?adultsOnly=1), so it can be
            unticked. */}
        {filters.adultsOnly && (
          <FilterCheck
            label={facets.adultsOnlyCount != null ? `${t('filters.adultsOnly', 'Adults only')} (${facets.adultsOnlyCount})` : t('filters.adultsOnly', 'Adults only')}
            checked={filters.adultsOnly}
            onChange={() => setFilter('adultsOnly', !filters.adultsOnly)}
          />
        )}
      </FilterSection>

      {/* Distance — filter by MAX distance to the beach / city centre (admin facets group 40).
          Single-select per type; re-picking the active option clears it. */}
      {(facets.beachDistance.length > 0 || facets.centreDistance.length > 0) && (
        <FilterSection title={t('filters.distance', 'Distance')} defaultOpen={!!filters.maxBeach || !!filters.maxCentre}>
          {facets.beachDistance.length > 0 && (
            <>
              <div className={styles.scopeGroupLabel}>{t('filters.toBeach', 'To the beach')}</div>
              <FacetList
                items={facets.beachDistance}
                isChecked={(b) => filters.maxBeach === b.maxMetres}
                render={(b) => (
                  <FilterCheck key={`b${b.maxMetres}`} label={`${metresLabel(b.maxMetres)} (${b.hotels})`} checked={filters.maxBeach === b.maxMetres} onChange={() => setMaxDistance('maxBeach', b.maxMetres)} />
                )}
              />
            </>
          )}
          {facets.centreDistance.length > 0 && (
            <>
              <div className={styles.scopeGroupLabel}>{t('filters.toCentre', 'To the city centre')}</div>
              <FacetList
                items={facets.centreDistance}
                isChecked={(c) => filters.maxCentre === c.maxMetres}
                render={(c) => (
                  <FilterCheck key={`c${c.maxMetres}`} label={`${metresLabel(c.maxMetres)} (${c.hotels})`} checked={filters.maxCentre === c.maxMetres} onChange={() => setMaxDistance('maxCentre', c.maxMetres)} />
                )}
              />
            </>
          )}
        </FilterSection>
      )}

      {/* Facilities — DYNAMIC from the admin facets (group 70), unique with counts. */}
      <FilterSection title={t('filters.facilities', 'Facilities')} defaultOpen={filters.facilities?.length > 0}>
        {facets.facilities.length === 0 ? (
          <p className={styles.filterEmpty}>{facetsStatus === 'loading' ? t('filters.loading', 'Loading…') : t('filters.noFacilitiesData', 'No facilities data for this search.')}</p>
        ) : (
          <FacetList
            items={facets.facilities}
            isChecked={(f) => filters.facilities.includes(f.code)}
            render={(f) => (
              <FilterCheck key={f.code} label={`${facetName(f)} (${f.hotels})`} checked={filters.facilities.includes(f.code)} onChange={() => toggleCode('facilities', f.code)} />
            )}
          />
        )}
      </FilterSection>

      {/* Family & Kids — curated child-friendly amenities (admin facets), with counts. */}
      {facets.kids.length > 0 && (
        <FilterSection title={t('filters.familyKids', 'Family & Kids')} defaultOpen={filters.kids?.length > 0}>
          <FacetList
            items={facets.kids}
            isChecked={(k) => filters.kids.includes(k.code)}
            render={(k) => (
              <FilterCheck key={k.code} label={`${facetName(k)} (${k.hotels})`} checked={filters.kids.includes(k.code)} onChange={() => toggleCode('kids', k.code)} />
            )}
          />
        </FilterSection>
      )}

      {/* Activities — DYNAMIC from the admin facets (groups 73/74/90 + 71 catering), with counts.
          Keyed by group AND code: the same code appears in several groups under different names
          (410 is both Hot tub and Surfing), so the bare code is not a unique row identity. */}
      <FilterSection title={t('filters.activities', 'Activities')} defaultOpen={filters.activities?.length > 0}>
        {facets.activities.length === 0 ? (
          <p className={styles.filterEmpty}>{facetsStatus === 'loading' ? t('filters.loading', 'Loading…') : t('filters.noActivitiesData', 'No activities data for this search.')}</p>
        ) : (
          <FacetList
            items={facets.activities}
            isChecked={(a) => filters.activities.some((x) => actMatches(x, a))}
            render={(a) => (
              <FilterCheck key={`${a.groupCode ?? ''}:${a.code}`} label={`${facetName(a)} (${a.hotels})`} checked={filters.activities.some((x) => actMatches(x, a))} onChange={() => toggleActivity(a)} />
            )}
          />
        )}
      </FilterSection>

      {/* No Room Type filter: §12B.5 removes "Soort kamer".
          A room is chosen on the hotel page, against that hotel's real rates and what each one
          costs, which is where the choice means something. Filtering the LIST by it hid hotels
          that DO sell the room, because the cheapest rate the search happened to price was a
          different one. The card does not name the room either (the approved card, Nov 2026,
          carries the board and the kind of property); the room vocabulary lives on the hotel
          page, where the choice is made. */}

      {/* No Cancellation filter. We don't state a rate's cancellation terms anywhere in the
          journey any more, so offering to filter by them promised a distinction the rest of
          the site then refused to show. `refundable` stays in the filter model at its 'any'
          default (and buildRequest still omits it at that value), so nothing is sent. */}
    </>
  );

  const bestValueId = cheapestCode ?? null;

  /* The heading (Levent 28 Oct): what the search is about, read from the live filters, so it
     follows every change. ONE type or theme and/or ONE place; more than one of either reads as
     the general "Ontdek onze vakanties" (utils/resultsHeading). A holiday type's own places are
     not "a place": only what the traveller picked counts there. */
  const headingTypes = (() => {
    const found = new Set();
    // "Alle vakanties" is every type, so it is not one: "Ontdek onze vakanties in Turkije".
    if (urlHolidayType && urlHolidayType !== GENERAL_TYPE) found.add(localLabel(urlLabel || urlHolidayType.replace(/-/g, ' ')));
    filters.themes.forEach((id) => { const n = facets.holiday.find((h) => h.id === id)?.name; if (n) found.add(localLabel(n)); });
    const door = entryOf(params.get('entry'));
    if (!urlHolidayType && door === LAST_MINUTE) found.add('Last Minutes');
    if (!urlHolidayType && door === ALL_INCLUSIVE) found.add('All Inclusive');
    if (filters.adultsOnly) found.add('Adults Only');
    return [...found];
  })();
  const headingType = headingTypes.length === 1 ? headingTypes[0] : '';
  const headingPlace = (() => {
    if (usingDefaultScope) return { name: '', keys: [] };
    const leaves = scopeLeaves(urlHolidayType ? pickedScope : scope, scopeCities);
    const n = leaves.countries.length + leaves.destinations.length + leaves.zones.length;
    if (n !== 1) return { name: '', keys: [] };
    if (leaves.countries.length) {
      const c = leaves.countries[0];
      const opt = countryOptions.find((o) => o.code === c);
      // Before the country list has loaded there is no Geo Data name, and geoCountryName would
      // hand a Dutch page the bare code ("TR"); the browser's name covers that moment.
      return { name: (!urlHolidayType && localLabel(urlLabel)) || (opt?.name ? geoCountryName(c, i18nInstance.language, opt.name) : countryName(c, i18nInstance.language, c)), keys: [`country:${c}`] };
    }
    if (leaves.destinations.length) {
      const d = leaves.destinations[0];
      return { name: localLabel((!urlHolidayType && urlLabel) || scopeCities.find((x) => x.code === d)?.name || d), keys: [`destination:${d}`] };
    }
    const z = leaves.zones[0];
    const zn = scopeZones.find((x) => zoneKey(x) === z)?.name;
    return { name: localLabel((!urlHolidayType && urlLabel) || zn || z), keys: [`zone:${z}`] };
  })();
  const headingLang = String(i18nInstance.language || 'nl').startsWith('en') ? 'en' : 'nl';
  // A landing page's own words (heading, intro, trail) are written in Dutch, and about ITS search.
  // An English visitor gets the standard English heading instead, and so does a visitor who
  // changed the page's departure airports: "Vakanties vanaf Maastricht" above holidays from
  // Düsseldorf (Levent, 23 Dec 2026, 04C-D.07 and 04C-D.20). The page's address and its SEO
  // record stay as they are.
  const pageOrigins = seo ? parseOrigins(params.get('origin'), params.get('origins')) : [];
  const originsChanged = pageOrigins.length > 0
    && (filters.transport !== 'package' || [...pageOrigins].sort().join() !== [...(filters.origins || [])].sort().join());
  const pageSpeaks = !!seo && headingLang === 'nl' && !originsChanged;
  const headingOrigin = pageOrigins.length && filters.transport === 'package' && filters.origins?.length === 1
    ? airportCity(filters.origins[0]) : '';
  const heading = resultsHeading({
    type: headingType,
    place: headingPlace.name,
    origin: headingOrigin,
    lang: headingLang,
    custom: customHeading(cmsConfig?.sectionHeaders?.resultsHeadings, { type: headingType, placeKeys: headingPlace.keys, lang: headingLang }),
  });
  // An SEO landing page: its trail always, its H1 / intro / main content when an author
  // published them (the resolver's `authored`: a draft never shows).
  const seoCrumbs = pageSpeaks && seo.breadcrumbs?.length > 1 ? seo.breadcrumbs : null;
  // A normal search for one country or destination shows that place's general record
  // (useGeneralSeo). A holiday type or theme keeps its own pages, several places have no text of
  // their own, and the records are Dutch: in those cases, the standard heading.
  const general = !seo && headingLang === 'nl' && !headingTypes.length && !filters.themes.length;
  const generalSeo = useGeneralSeo(general ? headingPlace.keys[0] : null);
  const seoAuthored = pageSpeaks && seo.authored ? seo : generalSeo;

  // The search bar's fields. Dates in the house format (dd/mm/yyyy), never the browser's.
  const dmy = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
  const barFields = [
    {
      key: 'scope', wide: true, chevron: false,
      icon: 'M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
      label: t('bar.destination', 'Destination'),
      value: scopeLabel || t('bar.chooseDestination', 'Choose a destination'),
    },
    {
      key: 'date',
      icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2z',
      label: t('bar.departureDate', 'Departure date'),
      value: undatedSearch ? t('hero.anyDate', 'Any date') : dmy(fetchParams.checkIn),
    },
    {
      key: 'duration',
      icon: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 012 2v14a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2zM8 14h.01M12 14h.01M16 14h.01',
      label: t('bar.duration', 'Travel duration'),
      value: undatedSearch && !urlDuration
        ? t('bar.anyDuration', 'No preference')
        : t(`home:hero.durations.${selectedBand.key}`, selectedBand.label),
    },
    {
      key: 'travellers',
      icon: 'M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75',
      label: t('bar.travellers', 'Travellers & rooms'),
      value: `${guestSummary} · ${t('bar.rooms', { count: Number(fetchParams.rooms) || 1, defaultValue_one: '{{count}} room', defaultValue_other: '{{count}} rooms' })}`,
    },
    {
      key: 'transport',
      icon: 'M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-1 .1-1.1.6l-.1.5c-.1.4.1.9.5 1.1L9 11l-4 4H2l-1 2 4 1 1 4 2-1v-3l4-4 2.7 4.8c.2.4.7.6 1.1.5l.5-.1c.5-.1.7-.6.6-1.1z',
      label: t('bar.transport', 'Transport'),
      value: transportOptions.find((o) => o.value === filters.transport)?.label || '',
    },
    {
      key: 'origins',
      icon: 'M12 2v3M8 5h8l-1.5 5h-5zM10 10l-1 11M14 10l1 11M6 21h12M9.5 15h5',
      label: t('bar.origins', 'Departure airports'),
      // Hotel only flies nobody anywhere, so there is nothing to choose here.
      disabled: filters.transport !== 'package',
      value: filters.transport !== 'package'
        ? t('bar.noFlight', 'No flight')
        : noOriginPreference
          ? t('bar.anyAirport', 'From any airport')
          : activeOrigins.length === 1
            ? t('bar.fromCity', { city: airportCity(activeOrigins[0]), defaultValue: 'From {{city}}' })
            : t('bar.fromAirports', { count: activeOrigins.length, defaultValue: 'From {{count}} airports' }),
    },
  ];

  // "Search holidays": apply what is still pending (only the travellers ever are, §15) and go
  // to the list. A date of birth still missing opens the travellers panel to say so.
  const searchFromBar = () => {
    if (travellersDirty) {
      if (!dobsValid) { setBarOpen('travellers'); saveTravellers(); return; }
      saveTravellers();
    }
    setBarOpen(null);
    setBarExpanded(false);
    mainRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };

  const doorChips = heroChips.filter((c) => c.door);

  // The destinations whose prices failed, by name: only when they are few and all have one. A long
  // list, or a code ("AYT"), tells the traveller nothing (Levent, 23 Dec 2026, 04C-D.25).
  const pkgFailedNames = (() => {
    const names = [...new Set(pkgFailed)].map((d) => scopeCities.find((c) => c.code === d)?.name);
    return names.length > 0 && names.length <= 3 && names.every(Boolean) ? names.join(', ') : '';
  })();

  return (
    <div className={styles.page}>
      {/* Hero header */}
      <header className={styles.hero}>
        <div className={styles.heroInner}>
          {seoCrumbs ? (
            // An SEO landing page: its own trail, as links (SEO §13: Home › Zonvakanties › Turkije).
            <nav className={styles.breadcrumb} aria-label={t('hero.breadcrumb', 'Breadcrumb')}>
              {seoCrumbs.map((c, i) => (
                <span key={`${c.label}-${i}`} className={styles.bcItem}>
                  {i > 0 && <span className={styles.bcSep}>·</span>}
                  {c.path && i < seoCrumbs.length - 1
                    ? <Link to={c.path} className={styles.bcLink}>{c.label}</Link>
                    : <span className={styles.bcActive} aria-current={i === seoCrumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}
                </span>
              ))}
            </nav>
          ) : (
            <div className={styles.breadcrumb}>
              <span>{t('hero.home', 'Home')}</span>
              <span className={styles.bcSep}>·</span>
              <span>{t('hero.holidays', 'Holidays')}</span>
              <span className={styles.bcSep}>·</span>
              <span className={styles.bcActive}>{scopeLabel || t('hero.results', 'Results')}</span>
            </div>
          )}
          <h1 className={styles.heroTitle}>
            {/* The SEO page's H1 when an author published one (CMS → SEO Pages). */}
            {seoAuthored?.h1 ? seoAuthored.h1 : <>{heading.before}<em>{heading.em}</em>{heading.after}</>}
          </h1>
          {barOpen && (
            // Click-away. A transparent sheet behind the open panel rather than a document
            // listener, so it cannot fight the popovers inside the panel.
            <button
              type="button"
              className={styles.barScrim}
              aria-label={t('bar.close', 'Close')}
              onClick={() => setBarOpen(null)}
            />
          )}
          <div
            ref={barRef}
            className={`${styles.searchBar} ${barExpanded ? styles.barExpanded : ''}`}
            role="search"
            aria-label={t('bar.aria', 'Change your search')}
          >
            {/* Phones: the six fields would fill the first screen before a single result, so
                the bar folds into one line saying what is being searched, and "Change" opens
                the fields. Hidden from 641px, where the bar is always open. */}
            <button
              ref={barSummaryRef}
              type="button"
              className={styles.barSummary}
              onClick={() => setBarExpanded(true)}
              aria-expanded={barExpanded}
            >
              <span className={styles.barIcon}><Icon d={barFields[0].icon} size={20} sw={1.8} /></span>
              <span className={styles.barText}>
                <span className={styles.barSumPlace}>{barFields[0].value}</span>
                <span className={styles.barSumMeta}>
                  {barFields.filter((f) => ['date', 'duration', 'travellers', 'transport'].includes(f.key)).map((f) => f.value).join(' · ')}
                </span>
              </span>
              <span className={styles.barSumEdit}>{t('bar.edit', 'Change')}</span>
            </button>
            {barExpanded && (
              <div className={styles.barHead}>
                <span className={styles.barHeadTitle}>{t('bar.aria', 'Change your search')}</span>
                <button type="button" className={styles.barHeadClose} autoFocus onClick={closeBar} aria-label={t('bar.close', 'Close')}>
                  <Icon d="M6 6l12 12M18 6L6 18" size={18} sw={2.2} />
                </button>
              </div>
            )}
            {barFields.map((f) => {
              const open = barOpen === f.key;
              return (
                <div
                  key={f.key}
                  className={`${styles.barField} ${f.wide ? styles.barFieldWide : ''} ${open ? styles.barFieldOn : ''}`}
                  data-bar={f.key}
                >
                  <button
                    type="button"
                    className={styles.barBtn}
                    onClick={() => setBarOpen((o) => (o === f.key ? null : f.key))}
                    aria-expanded={open}
                    aria-haspopup="dialog"
                    disabled={f.disabled}
                  >
                    <span className={styles.barIcon}><Icon d={f.icon} size={20} sw={1.8} /></span>
                    <span className={styles.barText}>
                      <span className={styles.barLabel}>{f.label}</span>
                      <span className={styles.barValue}>{f.value}</span>
                    </span>
                    {f.chevron !== false && (
                      <span className={`${styles.barChev} ${open ? styles.barChevOpen : ''}`}>
                        <Icon d="M6 9l6 6 6-6" size={16} sw={2.2} />
                      </span>
                    )}
                  </button>
                  {open && (
                    <div ref={barPopRef} className={`${styles.barPop} ${styles[`barPop_${f.key}`] || ''}`} role="dialog" aria-label={f.label}>
                      {/* Every panel closes with a button of its own too (04C-D.12), not only by
                          clicking beside it. */}
                      <div className={styles.barPopHead}>
                        <span className={styles.barPopTitle}>{f.label}</span>
                        <button type="button" className={styles.barPopClose} onClick={() => setBarOpen(null)} aria-label={t('bar.close', 'Close')}>
                          <Icon d="M6 6l12 12M18 6L6 18" size={16} sw={2.2} />
                        </button>
                      </div>
                      {barPanels[f.key]}
                    </div>
                  )}
                </div>
              );
            })}
            <button type="button" className={styles.barSearch} onClick={searchFromBar} disabled={pendingSearch}>
              {pendingSearch
                ? <span className={styles.applySpinner} aria-hidden="true" />
                : <Icon d="M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.35-4.35" size={18} sw={2.2} />}
              {t('bar.search', 'Search holidays')}
            </button>
          </div>
          {/* SEO landing page: the intro, then the main content folded with Read more. Below the
              search bar, above the results, so it never sits under hundreds of hotels and a Load
              more (Levent, 10 Dec 2026). Nothing when no text was written. */}
          {seoAuthored && <SeoText key={seoAuthored.canonicalPath} intro={seoAuthored.intro} content={seoAuthored.content} />}
        </div>
      </header>

      {/* Toolbar */}
      <div className={styles.toolbar}>
        <div className={styles.toolbarInner}>
          <div className={styles.resultCount}>
            {loading ? (
              <span className={styles.countSearching}>
                <span className={styles.countPulse} />
                {t('toolbar.searching', 'Searching the best deals…')}
              </span>
            ) : countPending ? (
              // The total is still being worked out, so no number is shown (UI-08). Printing the
              // running one would state a figure we are about to contradict: with Flight + Hotel
              // the destinations answer group by group, so an early total is simply the sum of
              // whoever replied first, and after a filter change the number on screen belongs to
              // the previous filters entirely.
              <span className={styles.countSearching}>
                <span className={styles.countPulse} />
                {t('common:listing.calculating', 'Calculating…')}
              </span>
            ) : (
              // No count while the search failed: "0 holidays found" would claim there is
              // nothing, which is a verdict a failed search has not reached.
              <span className={styles.countText}>{!searchError && countPhrase}</span>
            )}
          </div>
          {/* The trip the list is for is the search bar above; repeating it here as a line only
              crowded the count. What a homepage door applied stays, as it is not in the bar. */}
          {doorChips.length > 0 && (
            <div className={styles.tripStrip}>
              {doorChips.map((c) => (
                <span key={c.text} className={styles.tripStop}>
                  <Icon d={c.icon} size={13} sw={1.8} />
                  {c.text}
                </span>
              ))}
            </div>
          )}
          <div className={styles.toolbarRight}>
            <div className={styles.sortWrap}>
              <span className={styles.sortLabel}>
                <Icon d="M11 5h10M11 9h7M11 13h4M3 17l3 3 3-3M6 18V4" size={14} sw={2} />
                {t('sort.label', 'Sort')}
              </span>
              <SelectMenu triggerClassName={styles.sortSelect} ariaLabel={t('sort.aria', 'Sort results')} value={filters.sortBy}
                onChange={(v) => setFilter('sortBy', v)} chevron align="end"
                options={SORT_OPTIONS.map((o) => ({ value: o.value, label: t(`sort.${o.value}`, o.label) }))} />
            </div>
            <button className={styles.mobileFilterBtn} onClick={() => setDrawerOpen(true)}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
              </svg>
              {t('filters.title', 'Filters')}
              {activeCount > 0 && <span className={styles.filterCount}>{activeCount}</span>}
            </button>
          </div>
        </div>
      </div>

      {/* Main layout */}
      <div className={styles.main} ref={mainRef}>
        <aside className={styles.sidebar}>
          <div className={styles.filterCard}>
            <div className={styles.filterCardHead}>
              <Icon d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" size={15} sw={2} />
              <h2>{t('filters.title', 'Filters')}</h2>
              {activeCount > 0 && (
                <>
                  <span className={styles.filterCount}>{activeCount}</span>
                  <button className={styles.clearAllBtn} onClick={clearFilters}>{t('filters.clearAll', 'Clear all')}</button>
                </>
              )}
            </div>
            {sidebar}
          </div>
        </aside>

        <section className={styles.results}>
          <div className={`${styles.resultsList} ${filtering ? styles.listBusy : ''}`}>
            {/* What the vacation-type card the traveller came from asked for, and the way back
                out of it — the sidebar alone never explains why the list arrived pre-narrowed. */}
            {cardApplied && (
              <div className={styles.cardApplied}>
                <span className={styles.cardAppliedIcon}>
                  <Icon d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" size={15} sw={1.8} />
                </span>
                <div className={styles.cardAppliedText}>
                  <span className={styles.cardAppliedTitle}>{cardSummary.title || t('toolbar.cardApplied', 'Filters from your pick')}</span>
                  {cardSummary.labels.length > 0 && (
                    <span className={styles.cardAppliedChips}>
                      {cardSummary.labels.map((l, li) => (
                        <span key={`${li}-${l}`} className={styles.cardAppliedChip}>{l}</span>
                      ))}
                    </span>
                  )}
                </div>
                <button type="button" className={styles.cardAppliedX} onClick={clearCardFilters} aria-label={t('toolbar.removeCardFilters', 'Remove these filters')}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}
            {/* "Incl. flight": a destination the flight cache cannot calculate yet. Named only when
                the traveller picked that destination themselves, in a short customer message, by
                its name and never its code; a general search with other results says nothing
                (Levent, 16 Dec 2026). The admin logs the codes (logUnknownDestinations). */}
            {/* Without any other result the empty state below says it instead, not twice. */}
            {!loading && applied.transport === 'package' && askedUnknown.length > 0 && allHotels.length > 0 && (
              <div className={styles.pkgNotice} role="status">
                {askedUnknownNames.length === askedUnknown.length
                  ? t('pkg.unknownDestinations', {
                    places: askedUnknownNames.join(', '),
                    defaultValue: 'We cannot show flight + hotel prices for {{places}} right now. Try other dates, or choose Hotel only.',
                  })
                  : t('pkg.unknownChosen', 'We cannot show flight + hotel prices for your chosen destination right now. Try other dates, or choose Hotel only.')}
              </div>
            )}
            {/* No notice for destinations without flights on these dates (Levent 23 Oct: not wanted). */}
            {/* Some destinations could not be loaded (timeout, outage). Said, with a retry: the
                list is not "every package there is" while they are missing. */}
            {!loading && applied.transport === 'package' && pkgFailed.length > 0 && allHotels.length > 0 && (
              <div className={styles.pkgNotice} role="status">
                {pkgFailedNames
                  ? t('pkg.failedDestinations', {
                    places: pkgFailedNames,
                    defaultValue: 'Flight + hotel prices for {{places}} could not be loaded just now.',
                  })
                  : t('pkg.failedSome', 'The prices of some destinations could not be loaded just now. The other results are below.')}{' '}
                <button type="button" className={styles.pkgRetry} onClick={retrySearch}>{t('pkg.tryAgain', 'Try again')}</button>
              </div>
            )}
            {!loading && applied.transport === 'package' && pkgLoadingGroups > 0 && (
              <div className={styles.pkgLoading} role="status">{t('pkg.stillSearching', 'Still searching more destinations…')}</div>
            )}
            {loading ? (
              [0, 1, 2].map((i) => (
                <div key={i} className={styles.skeletonCard} style={{ animationDelay: `${i * 0.1}s` }}>
                  {/* Image placeholder: a flat tile with a picture glyph */}
                  <div className={styles.skImg}>
                    <svg className={styles.skImgIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="7.5" cy="7" r="2.5" />
                      <path d="M3 20l5.5-7 4 5 3-3.5L21 20z" />
                    </svg>
                    <span className={styles.skChip} />
                  </div>
                  {/* Content — mirrors stars → name → location → amenity chips → dates */}
                  <div className={styles.skBody}>
                    <div className={styles.skStars}>
                      {[0, 1, 2, 3, 4].map((s) => <span key={s} className={styles.skStar} />)}
                    </div>
                    <div className={`${styles.skLine} ${styles.skName}`} />
                    <div className={`${styles.skLine} ${styles.skLoc}`} />
                    <div className={styles.skChips}>
                      <span className={styles.skPill} />
                      <span className={`${styles.skPill} ${styles.skPillSm}`} />
                    </div>
                    <div className={styles.skDates}>
                      <span className={styles.skDate} />
                      <span className={styles.skNights} />
                    </div>
                  </div>
                  {/* Price column, as on a real card */}
                  <div className={styles.skRail}>
                    <div className={`${styles.skLine} ${styles.skRailLabel}`} />
                    <div className={`${styles.skLine} ${styles.skRailPrice}`} />
                    <div className={`${styles.skLine} ${styles.skRailMeta}`} />
                    <div className={styles.skRailCta} />
                  </div>
                </div>
              ))
            ) : !hasScope ? (
              <div className={styles.noResults}>
                <div className={styles.noResultsIcon}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/>
                  </svg>
                </div>
                <h3>{t('empty.chooseTitle', 'Select where you want to go')}</h3>
                <p>{t('empty.chooseText', 'Pick one or more countries or destinations in the “Where” filter.')}</p>
              </div>
            ) : searchError ? (
              <div className={styles.noResults} role="alert">
                <div className={styles.noResultsIcon}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5M12 16.5h.01" />
                  </svg>
                </div>
                <h3>{t('common:availability.temporarilyUnavailable', 'Availability temporarily unavailable')}</h3>
                <p>{t(`common:${messageKey(searchError)}`, 'We couldn’t check this just now. Please try again.')}</p>
                {isRetryable(searchError) && (
                  <button className={styles.applyBtn} style={{ maxWidth: 220 }} onClick={retrySearch}>{t('common:availability.checkAgain', 'Check again')}</button>
                )}
              </div>
            ) : displayHotels.length === 0 && onRequestBusy ? (
              /* The cache priced nothing, but another supplier is still being asked. "No results
                 found" would be a verdict we have not reached yet — and on a search for ONE
                 hotel by name it is the difference between "we cannot price it today" and "we do
                 not sell it at all". */
              <div className={styles.noResults}>
                <span className={styles.loadMoreSpin} />
                <h3>{t('empty.checkingTitle', 'Checking other suppliers…')}</h3>
                <p>{t('empty.checkingText', 'Nothing in our cached prices for these dates. Asking our other suppliers now.')}</p>
              </div>
            ) : displayHotels.length === 0 ? (
              <div className={styles.noResults}>
                <div className={styles.noResultsIcon}>
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
                    <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                  </svg>
                </div>
                <h3>{applied.transport === 'package' && pkgFailed.length > 0
                  ? t('pkg.failedTitle', 'We could not load all flight + hotel prices')
                  : applied.transport === 'package' && pkgUnknown.length > 0
                  ? t('pkg.noneYetTitle', 'No flight + hotel prices available right now')
                  : t('empty.noneTitle', 'No results found')}</h3>
                <p>
                  {/* A failed request is never "no results": the packages may well exist. */}
                  {applied.transport === 'package' && pkgFailed.length > 0
                    ? t('pkg.failedText', 'Some destinations did not answer in time. Try again in a moment.')
                    : applied.transport === 'package' && pkgUnknown.length > 0
                    ? t('pkg.noneYetText', 'We cannot show flight + hotel prices for this search right now. Try other dates, or choose Hotel only.')
                    : activeCount > 0
                    ? t('empty.noneFiltered', 'No stays match your filters. Try relaxing them or widening your price range.')
                    : t('empty.noneWiden', 'Try different dates or a wider area.')}
                </p>
                {applied.transport === 'package' && pkgFailed.length > 0 ? (
                  <button className={styles.applyBtn} style={{ maxWidth: 200 }} onClick={retrySearch}>{t('pkg.tryAgain', 'Try again')}</button>
                ) : activeCount > 0 && (
                  <button className={styles.applyBtn} style={{ maxWidth: 200 }} onClick={clearFilters}>{t('empty.clearFilters', 'Clear all filters')}</button>
                )}
              </div>
            ) : (
              displayHotels.map((h, i) => {
                const info      = infoMap[String(h.hotelCode)];
                // Never the hotel code: the real name, else a skeleton while the info loads, else
                // (the info request failed, or the hotel has no record) a neutral word.
                const dispName  = info?.name?.trim() || h.name
                  || (infoFailed.has(String(h.hotelCode)) ? t('card.hotelNameUnavailable', 'Hotel') : '');
                const dispStars = info?.stars ?? attrMap[String(h.hotelCode)]?.stars ?? h.stars;
                // Star (hotel) vs key (apartment) rating. The bulk info record carries the kind;
                // fall back to a plain star rating from the star count when info isn't in yet.
                const dispRating = info?.rating || (dispStars > 0 ? { kind: 'star', value: dispStars } : null);
                const gallery   = cardPhotos(info?.images);
                const dispImg   = info ? (gallery[0] ?? null) : h.img;
                const infoReady = !!info;
                // The hotel's OWN destination, from its info record — a country or multi-city
                // search must not deep-link every card to the first destination in the scope.
                const hotelDest = info?.destinationCode || attrMap[String(h.hotelCode)]?.destinationCode || priceScope?.destinations?.[0] || '';
                const imgIdx    = gallery.length ? Math.min(cardIdx[h.hotelCode] || 0, gallery.length - 1) : 0;
                // A photo that failed in every size (Hotelbeds deleted the file — 22 Oct 2026, ~11 % of
                // hotels) is skipped: the card shows the next working photo of the gallery instead of
                // "no images". Only when every photo failed does the no-photo tile appear.
                const curImg    = gallery.length
                  ? ([...gallery.slice(imgIdx), ...gallery.slice(0, imgIdx)].find((u) => !failedPhotos.has(u)) ?? gallery[imgIdx])
                  : dispImg;
                // Headline price: PER PERSON on a package, the figure a traveller compares. Hotel Only
                // is the TOTAL of the whole stay, never per person or per night (Levent, 23 Dec 2026).
                // Whole euros (rule 10): the stay rounds up per room, per person is derived from
                // that and rounded up again. Worked out from the EXACT stay total so the card is
                // right whichever cache version is answering, and so a package below rounds once.
                const partySize = perPersonHeads({ adults: fetchParams.adults, children: fetchParams.children, childAges: fetchParams.childAges ?? childAges });
                const roomsN = Math.max(1, Number(fetchParams.rooms) || 1);
                const exactStay = Number(h.totalAmountUnrounded ?? h.totalAmount);
                const perPersonVal = Number.isFinite(exactStay) && exactStay > 0
                  ? perPersonFrom(roundHotelStay(exactStay, roomsN), partySize)
                  : NaN;
                // "Incl. flight": every card is a complete package (Levent, 6 Oct 2026).
                const isPackage = filters.transport === 'package';
                // The package itself (admin package engine): its p.p. price, stay, airport and
                // flights all come from one winning combination — nothing is added up here.
                const pkg = isPackage ? h.pkg : null;
                const flightFare = pkg ? { origin: pkg.departureAirport, price: pkg.components?.flight, stops: pkg.flight?.stops ?? 0 } : null;
                const packagePerPerson = pkg ? pkg.pricePerPerson : null;
                const shownPrice = packagePerPerson != null ? packagePerPerson
                  : isPackage || !Number.isFinite(perPersonVal) ? perPersonVal : roundHotelStay(exactStay, roomsN);
                // Is the price on this card a KNOWN total (spec 3.9)? Hotel Only: the cache's
                // total for the stay. Package: only once a cached flight fare completes it; a
                // package card without one shows the hotel alone and "+ flight priced on hotel
                // page", so its trip total is unknown, the spec's "Check price".
                const priceKnown = isPackage
                  ? packagePerPerson != null
                  // `exactStay`, not the old `total`: the whole-euro rounding work renamed it,
                  // and this line arrived from a parallel branch that still referenced the old
                  // name. Same guard the per-person figure above already uses.
                  : Number.isFinite(exactStay) && exactStay > 0;
                // The SUNSKY total behind the per-person headline, named beside a mandatory local
                // cost (UI-09) so both amounts read as the whole party's. The same figure the
                // headline is divided from: the package's rounded total, or the rounded stay.
                const payableTotal = isPackage
                  ? (Number.isFinite(Number(h.totalAmount)) ? Number(h.totalAmount) : null)
                  : (Number.isFinite(exactStay) && exactStay > 0 ? roundHotelStay(exactStay, roomsN) : null);
                // The stay this card's price belongs to: the contract's own nights when it sent
                // them, else the searched dates. Shown on Hotel Only cards while the search asked
                // for flexible dates, so "±3 days" never reads as a range of prices.
                const stayNightsList = Array.isArray(h.nightlyBreakdown) ? h.nightlyBreakdown : [];
                // A package card shows the TRIP, from the outbound flight's date to the return flight's date,
                // the length chosen, which its "N days" line counts. The hotel dates can start a
                // day later after an overnight arrival, and showing those beside the travel days
                // read as a wrong count (Levent 29 Oct: "24/04-28/04 is not 6 days").
                const flightDate = (local) => (typeof local === 'string' && local.length >= 10 ? local.slice(0, 10) : null);
                // The date the card names and the days it counts come from the SAME cached offer
                // as the price. A package is the TRIP: the outbound flight's date and its days
                // (the hotel can start a day later after an overnight arrival, and those dates
                // beside the travel days read as a wrong count: Levent 29 Oct, "24/04-28/04 is
                // not 6 days"). Hotel only is the stay the cache priced: its check-in and its
                // nights, which with flexible dates is the one concrete stay the price belongs
                // to, so "±3 days" never reads as a range of prices.
                const tripDate = pkg
                  ? (flightDate(pkg.flight?.outbound?.departureLocal) || pkg.stay?.checkin || null)
                  : (stayNightsList[0]?.date || fetchParams.checkIn || null);
                const stayNightCount = pkg
                  ? (pkg.stay?.nights || 0)
                  : (stayNightsList.length || nights || nightsBetween(fetchParams.checkIn, fetchParams.checkOut) || 0);
                // The length chosen; a return landing after midnight shows "+1 day" with the flight on the hotel page.
                const tripDays = pkg?.flight?.travelDays > 0
                  ? pkg.flight.travelDays
                  : (stayNightCount > 0 ? nightsToDays(stayNightCount) : 0);
                // What the cached fares say about the journey. null (routing not stated) and
                // false (a stop, or no baggage stated) both show nothing: the card never claims
                // a direct flight or an included bag the offer does not carry.
                const pkgDirect = pkg ? packageIsDirect(pkg.flight) : null;
                const pkgBags = pkg ? packageBaggage(pkg.flight) : { cabin: false, checked: false };
                // Split into whole + decimals (toFixed FIRST, so 99.999 → 100.00, not 99.00).
                // Whole euros, rounded UP (spec 2.3): a SUNSKY price never shows cents, and never
                // shows less than the fare it stands for.
                const ppMajor = Number.isFinite(shownPrice)
                  // The digits in the SUNSKY notation on every language (Price Display brief); the
                  // card sets the € itself. Same amount: the whole euro rounded up.
                  ? formatAmount(sellingEuros(shownPrice), 'compact')
                  : '—';
                // TripAdvisor rating (/10), from the harvested store on the bulk info record.
                const rev = formatReview(info?.review);
                // The kind of property, for the grey chip: the bulk record's code, else the
                // classification its rating already draws.
                const accomType = accommodationTypeKey(info, dispRating);
                // The curated amenities for the two-column list in the middle of the card.
                const fac = topFacilities(info?.facilities, CARD_FACILITIES);
                // The theme's informational amenities this hotel has (none → no line).
                const shownInfo = themeAmenities(info?.facilities, themeShow);
                // Location line: clean geo name first, title-cased raw supplier city as
                // fallback, the scope label as last resort (also what shows pre-info, which
                // keeps the loading state and tests stable). Country code uppercased for
                // display + flag lookup.
                const cc = (info?.countryCode || '').toUpperCase();
                // The country by its name in the reader's language ("Spanje", "Indonesië"):
                // the approved card never shows the ISO code. A country Geo Data names reads as
                // the dashboard has it on a Dutch page ("Malediven", not the browser's
                // "Maldiven"); the code stays the fallback for a record nobody can name.
                const countryDisp = geoCountryNames.has(cc)
                  ? geoCountryName(cc, i18n.language, geoCountryNames.get(cc))
                  : countryName(cc, i18n.language, cc);
                const cityDisp = localLabel(info?.cityName) || (info?.city ? toTitleCase(info.city) : '') || h.loc;
                return (
                <article key={h.id} className={styles.resultCard} style={{ animationDelay: `${Math.min(i % PAGE_SIZE, 8) * 0.06}s` }}>
                  <div className={styles.rcImg}>
                    {infoReady
                      ? (<>
                          {curImg && !failedPhotos.has(curImg) && (
                            <HotelImg
                              key={curImg} src={curImg} size={cardPhotoSize()} alt={dispName}
                              loading={i < EAGER_PHOTOS ? 'eager' : 'lazy'}
                              fetchPriority={i < PRIORITY_PHOTOS ? 'high' : 'auto'}
                              onError={() => setFailedPhotos((prev) => new Set(prev).add(curImg))}
                              onLoad={() => {
                                if (gallery.length < 2) return;
                                const n = gallery.length;
                                prefetchPhoto(gallery[(imgIdx + 1) % n], cardPhotoSize());
                                prefetchPhoto(gallery[(imgIdx - 1 + n) % n], cardPhotoSize());
                              }}
                            />
                          )}
                          {/* Behind the photo: a shimmer while it downloads; the no-photo tile only
                              when there is none, or every size of it failed. */}
                          <div className={styles.rcImgFallback}>
                            {curImg && !failedPhotos.has(curImg)
                              ? <div className={styles.rcImgSkel} />
                              : <HotelPhotoFallback variant="tile" seed={h.hotelCode} />}
                          </div>
                        </>)
                      : <div className={styles.rcImgSkel} />}
                    {infoReady && gallery.length > 0 && (
                      <button
                        type="button"
                        className={styles.rcImgBtn}
                        onClick={() => openLightbox(dispName, gallery, imgIdx)}
                        aria-label={t('card.viewPhotos', {
                          count: gallery.length,
                          name: dispName,
                          defaultValue_one: 'View {{count}} photo of {{name}}',
                          defaultValue_other: 'View {{count}} photos of {{name}}',
                        })}
                      />
                    )}
                    {infoReady && gallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          className={`${styles.rcArrow} ${styles.rcArrowPrev}`}
                          onClick={(e) => { e.stopPropagation(); cardGo(h.hotelCode, gallery.length, -1); }}
                          aria-label={t('card.prevPhoto', 'Previous photo')}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M15 18l-6-6 6-6" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          className={`${styles.rcArrow} ${styles.rcArrowNext}`}
                          onClick={(e) => { e.stopPropagation(); cardGo(h.hotelCode, gallery.length, +1); }}
                          aria-label={t('card.nextPhoto', 'Next photo')}
                        >
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M9 18l6-6-6-6" />
                          </svg>
                        </button>
                        <span className={styles.rcPhotoCount}>
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                            <rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" />
                          </svg>
                          {imgIdx + 1}/{gallery.length}
                          <svg className={styles.rcCountExpand} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
                          </svg>
                        </span>
                      </>
                    )}
                    {/* The badge claims the cheapest price in the whole search, so it only ever
                        sits on a card whose price is a known total: a "Check price" hotel never
                        wins it (spec 3.9). */}
                    {h.id === bestValueId && priceKnown && (
                      <div className={styles.rcBadge}>
                        <Icon d="M13 10V3L4 14h7v7l9-11h-7z" size={11} sw={2} />
                        {t('card.bestValue', 'Best Value')}
                      </div>
                    )}
                    <button
                      className={`${styles.rcHeart} ${liked[h.id] ? styles.rcHeartLiked : ''}`}
                      onClick={() => toggleLike(h.hotelCode, {
                        hotelCode: h.hotelCode,
                        hotelName: dispName,
                        destination: h.loc,
                        destinationCode: hotelDest,
                        stars: dispStars || null,
                        imageUrl: infoReady ? dispImg : null,
                      })}
                      aria-label={t('card.saveFavourite', 'Save to favourites')}
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill={liked[h.id] ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                        <path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                      </svg>
                    </button>
                  </div>

                  <div className={styles.rcContent}>
                    {/* Identity: rating, name and place, across the column's full width. The
                        guest score sits in the price column. Dates/nights pills are GONE from
                        the body: every card repeated the toolbar's values, which was pure noise. */}
                    <div className={styles.rcHead}>
                      <div className={styles.rcHeadMain}>
                        {ratingValue(dispRating) > 0 && (
                          <div className={styles.rcRating}>
                            {/* Keys arrive pre-tilted from KeyMark (the 🔑 spec) — no CSS rotation here. */}
                            <span className={`${styles.rcRatingMarks} ${dispRating?.kind === 'key' ? styles.rcKeysRow : ''}`}>
                              <RatingMarks rating={dispRating} keySize={18} />
                            </span>
                            <span className={styles.rcRatingLabel}>{ratingLabel(dispRating)}</span>
                          </div>
                        )}
                        {dispName
                          ? <h3 className={styles.rcName}>{dispName}</h3>
                          : <div className={`${styles.rcNameSkel} ${styles.skeletonLine}`} />}

                        {/* The hotel's OWN place, small → large: flag · zone (district) ·
                            geo city · country name — not the search label. */}
                        <div className={styles.rcPlace}>
                          <CountryFlag code={cc} />
                          {/* Skip the zone when it just repeats the city ("Bodrum · Bodrum"). */}
                          {info?.zoneName && info.zoneName.toLowerCase() !== String(cityDisp).toLowerCase() && (
                            <>
                              <span className={styles.rcPlaceZone}>{localLabel(info.zoneName)}</span>
                              <span className={styles.rcPlaceDot} aria-hidden="true">·</span>
                            </>
                          )}
                          <span className={styles.rcPlaceCity}>{cityDisp}</span>
                          {countryDisp && (
                            <>
                              <span className={styles.rcPlaceDot} aria-hidden="true">·</span>
                              <span className={styles.rcPlaceCountry}>{countryDisp}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* What the deal is: the board basis (green, the cutlery) and the kind of
                        property (grey, the house), as chips under the place line. Each only
                        when its data is there. The room type is not part of the approved card. */}
                    {(h.boardCode || accomType) && (
                      <div className={styles.rcChips}>
                        {h.boardCode && (
                          <span className={`${styles.rcChip} ${styles.rcChipBoard}`}>
                            <Icon d={FAC_ICON_D.restaurant} size={15} sw={2} />
                            {getBoardLabel(h.boardCode)}
                          </span>
                        )}
                        {accomType && (
                          <span className={`${styles.rcChip} ${styles.rcChipType}`}>
                            <HouseIcon size={15} />
                            {accommodationLabel(accomType)}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Amenities (Levent, 6 Dec 2026): in the empty middle of the card, top to
                        bottom in two columns, one icon size and one font size. Only what the
                        hotel's own facility list has; nothing is shown as missing. No "+N more":
                        the hotel page lists the rest. */}
                    {fac.top.length > 0 && (
                      <ul className={styles.rcFacts} aria-label={t('card.facilities', 'Hotel facilities')}
                        style={{ gridTemplateRows: `repeat(${Math.ceil(fac.top.length / 2)}, auto)` }}>
                        {fac.top.map((f) => (
                          <li key={f.icon} className={styles.rcFact}>
                            <span className={styles.rcFactIco}>
                              <Icon d={FAC_ICON_D[f.icon] || FAC_ICON_D.fallback} size={16} sw={1.7} />
                            </span>
                            <span className={styles.rcFactLabel}>{f.label}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {shownInfo.length > 0 && (
                      <div className={styles.rcThemeInfo}>
                        {t('card.themeInfo', 'Also here')}: {shownInfo.join(' · ')}
                      </div>
                    )}
                  </div>

                  <div className={styles.rcPriceRail}>
                    {/* Guest score (TripAdvisor, out of 10) at the top of the price column: the
                        word and the count, then the blue score. Only with BOTH a score and a
                        count ("Prima | 6.8/10 | 588 beoordelingen"): without either there is no
                        block at all, and the travel date takes the top. Never a placeholder. */}
                    {rev && rev.count > 0 && (
                      <div className={styles.rcReviewBox} title={rev.title}>
                        <span className={styles.rcReviewText}>
                          <span className={styles.rcReviewWord}>{scoreWord(rev.score)}</span>
                          <span className={styles.rcReviewCount}>
                            {t('common:review.reviews', {
                              count: rev.count,
                              countFormatted: rev.count.toLocaleString(numberLocale),
                              defaultValue_one: '{{countFormatted}} review',
                              defaultValue_other: '{{countFormatted}} reviews',
                            })}
                          </span>
                        </span>
                        <span className={styles.rcReviewScore}>{rev.score}<span className={styles.rcReviewOutOf}>/{rev.outOf}</span></span>
                      </div>
                    )}

                    {/* The trip, from the same cached offer as the price: the date and its
                        length, then (a package) where it flies from and what the fares include.
                        Nothing about travellers: the sidebar already states the party. */}
                    <div className={styles.rcTrip}>
                      {tripDate && (
                        <div className={styles.rcTripRow}>
                          <span className={styles.rcTripIco}><CalendarIcon size={18} /></span>
                          <span className={styles.rcTripMain}>
                            <span className={styles.rcTripDate}>{fmtDateYear(tripDate)}</span>
                            {tripDays > 0 && <span className={styles.rcTripSub}>({daysLabel(tripDays)})</span>}
                          </span>
                        </div>
                      )}
                      {pkg && flightFare?.origin && (
                        <div className={styles.rcTripRow}>
                          <span className={styles.rcTripIco}><PlaneIcon /></span>
                          <span className={styles.rcTripMain}>
                            <span className={styles.rcTripFrom}>
                              {t('card.fromAirport', {
                                airport: airportCity(flightFare.origin),
                                code: flightFare.origin,
                                defaultValue: 'From {{airport}} ({{code}})',
                              })}
                            </span>
                            {/* Only when out AND back are direct; a routing the offer does not
                                state earns no pill either way. */}
                            {pkgDirect === true && (
                              <span className={styles.rcDirectPill}>{t('card.directFlight', 'Direct')}</span>
                            )}
                          </span>
                        </div>
                      )}
                      {pkg && (pkgBags.cabin || pkgBags.checked) && (
                        <div className={styles.rcBags}>
                          {pkgBags.cabin && (
                            <span className={styles.rcBag}>
                              <CabinBagIcon />
                              <span>
                                {t('card.cabinBag', 'Cabin bag')}{' '}
                                <span className={styles.rcIncludedWord}>{t('card.included', 'included')}</span>
                              </span>
                            </span>
                          )}
                          {pkgBags.checked && (
                            <span className={styles.rcBag}>
                              <CheckedBagIcon />
                              <span>
                                {t('card.checkedBag', 'Checked baggage')}{' '}
                                <span className={styles.rcIncludedWord}>{t('card.included', 'included')}</span>
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                      {isPackage && !pkg && packagePerPerson == null && (
                        <span className={styles.rcFlightNote}>
                          {/* The choice stays visible as made: no non-stop flight priced here is
                              said plainly, the hotel stays in the list, never a connection instead. */}
                          {filters.nonstop ? t('card.noNonstopPriced', 'No non-stop flight priced for these dates · see hotel page') : activeOrigins.length === 1
                            ? t('card.flightPricedLater', {
                              city: airportCity(activeOrigins[0]),
                              defaultValue: '+ flight from {{city}} · priced on hotel page',
                            })
                            : t('card.flightPricedLaterAny', '+ flight · priced on hotel page')}
                        </span>
                      )}
                    </div>

                    <div className={styles.rcPriceInfo}>
                      {/* No "Free cancellation" line. It advertised on the card a term the
                          hotel page no longer states and the sidebar no longer filters by, so
                          the promise was made exactly where it could not be checked. */}
                      {/* Package (flight fare cached): the per-person hotel + flight price (§33), the
                          figure a traveller compares. Hotel Only: the total of the whole stay for
                          everyone (Levent, 23 Dec 2026). */}
                      {/* No cached price for this one: it came from the supplier availability
                          check, which we deliberately ask without prices. The traveller gets a
                          real, live price on the hotel page. */}
                      {/* Only short trips exist for this hotel, so there is no automatic
                          from-price to quote (UI-10). It stays in the list — it IS bookable,
                          just not for the length asked for — and points at the dates it has
                          instead of a figure that would describe a different trip.
                          Mutually exclusive with `onRequest` by construction: that one is Hotel
                          only, and `fromPriceEligible` comes from the package search. */}
                      {h.noFromPrice ? (
                        <div className={styles.rcPriceAsk}>
                          {t('price.viewAvailableDates', 'View available dates')}
                        </div>
                      ) : h.onRequest ? (
                        <div className={styles.rcPriceAsk}>
                          {t('card.priceOnRequest', 'Price on request')}
                        </div>
                      ) : (
                        <>
                          {/* What the figure is a from-price FOR. "Flight + hotel" only once a
                              cached flight fare completes the package (§33); a package card still
                              priced on the hotel alone says so, never a hotel-only number dressed
                              up as a package total. */}
                          <span className={styles.rcPriceLabel}>
                            {isPackage && packagePerPerson != null ? (
                              <>
                                <PlaneIcon size={15} /><span aria-hidden="true">+</span><HotelIcon size={15} />
                                {t('card.packageFrom', 'Flight + hotel from')}
                              </>
                            ) : (
                              <>
                                <HotelIcon size={15} />
                                {t('card.hotelFrom', 'Hotel from')}
                              </>
                            )}
                          </span>
                          <div className={styles.rcPriceAmount}>
                            <span className={styles.rcPriceCcy}>{CCY_SYMBOLS[h.currency] || h.currency}</span>
                            {ppMajor}
                            <span className={isPackage ? styles.rcPricePer : `${styles.rcPricePer} ${styles.rcPriceStay}`}>{isPackage ? t('card.pp', 'p.p.') : t('card.stayTotal', 'total stay')}</span>
                          </div>
                        </>
                      )}
                      {/* Mandatory local costs (UI-09, Ch 1 §10): under the price and before the
                          button, never in a tooltip and never in the price. Cache data only, as
                          the rest of the card: the package's localCosts or the cache row's
                          taxExcluded. Nothing known, nothing shown. */}
                      {/* Offers inside this very price (cache: the room shown, this party). */}
                      {/* A room facility asked: the price shown IS that room's (the cache priced
                          only such rooms), so the card can say so. */}
                      {!h.noFromPrice && !h.onRequest && priceKnown && (h.promos?.length > 0 || applied.roomFeatures?.length > 0) && (
                        <div className={styles.rcPromos}>
                          {(applied.roomFeatures || []).map((c) => (
                            <span key={c} className={styles.rcPromo}>{roomFeatureLabel(c)}</span>
                          ))}
                          {(h.promos || []).filter((c) => PROMO_CODES.includes(c)).map((c) => (
                            <span key={c} className={styles.rcPromo}>{promoLabel(c)}</span>
                          ))}
                          {h.promos.includes('VALUE_ADDED') && h.extras?.length > 0 && (
                            <span className={styles.rcExtras}>{h.extras.join(' · ')}</span>
                          )}
                        </div>
                      )}
                      {!h.noFromPrice && !h.onRequest && priceKnown && (
                        <LocalCosts cost={h.localCost} payable={payableTotal} className={styles.rcLocalCosts} />
                      )}
                      {/* Opens in a NEW TAB on a DESKTOP, so the search results survive:
                          comparing hotels is the whole job of this page, and going back used to
                          mean re-running the search and losing scroll position and any loaded
                          pages.
                          On a PHONE it navigates in place. A second tab there is not a second
                          window the traveller can glance at; it is a tab they have to find in
                          the tab switcher to get back to their results, which breaks the journey
                          rather than protecting it (SUNSKY mobile audit, FE-006). Back works
                          instead: ScrollToTop leaves browser-restored positions alone, so it
                          returns them to the card they left.
                          `rel="noopener"` is not optional on the desktop path — without it the
                          opened tab gets a window.opener handle back to this one (reverse
                          tabnabbing). "noreferrer" rides along for older browsers that ignore
                          noopener.
                          It stays a real <Link>, so cmd/ctrl/middle-click and "copy link address"
                          all still behave; target only changes the default click. */}
                      <Link
                        className={h.onRequest ? `${styles.rcCta} ${styles.rcCtaLive}` : styles.rcCta}
                        to={detailHref(h, dispName, dispStars, hotelDest, curImg, flightFare?.origin)}
                        target={phone ? undefined : '_blank'}
                        rel={phone ? undefined : 'noopener noreferrer'}
                      >
                        {h.onRequest
                          ? t('card.viewLivePrices', 'Click to view live prices')
                          : t('card.viewHoliday', 'View holiday')}
                        <Icon d="M5 12h14M12 5l7 7-7 7" size={14} sw={2.2} />
                      </Link>
                    </div>
                  </div>
                </article>
                );
              })
            )}

            {!loading && hasMore && !fetchingMore && hotels.length > 0 && (
              <div className={moreError ? `${styles.loadMore} ${styles.loadMoreFailed}` : styles.loadMore} role={moreError ? 'alert' : undefined}>
                {moreError && <span>{t(`common:${messageKey(moreError)}`, 'We couldn’t check this just now. Please try again.')}</span>}
                <button className={styles.applyBtn} style={{ maxWidth: 220 }} onClick={loadMore}>
                  {moreError ? t('common:availability.checkAgain', 'Check again') : t('common:listing.showMore', 'Show more')}
                </button>
              </div>
            )}
            {!loading && fetchingMore && (
              <div className={styles.loadMore}>
                <span className={styles.loadMoreSpin} />
                {t('card.loadingMore', 'Loading more stays…')}
              </div>
            )}
            {!loading && !hasMore && hotels.length > 0 && (
              <div className={styles.endOfResults}>
                {t('card.endOfResults', {
                  count: hotels.length,
                  defaultValue: 'You’ve reached the end — all {{count}} stays shown',
                })}
                {onRequestBusy && (
                  <div className={styles.endOfResultsNote}>
                    {t('card.checkingMore', 'Checking for more stays…')}
                  </div>
                )}
                {!onRequestBusy && onRequest.length > 0 && (
                  <div className={styles.endOfResultsNote}>
                    {t('card.onRequestNote', {
                      count: onRequest.length,
                      defaultValue: '{{count}} more stays are available for these dates — open one to see its live price',
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Mobile filter drawer */}
      {drawerOpen && (
        <>
          <div className={styles.drawerOverlay} onClick={() => setDrawerOpen(false)} />
          <div ref={drawerRef} className={styles.drawer} role="dialog" aria-modal="true" aria-label={t('filters.title', 'Filters')}>
            <div className={styles.drawerHead}>
              <h2>{t('filters.title', 'Filters')}</h2>
              <button className={styles.drawerClose} onClick={() => setDrawerOpen(false)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className={styles.drawerBody}>{sidebar}</div>
          </div>
        </>
      )}

      {/* Full-screen photo lightbox — big view + slider through all of a hotel's images */}
      {lightbox && (
        <div ref={lightboxRef} className={styles.lbOverlay} onClick={closeLightbox} role="dialog" aria-modal="true" aria-label={t('lightbox.photosOf', { name: lightbox.name, defaultValue: '{{name}} photos' })}>
          <button className={styles.lbClose} onClick={closeLightbox} aria-label={t('lightbox.close', 'Close photos')}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>

          <div className={styles.lbStage} onClick={(e) => e.stopPropagation()}>
            {lightbox.images.length > 1 && (
              <button className={`${styles.lbNav} ${styles.lbNavPrev}`} onClick={lbPrev} aria-label={t('card.prevPhoto', 'Previous photo')}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
            )}

            <HotelImg
              key={lightbox.index}
              src={lightbox.images[lightbox.index]}
              size="original"
              alt={t('lightbox.photo', {
                name: lightbox.name,
                number: lightbox.index + 1,
                defaultValue: '{{name}} — photo {{number}}',
              })}
              className={styles.lbImg}
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />

            {lightbox.images.length > 1 && (
              <button className={`${styles.lbNav} ${styles.lbNavNext}`} onClick={lbNext} aria-label={t('card.nextPhoto', 'Next photo')}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            )}

            <div className={styles.lbCaption}>
              <span className={styles.lbName}>{lightbox.name}</span>
              <span className={styles.lbCounter}>{lightbox.index + 1} / {lightbox.images.length}</span>
            </div>
          </div>

          {lightbox.images.length > 1 && (
            <div className={styles.lbThumbs} onClick={(e) => e.stopPropagation()}>
              {lightbox.images.map((src, idx) => (
                <button
                  key={idx}
                  className={`${styles.lbThumb} ${idx === lightbox.index ? styles.lbThumbActive : ''}`}
                  onClick={() => lbGo(idx)}
                  aria-label={t('lightbox.goToPhoto', { number: idx + 1, defaultValue: 'Go to photo {{number}}' })}
                  aria-current={idx === lightbox.index}
                >
                  <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Back and Forward between two searches of this page (another country, picked here) stay on the
 * same route, so the page would keep the filters of the search being left. A new instance per
 * history entry reached that way starts from what that entry holds.
 */
export default function Results(props) {
  const { key } = useLocation();
  const back = useNavigationType() === 'POP';
  const [entry, setEntry] = useState(key);
  if (back && entry !== key) setEntry(key);
  return <ResultsSearch key={entry} {...props} />;
}
