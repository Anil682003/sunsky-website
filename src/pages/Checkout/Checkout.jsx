import { setErrorContext } from '../../utils/errorReporter';
import { offerKey, checkrateBody } from '../../utils/hotelOffer';
import { bookedRoomName, bookedRoomNames, bookedFullRoomName, bookedFullRoomNames, withFullName, readableRoomName } from '../../utils/roomLabel';
import { useState, useEffect, useRef, useMemo, Fragment } from 'react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useSelector, useDispatch } from 'react-redux';
import { logout } from '../../store/slices/authSlice';
import { loadDraft, saveDraft, clearDraft } from '../../utils/checkoutDraft';
import { loadTravellers, saveTravellers, prefillTravellers } from '../../utils/travellerStore';
import { registerCheckoutSignIn } from '../../utils/checkoutSignIn';
import { useToast } from '../../context/ToastContext';
import { useTranslation, Trans } from 'react-i18next';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardNumberElement, CardExpiryElement, CardCvcElement, useStripe, useElements } from '@stripe/react-stripe-js';
import axiosInstance from '../../services/axiosInstance';
import { rememberBookingToken } from '../../services/bookingAccess';
import { ENDPOINTS } from '../../api/endpoints';
import { airportName } from '../../utils/flightNames';
import { ageAtCheckIn } from '../../utils/childDob';
import { stayParty } from '../../utils/paxStore';
import { cancellationState, parseRateKey, boardInfo } from '../../utils/rateDetails';
import { splitBookedLegs, stayOfFlight } from '../../utils/packageHandoff';
import { flightDirections, transferFlightTimes } from './flightDirections';
import { DEFAULT_PRICING, priceInsurance, priceBasisLabel, insuredDays, insuredTripDays, computeDeposit, depositKind, tripStartDate } from '../../utils/checkoutPricing';
import { useCheckoutConfig } from '../../api';
import { useTicketTerms } from '../../utils/ticketTerms';
import { countryName } from '../../utils/countryName';
import i18n from '../../i18n';
import Confirmation from './Confirmation';
import CheckoutSignIn from './CheckoutSignIn';
import SupportStep from './SupportStep';
import { bookingErrorMessage } from './bookingError';
import HotelPhotoFallback from '../../components/HotelPhotoFallback/HotelPhotoFallback';
import AirlineMark from '../../components/AirlineMark/AirlineMark';
// Both, and they do different jobs: roundStayTotal rounds a whole package once (rule 10),
// sellingEuros is the display rounding every SUNSKY price on screen goes through; formatEuros
// writes it the house way (€1.013, never the US €1,013).
import { sellingEuros } from '../../utils/tripPrice';
import { usePromotionQuote, promotionInput, promotionProduct, formatDiscount, cents } from '../../utils/promotions';
import { partyRoundingActive, baseForParty, extraLine } from '../../utils/partyRounding';
import { moneyFull } from '../../utils/money';
import { transferAirport } from './transferAirport';
import { localCostOfRate } from '../../utils/localCosts';
import LocalCosts from '../../components/LocalCosts/LocalCosts';
import NoCoolingOff from '../../components/NoCoolingOff/NoCoolingOff';
import HotelInfoBox from '../../components/HotelInfoBox/HotelInfoBox';
import { useHotelInfo } from '../../hooks/useHotelInfo';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { chargesOfRate } from '../../utils/hotelInfo';
import { TermsSection, FinalDeclaration, TermsDialog, DocLink } from './CheckoutTerms';
import {
  fetchCheckoutTerms, termsRequestBody, checkoutSessionId, payButtonText, TERMS_ERROR_CODES,
} from './termsApi';
import SupplierRemarks from '../../components/SupplierRemarks/SupplierRemarks';
import { remarksOfRate } from '../../utils/supplierRemarks';
import { bookerUnderage } from '../../utils/bookerAge';
import { roundStayTotal } from '../../utils/priceRounding';
import { splitFareTypes, perPersonHeads } from '../../utils/fareTypes';
import { fareMix, mixKey, recheckFlight } from './flightRecheck';
import {
  trackBeginCheckout, trackPurchase, contextFromBooking, stashPurchaseContext,
} from '../../analytics';
import './Checkout.css';
import DateInput from '../../components/DateInput/DateInput';
import SelectMenu from '../../components/SelectMenu/SelectMenu';
import { fetchMargins, packageMarginOf, packageTransferPrice, hotelOnlyMarginOf } from '../../utils/margins';

const STRIPE_PK = import.meta.env.VITE_STRIPE_PUBLIC_KEY;
const stripePromise = (STRIPE_PK && !STRIPE_PK.includes('REPLACE')) ? loadStripe(STRIPE_PK) : null;

const STRIPE_ELEMENT_STYLE = {
  base: {
    // Stripe draws the card fields in its own iframe, out of reach of the CSS tokens, and takes
    // only a px string: 16px is the guideline's --fs-control, the same size as every other input.
    fontSize: '16px',
    color: '#1a2744',
    fontFamily: "'DM Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    '::placeholder': { color: '#94a3bf' },
    lineHeight: '24px',
  },
  invalid: { color: '#ef4444', iconColor: '#ef4444' },
};

// The language the visitor is reading the site in, as the customer's preferred language: the
// admin writes its automatic booking emails in it. Only the two site languages; Dutch otherwise.
const visitorLanguage = () => {
  const lang = String(i18n.resolvedLanguage || i18n.language || '').slice(0, 2).toLowerCase();
  return lang === 'en' ? 'en' : 'nl';
};

/* ── tiny SVG helper (same pattern as HotelDetail) ── */
const S = ({ children, size = 16, sw = 2, fill = 'none', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...rest}>{children}</svg>
);

const ICON = {
  user:   <S><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" /></S>,
  users:  <S><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></S>,
  shield: <S><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /></S>,
  shieldCheck: <S><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></S>,
  chat:   <S><path d="M21 11.5a8.4 8.4 0 01-9 8.4 9.2 9.2 0 01-3.8-.8L3 21l1.9-5A8.3 8.3 0 013.6 11.5 8.4 8.4 0 0112 3.1a8.4 8.4 0 019 8.4z" /></S>,
  lifebuoy: <S><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.6" /><line x1="5.6" y1="5.6" x2="9.4" y2="9.4" /><line x1="14.6" y1="14.6" x2="18.4" y2="18.4" /><line x1="18.4" y1="5.6" x2="14.6" y2="9.4" /><line x1="9.4" y1="14.6" x2="5.6" y2="18.4" /></S>,
  clipboard: <S><rect x="5" y="4" width="14" height="17" rx="2.5" /><path d="M9 4.5A1.5 1.5 0 0110.5 3h3A1.5 1.5 0 0115 4.5V6H9V4.5z" /><line x1="9" y1="11" x2="15" y2="11" /><line x1="9" y1="15" x2="13" y2="15" /></S>,
  card:   <S><rect x="1" y="4" width="22" height="16" rx="2" /><line x1="1" y1="10" x2="23" y2="10" /></S>,
  lock:   <S><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0110 0v4" /></S>,
  check:  <S sw={2.5}><path d="M20 6L9 17l-5-5" /></S>,
  arrow:  <S sw={2.5}><path d="M5 12h14" /><path d="M12 5l7 7-7 7" /></S>,
  arrowL: <S sw={2.5}><path d="M19 12H5" /><path d="M12 19l-7-7 7-7" /></S>,
  pin:    <S><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></S>,
  cal:    <S><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></S>,
  moon:   <S><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></S>,
  plane:  <S><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></S>,
  bed:    <S><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" /><path d="M4 10V6a2 2 0 012-2h12a2 2 0 012 2v4" /><line x1="2" y1="20" x2="22" y2="20" /></S>,
  board:  <S><path d="M18 8h1a4 4 0 010 8h-1" /><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z" /></S>,
  clock:  <S><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></S>,
  briefcase: <S><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16" /></S>,
  passport: <S><rect x="4" y="2" width="16" height="20" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M8 17h8" /></S>,
  plus:   <S sw={2.5}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></S>,
  x:      <S sw={2.5}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></S>,
  sparkle:<S><path d="M12 3l1.9 5.8a2 2 0 001.3 1.3L21 12l-5.8 1.9a2 2 0 00-1.3 1.3L12 21l-1.9-5.8a2 2 0 00-1.3-1.3L3 12l5.8-1.9a2 2 0 001.3-1.3L12 3z" /></S>,
  mail:   <S><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 7l-10 7L2 7" /></S>,
  bank:   <S><path d="M3 21h18" /><path d="M3 10h18" /><path d="M5 6l7-3 7 3" /><path d="M4 10v11" /><path d="M20 10v11" /><path d="M8 14v3" /><path d="M12 14v3" /><path d="M16 14v3" /></S>,
  umbrella: <S><path d="M23 12a11.05 11.05 0 00-22 0zm-5 7a3 3 0 01-6 0v-7" /></S>,
  heartPulse: <S><path d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" /><path d="M3.5 12h4l2-3 3 6 2-3h5.5" /></S>,
  ban:    <S><circle cx="12" cy="12" r="10" /><line x1="4.93" y1="4.93" x2="19.07" y2="19.07" /></S>,
  // Baggage, told apart by silhouette rather than by label: a rucksack under the seat, a
  // wheeled cabin case, a hold suitcase.
  bag:    <S><path d="M6 8V6a3 3 0 013-3h6a3 3 0 013 3v2" /><rect x="4" y="8" width="16" height="13" rx="2.5" /><path d="M10 12h4" /></S>,
  cabinBag: <S><rect x="6" y="7" width="12" height="14" rx="2.5" /><path d="M10 7V4h4v3" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></S>,
  checkedBag: <S><rect x="3" y="7" width="18" height="13" rx="2.5" /><path d="M9 7V4.5A1.5 1.5 0 0110.5 3h3A1.5 1.5 0 0115 4.5V7" /><line x1="8" y1="20" x2="8" y2="22" /><line x1="16" y1="20" x2="16" y2="22" /></S>,
  planeOut: <S sw={1.8}><path d="M2 16l20-7-6 12-3-5-5-1z" /><line x1="2" y1="21" x2="22" y2="21" /></S>,
  planeIn:  <S sw={1.8}><path d="M22 16L2 9l6 12 3-5 5-1z" /><line x1="2" y1="21" x2="22" y2="21" /></S>,
  checkCircle: <S sw={2.2}><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 4.5-5" /></S>,
  van:    <S sw={1.8}><path d="M3 17V8a1 1 0 011-1h9v10" /><path d="M13 10h4l4 4v3h-2" /><circle cx="7.5" cy="17.5" r="2" /><circle cx="17.5" cy="17.5" r="2" /><line x1="9.5" y1="17" x2="15.5" y2="17" /></S>,
  plusCircle: <S sw={2.2}><circle cx="12" cy="12" r="9" /><line x1="12" y1="8.5" x2="12" y2="15.5" /><line x1="8.5" y1="12" x2="15.5" y2="12" /></S>,
  euro: <S sw={2.2}><path d="M16.5 6.5a6 6 0 100 11" /><line x1="4.5" y1="10" x2="12.5" y2="10" /><line x1="4.5" y1="13.5" x2="12.5" y2="13.5" /></S>,
  infoCircle: <S sw={2.2}><circle cx="12" cy="12" r="9" /><line x1="12" y1="11" x2="12" y2="16.5" /><circle cx="12" cy="7.8" r="0.9" fill="currentColor" stroke="none" /></S>,
};

/* ════════ static config ════════ */
const STEPS = [
  { id: 'info',    name: () => i18n.t('checkout:steps.info.name', 'Your details'), sub: () => i18n.t('checkout:steps.info.sub', 'Customer & travellers'), icon: ICON.user },
  { id: 'addons',  name: () => i18n.t('checkout:steps.addons.name', 'Add-ons'),    sub: () => i18n.t('checkout:steps.addons.sub', 'Insurance & extras'),  icon: ICON.shield },
  { id: 'support', name: () => i18n.t('checkout:steps.support.name', 'Support package'), sub: () => i18n.t('checkout:steps.support.sub', 'Choose your cover'), icon: ICON.lifebuoy },
  { id: 'review',  name: () => i18n.t('checkout:steps.review.name', 'Check your booking'), sub: () => i18n.t('checkout:steps.review.sub', 'Everything at a glance'), icon: ICON.clipboard },
  { id: 'payment', name: () => i18n.t('checkout:steps.payment.name', 'Payment'),   sub: () => i18n.t('checkout:steps.payment.sub', 'Secure checkout'),    icon: ICON.card },
];

/**
 * Step indices BY NAME, derived from STEPS rather than written out.
 *
 * Every `step === n` in this file used to be a literal, so inserting a step meant renumbering
 * twenty comparisons and showing the wrong panel wherever one was missed. Deriving them means
 * the next insertion is a one-line change here.
 */
const STEP = STEPS.reduce((acc, s, i) => { acc[s.id.toUpperCase()] = i; return acc; }, {});
const LAST_STEP = STEPS.length - 1;

// Values (`v`) travel to the backend and stay English; only the rendered label is translated.
const GENDERS_TRAVELLER = [
  { v: 'MALE', l: () => i18n.t('checkout:gender.male', 'Male') },
  { v: 'FEMALE', l: () => i18n.t('checkout:gender.female', 'Female') },
  { v: 'OTHER', l: () => i18n.t('checkout:gender.other', 'Other') },
];
const GENDERS_CUSTOMER = [...GENDERS_TRAVELLER, { v: 'PREFER_NOT_TO_SAY', l: () => i18n.t('checkout:gender.preferNotToSay', 'Prefer not to say') }];
// Sent to the backend and printed on tickets in English, exactly as before — only the
// option a traveller SEES is translated, via nationalityLabel() below.
const NATIONALITIES = [
  'Belgian', 'Dutch', 'German', 'French', 'British', 'Spanish', 'Italian', 'Portuguese',
  'Greek', 'Turkish', 'Austrian', 'Swiss', 'Polish', 'Swedish', 'Norwegian', 'Danish',
  'Irish', 'Luxembourgish', 'American', 'Canadian', 'Australian', 'Indian', 'Moroccan', 'Other',
];
const nationalityLabel = (n) => i18n.t(`checkout:nationalities.${n.toLowerCase()}`, n);
// Likewise: the value stored and sent (and used to look up DIAL_CODES) stays this exact
// English name; countryLabel() below translates only what is shown.
const COUNTRIES = [
  'Belgium', 'Netherlands', 'Germany', 'France', 'United Kingdom', 'Spain', 'Italy',
  'Portugal', 'Greece', 'Turkey', 'Austria', 'Switzerland', 'Poland', 'Sweden', 'Norway',
  'Denmark', 'Ireland', 'Luxembourg', 'United States', 'Canada', 'Australia', 'India', 'Other',
];
const COUNTRY_ISO = {
  Belgium: 'BE', Netherlands: 'NL', Germany: 'DE', France: 'FR', 'United Kingdom': 'GB',
  Spain: 'ES', Italy: 'IT', Portugal: 'PT', Greece: 'GR', Turkey: 'TR', Austria: 'AT',
  Switzerland: 'CH', Poland: 'PL', Sweden: 'SE', Norway: 'NO', Denmark: 'DK', Ireland: 'IE',
  Luxembourg: 'LU', 'United States': 'US', Canada: 'CA', Australia: 'AU', India: 'IN',
};
const countryLabel = (c) => (c === 'Other' ? i18n.t('checkout:countries.other', 'Other') : countryName(COUNTRY_ISO[c], i18n.language, c));
/**
 * Dialling code per country in COUNTRIES, used to start the phone field off once an address
 * country is chosen. Keyed by the exact strings in that list — a country without an entry
 * here (currently only "Other", which names no single place) simply prefills nothing.
 */
const DIAL_CODES = {
  Belgium: '+32', Netherlands: '+31', Germany: '+49', France: '+33',
  'United Kingdom': '+44', Spain: '+34', Italy: '+39', Portugal: '+351',
  Greece: '+30', Turkey: '+90', Austria: '+43', Switzerland: '+41',
  Poland: '+48', Sweden: '+46', Norway: '+47', Denmark: '+45',
  Ireland: '+353', Luxembourg: '+352', 'United States': '+1', Canada: '+1',
  Australia: '+61', India: '+91',
};

/**
 * Is this phone box still ours to fill? True when empty, or when it holds nothing but a
 * dialling code we put there. Anything else is the traveller's own typing and is never
 * touched — a Belgian invoice address with a UK mobile is entirely ordinary, and silently
 * rewriting a number someone had already entered would be the worst outcome here.
 */
const isUntouchedPhone = (v) => /^\s*(\+\d{1,4})?\s*$/.test(String(v ?? ''));



const IDEAL_BANKS = ['ING', 'ABN AMRO', 'Rabobank', 'ASN Bank', 'SNS', 'Bunq', 'Knab', 'Revolut', 'N26'];

/**
 * The insurance choices, built from the rates the dashboard holds.
 *
 * The prices are NOT written here any more: they come from /website/checkout-config, which is
 * the same record the server re-prices the booking against. What stays here is the part that
 * is genuinely presentation — the icon, the plain-English pitch and what each policy covers.
 *
 * `pricing.insurance.<key>.enabled = false` in the dashboard removes an option from sale, so
 * the list is filtered rather than fixed.
 */
// desc/covers are OUR fallback copy, used only when the dashboard option itself carries no
// description — the option's own label/description are dashboard content and stay as sent.
const INSURANCE_PRESENTATION = {
  cancellation: {
    id: 'cancel', icon: ICON.cal,
    get desc() { return i18n.t('checkout:insurance.cancellation.desc', 'Get your money back if you unexpectedly can’t travel.'); },
    get covers() {
      return [
        i18n.t('checkout:insurance.cancellation.covers.0', 'Illness, accident or injury'),
        i18n.t('checkout:insurance.cancellation.covers.1', 'Job loss or new employment'),
        i18n.t('checkout:insurance.cancellation.covers.2', 'Damage to your home'),
      ];
    },
  },
  travel: {
    id: 'travel', icon: ICON.umbrella,
    get desc() { return i18n.t('checkout:insurance.travel.desc', 'Worldwide cover for you and your luggage while travelling.'); },
    get covers() {
      return [
        i18n.t('checkout:insurance.travel.covers.0', 'Medical expenses abroad'),
        i18n.t('checkout:insurance.travel.covers.1', 'Luggage loss & theft'),
        i18n.t('checkout:insurance.travel.covers.2', 'Delay & missed connection'),
      ];
    },
  },
  allin: {
    id: 'allin', icon: ICON.heartPulse, featured: true,
    get desc() { return i18n.t('checkout:insurance.allin.desc', 'Cancellation + travel insurance combined. Zero worries.'); },
    get covers() {
      return [
        i18n.t('checkout:insurance.allin.covers.0', 'Everything in Cancellation'),
        i18n.t('checkout:insurance.allin.covers.1', 'Everything in Travel'),
        i18n.t('checkout:insurance.allin.covers.2', 'Curtailment & repatriation'),
      ];
    },
  },
};
const NO_INSURANCE = {
  id: 'none', get name() { return i18n.t('checkout:insurance.none.name', 'No insurance'); }, icon: ICON.ban,
  get desc() { return i18n.t('checkout:insurance.none.desc', 'I accept the risk and travel without extra protection.'); },
  covers: [], option: null,
};
const buildInsurances = (pricing) => [
  NO_INSURANCE,
  ...Object.entries(pricing?.insurance || {})
    .filter(([, o]) => o && o.enabled !== false)
    .map(([key, option]) => {
      const p = INSURANCE_PRESENTATION[key] || {};
      return {
        id: p.id || option.id || key,
        name: option.label || key,
        provider: option.provider || null,
        icon: p.icon || ICON.shield,
        desc: option.description || p.desc || '',
        covers: p.covers || [],
        featured: !!p.featured,
        option,
      };
    }),
];

// Reaching /checkout with no router state used to render a COMPLETE fabricated booking —
// "Cavo Vezal", a 5-star Greek hotel, an ARKEFLY/TRANSAVIA itinerary, €365 p.p. struck
// through from €399 — which the traveller could take all the way to Stripe. The dangerous
// path was not a stray URL but a REFRESH: react-router state does not survive one, so a
// customer reloading mid-checkout silently had their real booking replaced by this one.
//
// This shell exists only so the hooks below can run before the "nothing to check out" panel
// renders. It names no hotel, no flight, no room and no price.
const EMPTY_BOOKING = {
  hotelCode: '', hotelName: '', stars: 0, loc: '', img: '',
  board: '', nights: 0, adults: 1, currency: '€',
  ppPrice: 0, dateLabel: '', flight: null, room: '', roomExtra: 0, meal: '',
};

/* ── the non-refundable accommodation consent ──────────────────────────────────
   Stored VERBATIM with the booking alongside the timestamp, because "the customer accepted
   the terms" is worth nothing in a dispute without the words they were shown. Bump the
   version whenever this text changes; old bookings keep the wording they actually saw. */
// `notice`/`accept` are functions, not fixed strings: what gets STORED with the booking must be
// the exact words the customer was shown, in whichever language that was — read at the moment
// each one is used (render or submit), never cached.
const NR_CONSENT = {
  code: 'NON_REFUNDABLE_ACCOMMODATION',
  version: 'v1',
  notice: () => i18n.t('checkout:consent.nonRefundableNotice', 'This accommodation has a non-refundable rate. If you cancel the booking, 100% cancellation costs apply to this accommodation from the moment the booking is confirmed.'),
  accept: () => i18n.t('checkout:consent.nonRefundableAccept', 'I understand and accept that 100% cancellation costs apply to the selected non-refundable accommodation.'),
};

/**
 * Is the booked room one where cancelling costs the whole price from today?
 *
 * Two independent signals, either of which is enough: the rateKey carries the supplier's own
 * NRF flag, and the cancellation policies say what a cancellation costs right now. `kind:
 * 'none'` means the penalty window has already opened — the traveller would lose the full
 * amount — which is exactly the case the warning is for. A rate with a FUTURE deadline
 * ('free' / 'partial') is not this, and must not be labelled non-refundable.
 */
const isNonRefundableStay = (hotel) => {
  if (!hotel) return false;
  // The supplier's own flag (W2M NonRefundable="true", carried as refundable:false) decides first.
  if (hotel.refundable === false) return true;
  const price = Number(hotel.price) || null;
  const state = cancellationState(hotel.cancellation || [], price);
  if (state.kind === 'none') return true;
  return parseRateKey(hotel.rateKey).nonRefundable === true;
};
// No passport fields. Nothing in the booking chain carried them — no supplier call sent a
// passport number, no voucher or confirmation printed one — so they were two more fields
// between a traveller and paying, collecting a document number we then did nothing with.

// Latest selectable date of birth. The picker itself refuses tomorrow, so nobody has to be
// told about it afterwards; the submit-time check stays as the guarantee. Computed at module
// load so it is not an impure call during render.
const TODAY_ISO = new Date().toISOString().split('T')[0];
// Where an empty date-of-birth calendar opens: thirty years back, not on this month.
const ADULT_DOB_OPEN_AT = `${new Date().getFullYear() - 30}-01-01`;

/* ════════ helpers ════════ */
const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '');
// Why a re-check failed, in words a traveller can act on — never the axios message.
const friendlyReprice = (err) => {
  const code = err?.code;
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return i18n.t('checkout:errors.supplierTimedOut', 'The supplier took too long to answer.');
  if (code === 'ERR_NETWORK') return i18n.t('checkout:errors.supplierUnreachable', 'We could not reach the supplier.');
  return i18n.t('checkout:errors.repriceFailed', 'We could not re-check the price just now.');
};
const phoneOk = (v) => /^\+[1-9]\d{6,14}$/.test((v || '').replace(/[\s\-.()]/g, ''));

/**
 * A phone number is stored the way it is dialled: a leading +, digits, nothing else.
 *
 * The backend matches and dials on this value, and "+32 475 12 34 56" and "+32475123456"
 * are one number to a person and two strings to everything else. Applied in the writers
 * rather than on submit, so what the traveller sees in the box is what the booking carries.
 */
/**
 * The two free-text fields, and the limits the client set on them.
 *
 * They are deliberately different things and are kept apart everywhere they travel: the
 * stay request is for the ACCOMMODATION and goes to the supplier with the reservation; the
 * message is for SUNSKY and must never reach a hotel, because a hotel can neither arrange
 * wheelchair assistance at an airport nor confirm one.
 */
const WISH_MAX = 500;
const NOTE_MAX = 1000;
const NOTE_KINDS = [
  { id: 'general', name: 'General question or remark', example: 'For example: extra service, a practical question or any other remark.' },
  { id: 'assistance', name: 'Help or assistance during the trip', example: 'For example: wheelchair assistance, support at the airport or other special needs.' },
];

const PHONE_KEYS = ['phone', 'emergencyPhone'];
// The five facts traveller 1 and the lead booker share while they are the same person.
const SHARED_WITH_LEAD = ['firstName', 'lastName', 'gender', 'dateOfBirth', 'nationality'];
const stripPhone = (v) => (typeof v === 'string' ? v.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '') : v);

const ageFromDob = (dob) => {
  const b = new Date(dob); const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
  return a;
};
// "1995-11-19" → "19/11/1995". Day-first, like every travel document a Belgian traveller
// will be holding next to the screen while they check it.
const dmy = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '');
};
// mirrors the admin traveller rules: <2 INF, <12 CHD, else ADT
const AGE_TYPE_KEY = { INF: 'infant', CHD: 'child', ADT: 'adult' };
const ageTypeLabel = (code) => i18n.t(`checkout:ageType.${AGE_TYPE_KEY[code]}`, { INF: 'Infant', CHD: 'Child', ADT: 'Adult' }[code]);
const ageType = (dob) => {
  const a = ageFromDob(dob);
  const code = a < 2 ? 'INF' : a < 12 ? 'CHD' : 'ADT';
  return { code, label: ageTypeLabel(code) };
};

const detectBrand = (num) => {
  const n = num.replace(/\D/g, '');
  if (/^3[47]/.test(n)) return 'amex';
  if (/^4/.test(n)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'mastercard';
  if (/^6/.test(n)) return 'discover';
  return '';
};
const formatCardNum = (v, brand) => {
  const max = brand === 'amex' ? 15 : 16;
  const n = v.replace(/\D/g, '').slice(0, max);
  if (brand === 'amex') return n.replace(/^(\d{1,4})(\d{1,6})?(\d{1,5})?$/, (_, a, b, c) => [a, b, c].filter(Boolean).join(' '));
  return n.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
};
const formatExpiry = (v) => {
  const n = v.replace(/\D/g, '').slice(0, 4);
  if (n.length <= 2) return n;
  return `${n.slice(0, 2)}/${n.slice(2)}`;
};
const expiryOk = (v) => {
  const m = /^(\d{2})\/(\d{2})$/.exec(v);
  if (!m) return false;
  const mm = +m[1], yy = 2000 + +m[2];
  if (mm < 1 || mm > 12) return false;
  const now = new Date();
  return yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1);
};

/* ════════ small building blocks ════════ */
/**
 * `ok` draws the green tick that says "this one is done".
 *
 * Only ever passed inside the boxed sections (step 1), and only for fields where DONE is a
 * fact rather than an opinion — a name that has been typed, a date that parses, a country
 * that was picked. A tick next to an optional empty field would be meaningless, and a tick
 * that appears on every keystroke of a half-typed name is noise.
 */
const Field = ({ label, req, err, hint, ok, children, span }) => (
  // ck-long-label: a label too long for one line on a phone ("Telefoonnummer contactpersoon bij
  // noodgevallen"), so the CSS can let it wrap and move the value down instead of over it.
  <div className={`ck-field${err ? ' ck-err' : ''}${ok ? ' ck-done' : ''}${span ? ` ck-span-${span}` : ''}${typeof label === 'string' && label.length > 28 ? ' ck-long-label' : ''}`}>
    <label className="ck-label">{label}{req && <span className="ck-req"> *</span>}</label>
    {children}
    {ok && <span className="ck-tick">{ICON.check}</span>}
    {err ? <div className="ck-errmsg">{err}</div> : hint ? <div className="ck-hint">{hint}</div> : null}
  </div>
);

/**
 * One kind of baggage, shown per traveller and per direction.
 *
 * The layout is the client's: what the fare ALREADY carries is stated, not sold, and only the
 * legs where it is missing offer anything. "Included" here is the supplier's own allowance
 * (Airtuerk sends kilos and piece counts on the fare) — the site never guesses it, because
 * telling somebody their bag is included when it is not is how people get charged at a desk.
 *
 * The prices to ADD are SunSky's, from the dashboard: no supplier sells us an ancillary yet,
 * so anything bought here is arranged by hand with the airline afterwards.
 */
const BaggageCard = ({ icon, title, note, hint, legend, children }) => {
  const { t } = useTranslation('checkout');
  return (
    <section className="ck-card ck-reveal">
      <div className="ck-card-head">
        <div className="ck-card-titles">
          <h2 className="ck-card-title hd">{t('checkout:baggage.chooseExtras', 'Choose extras per traveller')}</h2>
          <p className="ck-card-sub">{t('checkout:baggage.chooseExtrasSub', 'See which baggage is included for each traveller on the outbound and return journey.')}</p>
        </div>
      </div>
      <div className="ck-bagkind">
        <span className="ck-bagkind-ico">{icon}</span>
        <div className="ck-bagkind-text">
          <b>{title}</b>
          <span>{note}</span>
          {/* Whose rules these are. The allowance printed above is the one on the fare, but
              the box it has to fit in belongs to the airline, and those differ — so the
              traveller is sent to the only authority on it rather than left to assume. */}
          {hint && <em className="ck-bagkind-hint">{hint}</em>}
        </div>
      </div>
      {children}
      <div className="ck-bag-legend">{legend}</div>
    </section>
  );
};

/** One traveller's block inside a baggage card: their name, then a row per direction. */
const BagTraveller = ({ index, name, children }) => {
  const { t } = useTranslation('checkout');
  return (
    <div className="ck-bagtrav">
      <div className="ck-bagtrav-head">
        <span className="ck-bagtrav-n">{index + 1}</span>
        <span className="ck-bagtrav-name hd">{t('checkout:travellers.traveller', { number: index + 1, defaultValue: 'Traveller {{number}}' })}{name ? <span className="ck-trav-who"> — {name}</span> : null}</span>
      </div>
      {children}
    </div>
  );
};

/* Two icons only the baggage rows use, drawn with the same helper as ICON above: the bin on
   the "Remove" link and the arrow on the add-more menu. */
const BAG_ICON = {
  trash: <S><path d="M4 7h16" /><path d="M9.5 7V4.5A1 1 0 0110.5 3.5h3a1 1 0 011 1V7" /><path d="M6.5 7l.8 12a1.5 1.5 0 001.5 1.4h6.4a1.5 1.5 0 001.5-1.4l.8-12" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></S>,
  chevron: <S sw={2.5}><path d="M6 9l6 6 6-6" /></S>,
};

/**
 * What a baggage row says about itself: the icon, what the traveller will carry in bold
 * ("2 stuks handbagage", "35 kg ruimbagage"), and underneath how that adds up ("1 inbegrepen
 * + 1 extra"). The old row stated "Included" and left the count to the traveller, who then
 * could not tell from the page how many bags they had just paid for.
 *
 * `muted` is for the row that carries nothing: its second line is a status ("Niet
 * inbegrepen"), not a sum, and is set in the quieter grey the status chip used.
 */
const BagDesc = ({ icon, main, sub, muted }) => (
  <span className="ck-bagrow-item">
    {icon}
    <span className="ck-bag-desc">
      <b>{main}</b>
      {sub ? <span className={muted ? 'ck-chip-not' : undefined}>{sub}</span> : null}
    </span>
  </span>
);

/**
 * The "add more baggage" menu on a hold-baggage row.
 *
 * A native <select> drew the browser's own list, grey and square, in the middle of a card that
 * is otherwise ours. This one is ours too: the weights down the left and the prices down the
 * right, opening straight under its button and shutting the moment a weight is picked, on an
 * outside click, or on Escape. It is a listbox to the keyboard as well (arrows move, Enter
 * picks, focus returns to the button on Escape), which the native control gave for free and
 * a styled one has to earn.
 *
 * `options` are the rows the airline, or our own table, actually sells; nothing else is ever
 * listed, because the server re-prices a choice from that same row and would refuse one it
 * cannot find.
 */
const BagMenu = ({ label, ariaLabel, options, onPick, money }) => {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef(null);
  const btnRef = useRef(null);
  const listRef = useRef(null);

  // Outside click rather than blur: blur fires when the pointer lands on the list itself.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (e.target?.isConnected && !rootRef.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Focus follows the active option, so the screen reader and the highlight agree.
  useEffect(() => {
    if (open) listRef.current?.querySelectorAll('[role="option"]')[active]?.focus();
  }, [open, active]);

  const last = options.length - 1;
  const show = (at) => { setActive(Math.max(0, Math.min(last, at))); setOpen(true); };
  const close = () => { setOpen(false); btnRef.current?.focus(); };
  const pick = (row) => { setOpen(false); onPick(Number(row.kg)); };

  const onKey = (e) => {
    if (e.key === 'Escape') { if (open) { e.preventDefault(); close(); } return; }
    if (e.key === 'Tab') { if (open) setOpen(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      if (!open) show(step > 0 ? 0 : last); else show(active + step);
      return;
    }
    if (open && e.key === 'Home') { e.preventDefault(); show(0); }
    if (open && e.key === 'End') { e.preventDefault(); show(last); }
  };

  return (
    <span className="ck-bagmenu" ref={rootRef} onKeyDown={onKey}>
      <button type="button" ref={btnRef} className="ck-bag-add ck-bagmenu-btn"
        aria-haspopup="listbox" aria-expanded={open} aria-label={ariaLabel}
        onClick={() => (open ? close() : show(0))}>
        {ICON.plusCircle}
        <span>{label}</span>
        <span className="ck-bagmenu-chev" aria-hidden="true">{BAG_ICON.chevron}</span>
      </button>
      {open && (
        <span className="ck-bagmenu-list" role="listbox" aria-label={ariaLabel} ref={listRef}>
          {options.map((row, idx) => (
            <button type="button" role="option" key={row.kg} tabIndex={idx === active ? 0 : -1}
              aria-selected={idx === active} className={`ck-bagmenu-opt${idx === active ? ' act' : ''}`}
              onMouseEnter={() => setActive(idx)} onClick={() => pick(row)}>
              <span>{row.kg} kg</span>
              <span>{money(extraLine(Number(row.price) || 0))}</span>
            </button>
          ))}
        </span>
      )}
    </span>
  );
};

/**
 * A traveller field: label above, control, and the "done" tick in its own column beside it.
 *
 * The tick's column is reserved whether or not it is showing, so a field never jumps sideways
 * the moment it becomes valid — and putting it outside the control means the date of birth's
 * three lists can share one tick between them, which is what they are: one date.
 */
/**
 * A checkout dropdown in the SUNSKY style (Levent, batch 5: no browser dropdowns on the
 * checkout): the site's SelectMenu with the form's input frame, a search box on long lists.
 * `onChange` receives the chosen value, as the native select's handlers did via e.target.value.
 */
const CkSelect = ({ label, value, onChange, options, placeholder, searchPlaceholder }) => (
  <div className="ck-selectwrap">
    <SelectMenu value={value} onChange={onChange} options={options} placeholder={placeholder}
      ariaLabel={label} searchPlaceholder={searchPlaceholder} triggerClassName="ck-input ck-select ck-selectmenu" />
  </div>
);

/**
 * Nee / Ja before an optional form (Levent, 7 Dec 2026: the special requests and the message to
 * SUNSKY open only on "Ja"). The checkout's own radio cards; `wide` splits them over the width.
 */
const YesNo = ({ value, onChange, label, wide = false }) => {
  const { t } = useTranslation('checkout');
  return (
    <div className={`ck-yn${wide ? ' ck-yn-wide' : ''}`} role="radiogroup" aria-label={label}>
      {[false, true].map((v) => (
        <button type="button" key={String(v)} role="radio" aria-checked={value === v}
          className={`ck-tr ck-yn-opt${value === v ? ' act' : ''}`} onClick={() => onChange(v)}>
          <span className="ck-tr-radio">{value === v && <i />}</span>
          <span className="ck-yn-label">{v ? t('checkout:answer.yes', 'Yes') : t('checkout:answer.no', 'No')}</span>
        </button>
      ))}
    </div>
  );
};

const TravField = ({ label, req, err, hint, ok, children }) => (
  <div className={`ck-tvf${err ? ' ck-err' : ''}`}>
    <label className="ck-tvf-label">{label}{req && <span className="ck-req"> *</span>}</label>
    <div className="ck-tvf-row">
      <div className="ck-tvf-control">{children}</div>
      <span className="ck-tvf-tick">{ok ? ICON.check : null}</span>
    </div>
    {err ? <div className="ck-errmsg">{err}</div> : hint ? <div className="ck-hint">{hint}</div> : null}
  </div>
);

/** The courtesy title a ticket carries, from the gender — not a fourth dropdown to fill. */
const titleFor = (gender) => (gender === 'MALE' ? 'Mr' : gender === 'FEMALE' ? 'Ms' : '');

/** Male / female, as the ticket carries it. Radios, because there are two and both fit. */
const GenderPick = ({ name, value, onChange }) => {
  const { t } = useTranslation('checkout');
  return (
    <div className="ck-radio-row">
      {[{ v: 'MALE', l: t('checkout:gender.male', 'Male') }, { v: 'FEMALE', l: t('checkout:gender.female', 'Female') }].map((g) => (
        <label key={g.v} className={`ck-radio${value === g.v ? ' on' : ''}`}>
          <input type="radio" name={name} checked={value === g.v} onChange={() => onChange(g.v)} />
          <span className="ck-radio-dot" />
          {g.l}
        </label>
      ))}
    </div>
  );
};

const Check = ({ checked, onChange, children }) => (
  <label className={`ck-check${checked ? ' on' : ''}`}>
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    <span className="ck-check-box">{checked && ICON.check}</span>
    <span className="ck-check-label">{children}</span>
  </label>
);

const emptyTraveller = () => ({
  title: '', firstName: '', lastName: '', gender: '', nationality: '',
  dateOfBirth: '',
  // `searchDob` is the date this traveller's price was quoted for, carried from the search
  // bar. Present only on the children the search actually described; it makes the row
  // read-only until the traveller asks to change it, and it is what a re-price is measured
  // against. `dobLocked` follows it and is dropped by the Change button.
  searchDob: '', dobLocked: false,
  // The age this SLOT was priced at, and the fact that the search called it a child. Set on
  // every child the search described, whether or not a date came with it — it is what a date
  // typed here is measured against, so a slot quoted as a 10-year-old cannot quietly become
  // an adult (or the reverse) between the search and the payment.
  isSearchChild: false, searchAge: null,
});

/**
 * The traveller rows a search implies: adults first, then one row per child pre-filled with
 * the date of birth typed into the search bar.
 *
 * The children are the whole point. Their age is what priced the stay and the fare, so the
 * checkout must not ask for it a second time and risk being told something different — and
 * must not silently accept a change either (see the re-price gate). A search with no dates
 * (an older link, or ages edited on the results page after the dates stopped matching) simply
 * yields empty rows, exactly as before.
 *
 * A signed-in account also names traveller 1, because traveller 1 is the booker by default and
 * the booker card is filled from the same account. If the two started out different the mirror
 * between them would have to pick a winner on the very first render — and would have picked the
 * empty row, blanking a name the account already knew.
 */
const seedTravellers = (booking, account) => {
  const s = booking.search || {};
  const adults = Math.max(1, Number(s.adults) || Number(booking.adults) || 2);
  const children = Math.max(0, Number(s.children) || 0);
  const dobs = String(s.childDobs || '').split(',').map((d) => d.trim()).filter(Boolean);
  const ages = String(s.childAges || '').split(',').map((a) => a.trim()).filter((a) => a !== '');
  // Only LOCK what we really know — as many children as we have dates for — but every child
  // slot remembers the age it was priced at, so a slot with no date still cannot be filled
  // with a birthday that contradicts the quote.
  const rows = Array.from({ length: adults }, emptyTraveller);
  if (account?.firstName || account?.lastName) {
    // Capitalised on the way in as well, so a surname that arrived from the account looks
    // exactly like one typed here — otherwise signing in produced a lower-case surname the
    // traveller never chose and could only fix by retyping it.
    rows[0] = { ...rows[0], firstName: account.firstName || '', lastName: (account.lastName || '').toUpperCase() };
  }
  for (let i = 0; i < children; i++) {
    const dob = dobs[i] || '';
    const age = ages[i] !== undefined ? Number(ages[i]) : null;
    rows.push({
      ...emptyTraveller(),
      dateOfBirth: dob, searchDob: dob, dobLocked: !!dob,
      isSearchChild: true, searchAge: Number.isFinite(age) ? age : null,
    });
  }
  // Older hand-offs carry only a pax total (booking.adults counted everyone) — keep that
  // shape rather than dropping rows the traveller would have to add back by hand.
  if (!s.adults && !children && booking.adults > adults) {
    while (rows.length < booking.adults) rows.push(emptyTraveller());
  }
  return rows;
};

// splitFareTypes (utils/fareTypes) uses the SAME boundaries as the server's paxCounts: the
// server re-prices the flight from the passengers' dates of birth, so a client that classified
// them differently would send a total the server rejects as PRICE_CHANGED and the traveller
// would be stopped at the last step with nothing to fix.
/** Two itineraries are the same flight when every leg is the same number at the same minute. */
const sameItinerary = (a = [], b = []) => a.length === b.length && a.every((leg, i) => (
  String(leg.flightNumber || '') === String(b[i]?.flightNumber || '')
  && String(leg.departure || '').slice(0, 16) === String(b[i]?.departure || '').slice(0, 16)
));

/* ════════════════════════════════════════════════════════ */
function CheckoutContent({ stripe, elements }) {
  const { t } = useTranslation('checkout');
  const { state } = useLocation();
  const navigate = useNavigate();
  // No booking in router state means there is nothing to pay for — say so rather than
  // inventing one. Guarded at render (below), since the hooks must still run.
  const hasBooking = !!state?.booking;
  const booking = state?.booking || EMPTY_BOOKING;
  const isFlight = booking.kind === 'flight';
  const isTransfer = booking.kind === 'transfer';
  const { isAuthenticated, user } = useSelector((s) => s.auth);
  // The trip summary on a phone: folded until asked for (SC-01).
  const [sumOpen, setSumOpen] = useState(false);
  const dispatch = useDispatch();
  const { showToast } = useToast();
  const ticketTerms = useTicketTerms();
  const ccy = booking.currency || '€';
  const paneRef = useRef(null);

  /* ── what this tab already typed for THIS trip ──
     Leaving the page to create an account or reset a password used to come back to an empty
     form. The draft (utils/checkoutDraft) holds what was typed, for this trip only and for 30
     minutes, and it is read ONCE, here, before any state exists: the initialisers below take
     it as their starting value, so the account prefill that runs afterwards sees a field as
     filled and leaves it alone, exactly as if the traveller had just typed it. */
  // Whose draft this would be: a signed-in customer's is only ever theirs (utils/checkoutDraft).
  const draftOwner = isAuthenticated ? (user?.id ?? user?.email ?? null) : null;
  const [draft] = useState(() => (hasBooking ? loadDraft(booking, { owner: draftOwner }) : null));
  const fromDraft = (v) => (typeof v === 'string' ? v.trim() !== '' : v !== null && v !== undefined);

  /* ── steps ──
     A restored draft starts on step 1 again, whatever step it was saved on: the passport-name
     ticks are not kept (a tick for a name typed in another visit confirms nothing), and every
     step after this one is reached through them. `furthest` is kept so the stepper still shows
     how far the traveller had got. */
  const [step, setStep] = useState(0);
  // Which checkout step an error report comes from (errorReporter).
  useEffect(() => { setErrorContext({ step: `checkout/${step}` }); }, [step]);
  const [furthest, setFurthest] = useState(() => draft?.furthest || 0);
  const [dir, setDir] = useState(1);

  /* ── step 1 : customer + travellers ──
     One form, not two behind a Private/Professional switch. Almost nobody arriving at a
     checkout thinks of themselves as choosing a customer type; they think "this is for work"
     — so it is a checkbox on the same form, exactly as the sign-up page asks it, and ticking
     it registers a professional customer with this person as the primary contact. */
  const [isCompany, setIsCompany] = useState(() => !!draft?.isCompany);
  // Set the moment the traveller answers the company question themselves; after that a
  // professional account signing in does not tick it for them.
  const companyTouched = useRef(!!draft?.isCompany);
  const customerType = isCompany ? 'professional' : 'private';
  const [priv, setPriv] = useState(() => {
    const base = {
      firstName: user?.firstName || '', lastName: (user?.lastName || '').toUpperCase(),
      dateOfBirth: '', gender: '', nationality: '', preferredLanguage: visitorLanguage(),
      hasEmail: true, email: user?.email || '', phone: user?.phone || '',
      street: '', houseNumber: '', boxNumber: '', city: '', postalCode: '', country: '',
      emergencyPhone: '',
    };
    if (!draft?.priv) return base;
    const typed = Object.fromEntries(Object.entries(draft.priv).filter(([k, v]) => k in base && fromDraft(v)));
    // A signed-in booking belongs to the account's address (see enforceAccountEmail below).
    if (isAuthenticated && user?.email) delete typed.email;
    return { ...base, ...typed };
  });
  /* Traveller 1 is OFTEN — but not always — the person booking, so this starts UNTICKED:
     the traveller and the lead booker are separate people until the traveller says otherwise.
     Ticking it (joinLeadAndBooker) then populates the booker from the traveller (or vice versa)
     and keeps the shared name, gender, date of birth and nationality in step. What the traveller
     form does not hold (company, address, phone, email, emergency contact) is filled in here
     either way. Unticking makes all of it independent again. */
  const [leadIsBooker, setLeadIsBooker] = useState(() => !!draft?.leadIsBooker);
  const [pro, setPro] = useState(() => ({
    tradingName: '', legalName: draft?.pro?.legalName || '', vatNumber: draft?.pro?.vatNumber || '', industry: '', website: '',
    street: '', houseNumber: '', boxNumber: '', city: '', postalCode: '', country: '',
    hasInvoiceEmail: true, invoiceEmail: '', paymentTerms: '', invoicingAddress: '',
    primaryContactFirstName: user?.firstName || '', primaryContactLastName: (user?.lastName || '').toUpperCase(),
    hasContactEmail: true, primaryContactEmail: user?.email || '', primaryContactPhone: '',
    primaryContactRole: '', preferredLanguage: visitorLanguage(),
  }));
  const [travellers, setTravellers] = useState(() => {
    // The names this browser remembers from an earlier checkout (utils/travellerStore, 8 days):
    // filled into the empty fields only, children matched by their date of birth.
    const seeded = prefillTravellers(seedTravellers(booking, user), hasBooking ? loadTravellers() : []);
    // A draft with a different number of travellers belongs to a different party; the search
    // fixes the party, so it is not this trip's typing and is ignored as a whole.
    if (!Array.isArray(draft?.travellers) || draft.travellers.length !== seeded.length) return seeded;
    return seeded.map((row, i) => {
      const saved = draft.travellers[i] || {};
      const next = { ...row };
      ['gender', 'firstName', 'lastName', 'nationality'].forEach((k) => { if (fromDraft(saved[k])) next[k] = saved[k]; });
      // A child's date from the search stays locked unless the traveller had unlocked it, and
      // then their corrected date comes back with it (the re-price check runs on it again).
      if (row.dobLocked) {
        if (saved.dobLocked === false && fromDraft(saved.dateOfBirth)) {
          next.dobLocked = false;
          next.dateOfBirth = saved.dateOfBirth;
        }
      } else if (fromDraft(saved.dateOfBirth)) {
        next.dateOfBirth = saved.dateOfBirth;
      }
      return next;
    });
  });

  const [errors, setErrors] = useState({});

  /* ── the name check, between step 1 and the extras ──
     A misspelled name is the one checkout mistake the traveller pays for later: airlines
     charge to correct one, and some refuse outright. So leaving step 1 is gated on the
     traveller reading their OWN typing back — one tick per person, against the name and
     date of birth as we will send them. Editing any of those fields drops that person's
     tick (see setT), because a confirmation of the previous spelling is worth nothing. */
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewOk, setReviewOk] = useState({});
  const allReviewed = travellers.every((_, i) => reviewOk[i]);

  /* ── what the account already knows ──────────────────────────────────────────
     A signed-in customer has told us their name, address and date of birth once already,
     when they registered or on an earlier booking. The sign-in panel above says we have
     pre-filled their details, but only the name, email and phone travelled on the token —
     everything else was still an empty form under a message saying it was filled in.

     So the full customer record is fetched once per visit and folded in, and again the moment
     somebody signs in on this page. Only EMPTY fields are written: anything already typed in
     this session is the newer answer and stays. A phone box holding nothing but the dial code
     the country select put there counts as empty, or picking a country first would have kept
     the account's number out for good.

     A professional booker is mapped through their primary-contact fields, which is where
     that record keeps the person as opposed to the company, and the company question is
     answered for them unless they already answered it themselves: booked as private, a
     company account would have left a second, private customer behind under the same email.

     While traveller 1 is ticked as the booker, the shared facts land in both records, as they
     would have had the traveller typed them. */
  // What the prefill found, for the banner, filed under the account it was found for so no other
  // (or no) account ever reads it: `fill` is 'filled' | 'empty' (nothing left to fill, or a
  // login with no customer record) | 'failed', and `person` is who to greet (a company
  // account's login name is the company; the profile's contact person is the one to greet).
  const [accountInfo, setAccountInfo] = useState(null);
  const accountKey = isAuthenticated ? String(user?.id ?? user?.email ?? 'account') : null;
  const accountNow = accountInfo && accountInfo.owner === accountKey ? accountInfo : null;
  const accountFill = accountNow?.fill ?? null;
  const accountPerson = accountNow?.person ?? '';
  // The ticked lead-booker box and the form as rendered, read by the prefill when it lands.
  const leadRef = useRef(leadIsBooker);
  const privRef = useRef(priv);
  useEffect(() => { leadRef.current = leadIsBooker; privRef.current = priv; });
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const owner = accountKey;
    let gone = false;
    const fetchMe = () => axiosInstance.get(ENDPOINTS.me);
    /* An access token lives 24 hours while "keep me signed in" lasts weeks, so a returning
       visitor can look signed in to this page while the server reads them as a guest, and
       nothing gets filled in. /me is exempt from the interceptor's refresh, so it is refreshed
       here, once. If that fails the dead session is dropped: the sign-in invite comes back,
       rather than a "welcome back" over an empty form. */
    const withRefresh = () => fetchMe().catch(async (err) => {
      if (err?.response?.status !== 401) throw err;
      const refreshToken = localStorage.getItem('refreshToken');
      // The token this attempt is about. If it changed meanwhile (signed out, or signed in again
      // in the dialog), the new session is not this effect's to touch.
      const staleToken = localStorage.getItem('accessToken');
      try {
        if (!refreshToken) throw err;
        const { data } = await axiosInstance.post(ENDPOINTS.refresh, { refreshToken });
        const accessToken = data?.data?.accessToken || data?.accessToken;
        if (!accessToken) throw err;
        if (gone || localStorage.getItem('accessToken') !== staleToken) throw err;
        localStorage.setItem('accessToken', accessToken);
      } catch {
        if (!gone && localStorage.getItem('accessToken') === staleToken) dispatch(logout());
        throw err;
      }
      return fetchMe();
    });

    /** Fills the empty fields; true when at least one field was actually filled. */
    const fillFromAccount = (from) => {
      const isEmpty = (k, cur) => (PHONE_KEYS.includes(k) ? isUntouchedPhone(cur[k]) : !String(cur[k] || '').trim());
      const valueOf = (k, v) => {
        const raw = typeof v === 'string' ? v.trim() : v;
        return PHONE_KEYS.includes(k) ? stripPhone(raw) : raw;
      };
      // Decided against the form as rendered; the updater below re-checks against the latest.
      const fillsSomething = Object.entries(from).some(([k, v]) => valueOf(k, v) && isEmpty(k, privRef.current));
      setPriv((cur) => {
        const next = { ...cur };
        let touched = false;
        for (const [k, v] of Object.entries(from)) {
          const val = valueOf(k, v);
          if (val && isEmpty(k, cur)) { next[k] = val; touched = true; }
        }
        return touched ? next : cur;
      });
      if (!leadRef.current) return fillsSomething;
      setTravellers((ts) => ts.map((row, i) => {
        if (i !== 0) return row;
        const next = { ...row };
        SHARED_WITH_LEAD.forEach((k) => {
          const v = from[k];
          if (!v || String(row[k] || '').trim()) return;
          if (k === 'gender' && v !== 'MALE' && v !== 'FEMALE') return;
          if (k === 'dateOfBirth' && row.dobLocked) return;
          next[k] = k === 'lastName' ? String(v).toUpperCase() : v;
        });
        return next;
      }));
      // A name that changed under the traveller's tick is not the name they confirmed.
      setReviewOk((r) => (r[0] ? { ...r, 0: false } : r));
      return fillsSomething;
    };

    withRefresh()
      .then(({ data }) => {
        if (gone) return;
        const body = data?.data || data || {};
        const cp = body.customerProfile;
        if (!cp) {
          // A login with no customer record yet: the name on the login is all there is.
          const [first, ...rest] = String(body.name || user?.name || '').trim().split(/\s+/);
          fillFromAccount({ firstName: first || '', lastName: rest.join(' ').toUpperCase() });
          setAccountInfo({ owner, fill: 'empty', person: first || '' });
          return;
        }
        const isPro = cp.type === 'professional';
        const person = String((isPro ? cp.primaryContactFirstName : cp.firstName) || '').trim();
        const filledAny = fillFromAccount({
          firstName: isPro ? cp.primaryContactFirstName : cp.firstName,
          lastName: ((isPro ? cp.primaryContactLastName : cp.lastName) || '').toUpperCase(),
          dateOfBirth: cp.dateOfBirth ? String(cp.dateOfBirth).slice(0, 10) : '',
          gender: cp.gender || '',
          nationality: cp.nationality || '',
          email: isPro ? cp.primaryContactEmail : cp.email,
          phone: isPro ? cp.primaryContactPhone : cp.phone,
          emergencyPhone: isPro ? '' : cp.emergencyPhone,
          street: cp.street, houseNumber: cp.houseNumber, boxNumber: cp.boxNumber,
          postalCode: cp.postalCode, city: cp.city, country: cp.country,
        });
        if (isPro && !companyTouched.current) {
          setIsCompany(true);
          setPro((p) => ({
            ...p,
            legalName: p.legalName || cp.legalName || cp.tradingName || '',
            vatNumber: p.vatNumber || cp.vatNumber || '',
          }));
        }
        // "We filled in your details" only when we did; otherwise the plain signed-in line.
        setAccountInfo({ owner, fill: filledAny ? 'filled' : 'empty', person });
      })
      // An unreadable account is an empty form, as before.
      .catch(() => { if (!gone) setAccountInfo({ owner, fill: 'failed', person: '' }); });
    return () => { gone = true; };
  }, [isAuthenticated]);   // eslint-disable-line react-hooks/exhaustive-deps -- once per sign-in; user and dispatch are read as they are then

  /* ── unlocking a child's date of birth ──
     `dobPrompt` is the traveller whose warning is on screen; `dobUnlocked` is the last one
     opened, only so the date input takes focus when it appears. */
  const [dobPrompt, setDobPrompt] = useState(null);
  const [dobUnlocked, setDobUnlocked] = useState(null);
  const unlockDob = (i) => {
    setTravellers((ts) => ts.map((t, ti) => (ti === i ? { ...t, dobLocked: false } : t)));
    setDobUnlocked(i);
    setDobPrompt(null);
  };

  /* ══ re-pricing after a date-of-birth change ══════════════════════════════════
     A corrected birthday can change what this holiday costs, or whether it exists at all:
     the room was quoted for a party of certain ages and the fare for certain passenger
     types. So the change is not accepted quietly — the supplier is asked again, nothing can
     be paid while the answer is outstanding, and a new price has to be accepted by the
     person paying it. The booking then carries the identifiers from THAT check (a fresh
     rateKey, fresh flight keys), which is what makes the server's own re-price agree.

     `quote` is the live hotel/flight pair the page prices from — it starts as whatever the
     hotel page quoted and is replaced only by an accepted re-check. */
  // NB: not `S` — that is the inline SVG component this file renders every icon with.
  const srch = booking.search || {};
  const [quote, setQuote] = useState(() => ({
    hotel: Number(booking.api?.hotel?.price) || 0,
    // The room before the margin: what a package's transfer margin is worked out on.
    hotelNet: Number(booking.api?.hotel?.cost) || Number(booking.api?.hotel?.price) || 0,
    flight: Number(booking.api?.flight?.price) || 0,
    rateKey: booking.api?.hotel?.rateKey || null,
    // Hotelbeds, rooms of different shapes: every room's rate (utils/hotelOffer).
    rateKeys: booking.api?.hotel?.rateKeys || null,
    parts: booking.api?.hotel?.parts || null,
    // Who sleeps in which room, as priced: the split and the child ages in room order.
    occupancy: booking.api?.hotel?.occupancy || null,
    childAges: booking.api?.hotel?.childAges || null,
    roomCode: booking.api?.hotel?.roomCode || null,
    boardCode: booking.api?.hotel?.boardCode || null,
    // Carried because refundability is a property of the RATE: a re-priced room can be
    // non-refundable where the first one wasn't, and the warning has to follow it.
    cancellation: booking.api?.hotel?.cancellation || [],
    flightKeys: booking.api?.flight?.flightKeys || null,
    baggage: booking.api?.flight?.baggage || null,
    // The rate's mandatory local costs (UI-09), shown under the total and never part of it. A
    // property of the RATE as well, so a re-priced room brings its own.
    localCost: booking.localCost || null,
    // The same rate's local charges for the information box (V1.1, 27 Nov 2026). Display only.
    localCharges: booking.localCharges || null,
    // The supplier's remarks for THIS rate (Levent, 20 Nov 2026), as the hotel page verified
    // them: { rateKey, text }. Reused as they are; a re-priced rate brings its own.
    remarks: booking.remarks || null,
  }));
  // null → nothing to settle. Otherwise: checking | same | changed | unavailable | error
  const [reprice, setReprice] = useState(null);
  const repriceSeq = useRef(0);

  /* ── does what was typed still match what was priced? ──
     EVERY child slot the search described is measured, not only the ones a date arrived for.
     A holiday quoted for a 10-year-old and then booked for a 30-year-old is the cheapest
     obvious way to game a price, and the slot with no date is exactly where that would be
     tried: the results page lets a child's AGE be edited, and an edited age used to arrive
     here as an empty, unguarded field. The age the slot was PRICED at is remembered
     regardless, so the date typed here always has something to be checked against. */
  const searchedChildren = travellers.filter((t) => t.isSearchChild);
  const searchedAges = searchedChildren.map((t) => t.searchAge);
  const currentChildAges = searchedChildren.map((t) => ageAtCheckIn(t.dateOfBirth, srch.checkin));
  const agesReady = currentChildAges.every((a) => a != null);
  const pricedKnown = searchedAges.every((a) => a != null);
  // A traveller the search called an ADULT whose date of birth is a child's (under 12 on the travel
  // date) is another fare too (Levent, 23 Dec 2026, point 23), so they are measured as well.
  const youngAges = travellers.filter((t) => !t.isSearchChild)
    .map((t) => ageAtCheckIn(t.dateOfBirth, srch.checkin)).filter((a) => a != null && a < 12);
  const currentAges = [...currentChildAges, ...youngAges];
  const agesSignature = agesReady ? currentAges.join(',') : null;
  const searchedSignature = pricedKnown ? searchedAges.join(',') : null;
  // A flight on its own is priced per fare type, so the whole party is compared: adults, children
  // and infants on the day of departure against what the fare was quoted for.
  const flightSearch = isFlight ? booking.flightSearch : null;
  const flightMix = flightSearch ? fareMix(travellers, booking.api?.flight?.depdate) : null;
  const repriceKey = flightSearch ? mixKey(flightMix) : agesSignature;
  // Only a change of AGE can move a price — every supplier call we make carries ages, never
  // dates. Correcting the day of a birthday inside the same year is therefore free, and
  // asking the supplier about it would be a call whose answer we already know.
  const needsReprice = flightSearch
    ? !!flightMix && repriceKey !== mixKey(flightSearch)
    : !!(srch.checkin && agesSignature != null && searchedSignature != null
      && agesSignature !== searchedSignature);
  // The quote as it was before a re-check replaced it: back to the searched party means back to
  // the price of that party.
  const quoteBefore = useRef(null);

  /* The remarks of the rate a re-price landed on. The same rate keeps the ones already verified
     (no supplier call). A different rate brings its own: from the search answer when the
     supplier sends them there, else from the Hotelbeds rate check that states them. No answer
     means no remarks shown, never the previous rate's. */
  const remarksForRepricedRate = async (match) => {
    if (quote.remarks && match.rateKey && offerKey(match) === quote.remarks.rateKey) return quote.remarks;
    if (match.remarks) return { rateKey: offerKey(match), text: match.remarks };
    if (!match.rateKey || match.supplier !== 'hotelbeds') return null;
    try {
      const { data } = await axiosInstance.post('/hotel-availability/checkrate', checkrateBody(match));
      return data?.rateComments ? { rateKey: offerKey(match), text: data.rateComments } : null;
    } catch {
      return null;
    }
  };

  const takeQuote = (next) => {
    if (!quoteBefore.current) quoteBefore.current = quote;
    setQuote(next);
  };

  /* The flight on its own, for the party in the form. The same outcomes as the holiday below: the
     same price goes on quietly, another price or less baggage has to be accepted. */
  const runFlightReprice = async () => {
    const seq = ++repriceSeq.current;
    const ages = repriceKey;
    setReprice({ status: 'checking', ages });
    const r = await recheckFlight(flightSearch, flightMix).catch(() => ({ status: 'error' }));
    if (seq !== repriceSeq.current) return;
    if (r.status === 'unavailable') { setReprice({ status: 'unavailable', reason: 'flight', ages }); return; }
    if (r.status !== 'ok') { setReprice({ status: 'error', ages, message: friendlyReprice(null) }); return; }
    const next = { ...quote, flight: r.price, flightKeys: r.keys, baggage: r.baggage ?? quote.baggage };
    const was = quote.flight;
    if (Math.abs(r.price - was) < 1 && !r.lessBaggage) {
      takeQuote(next);
      setReprice({ status: 'same', ages });
    } else {
      setReprice({ status: 'changed', ages, was, now: r.price, next, lessBaggage: r.lessBaggage });
    }
  };

  const runReprice = async (list) => {
    if (flightSearch) { await runFlightReprice(); return; }
    const ages = list.join(',');
    const seq = ++repriceSeq.current;
    // Adults the search counted whose date of birth is a child's are children in this party.
    const searchedAdults = Number(srch.adults) || 1;
    const party = splitFareTypes(searchedAdults - (list.length - searchedChildren.length), list);
    const pricedParty = splitFareTypes(searchedAdults, searchedAges);
    // The room is asked as the hotel page asked it: everyone in the room they were searched in.
    const stay = stayParty(travellers.map((x) => ({ child: !!x.isSearchChild, age: ageAtCheckIn(x.dateOfBirth, srch.checkin) })), srch.occupancy, srch.rooms);
    setReprice({ status: 'checking', ages });
    try {
      const hotelReq = axiosInstance.post('/hotel-availability/search', {
        hotelCode: String(booking.api?.hotel?.hotelCode || booking.hotelCode),
        checkin: srch.checkin, checkout: srch.checkout,
        adults: stay.adults, children: stay.childAges.length,
        childAges: stay.childAges, rooms: Number(srch.rooms) || 1,
        ...(stay.occupancy ? { occupancy: stay.occupancy } : {}),
        productType: booking.api?.flight ? 'FLIGHT_HOTEL' : 'HOTEL_ONLY',
      });
      // The fare is only re-searched when the PASSENGER MIX changed — an 11-year-old
      // turning 12 is a different ticket, an 8-year-old turning 9 is not, and the flight
      // search takes counts, not ages.
      const mixChanged = mixKey(party) !== mixKey(pricedParty) || party.infants > 0;
      const flightReq = (mixChanged && booking.api?.flight && srch.destination)
        ? axiosInstance.post('/flight-availability/search', {
            // The flight's own question when the hotel page handed it over (a package's flight
            // can leave the day before check-in); the stay otherwise, as before.
            from: srch.origin, to: srch.flightTo || srch.destination,
            depdate: srch.flightDepdate || srch.checkin, retdate: srch.flightRetdate || srch.checkout,
            adults: party.adults, children: party.children, infants: party.infants,
            // A package holiday: only flights the airport's connection policy allows.
            package: true,
          })
        : null;

      const [hotelRes, flightRes] = await Promise.all([hotelReq, flightReq]);
      if (seq !== repriceSeq.current) return;   // a newer edit owns the screen

      // ── the room, re-priced for the corrected party ──
      const raw = hotelRes?.data?.results;
      const rooms = [
        ...(raw?.hotelbeds?.rooms || []).map((r) => ({ ...r, supplier: 'hotelbeds' })),
        ...(raw?.diana?.rooms || []).map((r) => ({ ...r, supplier: 'diana' })),
      ]
        .map((r) => ({
          price: r.sellingRate ?? null,   // never the supplier's net price (BE-018)
          roomCode: r.roomCode || null, boardCode: r.boardCode || null,
          rateKey: r.rateKey || null, name: r.roomName || 'Room',
          rateKeys: Array.isArray(r.rateKeys) ? r.rateKeys : null, parts: Array.isArray(r.parts) ? r.parts : null,
          board: r.boardName || r.boardCode || '',
          cancellation: Array.isArray(r.cancellationPolicies) ? r.cancellationPolicies : [],
          localCost: localCostOfRate(r),
          supplier: r.supplier,
          remarks: remarksOfRate(r),
        }))
        .filter((r) => r.price != null)
        .sort((a, b) => a.price - b.price);
      // Prefer the room and board that were actually chosen; a hotel that still has rooms
      // but not THAT one is a changed offer, not an unavailable holiday, so fall back to
      // the cheapest and let the new price be accepted or refused.
      const match = rooms.find((r) => r.roomCode === quote.roomCode && r.boardCode === quote.boardCode)
        || rooms.find((r) => r.boardCode === quote.boardCode)
        || rooms[0];
      if (!match) {
        setReprice({ status: 'unavailable', reason: 'room', ages });
        return;
      }

      // ── the flight, if it had to be re-searched ──
      let flight = { price: quote.flight, keys: quote.flightKeys };
      if (flightRes) {
        // The search answers as `results.airtuerk.flights`. This used to look for
        // `results.flights`, which does not exist — so the list was always empty, no
        // itinerary could ever match, and correcting a child's age on the checkout
        // condemned every package to "flight unavailable" regardless of the seats
        // actually on sale. The supplier now also returns the full diverse list rather
        // than the 5 cheapest, so the flight being re-priced is very likely IN it.
        const flights = flightRes.data?.results?.airtuerk?.flights || [];
        const wanted = booking.api.flight.legs || [];
        const same = flights.find((f) => sameItinerary([...(f.outbound?.legs?.length ? [...f.outbound.legs, ...(f.inbound?.legs || [])] : (f.legs || []))], wanted))
          || flights.find((f) => sameItinerary([...(f.legs || [])], wanted));
        if (!same) {
          setReprice({ status: 'unavailable', reason: 'flight', ages });
          return;
        }
        flight = {
          price: Number(same.totalPrice ?? same.price) || 0,
          // Both bookable keys when the supplier sends them. The old expression parsed as
          // `(flightKeys || flightKey) ? [flightKey] : …` — a round trip carrying its keys
          // in `flightKeys` with no legacy `flightKey` reduced to [], and the booking went
          // on to be validated with no keys at all.
          keys: (Array.isArray(same.flightKeys) && same.flightKeys.length)
            ? same.flightKeys
            : (same.flightKey ? [same.flightKey] : quote.flightKeys),
        };
      }

      // The Margin Menu (Levent, 16 Nov 2026): the re-priced room arrives at the supplier's price;
      // the hotel line carries the margin exactly as the hotel page quoted it (a package: on flight
      // + room together; a hotel alone: its tier), or the server's check refuses the booking.
      const margins = await fetchMargins();
      const roomNet = Number(match.price) || 0;
      const roomMargin = booking.api?.flight
        ? packageMarginOf(margins, { flightNet: flight.price, hotelNet: roomNet })
        : hotelOnlyMarginOf(margins, roomNet);
      const nextQuote = {
        hotel: roomMargin > 0 ? Math.round((roomNet + roomMargin) * 100) / 100 : roomNet,
        hotelNet: roomNet,
        flight: flight.price,
        rateKey: match.rateKey, roomCode: match.roomCode, boardCode: match.boardCode,
        rateKeys: match.rateKeys, parts: match.parts,
        occupancy: stay.occupancy || null, childAges: stay.childAges,
        cancellation: match.cancellation,
        flightKeys: flight.keys,
        localCost: match.localCost,
        // The same rate keeps its checked charges; another rate's are not final until checked.
        localCharges: match.rateKey && offerKey(match) === offerKey(quote) ? quote.localCharges : null,
        remarks: await remarksForRepricedRate(match),
      };
      if (seq !== repriceSeq.current) return;
      const was = quote.hotel + quote.flight;
      const now = nextQuote.hotel + nextQuote.flight;
      // Within a euro is the same price — supplier rounding is not a price change worth
      // stopping a booking for.
      if (Math.abs(now - was) < 1) {
        takeQuote(nextQuote);         // keep the fresh identifiers even when the money matches
        setReprice({ status: 'same', ages });
      } else {
        setReprice({ status: 'changed', ages, was, now, next: nextQuote, room: match });
      }
    } catch (err) {
      if (seq !== repriceSeq.current) return;
      setReprice({ status: 'error', ages, message: friendlyReprice(err) });
    }
  };

  // Debounced: a date input fires on every keystroke of a typed year, and each one would
  // otherwise be a supplier call for a party that existed for 80 milliseconds.
  useEffect(() => {
    if (!needsReprice) {
      repriceSeq.current += 1;          // an answer still under way belongs to a party that is gone
      if (reprice) setReprice(null);
      if (quoteBefore.current) { setQuote(quoteBefore.current); quoteBefore.current = null; }
      return undefined;
    }
    if (reprice && reprice.ages === repriceKey) return undefined;  // already settled
    const t = setTimeout(() => runReprice(currentAges), 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsReprice, repriceKey]);

  const acceptNewPrice = () => {
    if (reprice?.status !== 'changed') return;
    takeQuote(reprice.next);
    // A different rate means different cancellation terms: whatever was accepted was accepted
    // about the OLD room, so the tick goes back to unticked.
    setNrAccept(false);
    setReprice({ status: 'accepted', ages: reprice.ages });
  };
  // Putting the searched date back is the one-click way out of both the "changed" and the
  // "not available" states — it restores the holiday that was actually priced.
  const restoreSearchDob = () => {
    setTravellers((ts) => ts.map((t) => (t.searchDob ? { ...t, dateOfBirth: t.searchDob, dobLocked: true } : t)));
    setReprice(null);
  };
  // Nothing may be paid while an answer is outstanding, or while a new price is unaccepted,
  // or when the corrected party has no holiday to book.
  // Also between the change and the start of its check, and while an answer is for an earlier party.
  const repriceWaiting = needsReprice && reprice?.ages !== repriceKey;
  const repriceStatus = repriceWaiting ? 'checking' : reprice?.status;
  const repriceBlocks = ['checking', 'changed', 'unavailable', 'error'].includes(repriceStatus);
  const canRestoreDob = travellers.some((t) => t.searchDob && t.dateOfBirth !== t.searchDob);

  // The flight's own times against the hotel dates being booked, checked again here (Levent,
  // 3 Dec 2026: "Revalidate the selected flight and hotel dates in checkout"; Frontend Logic
  // Master §2): check-in is the outbound's local landing date, check-out the return's local
  // departure date, whatever the hour. A flight whose times make another
  // stay is not booked with these hotel dates. Only a proven difference stops the booking: legs
  // whose dates cannot be read are left to the supplier checks, as before.
  const stayMismatch = (() => {
    const f = booking.api?.flight;
    const h = booking.api?.hotel;
    if (!f || !h?.checkin || !h?.checkout) return false;
    const split = splitBookedLegs(f);
    const s = split ? stayOfFlight(split) : null;
    return !!s && (s.checkin !== h.checkin || s.checkout !== h.checkout);
  })();
  const stayMismatchMsg = t('checkout:errors.stayMismatch', 'The flight times do not match the hotel dates of this trip. Go back to the hotel page and choose your trip again.');

  // Refundability of the rate CURRENTLY quoted — after an accepted re-price that is the new
  // room's, not the one the traveller arrived with.
  const nonRefundable = isNonRefundableStay(booking.api?.hotel && {
    ...booking.api.hotel,
    rateKey: quote.rateKey ?? booking.api.hotel.rateKey,
    cancellation: quote.cancellation ?? booking.api.hotel.cancellation,
    refundable: quote.refundable ?? booking.api.hotel.refundable,
    price: quote.hotel || booking.api.hotel.price,
  });

  /* ── step 2 : add-ons ── */
  // The rate card the dashboard holds — insurance rates, the booking fee, baggage prices,
  // the deposit rule. Falls back to the shipped defaults (which mirror the server's) so a
  // failed config call quotes the right numbers rather than none.
  const { data: pricingCfg, loading: pricingLoading } = useCheckoutConfig();
  const pricing = pricingCfg || DEFAULT_PRICING;
  // `t` in the deps even though buildInsurances doesn't take it: NO_INSURANCE and
  // INSURANCE_PRESENTATION read i18n.t() through getters, invisibly to the linter, and t's
  // identity is what changes on a language switch — the same fix as HotelDetail's boardOptions.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const insurances = useMemo(() => buildInsurances(pricing), [pricing, t]);
  /* Two separate decisions, because they are two separate policies:
     — cancellation cover is bought ONCE for the whole booking (if one traveller cancels the
       trip, the trip is cancelled), so it is a single yes/no;
     — travel cover is per traveller, because it insures a person: a family can cover the
       children and not the adult who is already covered by a card.
     Both start at NO, and nothing on this step is gated on answering: cover is opted INTO.
     An unanswered question that defaults to a charge is how people end up insured without
     meaning to be, so the traveller has to click the policy to buy it. */
  const [cancelIns, setCancelIns] = useState(() => !!draft?.cancelIns);
  const [travelIns, setTravelIns] = useState(() => (
    Object.fromEntries(Object.entries(draft?.travelIns || {}).filter(([i, on]) => on && Number(i) < travellers.length))
  ));
  // The policy holder is the lead traveller. It stopped being a question when travel cover
  // became per-traveller: each policy already names the person it covers.
  const holderIsLead = true;
  const holder = { firstName: '', lastName: '' };

  /* Baggage the traveller ADDED, keyed `travellerIndex:direction`. What the fare already
     includes is never in here — that comes from the supplier's own allowance and cannot be
     bought twice. `cabin: true` or `checked: <kg>`. */
  const [bags, setBags] = useState(() => (
    // Only bags for travellers on this booking; a price that no longer exists is dropped by
    // the pricing below (extraLines), which only charges what is still on offer.
    Object.fromEntries(Object.entries(draft?.bags || {}).filter(([k]) => Number(k.split(':')[0]) < travellers.length))
  ));
  const bagKey = (i, dir) => `${i}:${dir}`;
  const setBag = (i, dir, patch) => setBags((b) => {
    const key = bagKey(i, dir);
    const next = { ...(b[key] || {}), ...patch };
    if (next.cabin === false) delete next.cabin;
    if (next.checked === null) delete next.checked;
    return { ...b, [key]: next };
  });

  /* ══ does this email already have an account? ═══════════════════════════════
     A guest typing an address they already have a login for is about to create a second
     identity for themselves: the booking would land on a customer record their account
     cannot see, and "my bookings" would be missing the holiday they just paid for. So the
     address is checked as they type — by the SERVER, which answers one boolean and nothing
     else — and if it belongs to an account, the way forward is to sign in rather than to
     carry on. Signing in also brings their saved details into this form.

     Asked when the traveller LEAVES the field, and again before step 1 hands over — not on
     every keystroke. An address is typed one character at a time and every prefix is a valid
     string to POST: debouncing that is a dozen questions about addresses nobody has finished
     writing, on an endpoint whose whole job is answering questions about addresses.

     `emailTaken`: null = unasked/unknown, false = free, true = an account exists. Anything
     other than a definite `true` lets the traveller continue: a checkout must not be held up
     by a check that failed to answer. */
  const [emailTaken, setEmailTaken] = useState(null);
  const emailAskedFor = useRef('');
  // Read inside async callbacks, which would otherwise see the value from when they started.
  const authRef = useRef(isAuthenticated);
  useEffect(() => { authRef.current = isAuthenticated; }, [isAuthenticated]);
  const checkEmail = async (raw) => {
    // Nothing to warn a signed-in customer about — this IS their address.
    if (isAuthenticated) return false;
    const email = String(raw || '').trim().toLowerCase();
    if (!emailOk(email)) { setEmailTaken(null); emailAskedFor.current = ''; return false; }
    if (emailAskedFor.current === email) return emailTaken === true;
    emailAskedFor.current = email;
    try {
      const { data } = await axiosInstance.post(ENDPOINTS.emailCheck, { email });
      // Signed in while the question was on its way: the answer is about a guest who is gone.
      if (authRef.current) return false;
      const taken = data?.data?.exists === true;
      setEmailTaken(taken);
      return taken;
    } catch {
      setEmailTaken(null);          // unanswered is not "taken"
      return false;
    }
  };
  // A corrected address is a different question — drop the old answer as they retype.
  useEffect(() => {
    const email = (priv.email || '').trim().toLowerCase();
    if (emailAskedFor.current && email !== emailAskedFor.current) setEmailTaken(null);
  }, [priv.email]);

  /* ── signed in: the booking belongs to the account's address ──
     The server finds a signed-in visitor's booking by the account's email, and a booking only
     shows in "my bookings" under that email. A contact address that differs (typed as a guest
     before signing in, say) would create the booking and then fail to find it at payment. So
     once signed in, the contact email IS the account email, and the field is read-only. The
     "this address has an account" answer belongs to the guest who is gone, and goes with them.
     Done when the dialog signs in (handleSignedIn); a checkout that opens signed in already
     starts from the account's email (the `priv` initialiser). */
  const adoptAccount = (account) => {
    setEmailTaken(null);
    emailAskedFor.current = '';
    setErrors((e) => (e['priv.email'] ? { ...e, 'priv.email': undefined } : e));
    const accountEmail = String(account?.email || '').trim();
    if (accountEmail) setPriv((p) => (p.email === accountEmail ? p : { ...p, email: accountEmail }));
  };

  /* ── signing in without leaving the page ──
     Sign-in used to be a trip to /login and back, and everything typed so far (the travellers,
     the extras, the step) stayed behind. The dialog signs in right here instead, so nothing
     unmounts: the form keeps every answer, the account fills what is still empty, and the
     traveller carries on from where they were. The header's sign-in link opens the same dialog
     while this page is up (utils/checkoutSignIn). */
  const [signIn, setSignIn] = useState(null);        // { mode, email } while the dialog is open
  const openSignIn = (opts = {}) => setSignIn({
    mode: opts.mode === 'forgot' ? 'forgot' : 'signin',
    email: String(opts.email ?? priv.email ?? '').trim(),
  });
  const openSignInRef = useRef(openSignIn);
  useEffect(() => { openSignInRef.current = openSignIn; });

  // The greeting uses the person behind the account (the profile's first name once /me is in).
  // The login's own `name` is a company's name for a business account, so until then only the
  // initials come from it, and the greeting simply says "welcome back".
  const accountFirstName = accountPerson;
  const accountInitials = (accountPerson || String(user?.name || '').trim() || 'U').slice(0, 1).toUpperCase();

  // Every way into the dialog disappears once signed in (the invite becomes the banner, the
  // "account exists" panel and the header link go), so focus would fall to the top of the page.
  // It lands on the signed-in banner instead, right where the form continues.
  const authBannerRef = useRef(null);
  const focusBannerNext = useRef(false);
  useEffect(() => {
    if (!isAuthenticated || !focusBannerNext.current) return;
    focusBannerNext.current = false;
    authBannerRef.current?.focus();
  }, [isAuthenticated]);

  /** After the dialog signed in: say so when the booking's email changes under the traveller. */
  const handleSignedIn = (account) => {
    focusBannerNext.current = true;
    const typed = String(priv.email || '').trim().toLowerCase();
    const accountEmail = String(account?.email || '').trim();
    if (typed && accountEmail && typed !== accountEmail.toLowerCase()) {
      showToast(t('checkout:auth.emailSwitched', {
        email: accountEmail,
        defaultValue: 'This booking now uses your account email address ({{email}}), so it shows up in your account.',
      }), 'info');
    }
    adoptAccount(account);
  };

  // Creating an account still happens on its own page. The booking travels in router state and
  // the typed details wait in the draft, so the traveller comes back to this form as they left it.
  const goSignIn = (path, extra = {}) => navigate(path, { state: { from: '/checkout', resume: { booking }, ...extra } });
  const createAccount = (email) => {
    setSignIn(null);
    goSignIn('/register', { email: String(email || '').trim() });
  };

  /* ── the airport transfer, bought here rather than on the hotel page ──
     The flight is already chosen by now, so the pickup can be timed to the arrival that will
     actually be booked — which is what the supplier's rateKey encodes. One call, on arrival
     at this step, and never for a traveller who said they are making their own way there. */
  const [transfers, setTransfers] = useState(null);      // {loading|error|services[]|pickupISO}
  const [transferPick, setTransferPick] = useState(-1);  // -1 = no transfer (opt-in, always)
  // A transfer chosen before leaving the page comes back by its product id, never by its
  // place in the list: the list is fetched again and re-sorted by price, so position 2 can be
  // a different vehicle the second time. It is matched once the options are in (below).
  const pendingTransferId = useRef(draft?.transferId || null);
  const [restoringTransfer, setRestoringTransfer] = useState(() => !!draft?.transferId);
  // Free text, free of charge: neither of these touches the price or the availability.
  const [hotelWish, setHotelWish] = useState(() => draft?.hotelWish || '');
  const [noteKind, setNoteKind] = useState(() => draft?.noteKind || 'general');
  const [noteFor, setNoteFor] = useState(() => (draft?.noteFor || []).filter((i) => i < travellers.length));
  const [noteText, setNoteText] = useState(() => draft?.noteText || '');
  // "Nee" until the customer answers "Ja"; on "Nee" a text typed earlier stays on screen-state
  // but is never sent, reviewed or counted (Levent, 7 Dec 2026).
  const [wishOn, setWishOn] = useState(() => draft?.wishOn === true);
  const [noteOn, setNoteOn] = useState(() => draft?.noteOn === true);
  const wishSent = wishOn ? hotelWish.trim() : '';
  const noteSent = noteOn ? noteText.trim() : '';
  /* ── one product, two legs ───────────────────────────────────────────────────
     The supplier answers a return search with a service PER DIRECTION, so a single
     shuttle came back as two rows that read as two identical products — which is exactly
     what they looked like on screen. They are folded back into the product they belong to:
     one row per vehicle-and-category, carrying its arrival leg, its departure leg and the
     sum of the two, so the price shown is the price of getting there AND back.

     The category is part of the identity, not decoration: "Shuttle" and "Shuttle Premium"
     are different products at different prices, and without it they were one row twice. */
  const transferOptions = useMemo(() => {
    const svcs = transfers?.services || [];
    if (!svcs.length) return [];
    const dirOf = (s) => String(s.direction || '').toUpperCase();
    const idOf = (s) => [s.transferType, s.vehicleCode || s.vehicle, s.categoryCode || s.category].join('|');
    const byId = new Map();
    for (const svc of svcs) {
      const id = idOf(svc);
      const slot = byId.get(id) || { id, arrival: null, departure: null };
      if (dirOf(svc) === 'DEPARTURE') slot.departure = slot.departure || svc;
      else slot.arrival = slot.arrival || svc;
      byId.set(id, slot);
    }
    return [...byId.values()]
      .map((o) => {
        const legs = [o.arrival, o.departure].filter(Boolean);
        const lead = o.arrival || o.departure;
        const net = legs.reduce((n, l) => n + (Number(l.price) || 0), 0);
        return {
          ...o,
          legs,
          lead,
          roundTrip: legs.length > 1,
          // With a flight + hotel package the transfer's cost is inside the one package margin
          // (Levent, 23 Dec 2026); the server prices it with the same rule.
          price: booking.api?.flight && booking.api?.hotel
            ? packageTransferPrice(transfers?.margins, { flightNet: quote.flight, hotelNet: quote.hotelNet, transferNet: net }).selling
            : net,
        };
      })
      .filter((o) => o.lead)
      .sort((a, b) => a.price - b.price);
  }, [transfers, booking.api?.flight, booking.api?.hotel, quote.flight, quote.hotelNet]);
  const pickedOption = transferPick >= 0 ? transferOptions[transferPick] || null : null;
  const pickedTransfer = pickedOption?.lead || null;
  useEffect(() => {
    if (!pendingTransferId.current || !transfers || transfers.loading) return;
    const idx = transferOptions.findIndex((o) => o.id === pendingTransferId.current);
    pendingTransferId.current = null;
    setRestoringTransfer(false);
    if (idx >= 0) setTransferPick(idx);
    else showToast(t('checkout:transfer.pickGone', 'The transfer you chose earlier is no longer available. Please choose again.'), 'info');
  }, [transferOptions, transfers]);   // eslint-disable-line react-hooks/exhaustive-deps

  /* ── step 3 : payment ──
     Only the CHOICE of method comes back from a draft. Card details never do (the draft
     cannot hold them, see utils/checkoutDraft), and neither do the ticked conditions: consent
     is given on the screen in front of the traveller, not carried over from another visit. */
  const [payMethod, setPayMethod] = useState(() => draft?.payMethod || 'card');
  // 'full' or 'deposit'. Only means anything while a deposit is offered (`depositOffer` below).
  const [payPlan, setPayPlan] = useState(() => draft?.payPlan || 'full');
  const [card, setCard] = useState({ name: '', number: '', expiry: '', cvc: '' });
  const [cvcFocus, setCvcFocus] = useState(false);
  const [stripeBrand, setStripeBrand] = useState('');
  const [stripeReady, setStripeReady] = useState({ number: false, expiry: false, cvc: false });
  const [idealBank, setIdealBank] = useState(() => draft?.idealBank || '');
  const [billingSame, setBillingSame] = useState(true);
  /* Garantie en voorwaarden (checkout T&C spec V1.3 §4-§5): ONE mandatory travel acceptance,
     plus one for the Allianz cover when any was chosen. Never preselected, and reset whenever
     what was accepted changes (§16), with a note saying so. */
  const [travelAccepted, setTravelAccepted] = useState(false);
  const [insuranceAccepted, setInsuranceAccepted] = useState(false);
  const [termsNotice, setTermsNotice] = useState('');
  const [termsDialog, setTermsDialog] = useState(null);
  const acceptTravel = (v) => {
    setTravelAccepted(v);
    setTermsNotice('');
    setErrors((er) => ({ ...er, terms: undefined }));
  };
  const acceptInsurance = (v) => {
    setInsuranceAccepted(v);
    setTermsNotice('');
    setErrors((er) => ({ ...er, termsInsurance: undefined }));
  };
  // Unticked by default, always — a pre-ticked acceptance of a 100% cancellation cost is not
  // an acceptance. Only asked for when a selected rate really is non-refundable.
  const [nrAccept, setNrAccept] = useState(false);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState(false);
  const [bookingRef, setBookingRef] = useState('');
  // True when payment succeeded but the supplier reservation/confirm step failed —
  // the booking needs manual finalisation rather than being shown as fully confirmed.
  const [reservationPending, setReservationPending] = useState(false);


  /* No fake "price hold" countdown — nothing is actually locked server-side.
     The sidebar shows an honest live-pricing note instead. */

  /* ── pricing ── */
  const pax = travellers.length;
  // An average per person leaves babies of 0 and 1 out (Levent, 31 Dec 2026); the total keeps them.
  // Their age on the travel date once the date of birth is in, the searched age until then.
  const ppHeads = perPersonHeads({
    adults: 0, children: pax,
    childAges: travellers.map((tr) => ageAtCheckIn(tr.dateOfBirth, booking.api?.flight?.depdate || srch.checkin) ?? tr.searchAge),
  });
  // Transfers are priced PER VEHICLE (the rate covers the whole party), so the
  // base is the fixed total — never multiplied by the traveller count.
  // An ACCEPTED re-check replaces the quoted stay+fare; until then nothing about the money
  // moves, so a booking nobody re-priced prices exactly as it did before this existed.
  // `quotedThen` is read straight off the hand-off rather than from a ref — the payload is
  // fixed for the life of the page, and a ref read during render is not.
  const quotedNow = quote.hotel + quote.flight;
  const quotedThen = (Number(booking.api?.hotel?.price) || 0) + (Number(booking.api?.flight?.price) || 0);
  // A re-priced quote is exact supplier money; a stay that includes a hotel is charged in whole
  // euros (rule 10, the same rounding the server applies), so it is rounded here too. A
  // flight-only quote is not a stay and stays exact.
  const repriced = booking.api?.hotel
    ? roundStayTotal(quote.hotel, quote.flight, booking.api.hotel.rooms ?? booking.search?.rooms ?? 1)
    : quotedNow;
  const base = isTransfer ? booking.ppPrice
    : quotedNow !== quotedThen ? repriced
    : booking.ppPrice * pax;
  const roomExtraTotal = (booking.roomExtra || 0) * pax;
  // Package add-on: the airport transfer, chosen HERE (extras step) and priced per vehicle,
  // so it is never multiplied by the traveller count. A transfer-only booking has it in
  // `base` already. `booking.api.transfer` is the legacy path — hand-offs from before the
  // transfer moved to this page can still carry one.
  // Whole-euro rules (Levent, 26 Nov 2026; utils/partyRounding), when on: the transfer is a paid
  // extra, its line up to a whole euro, exactly as the server charges it.
  const transferTotal = !isTransfer && pickedOption
    ? (partyRoundingActive() ? extraLine(Number(pickedOption.price) || 0) : Math.round(Number(pickedOption.price) || 0))
    : (!isTransfer && booking.api?.transfer
      ? (partyRoundingActive() ? extraLine(Number(booking.api.transfer.price) || 0) : Math.round(Number(booking.api.transfer.price) || 0))
      : 0);

  /* ── promotion (Promotions & Discounts, spec v1.2) ──
     The ONE discount this booking gets, as the admin's central calculation answers it
     (utils/promotions): the best automatic promotion, or a code typed below when it is better.
     Its basis is the travel price only (flight + hotel); transfers, baggage, insurance and the
     support package are never discounted. It is asked again whenever the price, the dates, the
     travellers or the products change, and SUNSKY decides once more when it accepts the
     booking; if that answer differs, the booking is refused with PROMOTION_CHANGED and the new
     price is shown here before anyone pays. */
  const [promoField, setPromoField] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoOpen, setPromoOpen] = useState(false);
  const [promoNotice, setPromoNotice] = useState(null);
  // What SUNSKY answered on a refused booking (PROMOTION_CHANGED), for this exact trip.
  const [promoOverride, setPromoOverride] = useState(null);
  const promoProduct = isTransfer ? null : promotionProduct({ hasFlight: !!booking.api?.flight, hasHotel: !!booking.api?.hotel });
  const promoEligible = base + roomExtraTotal;
  // What the travel costs SUNSKY (supplier prices before the margin, handed over by the hotel /
  // flight page), followed through a re-price in proportion. Only for the display's margin check.
  const costPart = (part, now) => {
    if (!part) return 0;
    const cost = Number(part.cost);
    const then = Number(part.price);
    if (!(cost > 0) || !(then > 0)) return null;
    return cost * ((Number(now) || then) / then);
  };
  const hotelCostNow = costPart(booking.api?.hotel, quote.hotel);
  const flightCostNow = costPart(booking.api?.flight, quote.flight);
  const promoInputNow = promotionInput({
    product: promoProduct,
    hotelCode: booking.api?.hotel?.hotelCode ?? booking.hotelCode,
    arrivalAirport: booking.api?.hotel ? null : (booking.api?.flight?.to || null),
    travelDate: booking.api?.flight?.depdate || booking.api?.hotel?.checkin || booking.search?.checkin || null,
    travellers: pax,
    eligiblePrice: promoEligible,
    eligibleCost: hotelCostNow == null || flightCostNow == null ? null : hotelCostNow + flightCostNow,
    code: promoCode,
    // Per-customer limits: the e-mail of the booking, once it looks like one.
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(priv?.email || '')) ? priv.email : '',
  });
  const promoKey = promoInputNow ? JSON.stringify(promoInputNow) : '';
  const promoQuote = usePromotionQuote(promoInputNow);
  const promoApplied = promoOverride && promoOverride.key === promoKey ? promoOverride.applied : promoQuote.applied;
  const promo = promoApplied && promoApplied.amount > 0 && promoApplied.amount < promoEligible ? promoApplied : null;
  const promoAmount = promo ? cents(promo.amount) : 0;
  // What became of a typed code: applied, valid but the automatic offer is better, or refused
  // (then it is dropped again, so it is not sent with the booking; the field keeps the text).
  useEffect(() => {
    const c = promoQuote.code;
    if (!promoCode || !c || c.code !== promoCode) return;
    if (c.status === 'applied') setPromoNotice({ kind: 'ok', code: c.code });
    else if (c.status === 'not_better') setPromoNotice({ kind: 'info', code: c.code });
    else {
      setPromoNotice({ kind: 'error', code: c.code, reason: c.reason });
      setPromoCode('');
    }
  }, [promoQuote.code, promoCode]);
  const applyPromoCode = (e) => {
    e?.preventDefault?.();
    const v = promoField.trim().toUpperCase().replace(/\s+/g, '');
    if (!v) return;
    setPromoNotice(null);
    setPromoCode(v);
  };
  const removePromoCode = () => {
    setPromoCode('');
    setPromoField('');
    setPromoNotice(null);
    setPromoOpen(false);
  };
  /* ── baggage the traveller added ──
     Every line is priced from the dashboard table and re-priced by the server from the same
     row; an amount that appears here and not there would be money we display but never take. */
  const bagRates = pricing?.baggage || DEFAULT_PRICING.baggage;
  // What the FARE carries, from the supplier. A return trip merges its two options by MIN, so
  // this is the allowance that survives both legs — which is what a traveller has to pack for.
  const allowance = quote.baggage;

  /* ── what the fare carries, and what may be added on top ──
     Three rules, all the client's:
     1. No baggage object at all means the airline told us NOTHING. That is not "not included"
        — it is unknown, and it is said that way while still offering the bag for sale.
     2. A fare with hold baggage carries a cabin bag too. Airtuerk reports `handLuggage` as 0
        on every option seen, so reading it literally would offer to sell a cabin bag that the
        ticket already includes.
     3. Extra bags come from the AIRLINE when the airline offers them (`baggage.addOns`), and
        only otherwise from our own table — and then they are ours to arrange by hand. Either
        way the server re-prices from the same source, so nothing is quoted that cannot be
        charged. Included does not mean nothing more can be bought: a second bag is still a
        sale when the airline sells one. */
  const bagKnown = !!allowance;
  const checkedIncludedKg = Number(allowance?.checkedKg) || 0;
  const checkedIncludedPieces = Number(allowance?.checkedPieces) || 0;
  const checkedIncluded = checkedIncludedKg > 0 || checkedIncludedPieces > 0;
  const cabinIncludedKg = Number(allowance?.handKg) || 0;
  const cabinIncluded = cabinIncludedKg > 0 || checkedIncluded;
  // Airline-offered extras first; our placeholder table only when the airline offers none.
  const airlineAddOns = allowance?.addOns || null;
  const cabinAddOns = (airlineAddOns?.cabin?.length ? airlineAddOns.cabin : null)
    || (bagRates?.cabin?.enabled !== false && Number(bagRates?.cabin?.price)
      ? [{ kg: Number(bagRates?.cabin?.kg) || null, price: Number(bagRates.cabin.price) }]
      : []);
  const checkedAddOns = (airlineAddOns?.checked?.length ? airlineAddOns.checked : null)
    || (bagRates?.checked || []);
  const hasFlight = !!booking.api?.flight;

  /**
   * SUPPORT PACKAGES (Support spec v1.0 §3, §5).
   *
   * The product decides which levels exist and what they cost: §1 covers Flight Only and
   * Flight + Hotel only, and §3.1 prices them independently. A booking with a hotel is
   * FLIGHT_HOTEL; a flight on its own is FLIGHT_ONLY. Anything else (a hotel-only or
   * transfer-only booking) is out of scope for the module, so the step does not render at all
   * rather than guessing a product.
   */
  const supportProduct = hasFlight ? (booking.api?.hotel || booking.hotelCode ? 'FLIGHT_HOTEL' : 'FLIGHT_ONLY') : null;
  const [supportLevels, setSupportLevels] = useState([]);
  // Starts settled when there is nothing to fetch, so the step never flashes a spinner for a
  // booking that has no support product at all.
  const [supportLoaded, setSupportLoaded] = useState(() => !supportProduct);
  const [supportCode, setSupportCode] = useState(() => draft?.supportCode || null);

  useEffect(() => {
    if (!supportProduct) return undefined;
    let cancelled = false;
    axiosInstance.get('/website/support-packages', { params: { product: supportProduct } })
      .then((r) => {
        if (cancelled) return;
        const items = r.data?.data?.items || [];
        setSupportLevels(items);
        // §3.1's default is a preselection, not a lock: the traveller may pick any level. It is
        // only applied once, so coming back to the step does not undo their choice. A choice
        // restored from a draft that the dashboard has since withdrawn falls back to the default
        // rather than to no package at all.
        setSupportCode((prev) => (prev && items.some((i) => i.code === prev)
          ? prev
          : (items.find((i) => i.isDefault)?.code ?? items[0]?.code ?? null)));
      })
      .catch(() => {
        // A package the traveller cannot see is a package they have not agreed to buy. Failing
        // to an empty list skips the step and charges nothing, rather than preselecting a paid
        // level they never saw.
        if (!cancelled) setSupportLevels([]);
      })
      .finally(() => { if (!cancelled) setSupportLoaded(true); });
    return () => { cancelled = true; };
  }, [supportProduct]);

  /* ── keep the draft current ──
     Written on every change rather than on the way out: the way out is often a navigation,
     and an unmount is too late to rely on. Never once the booking is paid, and cleared then,
     so the next trip in this tab starts from a clean form. */
  // Once a signed-in account's details have been in this form, the form is theirs for the rest
  // of this visit: signing out (or the session expiring) must not re-file it as a guest's draft
  // for whoever uses this tab next. The draft is dropped and nothing more is saved.
  const draftAccount = useRef(draftOwner);
  const draftClosed = useRef(false);
  useEffect(() => {
    if (!hasBooking) return;
    if (paid) { clearDraft(); return; }
    if (draftAccount.current !== null && draftOwner !== draftAccount.current) draftClosed.current = true;
    if (draftOwner !== null && draftAccount.current === null) draftAccount.current = draftOwner;
    if (draftClosed.current) { clearDraft(); return; }
    saveDraft(booking, {
      step, furthest, isCompany, priv,
      pro: { legalName: pro.legalName, vatNumber: pro.vatNumber },
      leadIsBooker, travellers, cancelIns, travelIns, bags,
      transferId: pickedOption?.id || pendingTransferId.current || null,
      hotelWish, noteKind, noteFor, noteText, wishOn, noteOn, supportCode, payMethod, payPlan, idealBank,
    }, { owner: draftOwner });
  }, [hasBooking, paid, booking, draftOwner, step, furthest, isCompany, priv, pro.legalName, pro.vatNumber,
    leadIsBooker, travellers, cancelIns, travelIns, bags, pickedOption, hotelWish, noteKind, noteFor, noteText, wishOn, noteOn,
    supportCode, payMethod, payPlan, idealBank]);

  // The header opens the sign-in dialog only while there is a booking still to pay. On the
  // confirmation after payment, or on the "nothing to check out" page, nothing is registered and
  // the header's sign-in and register behave as on any other page: coming back here would offer
  // a trip already paid for.
  const resumable = hasBooking && !paid;
  useEffect(() => {
    if (!resumable) return undefined;
    return registerCheckoutSignIn((opts) => {
      if (!authRef.current) openSignInRef.current(opts);
    });
  }, [resumable]);

  const supportLevel = supportLevels.find((l) => l.code === supportCode) || null;
  /** §3.1 pricing unit: per person multiplies by the party, per booking is charged once. */
  const supportCharge = useMemo(() => {
    if (!supportLevel) return { chargedPersons: 0, amount: 0 };
    const people = supportLevel.pricingUnit === 'PER_PERSON' ? Math.max(1, pax) : 1;
    return { chargedPersons: people, amount: Math.round(Number(supportLevel.price) * people * 100) / 100 };
  }, [supportLevel, pax]);
  /** The step is skipped entirely when there is nothing to choose between. */
  const showSupportStep = !!supportProduct && supportLevels.length > 0;
  /**
   * The marketing code for each direction, which is what a logo is looked up by.
   *
   * The hotel page now hands these over directly, but a booking that was already in flight when
   * that shipped carries only the resolved NAME, and the voucher/booking pages read the same
   * summary object. So this falls back to the legs on the raw API payload, which have always
   * carried `airline`. Each direction is read from its own legs (flightDirections), so the
   * return reports its own carrier rather than the outbound's.
   */
  // The booked flight's legs per direction, from the hotel page's `outCount` (Levent, 17 Dec 2026):
  // never split down the middle, which is wrong when out and back have a different number of legs.
  const legDirs = useMemo(() => flightDirections(booking.api?.flight), [booking.api?.flight]);
  const airlineCodes = useMemo(() => ({
    out: booking.flight?.outAirlineCode || legDirs.out[0]?.airline || null,
    ret: booking.flight?.retAirlineCode || legDirs.ret[0]?.airline || null,
  }), [legDirs, booking.flight?.outAirlineCode, booking.flight?.retAirlineCode]);
  // The cart names each direction by its flight, "EY408" (Levent, batch 5): airline code and
  // number, no airline name or logo. The first flight of the direction, as the hotel page's
  // flight card shows it; the code alone when the supplier sent no number.
  const cartFlightNo = useMemo(() => {
    const no = (leg, fallbackCode) => {
      const code = String(leg?.airline || fallbackCode || '').trim().toUpperCase();
      const num = String(leg?.flightNumber || '').replace(/\s+/g, '').toUpperCase();
      if (!num) return code || null;
      return code && !num.startsWith(code) ? `${code}${num}` : num;
    };
    const all = (ls, code) => ls.map((l) => no(l, code)).filter(Boolean).join(' · ') || null;
    return {
      out: no(legDirs.out[0], airlineCodes.out), ret: no(legDirs.ret[0], airlineCodes.ret),
      // Every flight of a direction with a connection (SC-01, 3.3), for the cart of a package.
      allOut: all(legDirs.out, airlineCodes.out), allRet: all(legDirs.ret, airlineCodes.ret),
    };
  }, [legDirs, airlineCodes]);
  /* ── what the final read needs that nothing else assembles ──────────────────
     The summary card shows a running total; the review page shows the BOOKING, and those
     need different shapes. Days, never nights: a traveller counts the days they are away,
     and the two numbers differ by one, which is exactly the kind of difference that turns
     into a complaint.

     Everything here is derived from what the booking already carries. Where a fact is not
     in the data — travel class, for one, which no supplier on this page sends — the line
     is left out rather than filled with a plausible guess. */
  // A trip with flights runs from the outbound to the return departure (booking.trip, from the
  // hotel page), which is what the traveller picked ("9 days"); its hotel nights can be fewer
  // (a night flight out or home), and printing them as the trip read as a shorter
  // holiday than the one chosen (Levent, 3 Dec 2026). Without a flight the stay is the trip.
  const trip = booking.trip?.from && booking.trip?.to && Number(booking.trip?.days) > 0 ? booking.trip : null;
  const travelDays = trip ? Number(trip.days) : Number(booking.nights) > 0 ? Number(booking.nights) + 1 : null;
  // The days a duration-based insurance premium counts (Levent, 3 Dec 2026): the whole trip in
  // calendar days, from the day the flight leaves to the day it lands back home, both included;
  // without a flight, the stay (check-in to check-out inclusive). The server counts the same.
  const insuranceDays = insuredTripDays({ legs: booking.api?.flight?.legs, nights: booking.nights });
  const hotelPeriod = (() => {
    const a = dmy(srch.checkin || booking.api?.hotel?.checkin);
    const b = dmy(srch.checkout || booking.api?.hotel?.checkout);
    return a && b ? `${a} – ${b}` : null;
  })();
  const tripPeriod = trip
    ? `${dmy(trip.from) || trip.from} – ${dmy(trip.to) || trip.to}`
    : (hotelPeriod || dmy(srch.checkin || booking.api?.hotel?.checkin) || booking.dateLabel || '—');
  // "+1 day · 12 Apr" beside an arrival on a later day than the flight left (Levent, 26 Dec 2026).
  const dayMonth = (iso) => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(iso || '')) return null;
    const months = t('hotelDetail:dates.monthsShort', 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec').split(',');
    return `${Number(iso.slice(8, 10))} ${months[Number(iso.slice(5, 7)) - 1]}`;
  };
  const plusDaysLabel = (days, iso) => {
    return `${t('hotelDetail:flightCard.nextDay', { count: days, defaultValue_one: '+{{count}} day', defaultValue_other: '+{{count}} days' })} · ${dayMonth(iso)}`;
  };
  const reviewFlights = useMemo(() => {
    const f = booking.flight;
    if (!f) return [];
    const halves = { out: legDirs.out, ret: legDirs.ret };
    // Calendar days between take-off and landing, so an overnight says "+1" beside the time.
    const dayGap = (ls) => {
      const dep = ls[0]?.departure; const arr = ls[ls.length - 1]?.arrival;
      if (!dep || !arr) return 0;
      const d1 = new Date(String(dep).slice(0, 10)); const d2 = new Date(String(arr).slice(0, 10));
      const n = Math.round((d2 - d1) / 86400000);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const one = (key, label) => {
      const ls = halves[key] || [];
      const dep = key === 'out' ? f.outDep : f.retDep;
      if (!dep) return null;
      const stops = Math.max(ls.length - 1, 0);
      return {
        key,
        label,
        date: key === 'out' ? f.outDate : f.retDate,
        dep,
        arr: key === 'out' ? f.outArr : f.retArr,
        fromLabel: key === 'out' ? f.outFrom : f.retFrom,
        toLabel: key === 'out' ? f.outTo : f.retTo,
        dur: key === 'out' ? f.outDur : f.retDur,
        airline: key === 'out' ? f.outAirline : f.retAirline,
        airlineCode: airlineCodes[key],
        flightNumber: ls.map((l) => l.flightNumber).filter(Boolean).join(' · ') || null,
        plusDays: dayGap(ls),
        landsOn: String(ls[ls.length - 1]?.arrival || '').slice(0, 10),
        leavesOn: String(ls[0]?.departure || '').slice(0, 10),
        stops,
        stopsLabel: stops === 0
          ? t('checkout:review.directFlight', 'Direct flight')
          : t('checkout:review.stops', { count: stops, defaultValue_one: '{{count}} stop', defaultValue_other: '{{count}} stops' }),
      };
    };
    return [
      one('out', t('checkout:flight.outbound', 'Outbound')),
      one('ret', t('checkout:flight.return', 'Return')),
    ].filter(Boolean);
  }, [booking.flight, legDirs, airlineCodes, t]);
  const directions = booking.api?.flight?.tripType === 'roundtrip'
    ? [{ key: 'out', label: t('checkout:flight.outbound', 'Outbound'), icon: ICON.planeOut }, { key: 'ret', label: t('checkout:flight.return', 'Return'), icon: ICON.planeIn }]
    : [{ key: 'out', label: t('checkout:flight.outbound', 'Outbound'), icon: ICON.planeOut }];
  const travellerName = (tr) => [titleFor(tr.gender), tr.firstName, tr.lastName].filter(Boolean).join(' ').trim();
  // A selection is only a line if it is still on sale: the option it names has to exist in the
  // list it came from. Anything else is dropped here exactly as the server drops it, so the
  // two totals cannot diverge.
  const extraLines = useMemo(() => {
    const out = [];
    Object.entries(bags).forEach(([key, sel]) => {
      const [idx, direction] = key.split(':');
      if (sel?.cabin) {
        const row = cabinAddOns.find((r) => Number(r.kg || 0) === Number(sel.cabin === true ? (cabinAddOns[0]?.kg || 0) : sel.cabin || 0))
          || cabinAddOns[0];
        if (row) {
          out.push({ code: 'baggage.cabin', travellerIndex: Number(idx), direction,
            kg: row.kg ? Number(row.kg) : undefined,
            label: row.kg ? t('checkout:baggage.cabinBaggageKg', { kg: row.kg, defaultValue: 'Cabin baggage {{kg}} kg' }) : t('checkout:baggage.cabinBaggage', 'Cabin baggage'),
            price: extraLine(Number(row.price) || 0) });
        }
      }
      if (sel?.checked) {
        const row = checkedAddOns.find((r) => Number(r.kg) === Number(sel.checked));
        if (row) {
          out.push({ code: 'baggage.checked', travellerIndex: Number(idx), direction, kg: Number(row.kg),
            label: t('checkout:baggage.checkedBaggageKg', { kg: row.kg, defaultValue: 'Checked baggage {{kg}} kg' }), price: extraLine(Number(row.price) || 0) });
        }
      }
    });
    return out;
  }, [bags, cabinAddOns, checkedAddOns, bagRates, t]);
  const extrasTotal = extraLines.reduce((s, l) => s + l.price, 0);

  /**
   * Baggage for the price breakdown, grouped by WHAT was bought rather than lumped into one
   * "Baggage (3)" row. Each line already knows its own name — "Cabin baggage 10 kg",
   * "Checked baggage 20 kg" — and a traveller checking a total needs to see which of those
   * they are paying for; two different bags at the same price are indistinguishable
   * otherwise. Grouped by label so the same bag bought for two travellers, or for both
   * directions, stays one row with a count instead of repeating.
   */
  const baggageRows = useMemo(() => {
    const by = new Map();
    for (const l of extraLines) {
      const g = by.get(l.label) || { label: l.label, count: 0, total: 0 };
      g.count += 1;
      g.total += l.price;
      by.set(l.label, g);
    }
    // Cabin before checked, then heavier first — the order the extras step offers them in.
    return [...by.values()].sort((a, b) => a.label.localeCompare(b.label));
  }, [extraLines]);

  const subtotal = base + roomExtraTotal + transferTotal + extrasTotal;
  // What a percentage insurance is a percentage OF: the trip (package or hotel, room choice and
  // transfer), never the bags added on top. The server re-prices on exactly these parts
  // (flight + hotel + transfer in priceValidation.service.js); pricing on `subtotal`, which
  // includes the baggage, quoted a higher premium than the server would accept, so every booking
  // with an added bag and cancellation cover was refused as "Prices have changed".
  const insuranceBase = base + roomExtraTotal + transferTotal;
  // Priced from the dashboard's rate card, by the same arithmetic the server will re-run.
  // Cancellation covers the party; travel cover is charged per traveller who took it.
  const cancelOption = insurances.find((i) => i.id === 'cancel')?.option || null;
  const travelOption = insurances.find((i) => i.id === 'travel')?.option || null;
  const travelCount = travellers.filter((_, i) => travelIns[i]).length;
  // Each policy is one paid line (after its traveller count): up to a whole euro when the
  // whole-euro rules are on, as the server charges it.
  const cancelAmount = (cancelIns && cancelOption)
    ? extraLine(priceInsurance(cancelOption, { pax, nights: insuranceDays, baseSubtotal: insuranceBase })) : 0;
  const travelAmount = (travelCount && travelOption)
    ? extraLine(priceInsurance(travelOption, { pax: travelCount, nights: insuranceDays, baseSubtotal: insuranceBase })) : 0;
  const insAmount = cancelAmount + travelAmount;
  // A re-check's old and new price as the total shows them: a flight alone in whole euros a head.
  const repriceTotal = (v) => (isFlight ? baseForParty(v, pax) : v) + roomExtraTotal + transferTotal + insAmount;

  /* ── Garantie en voorwaarden (checkout T&C spec V1.3) ──
     The server decides which conditions apply to THIS booking (legal booking type, airlines,
     extras, Allianz products, market, language) and in which approved words. Asked again
     whenever something that decides them changes; prices do not, so a re-check of the price
     does not reload the section. */
  const termsLanguage = String(i18n.language || 'nl').slice(0, 2);
  const termsBodyKey = JSON.stringify(termsRequestBody({
    flight: booking.api?.flight || null,
    hotel: booking.api?.hotel || null,
    transfer: pickedTransfer || null,
    insurances: [cancelAmount > 0 && { type: 'cancel' }, travelAmount > 0 && { type: 'travel' }].filter(Boolean),
    extras: extraLines,
    supportPackage: supportLevel ? { code: supportLevel.code } : null,
    language: termsLanguage,
  }));
  const [terms, setTerms] = useState(null);
  const [termsState, setTermsState] = useState({ loading: false, failed: false });
  const [termsRetry, setTermsRetry] = useState(0);
  const needsTerms = step >= STEP.REVIEW;
  useEffect(() => {
    if (!needsTerms) return undefined;
    let live = true;
    setTermsState({ loading: true, failed: false });
    fetchCheckoutTerms(JSON.parse(termsBodyKey))
      .then((view) => {
        if (!live) return;
        if (view) setTerms(view);
        setTermsState({ loading: false, failed: !view });
      })
      .catch(() => { if (live) setTermsState({ loading: false, failed: true }); });
    return () => { live = false; };
  }, [needsTerms, termsBodyKey, termsRetry]);

  // §5.5: the Allianz documents are already there while the cover is being chosen. Asked once
  // per booking with both products, so each option can show its own.
  const [insuranceDocs, setInsuranceDocs] = useState({});
  const wantsInsuranceDocs = step === STEP.ADDONS && (!!cancelOption || !!travelOption);
  useEffect(() => {
    if (!wantsInsuranceDocs) return undefined;
    let live = true;
    fetchCheckoutTerms({ ...JSON.parse(termsBodyKey), insurances: [{ type: 'cancel' }, { type: 'travel' }] })
      .then((view) => {
        if (!live || !view?.insurance) return;
        setInsuranceDocs(Object.fromEntries(view.insurance.products.map((p) => [p.product, p.documents])));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [wantsInsuranceDocs, termsBodyKey]);

  // Every mandatory acceptance given, on terms that may be booked (§10.3).
  const agree = !!terms && !terms.blocked && travelAccepted && (!terms.insurance || insuranceAccepted);

  // The support package is a SUNSKY service charge, so it sits beside insurance on top of the
  // subtotal rather than inside it: insurance is priced FROM the subtotal (see priceInsurance
  // above), and folding the package in would quietly inflate those premiums.
  // The promotion comes off the travel price; every other line stays as it is.
  // Whole-euro rules (Levent, 26 Nov 2026), when on: the base offer (the travel price, room choice
  // included) after its discount goes up to the smallest whole euro that divides by the
  // travellers, infants included; the extras were rounded line by line above. The euros added are
  // shown in the travel price line, so the lines still add up. Off: as before.
  const travelAfterPromo = base + roomExtraTotal - promoAmount;
  const baseUplift = partyRoundingActive() && !isTransfer
    ? cents(baseForParty(travelAfterPromo, pax) - travelAfterPromo) : 0;
  const total = cents(subtotal + insAmount + supportCharge.amount - promoAmount + baseUplift);

  /* ── deposit ──
     When SUNSKY offers one (admin: Pricing & Rules → Deposit & Payment → Website Deposit), the
     payment step lets the traveller pay the deposit now and the balance before departure. Same
     rule and arithmetic as the server (utils/checkoutPricing mirrors it): the server works the
     deposit out again from the booking it creates and charges THAT, so the two must agree.
     Only travellers aged two or more pay a share (the server's own INF cut-off). */
  const tripKind = depositKind({ flight: !!booking.api?.flight, hotel: !!booking.api?.hotel });
  const tripStart = tripStartDate(
    booking.api?.flight?.depdate,
    booking.api?.hotel?.checkin,
    pickedTransfer ? (transfers?.pickupISO || srch.checkin) : null,
  );
  const payingPax = travellers.filter((tr) => ageFromDob(tr.dateOfBirth) >= 2).length;
  const depositOffer = tripKind && total > 0
    ? computeDeposit(pricing, total, tripStart, { kind: tripKind, pax: payingPax })
    : null;
  const usingDeposit = payPlan === 'deposit' && !!depositOffer;
  // What is payable immediately: the deposit, or the whole price (§10).
  const amountNow = usingDeposit ? depositOffer.amount : total;

  /* §16: the customer accepted THESE travellers, products, extras, insurance, price, payment
     option and document versions. When any of them changes afterwards, the ticks go and a
     note asks for a fresh acceptance; the server checks the same thing again at booking. */
  const acceptedFingerprint = JSON.stringify([
    terms?.termsKey || null, termsBodyKey,
    travellers.map((tr) => [tr.firstName, tr.lastName, tr.dateOfBirth, tr.gender]),
    total, usingDeposit, amountNow, quote.rateKey || null, quote.flightKeys || null,
  ]);
  const lastFingerprint = useRef(acceptedFingerprint);
  useEffect(() => {
    if (lastFingerprint.current === acceptedFingerprint) return;
    lastFingerprint.current = acceptedFingerprint;
    if (travelAccepted || insuranceAccepted) {
      setTravelAccepted(false);
      setInsuranceAccepted(false);
      setTermsNotice(t('checkout:terms.changedNotice', 'Something in your booking changed. Please read the conditions and confirm them again.'));
    }
  }, [acceptedFingerprint]); // eslint-disable-line react-hooks/exhaustive-deps
  // What the server answered when the booking was created: the plan it holds and what it will
  // charge now. The confirmation prints this, not the estimate above.
  const [paidPlan, setPaidPlan] = useState(null);
  // The information box as the server saved it with the booking, for the confirmation screen.
  const [bookedHotelInfo, setBookedHotelInfo] = useState(null);

  /**
   * GA4 `begin_checkout` (Tracking Master §11): the traveller arrived at checkout with a
   * selected offer.
   *
   * ONCE PER CHECKOUT, at entry, and never again as they move between the three steps or as
   * extras change the total. §11 wants "the actual selected offer entering checkout", which
   * is this number; the amount they finally pay is what `purchase` reports, and §14 is
   * explicit that the two are allowed to differ.
   *
   * `sellingEuros` because that is the whole-euro figure the traveller is shown and the
   * backend will charge - sending the unrounded arithmetic total would put GA4 a few cents
   * away from every booking in the admin.
   */
  const beginCheckoutSentRef = useRef(false);
  useEffect(() => {
    if (beginCheckoutSentRef.current) return;
    // Wait for a real quote: the page renders a skeleton at 0 while the re-price runs, and a
    // checkout reported at zero value would sit in the funnel contributing nothing.
    const value = sellingEuros(total);
    if (!value) return;
    beginCheckoutSentRef.current = true;
    trackBeginCheckout(contextFromBooking(booking, { value }));
  }, [booking, total]);
  // SUNSKY prices are whole euros, rounded UP (spec 2.3). Rounding to the NEAREST euro, as this
  // did, could show less than the amount then charged (€501.40 read as €501); rounding up never
  // does. The exact whole-euro charge itself comes with the API's own rounding.
  // Checkout shows every amount with two decimals (Price Display brief, 26 Nov 2026): € 1.211,00.
  // The amount is unchanged: a selling price is still the whole euro rounded up (sellingEuros).
  const money = (n) => moneyFull(sellingEuros(n ?? 0) ?? 0, { currency: ccy });
  // Insurance as the customer reads it, from the site's translations (Levent, last UI batch:
  // "Allianz annuleringsverzekering", "€ 4,00 per reiziger per dag"). The dashboard keeps one
  // English label per policy; the BOOKING still carries that label, because the admin translates
  // its documents and matches its legal rules on it. Without a provider, the label as it is.
  const insName = (opt) => {
    if (!opt) return '';
    const key = opt === cancelOption ? 'cancelName' : opt === travelOption ? 'travelName' : null;
    return key && opt.provider ? t(`checkout:insurance.${key}`, { provider: opt.provider, defaultValue: opt.label }) : opt.label;
  };
  const insBasis = (opt) => priceBasisLabel(opt, ccy, t);
  // A total a percentage discount gave cents shows them exactly (the server charges to the cent).
  const moneyTotal = (n) => (Math.abs((Number(n) || 0) - Math.round(Number(n) || 0)) < 0.005
    ? money(Math.round(Number(n) || 0))
    : moneyFull(Number(n), { currency: ccy }));

  /* ── scroll to top on step change + reveal anims ── */
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);
  useEffect(() => {
    const els = paneRef.current?.querySelectorAll('.ck-reveal:not(.vis)') || [];
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vis'); obs.unobserve(e.target); } });
    }, { threshold: 0.08 });
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [step, isAuthenticated]);

  /* ── fetch the airport transfer options, once, when the extras step opens ──
     Not on mount: a traveller who never reaches step 2 costs the supplier nothing. The pickup
     datetime is the ARRIVAL of the last outbound leg — the rateKey encodes it as the booked
     pickup time, so a transfer bought here is timed to the flight in the same booking. With
     no flight (hotel only, or own transport) there is nothing to meet and no call is made.
     The ride BACK is timed off the first leg of the return flight. Never a guessed time
     (Levent, 17 Dec 2026): without the flight times the trip needs, no transfer is offered. */
  const transferTimes = transferFlightTimes(booking.api?.flight);
  const arrivalISO = transferTimes.arrival;
  const returnISO = transferTimes.departure;
  const wantsTransfer = !isTransfer && !isFlight && srch.transport !== 'hotel_only'
    && !!srch.destination && !!(booking.api?.hotel?.hotelCode || booking.hotelCode)
    && transferTimes.ok;
  // Nothing to choose for this trip: no transfer is sold with it (hotel only, no destination),
  // or the search came back empty or failed. The extras step then says so in one fixed text.
  const transferUnavailable = !isTransfer && !isFlight && (
    !wantsTransfer
    || !(srch.checkin || booking.api?.hotel?.checkin)
    || (!!transfers && !transfers.loading && !transfers.services?.length)
  );
  // A transfer chosen before a sign-in or a refresh is still being fetched: its price is part of the
  // total, so it is asked for at once, on whichever step the traveller comes back to.
  const transferRestoring = restoringTransfer && wantsTransfer && !!(srch.checkin || booking.api?.hotel?.checkin);
  /* Never an incomplete total as THE total (Levent, 23 Dec 2026, point 11: €974 stood there until
     the chosen transfer was back and it read €1,025). While a part of the price is still on its
     way, the page says it is being calculated, and nothing can be paid. */
  const extrasOnRates = cancelIns || Object.values(travelIns).some(Boolean) || Object.keys(bags).length > 0;
  const promoAsked = promoQuote.input;
  const promoWaiting = !!promoInputNow && (!promoAsked
    || ['eligiblePrice', 'travellers', 'code'].some((k) => promoAsked[k] !== promoInputNow[k]));
  const totalPending = transferRestoring || !supportLoaded || (pricingLoading && extrasOnRates)
    || promoWaiting || repriceStatus === 'checking';
  const calculating = <span className="ck-calc" role="status">{t('checkout:summary.calculating', 'Calculating…')}</span>;
  const totalShown = totalPending ? calculating : moneyTotal(total);
  // Where the plane lands (SAW), not the destination's code (IST): see transferAirport.
  const transferFrom = transferAirport({
    outTo: booking.flight?.outTo,
    outLegs: legDirs.out,
    destination: srch.destination,
  });
  useEffect(() => {
    if ((step !== STEP.ADDONS && !transferRestoring) || !wantsTransfer || transfers) return;
    const checkin = srch.checkin || booking.api?.hotel?.checkin;
    if (!checkin || !arrivalISO) return;
    const outbound = arrivalISO;
    const inbound = returnISO;
    // Kept with the answer, like the pickup time: the booking must ask the server for the
    // transfer from the same airport the shown prices came from.
    const fromCode = transferFrom;
    setTransfers({ loading: true });
    Promise.all([axiosInstance.post('/transfer-availability/search', {
      fromType: 'IATA', fromCode,
      toType: 'ATLAS', toCode: String(booking.api?.hotel?.hotelCode || booking.hotelCode),
      outbound,
      ...(inbound ? { inbound } : {}),
      adults: Number(srch.adults) || pax, children: Number(srch.children) || 0, infants: 0,
      // The margins come with the options, so no price is shown before it is complete.
    }), fetchMargins()])
      .then(([{ data }, margins]) => setTransfers({ services: data?.results?.hotelbeds?.services || [], margins, pickupISO: outbound, returnISO: inbound, fromCode }))
      .catch((e) => setTransfers({ error: friendlyReprice(e), pickupISO: outbound, fromCode }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, wantsTransfer]);

  /* ── review modal: Escape closes it, and the page behind it stops scrolling ── */
  const reviewRef = useRef(null);
  useDialogFocus(reviewRef, reviewOpen, { onClose: () => setReviewOpen(false) });
  useEffect(() => {
    if (!reviewOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, [reviewOpen]);

  /* ── field setters ── */
  /**
   * The surname is stored in CAPITALS, not merely shown that way.
   *
   * It is printed on the ticket and the boarding pass in capitals, and the airline record is
   * matched on it — so the value that reaches the supplier has to be the value the traveller
   * saw and confirmed. Uppercasing in CSS would leave "yardimci" in the payload under a field
   * reading "YARDIMCI", and the tick that says "this matches my passport" would be attesting
   * to something the booking does not contain.
   *
   * Applied in the writers rather than on each input, so every surname field in checkout —
   * booker, each traveller, and any added later — is covered by construction.
   *
   * `toUpperCase`, not `toLocaleUpperCase`: the latter follows the BROWSER's locale, so a
   * Turkish user's "i" would become "İ" and a German "ß" could expand — neither of which the
   * airline's ASCII name field accepts. Deterministic beats locale-aware here.
   */
  const capsIf = (k, v) => (k === 'lastName' && typeof v === 'string' ? v.toUpperCase() : v);

  const dialIf = (k, v) => (PHONE_KEYS.includes(k) ? stripPhone(v) : v);

  /**
   * Choosing the address country starts the phone number off with that country's dialling
   * code — the country is asked for immediately above the phone, so by the time someone
   * reaches the phone box the answer is already known and typing "+32" again is busywork.
   *
   * It is a STARTING POINT, not a constraint: the field stays a plain editable input, and
   * the code is only written into a box that is empty or still holds nothing but a dial
   * code we put there. The moment a real number is typed the country select stops touching
   * it, because living in Belgium says nothing about which number someone answers on.
   */
  const setCountryWithDialCode = (v) => {
    setErrors((e) => ({ ...e, 'priv.country': undefined, 'priv.phone': undefined }));
    setPriv((p) => {
      const next = { ...p, country: v };
      const dial = DIAL_CODES[v];
      if (dial && isUntouchedPhone(p.phone)) next.phone = `${dial} `;
      return next;
    });
  };
  const setP = (k) => (v) => { const nv = dialIf(k, capsIf(k, v)); setPriv((p) => ({ ...p, [k]: nv })); setErrors((e) => ({ ...e, [`priv.${k}`]: undefined })); };
  const setB = (k) => (v) => { setPro((p) => ({ ...p, [k]: v })); setErrors((e) => ({ ...e, [`pro.${k}`]: undefined })); };
  const setT = (i, k) => (v0) => {
    const v = capsIf(k, v0);
    setTravellers((ts) => ts.map((t, ti) => (ti === i ? { ...t, [k]: v } : t)));
    setErrors((e) => ({ ...e, [`t${i}.${k}`]: undefined }));
    // Traveller 1 IS the booker unless that was unticked, so an edit here lands in both records
    // at once. Doing it in the writer rather than in an effect keeps it to one render and makes
    // the two directions — this one and setShared — the same single hop.
    if (i === 0 && leadIsBooker && SHARED_WITH_LEAD.includes(k)) {
      setPriv((p) => (p[k] === v ? p : { ...p, [k]: v }));
      setErrors((e) => ({ ...e, [`priv.${k}`]: undefined }));
    }
    // Any edit to the identity we print on the ticket invalidates that traveller's tick.
    if (k === 'firstName' || k === 'lastName' || k === 'title' || k === 'dateOfBirth') {
      setReviewOk((r) => (r[i] ? { ...r, [i]: false } : r));
    }
  };

  // The party is FIXED by the search. Adding a traveller here would have added a person the
  // room, the fare and the transfer were never priced for — the supplier quoted an occupancy,
  // and a fourth name on a room quoted for three is not a booking anyone can honour. To travel
  // with more people, the search is where that is decided.
  /* ── traveller 1 is also the booker ──
     ONE PERSON, shown in two places, and typing works in either. The first version made the
     booker's five fields read-only and fed them from the traveller card below; the booker card
     is the first thing on the page, so people arrived at a form whose opening fields could not
     be typed into and whose source was several hundred pixels further down. A form that
     refuses the cursor with no visible reason is broken, whatever it says in the hint.
     Now: edit either side, both move. The address, phone, email, emergency number and company
     are the booker's alone and are never touched by this. */
  const lead = travellers[0];

  /** Edit a shared field from the BOOKER side: writes both records while they are joined. */
  const setShared = (k) => (v) => {
    setP(k)(v);
    if (!leadIsBooker) return;
    // Gender is a pair of radios on the traveller card. A booker-only answer ("prefer not to
    // say") has nowhere to land there, so it stays on the booker rather than blanking them.
    if (k === 'gender' && v !== 'MALE' && v !== 'FEMALE') return;
    setT(0, k)(v);
  };

  /** Ticking joins the two records. Field by field, whichever side has an answer wins — the
      traveller when both do — so nothing already typed is thrown away, including by somebody
      who unticked, filled the booker in and changed their mind. */
  const joinLeadAndBooker = (on) => {
    setLeadIsBooker(on);
    if (!on || !lead) return;
    const merged = {};
    SHARED_WITH_LEAD.forEach((k) => { merged[k] = lead[k] || priv[k] || ''; });
    setPriv((p) => ({ ...p, ...merged }));
    setTravellers((ts) => ts.map((row, i) => (i === 0 ? {
      ...row, ...merged,
      gender: merged.gender === 'MALE' || merged.gender === 'FEMALE' ? merged.gender : row.gender,
    } : row)));
  };

  /* ── validation ── */
  const validateInfo = () => {
    const e = {};
    // One set of rules for the person, whoever they are booking for. Country is required
    // because a company record cannot be created without one, and asking for it only after
    // the box is ticked moves a field around under the traveller's cursor.
    if (!priv.firstName.trim()) e['priv.firstName'] = t('checkout:validation.firstNameRequired', 'First name is required');
    if (!priv.lastName.trim()) e['priv.lastName'] = t('checkout:validation.lastNameRequired', 'Last name is required');
    if (!priv.nationality) e['priv.nationality'] = t('checkout:validation.nationalityRequired', 'Nationality is required');
    if (priv.hasEmail && !emailOk(priv.email)) e['priv.email'] = t('checkout:validation.emailRequired', 'A valid email is required');
    // An address that already has a login cannot go through as a guest — the booking would
    // attach to a customer record their account cannot see. Only a definite `true` blocks:
    // a check that failed to answer must not hold up a checkout.
    else if (!isAuthenticated && emailTaken === true) {
      e['priv.email'] = t('checkout:validation.emailTaken', 'This email already has an account — please log in to continue');
    }
    if (!phoneOk(priv.phone)) e['priv.phone'] = t('checkout:validation.phoneFormat', 'Use international format, e.g. +32475123456');
    // The emergency number is the one field nobody wants to be missing when it is needed.
    if (!phoneOk(priv.emergencyPhone)) e['priv.emergencyPhone'] = t('checkout:validation.emergencyPhoneFormat', 'Use international format, e.g. +32476987654');
    if (!priv.street.trim()) e['priv.street'] = t('checkout:validation.streetRequired', 'Street is required');
    if (!priv.houseNumber.trim()) e['priv.houseNumber'] = t('checkout:validation.houseNumberRequired', 'House number is required');
    if (!priv.postalCode.trim()) e['priv.postalCode'] = t('checkout:validation.postalCodeRequired', 'Postal code is required');
    if (!priv.city.trim()) e['priv.city'] = t('checkout:validation.cityRequired', 'City is required');
    if (!priv.country) e['priv.country'] = t('checkout:validation.countryRequired', 'Country is required');
    // The main booker: date of birth required, and at least 18 today (Levent, 24 Nov 2026).
    // Travellers under 18 can still travel; they cannot be the one booking. The server refuses
    // the same (BOOKER_UNDER_18), so this is the friendly half of the rule, not the only one.
    if (!priv.dateOfBirth) e['priv.dateOfBirth'] = t('checkout:validation.bookerDobRequired', "The main booker's date of birth is required");
    else if (new Date(priv.dateOfBirth) >= new Date()) e['priv.dateOfBirth'] = t('checkout:validation.dobPast', 'Date of birth must be in the past');
    else if (bookerUnderage(priv.dateOfBirth)) e['priv.dateOfBirth'] = t('checkout:validation.bookerUnder18', 'The main booker must be at least 18 years old. Travellers under 18 can travel with you, but cannot make the booking.');
    if (isCompany) {
      // Two facts a company can always give: the name it is registered under and its VAT
      // number. No trading name (it is the same string for almost every SME) and no industry.
      if (!pro.legalName.trim()) e['pro.legalName'] = t('checkout:validation.companyNameRequired', 'Company name is required');
      if (!pro.vatNumber.trim() || pro.vatNumber.trim().length < 3) e['pro.vatNumber'] = t('checkout:validation.vatRequired', 'VAT number is required');
    }
    travellers.forEach((trav, i) => {
      if (!trav.gender) e[`t${i}.gender`] = t('checkout:validation.required', 'Required');
      if (!trav.firstName.trim()) e[`t${i}.firstName`] = t('checkout:validation.required', 'Required');
      if (!trav.lastName.trim()) e[`t${i}.lastName`] = t('checkout:validation.required', 'Required');
      if (!trav.nationality) e[`t${i}.nationality`] = t('checkout:validation.required', 'Required');
      if (!trav.dateOfBirth) e[`t${i}.dateOfBirth`] = t('checkout:validation.required', 'Required');
      else if (new Date(trav.dateOfBirth) >= new Date()) e[`t${i}.dateOfBirth`] = t('checkout:validation.mustBePast', 'Must be in the past');
    });
    return e;
  };

  const validatePayment = () => {
    const e = {};
    if (payMethod === 'card') {
      if (!card.name.trim()) e['card.name'] = t('checkout:validation.cardholderRequired', 'Cardholder name is required');
      if (stripe) {
        if (!stripeReady.number) e['card.number'] = t('checkout:validation.cardNumberInvalid', 'Enter a valid card number');
        if (!stripeReady.expiry) e['card.expiry'] = t('checkout:validation.expiryInvalid', 'Enter a valid expiry date');
        if (!stripeReady.cvc) e['card.cvc'] = t('checkout:validation.cvcInvalid', 'Enter a valid CVC');
      } else {
        const digits = card.number.replace(/\D/g, '');
        const need = detectBrand(card.number) === 'amex' ? 15 : 16;
        if (digits.length < need) e['card.number'] = t('checkout:validation.cardNumberInvalid', 'Enter a valid card number');
        if (!expiryOk(card.expiry)) e['card.expiry'] = t('checkout:validation.expiryInvalidShort', 'Invalid expiry');
        if (card.cvc.replace(/\D/g, '').length < 3) e['card.cvc'] = t('checkout:validation.cvcInvalidShort', 'Invalid CVC');
      }
    }
    if (payMethod === 'ideal' && !idealBank) e.idealBank = t('checkout:validation.chooseBank', 'Please choose your bank');
    if (!terms) e.terms = t('checkout:validation.termsNotLoaded', 'The booking conditions are not loaded yet');
    else if (!travelAccepted) e.terms = t('checkout:validation.acceptTravel', 'Please accept the travel conditions to book');
    if (terms?.insurance && !insuranceAccepted) e.termsInsurance = t('checkout:validation.acceptInsurance', 'Please accept the conditions of your chosen insurance');
    // A separate, explicit tick — the general conditions checkbox does not stand in for it.
    if (nonRefundable && !nrAccept) e.nrAccept = t('checkout:validation.confirmNrAccept', 'Please confirm you accept the cancellation costs for the non-refundable accommodation');
    return e;
  };

  const flashErrors = (e) => {
    setErrors(e);
    setTimeout(() => {
      // The guard is for the test runner, where this timer can outlive the jsdom document.
      if (typeof document === 'undefined') return;
      document.querySelector('.ck-err')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  const goStep = (i) => {
    if (i > furthest) return;
    // The stepper is a shortcut, not a bypass: a traveller who came back to fix a spelling
    // has an unticked name again, and clicking "Payment" in the header must land on the
    // same check as the Continue button rather than sliding past it.
    if (i > 0 && step === STEP.INFO && !allReviewed) return next();
    setDir(i > step ? 1 : -1);
    setStep(i);
  };

  /** The next visible step after `from`, skipping any the booking does not need. */
  const nextVisible = (from, delta) => {
    let n = from + delta;
    while (n > 0 && n < LAST_STEP && !stepVisible(n)) n += delta;
    return Math.min(Math.max(n, 0), LAST_STEP);
  };
  const stepVisible = (i) => (i === STEP.SUPPORT ? showSupportStep : true);

  const advance = () => {
    setErrors({});
    setDir(1);
    const n = nextVisible(step, 1);
    setStep(n);
    setFurthest((fs) => Math.max(fs, n));
  };
  const next = async () => {
    if (step === STEP.INFO) {
      const e = validateInfo();
      if (Object.keys(e).filter((k) => e[k]).length) return flashErrors(e);
      // Somebody who typed their address and clicked straight on has never left the field, so
      // it has never been checked. Ask now, rather than let them build a second account for
      // themselves and lose this booking out of "my bookings".
      if (!isAuthenticated && await checkEmail(priv.email)) {
        return flashErrors({ 'priv.email': t('checkout:validation.emailTaken', 'This email already has an account — please log in to continue') });
      }
      // Form is complete and internally valid — but "valid" and "spelled like the passport"
      // are different claims, and only the traveller can make the second one. The modal is
      // the last thing between a typo and a fee, so it opens even when they have already
      // ticked everyone: re-reading two lines costs nothing next to an airline name change.
      setReviewOpen(true);
      return;
    }
    advance();
  };
  // Leaving the review modal is the only way past step 1, and it needs every traveller ticked.
  const confirmReview = () => {
    if (!allReviewed) return;
    setReviewOpen(false);
    // The names are confirmed: remember them with their dates of birth for the next checkout
    // (Levent, 2 Dec 2026; utils/travellerStore, 8 days). The whole group replaces the last one,
    // so a traveller no longer in it is forgotten.
    saveTravellers(travellers.map((tr) => ({
      firstName: tr.firstName, lastName: tr.lastName, dateOfBirth: tr.dateOfBirth, child: !!tr.isSearchChild,
    })));
    advance();
  };
  const back = () => { setDir(-1); setStep((s) => nextVisible(s, -1)); };

  /* Booking flow: create → Stripe PaymentIntent → confirm card → record payment → supplier confirm. */
  const pay = async () => {
    if (totalPending && !repriceBlocks) return;   // the button is disabled; a stray Enter stops here
    if (stayMismatch) { setErrors({ submit: stayMismatchMsg }); return; }
    // "During this check, the customer must not be able to complete the booking/payment."
    // Belt and braces: the button is already disabled, this is the path a stray Enter takes.
    if (repriceBlocks) {
      setErrors({ submit: repriceStatus === 'checking'
        ? t('checkout:errors.recheckingPrice', 'We are re-checking your price — one moment.')
        : repriceStatus === 'unavailable'
          ? t('checkout:reprice.unavailableTitle', 'This trip is not available for the updated traveller details.')
          : t('checkout:errors.reviewUpdatedPrice', 'Please review the updated price for your booking before paying.') });
      return;
    }
    const e = validatePayment();
    if (Object.keys(e).filter((k) => e[k]).length) return flashErrors(e);
    setErrors({});
    setPaying(true);
    try {
      // One form, two records. Ticking "I am a business customer" registers a PROFESSIONAL
      // customer — the same thing the sign-up page does — with the person who filled the form
      // as its primary contact and their address as the company address. No trading name (the
      // server defaults it to the legal name) and no industry: neither is something the
      // person booking a holiday can answer better than an agent can later.
      const address = {
        street: priv.street, houseNumber: priv.houseNumber, boxNumber: priv.boxNumber,
        city: priv.city, postalCode: priv.postalCode, country: priv.country,
      };
      const customer = isCompany
        ? {
            type: 'professional',
            legalName: pro.legalName, vatNumber: pro.vatNumber,
            address,
            primaryContact: {
              firstName: priv.firstName, lastName: priv.lastName,
              // The company's contact person is the main booker: 18 or older (server-checked).
              dateOfBirth: priv.dateOfBirth || undefined,
              phone: priv.phone,
              contactEmail: priv.hasEmail ? priv.email : undefined,
              hasContactEmail: priv.hasEmail,
            },
            // Invoicing terms are agreed with an agent, never collected at a checkout — but
            // the invoice has to reach somebody, and that is the person who just paid.
            invoicing: { hasInvoiceEmail: priv.hasEmail, invoiceEmail: priv.hasEmail ? priv.email : undefined },
            // Read now, not when the form opened: a visitor who switched language halfway through
            // gets their emails in the one they finished in.
            preferredLanguage: visitorLanguage(),
          }
        : {
            type: 'private',
            firstName: priv.firstName, lastName: priv.lastName,
            dateOfBirth: priv.dateOfBirth || undefined,
            gender: priv.gender || undefined,
            nationality: priv.nationality,
            hasEmail: priv.hasEmail, email: priv.hasEmail ? priv.email : undefined,
            phone: priv.phone,
            address,
            preferredLanguage: visitorLanguage(),
          };

      const passengers = travellers.map((t, i) => ({
        title: titleFor(t.gender) || undefined, firstName: t.firstName, lastName: t.lastName,
        gender: t.gender || undefined, dateOfBirth: t.dateOfBirth,
        nationality: t.nationality || undefined, isLead: i === 0,
      }));

      const api = booking.api || {};
      // The identifiers from the LAST SUCCESSFUL check, not from the search. After an accepted
      // re-price the rateKey, room and board are the ones quoted for the corrected ages — send
      // the old ones and the supplier would book a room priced for a child who doesn't exist,
      // while the server's own re-price (which reads these dates of birth) rejects the total.
      const hotelPayload = api.hotel
        ? {
            ...api.hotel,
            rateKey: quote.rateKey ?? api.hotel.rateKey,
            // Every room's rate of the quoted offer (the quote starts as the hotel page's and is
            // replaced whole by a re-price, so its own list, never the hotel page's, is sent).
            rateKeys: quote.rateKeys || null,
            parts: quote.parts || null,
            occupancy: quote.occupancy || null,
            childAges: quote.childAges,
            roomCode: quote.roomCode ?? api.hotel.roomCode,
            boardCode: quote.boardCode ?? api.hotel.boardCode,
            price: quote.hotel || api.hotel.price,
            // The Hotelbeds rate comments this page shows ('' = none): the server refuses with
            // REMARKS_CHANGED when its final check found other ones. Other suppliers: nothing shown,
            // nothing sent.
            ...(hotelIsHotelbeds ? { remarks: quote.remarks?.text || '' } : {}),
            // The local charges the information box showed (V1.1 §6): the server refuses with
            // LOCAL_CHARGES_CHANGED when its final check finds others. Only when the box was shown.
            ...(hotelInfo?.live && hotelCharges ? { localChargesShown: { state: hotelCharges.state, totals: hotelCharges.totals || [], source: hotelCharges.source || null } } : {}),
            // What the customer was SHOWN about this rate. The server refuses to create the
            // booking when this is true and the matching consent is absent, so the record can
            // never disagree with the screen.
            nonRefundable,
          }
        : null;
      // Flight price must reflect the ACTUAL travellers entered at checkout, not the
      // search-time pax count. For a flights-only booking the flight line total is
      // (per-person price × travellers) + any per-person extras = `base + roomExtraTotal`.
      // For packages the flight/hotel payloads already carry their own full totals, so
      // we leave them untouched.
      const flightPayload = api.flight
        ? {
            ...api.flight,
            flightKeys: quote.flightKeys ?? api.flight.flightKeys,
            baggage: quote.baggage,
            price: hotelPayload ? (quote.flight || api.flight.price) : (base + roomExtraTotal),
          }
        : null;
      // Transfer price is per vehicle — fixed regardless of the traveller count. The backend
      // independently re-prices it by re-running availability with these same params, which
      // is also how it gets a fresh (unexpired) rateKey for the reservation. The flight
      // number and airline come off the last leg out, and the return ride's off the first leg
      // back: the supplier needs them to know which plane the driver is meeting.
      const { arrivalLeg, departureLeg } = transferFlightTimes(api.flight);
      const transferPayload = pickedTransfer
        ? {
            fromType: 'IATA', fromCode: transfers?.fromCode || transferFrom,
            toType: 'ATLAS', toCode: String(api.hotel?.hotelCode || booking.hotelCode),
            // The EXACT datetime the shown price was fetched with — the rateKey encodes it
            // as the booked pickup time.
            outbound: transfers?.pickupISO,
            // Both directions when the supplier offered both. `roundTrip` is the flag the
            // booking controller reads to reserve one leg per direction; the flat fields
            // below stay as they were, so a one-way transfer books exactly as before.
            ...(pickedOption?.roundTrip ? {
              roundTrip: true,
              transferMoment: 'RoundTrip',
              inbound: transfers?.returnISO || undefined,
              arrivalLeg: {
              rateKey: pickedOption.arrival.rateKey,
              direction: pickedOption.arrival.direction,
              vehicle: pickedOption.arrival.vehicle, vehicleCode: pickedOption.arrival.vehicleCode,
              from: pickedOption.arrival.pickup?.from, to: pickedOption.arrival.pickup?.to,
                outbound: transfers?.pickupISO || undefined,
                flightFlightNumber: (arrivalLeg?.flightNumber || '').slice(0, 7) || undefined,
              },
              departureLeg: {
              rateKey: pickedOption.departure.rateKey,
              direction: pickedOption.departure.direction,
              vehicle: pickedOption.departure.vehicle, vehicleCode: pickedOption.departure.vehicleCode,
              from: pickedOption.departure.pickup?.from, to: pickedOption.departure.pickup?.to,
                outbound: transfers?.returnISO || undefined,
                flightFlightNumber: (departureLeg?.flightNumber || '').slice(0, 7) || undefined,
              },
            } : {}),
            price: pickedOption.price, currency: 'EUR',
            rateKey: pickedTransfer.rateKey,
            transferType: pickedTransfer.transferType, vehicleCode: pickedTransfer.vehicleCode,
            vehicle: pickedTransfer.vehicle, direction: pickedTransfer.direction,
            from: pickedTransfer.pickup?.from, to: pickedTransfer.pickup?.to,
            flightNumber: (arrivalLeg?.flightNumber || '').slice(0, 7) || undefined,
            companyName: arrivalLeg?.airline || undefined,
          }
        : (api.transfer || null);
      // One entry per POLICY. The server re-prices each from the same rate card with the count
      // it was sold for, so travel cover taken by two of four travellers is charged for two —
      // not for the party, and not for one.
      const insurancesPayload = [
        cancelAmount > 0 && { type: 'cancel', label: cancelOption?.label || t('checkout:insurance.cancellationFallback', 'Cancellation insurance'), pax, price: cancelAmount },
        travelAmount > 0 && { type: 'travel', label: travelOption?.label || t('checkout:insurance.travelFallback', 'Travel insurance'), pax: travelCount, price: travelAmount },
      ].filter(Boolean);
      // Kept for older readers of the booking: the first policy.
      const insurancePayload = insurancesPayload[0] || null;
      const contactPhone = priv.phone;

      // What the customer agreed to, in the words they were shown, with the moment they
      // agreed. A tick in a database column is not evidence; the text is.
      const acceptedAt = new Date().toISOString();
      const consents = [
        ...(nonRefundable ? [{
          code: NR_CONSENT.code,
          version: NR_CONSENT.version,
          text: `${NR_CONSENT.notice()} ${NR_CONSENT.accept()}`,
          acceptedAt,
          // The rate it was accepted ABOUT — a re-price mid-checkout changes the terms, and
          // the audit trail has to say which room's terms these were.
          scope: { product: 'hotel', hotelCode: String(hotelPayload?.hotelCode || ''), rateKey: hotelPayload?.rateKey || null },
        }] : []),
      ];

      // Step 1 — create the booking
      const paymentMode = import.meta.env.VITE_PAYMENT_MODE || 'test';
      const createRes = await axiosInstance.post('/website/online-bookings', {
        mode: paymentMode,
        currency: ccy === '€' ? 'EUR' : ccy,
        customer,
        hotel: hotelPayload || undefined,
        flight: flightPayload || undefined,
        transfer: transferPayload || undefined,
        insurance: insurancePayload || undefined,
        insurances: insurancesPayload.length ? insurancesPayload : undefined,
        // What was added on top of the fare. Prices are sent for comparison only — the server
        // looks every line up in its own table and charges that.
        extras: extraLines.length ? extraLines.map(({ code, travellerIndex, direction, kg }) => ({ code, travellerIndex, direction, kg })) : undefined,
        extrasTotal: extrasTotal || undefined,
        // The chosen Support Package. Only the CODE and the product travel: the server prices
        // it from its own configuration and writes the snapshot (Support spec §8), so a browser
        // cannot name its own price, and the historical record is what SUNSKY sold rather than
        // what the page happened to be showing.
        supportPackage: supportLevel ? { code: supportLevel.code, productType: supportProduct } : undefined,
        passengers,
        // The number to ring, and the number to ring when that one cannot be reached — the
        // second is the whole point of asking for it, so it travels with the booking rather
        // than living only in a form the traveller closed.
        contact: { phone: contactPhone, emergencyPhone: priv.emergencyPhone || undefined },
        /* The two free-text fields, sent apart and kept apart.

           `specialRequests` belongs to the STAY and is meant for the accommodation, so it
           travels to the supplier with the reservation. `sunskyMessage` is addressed to
           SUNSKY and must never reach a hotel: a hotel can neither arrange wheelchair
           assistance at an airport nor confirm one, and a request sent to the wrong party
           reads as handled when nobody has it.

           Assistance names the travellers it is for, by the name on the ticket rather than
           by an index, because the index means nothing to whoever reads it next. */
        specialRequests: wishSent || undefined,
        sunskyMessage: noteSent
          ? {
            type: noteKind,
            travellers: noteKind === 'assistance'
              ? noteFor.map((i) => ({
                index: i + 1,
                name: travellerName(travellers[i]) || t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' }),
              }))
              : [],
            message: noteSent,
          }
          : undefined,
        consents,
        // Pay the deposit now and the balance later, or everything now. The server checks the
        // deposit is still on offer for this trip (409 DEPOSIT_UNAVAILABLE when it is not) and
        // charges its own figure.
        paymentPlan: usingDeposit ? 'deposit' : 'full',
        // The promotion this page showed (null: none) and the code typed, if any. SUNSKY decides
        // again from its own prices and refuses with PROMOTION_CHANGED if it would differ.
        promoCode: promoCode || undefined,
        // Checkout T&C spec V1.3 §13: what the customer accepted. The server works the terms out
        // again, refuses when they are no longer the ones shown (TERMS_CHANGED) and stores the
        // record with its own time, texts and amounts.
        acceptance: {
          checkoutSessionId: checkoutSessionId(),
          termsKey: terms?.termsKey || null,
          travelAccepted,
          insuranceAccepted: terms?.insurance ? insuranceAccepted : false,
          language: termsLanguage,
          paymentMethod: payMethod,
          payButtonText: payLabel,
        },
        promotion: promo ? { promotionId: promo.promotionId, amount: promo.amount } : null,
      });

      const created = createRes.data?.data || createRes.data || {};
      const bookingId = created.bookingId;
      setBookedHotelInfo(created.hotelInfo || null);
      const ref = created.bookingReference;
      setPaidPlan(created.paymentPlan === 'deposit' && created.deposit
        ? {
          plan: 'deposit',
          amount: Number(created.amountDue) || Number(created.deposit.amount) || 0,
          balance: Number(created.deposit.balance) || 0,
          balanceDueDate: created.deposit.balanceDueDate || null,
          promotion: created.promotion || null,
          total: Number(created.grandTotal) || total,
        }
        : { plan: 'full', amount: Number(created.amountDue) || Number(created.grandTotal) || total, promotion: created.promotion || null, total: Number(created.grandTotal) || total });
      // This booking's key: every later call for it carries the token (services/bookingAccess).
      rememberBookingToken(bookingId, created.accessToken);
      setErrorContext({ ref });
      if (!bookingId) throw new Error(t('checkout:errors.bookingNotCreated', 'Booking could not be created'));

      let paidViaStripe = false;
      if (stripe && elements) {
        // Step 2 — create Stripe PaymentIntent.
        // In TEST mode, if the server has no Stripe configured (STRIPE_NOT_CONFIGURED),
        // fall back to the dummy-pay path instead of blocking the booking. In LIVE mode
        // this must surface as a real error — never silently fake a payment.
        let clientSecret;
        try {
          const intentRes = await axiosInstance.post(`/website/online-bookings/${bookingId}/create-payment-intent`);
          clientSecret = intentRes.data?.data?.clientSecret;
        } catch (intentErr) {
          const code = intentErr?.response?.data?.errorCode;
          if (paymentMode !== 'live' && code === 'STRIPE_NOT_CONFIGURED') {
            console.warn('[Checkout] Stripe not configured — using test dummy-pay fallback.');
          } else {
            throw intentErr;
          }
        }

        if (clientSecret) {
          // Where the customer returns after a redirect-based method (Bancontact /
          // iDEAL / PayPal). Stripe appends payment_intent & redirect_status; we add
          // bookingId + mode so the return page can finalise payment + supplier confirm.
          const returnUrl = `${window.location.origin}/checkout/return`
            + `?bookingId=${encodeURIComponent(bookingId)}&mode=${encodeURIComponent(paymentMode)}`;
          const payerName = (customerType === 'private'
            ? `${priv.firstName} ${priv.lastName}`
            : (pro.legalName || `${priv.firstName} ${priv.lastName}`)).trim();
          const billing_details = { name: payerName || card.name || undefined, email: customerEmail || undefined };

          if (payMethod === 'card') {
            // Card: no redirect — confirm inline, then record the payment here.
            // Card declines / authentication failures must propagate to the user.
            const cardEl = elements.getElement(CardNumberElement);
            const { error, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
              payment_method: { card: cardEl, billing_details },
            });
            if (error) throw new Error(error.message);
            if (paymentIntent.status !== 'succeeded') throw new Error(t('checkout:errors.paymentNotCompleted', 'Payment was not completed'));
            await axiosInstance.post(`/website/online-bookings/${bookingId}/payment`, {
              paymentIntentId: paymentIntent.id,
            });
            paidViaStripe = true;
          } else {
            // Redirect methods: Stripe sends the customer to the bank / PayPal and
            // back to returnUrl, where payment + supplier confirm are finalised. On a
            // successful redirect the browser navigates away and the code below never runs.
            //
            // Which is why the purchase context is stashed FIRST: everything React is
            // holding here is gone by the time /checkout/return loads, and the stored
            // booking it reads back cannot supply the destination, board or duration that
            // the GA4 purchase event needs. Stays in the tab, never in the URL.
            stashPurchaseContext(bookingId, contextFromBooking(booking, { value: sellingEuros(total) }));
            // From here the money may move, and the bank app often opens the return page in
            // ANOTHER tab, which cannot clear this tab's draft. So it goes now: a filled-in
            // form for this trip must not wait one click from paying twice. (Mid-redirect, the
            // save effect does not run again: nothing it watches changes.)
            draftClosed.current = true;
            clearDraft();

            let res;
            if (payMethod === 'bancontact') {
              res = await stripe.confirmBancontactPayment(clientSecret, { payment_method: { billing_details }, return_url: returnUrl });
            } else if (payMethod === 'ideal') {
              res = await stripe.confirmIdealPayment(clientSecret, { payment_method: { billing_details }, return_url: returnUrl });
            } else if (payMethod === 'paypal') {
              res = await stripe.confirmPayPalPayment(clientSecret, { return_url: returnUrl });
            } else {
              throw new Error(t('checkout:errors.unsupportedPaymentMethod', 'Unsupported payment method'));
            }
            // Only reached if Stripe could NOT start the redirect (setup/validation error).
            if (res?.error) throw new Error(res.error.message);
            return; // redirect in progress; finally{} resets the button
          }
        } else if (payMethod !== 'card') {
          // Redirect methods require a real Stripe PaymentIntent (no dummy fallback).
          throw new Error(t('checkout:errors.methodTemporarilyUnavailable', 'This payment method is temporarily unavailable. Please pay by card.'));
        }
      }
      if (!paidViaStripe) {
        if (paymentMode === 'live') throw new Error(t('checkout:errors.paymentCouldNotBeProcessed', 'Payment could not be processed. Please try again.'));
        await axiosInstance.post(`/website/online-bookings/${bookingId}/payment`, { mode: 'test' });
      }

      // Step 5 — reserve with suppliers + confirm.
      // Payment has already succeeded here, so a confirm failure must NOT look like a
      // payment failure — but it also must NOT be silently hidden. We flag the booking
      // as "pending finalisation" so the success screen tells the customer the truth.
      // Local, not the state flag: `setReservationPending` has not been applied by the time
      // the tracking call below runs, and a purchase reported for a booking the supplier
      // refused is exactly what §15 forbids.
      let supplierConfirmed = true;
      try {
        await axiosInstance.post(`/website/online-bookings/${bookingId}/confirm`, { mode: paymentMode });
      } catch (confErr) {
        console.error('[Checkout] confirm/reservation step failed:', confErr?.response?.data?.message || confErr.message);
        setReservationPending(true);
        supplierConfirmed = false;
      }

      setBookingRef(ref || `SSK-${Date.now().toString(36).toUpperCase().slice(-6)}`);
      setPaid(true);

      /**
       * GA4 `purchase` (Tracking Master §12) - SUNSKY's primary marketing conversion.
       *
       * THREE CONDITIONS, ALL FROM §15, AND ALL OF THEM MATTER:
       *
       *   `supplierConfirmed`  - "purchase must not fire when... supplier booking fails".
       *                          Payment succeeded but the reservation did not, so the
       *                          customer is told the booking is being finalised and Google
       *                          is told nothing. A booking that is later rescued by hand
       *                          is a manual conversion, not an automatic one.
       *   `ref`                - "transaction_id must correspond to the unique SUNSKY
       *                          booking reference". The `SSK-` fallback above is a display
       *                          placeholder generated in the browser, not a reference, and
       *                          must never be reported as one.
       *   `value`              - §14: the FINAL confirmed amount wins over every earlier
       *                          search, live-check and checkout figure.
       *
       * Deduplication against a refresh or a revisit is handled inside `trackPurchase`.
       */
      if (supplierConfirmed && ref) {
        trackPurchase(contextFromBooking(booking, {
          transactionId: ref,
          value: sellingEuros(total),
        }));
      }
    } catch (err) {
      // A refused booking says why with an errorCode; the server's English text is the fallback.
      const msg = bookingErrorMessage(err, t);
      // The deposit was withdrawn between this page and the server (the rule changed, or the
      // balance date passed): nothing was booked or charged. Put the choice on "Pay in full"
      // so the next click is a deliberate full payment, not a second refusal.
      if (err?.response?.data?.errorCode === 'DEPOSIT_UNAVAILABLE') setPayPlan('full');
      // The conditions changed, or an acceptance was missing: show the terms that apply now and
      // ask again. Nothing was booked or charged.
      if (TERMS_ERROR_CODES.includes(err?.response?.data?.errorCode)) {
        const fresh = err.response.data.errors?.[0]?.terms || null;
        if (fresh) setTerms(fresh);
        setTravelAccepted(false);
        setInsuranceAccepted(false);
        setTermsNotice(msg);
      }
      // The hotel's remarks changed at the final check: show the new text (the review and payment
      // sections print it) so the next click books on what the customer has now seen. Nothing was
      // booked or charged.
      // The charges payable locally changed at the final check: the box shows the new ones, and the
      // next click books on what the customer has now seen. Nothing was booked or charged.
      if (err?.response?.data?.errorCode === 'LOCAL_CHARGES_CHANGED') {
        const fresh = err.response.data.errors?.[0]?.localCharges || null;
        setQuote((q) => ({ ...q, localCharges: fresh }));
      }
      if (err?.response?.data?.errorCode === 'REMARKS_CHANGED') {
        const text = err.response.data.errors?.[0]?.remarks?.text || null;
        setQuote((q) => ({ ...q, remarks: text ? { rateKey: offerKey(q), text } : null }));
      }
      // SUNSKY would grant a different discount than this page showed: show its answer (the
      // total moves with it) so the next click pays exactly that. Nothing was booked or charged.
      if (err?.response?.data?.errorCode === 'PROMOTION_CHANGED') {
        const granted = err.response.data.errors?.[0]?.promotion || null;
        setPromoOverride({ key: promoKey, applied: granted ? { ...granted, amount: Number(granted.amount) || 0 } : null });
        const codeAnswer = err.response.data.errors?.[0]?.code;
        if (promoCode && codeAnswer && codeAnswer.status === 'rejected') {
          setPromoNotice({ kind: 'error', code: codeAnswer.code, reason: codeAnswer.reason });
          setPromoCode('');
        }
      }
      flashErrors({ submit: msg });
    } finally {
      setPaying(false);
    }
  };

  const brand = detectBrand(card.number);
  // One person filled this in, company booking or not — there is no second set of contact
  // fields to choose between any more.
  const customerEmail = priv.email;
  const contactPhoneShown = priv.phone;
  // What the confirmation screen prints as "the cover you took".
  const selIns = insAmount > 0
    ? {
        id: cancelAmount && travelAmount ? 'both' : cancelAmount ? 'cancel' : 'travel',
        name: [cancelAmount && (insName(cancelOption) || t('checkout:insurance.cancellationFallback', 'Cancellation insurance')),
          travelAmount && (insName(travelOption) || t('checkout:insurance.travelFallback', 'Travel insurance'))].filter(Boolean).join(' + '),
        covers: [],
      }
    : null;

  /* The payment button says what it does and what it charges now (§10.1), in the server's
     approved words ("Boek en betaal {amount}"); the same text is stored with the acceptance. */
  const payLabel = payButtonText(
    terms?.payButtonTemplate || t('checkout:cta.bookAndPay', 'Boek en betaal {amount}'),
    usingDeposit ? money(depositOffer.amount) : moneyTotal(total),
  );

  /* primary CTA per step (shared by bottom bar + mobile bar) */
  const ctaLabel = (repriceBlocks && repriceStatus === 'checking') || (step === STEP.PAYMENT && totalPending) ? t('checkout:cta.rechecking', 'Re-checking your price…')
    : step === STEP.INFO ? t('checkout:cta.continueToAddons', 'Continue to add-ons')
    : step === STEP.ADDONS ? (showSupportStep ? t('checkout:cta.continueToSupport', 'Continue to support package') : t('checkout:cta.continueToReview', 'Continue to overview'))
    : step === STEP.SUPPORT ? t('checkout:cta.continueToReview', 'Continue to overview')
    : step === STEP.REVIEW ? t('checkout:cta.continueToPayment', 'Continue to payment')
    : payLabel;
  const ctaAction = step === STEP.PAYMENT ? pay : next;
  // One rule for every way forward (button, mobile bar): an outstanding re-check, an
  // unaccepted new price or an unavailable party stops the traveller here, at the panel that
  // explains why, rather than at the payment sheet.
  const ctaBlocked = paying || repriceBlocks || stayMismatch || (step === STEP.PAYMENT && (!agree || totalPending));

  // "Belangrijke informatie van het hotel" (V1.1 + V1.2, 27 Nov 2026): this rate's local charges,
  // the hotel's transfer notice and deposit. Shown only when the admin has switched the box on.
  const hotelApi = booking.api?.hotel || null;
  const hotelInfo = useHotelInfo({
    enabled: !isFlight && !isTransfer && !!hotelApi,
    hotelCode: hotelApi?.hotelCode || booking.hotelCode,
    supplier: hotelApi?.supplier || null,
    destination: hotelApi?.destinationCode || srch.destination || null,
    country: hotelApi?.countryCode || booking.countryIso || null,
  });
  const hotelCharges = hotelApi ? chargesOfRate({ supplier: hotelApi.supplier, checked: quote.localCharges }) : null;

  /* ═══ full-page confirmation after payment ═══ */
  if (paid) {
    return (
      <Confirmation
        booking={booking}
        bookingRef={bookingRef}
        travellers={travellers}
        customerType={customerType}
        priv={priv}
        pro={pro}
        insurance={selIns}
        insAmount={insAmount}
        holderIsLead={holderIsLead}
        holder={holder}
        payMethod={payMethod}
        card={card}
        idealBank={idealBank}
        pricing={{ base, roomExtraTotal, transferTotal, total: paidPlan?.total ?? total, pax, ppHeads, promotion: paidPlan ? paidPlan.promotion : promo }}
        payment={paidPlan}
        ccy={ccy}
        reservationPending={reservationPending}
        nonRefundable={nonRefundable}
        hotelInfo={bookedHotelInfo}
        // The Hotelbeds rate comments accepted before booking (Rate Comments V1.2); other suppliers: none.
        rateComments={(!isFlight && !isTransfer && String(booking.api?.hotel?.supplier || 'hotelbeds').toLowerCase() === 'hotelbeds') ? (quote.remarks?.text || null) : null}
      />
    );
  }

  /* ═══ nothing to check out ═══
     Router state is lost on refresh, so this is the state a customer lands in when they
     reload mid-checkout. It must never resolve to somebody else's holiday. */
  if (!hasBooking) {
    return (
      <div className="ck">
        <div className="ck-gone">
          <div className="ck-gone-ico">{ICON.briefcase}</div>
          <h1 className="ck-gone-title hd">{t('checkout:gone.title', 'There’s no booking to pay for')}</h1>
          <p className="ck-gone-sub">
            {t('checkout:gone.sub', 'Checkout details aren’t kept when a page is reloaded. Nothing has been charged — open your hotel again and re-check availability to pick your dates back up.')}
          </p>
          <div className="ck-gone-actions">
            <button type="button" className="ck-gone-btn" onClick={() => navigate('/results')}>{t('checkout:gone.backToSearch', 'Back to search')}</button>
            <button type="button" className="ck-gone-link" onClick={() => navigate('/')}>{t('checkout:gone.goToHomepage', 'Go to homepage')}</button>
          </div>
        </div>
      </div>
    );
  }

  // The supplier's remarks for the hotel rate being booked, in full (Levent, 20 Nov 2026).
  // Hotelbeds rate comments of the selected rate (certification 3.9; Levent, 28 Nov 2026): the full
  // text Hotelbeds combines at the live check, in English as received. Shown before final booking
  // (payment step, important travel information), never in the cart ("Controleer je boeking").
  // Other suppliers' remarks stay internal.
  const hotelIsHotelbeds = String(booking.api?.hotel?.supplier || 'hotelbeds').toLowerCase() === 'hotelbeds';
  // The selected rate's comments as the supplier sent them, for EVERY supplier: "Belangrijke
  // reisinformatie" shows the same as the hotel page's "Read more" (Levent, 5 Dec 2026).
  const hotelRemarks = (!isFlight && !isTransfer) ? (quote.remarks?.text || null) : null;
  const hotelBoxShown = !isFlight && !isTransfer && !!hotelInfo?.live;
  // The room as this language reads it: its Dutch name on the Dutch site when it has one.
  const roomShown = bookedRoomName(booking, i18n.language);
  const roomNamesShown = bookedRoomNames(booking, i18n.language);
  // The complete name under a short one, everywhere the room is named (SUNSKY, 27 Dec 2026).
  const roomFull = bookedFullRoomName(booking, i18n.language);
  const roomNamesFull = bookedFullRoomNames(booking, i18n.language);
  const roomLines = roomNamesShown?.length > 1
    ? roomNamesShown.map((n, i) => (
      <span className="ck-caps ck-room-line" key={i}>
        {t('checkout:review.roomN', { n: i + 1, defaultValue: `Room ${i + 1}` })}: {n}
        {roomNamesFull?.[i] && <span className="ck-room-full">{roomNamesFull[i]}</span>}
      </span>
    ))
    : <span className="ck-caps">{roomShown}{roomFull && <span className="ck-room-full">{roomFull}</span>}</span>;
  /* ── the cart of a stay (Levent, SC-01): the same facts as the review, in the traveller's order ──
     Display only. Flight Only and transfer bookings keep their own summary. */
  const hotelCart = !isFlight && !isTransfer;
  const stayFrom = dayMonth(srch.checkin || booking.api?.hotel?.checkin);
  const stayTo = dayMonth(srch.checkout || booking.api?.hotel?.checkout);
  const nightsText = Number(booking.nights) > 0
    ? t('checkout:duration.nights', { count: booking.nights, defaultValue_one: '{{count}} night', defaultValue_other: '{{count}} nights' }) : null;
  const cartRooms = Math.max(1, Number(booking.api?.hotel?.rooms) || Number(srch.rooms) || 1);
  const cartBoard = booking.api?.hotel?.boardCode || booking.board || booking.meal
    ? boardInfo(booking.api?.hotel?.boardCode, booking.board || booking.meal) : null;
  // A stay without meals has nothing to call included.
  const boardIncluded = !!cartBoard && !/^(RO|SC|OB)$/.test(cartBoard.code || '') && !/^(room only|logies|alleen logies)$/i.test(cartBoard.label);
  // Who sleeps in which room, only as it was PRICED: the parts of the supplier's offer (in
  // the order of its room names), else the split the price was asked with, or a party of adults that divides evenly; unsure means no line.
  const cartOccupancy = (() => {
    const parts = quote.parts;
    const rows = Array.isArray(parts)
      ? parts.flatMap((p) => Array.from({ length: Number(p.rooms) || 1 }, () => ({ adults: Number(p.adults) || 0, children: Number(p.children) || 0 })))
      : quote.occupancy
        ? quote.occupancy.split(',').map((x) => { const [a, c] = x.split('-').map(Number); return { adults: a, children: c }; })
      : (Number(srch.children) || 0) === 0 && Number(srch.adults) % cartRooms === 0
        ? Array.from({ length: cartRooms }, () => ({ adults: Number(srch.adults) / cartRooms, children: 0 }))
        : [];
    const people = rows.reduce((n, o) => n + o.adults + o.children, 0);
    return rows.length === cartRooms && people === pax ? rows : null;
  })();
  const cartRoomRows = Array.from({ length: cartRooms }, (_, i) => ({
    name: readableRoomName(roomNamesShown?.length === cartRooms ? roomNamesShown[i] : roomShown),
    full: readableRoomName((roomNamesShown?.length === cartRooms ? roomNamesFull?.[i] : roomFull) || ''),
    who: cartRooms > 1 && cartOccupancy ? [
      t('checkout:cart.adults', { count: cartOccupancy[i].adults, defaultValue_one: '{{count}} adult', defaultValue_other: '{{count}} adults' }),
      cartOccupancy[i].children > 0 && t('checkout:cart.children', { count: cartOccupancy[i].children, defaultValue_one: '{{count}} child', defaultValue_other: '{{count}} children' }),
    ].filter(Boolean).join(' · ') : null,
  }));
  // "Keulen (CGN)" where the airport is known, the bare code where it is not.
  const cartPort = (code, label) => {
    const c = String(code || label || '').trim().split(' ')[0].toUpperCase();
    return airportName(c) === c ? (label || c) : `${airportName(c)} (${c})`;
  };
  const cartFlights = hotelCart ? reviewFlights.map((f) => {
    const ls = f.key === 'ret' ? legDirs.ret : legDirs.out;
    return {
      ...f,
      day: dayMonth(f.leavesOn) || f.date,
      number: f.key === 'ret' ? cartFlightNo.allRet : cartFlightNo.allOut,
      from: cartPort(ls[0]?.from, f.fromLabel),
      to: cartPort(ls[ls.length - 1]?.to, f.toLabel),
    };
  }) : [];
  // Only what the fare is known to carry. What was bought is in the price breakdown, once.
  const cartBags = hotelCart && hasFlight && bagKnown ? [
    cabinIncluded && (cabinIncludedKg ? t('checkout:baggage.cabinBaggageKg', { kg: cabinIncludedKg, defaultValue: 'Cabin baggage {{kg}} kg' }) : t('checkout:baggage.cabinBaggage', 'Cabin baggage')),
    checkedIncluded && (checkedIncludedKg ? t('checkout:baggage.checkedBaggageKg', { kg: checkedIncludedKg, defaultValue: 'Checked baggage {{kg}} kg' }) : t('checkout:baggage.checkedBaggage', 'Checked baggage')),
  ].filter(Boolean) : [];
  const includedMark = <span className="ck-cart-inc">{ICON.check} {t('checkout:baggage.included', 'Included')}</span>;
  const cartPeriod = trip ? [dayMonth(trip.from), dayMonth(trip.to)] : [stayFrom, stayTo];
  const selectedRoomLabel = [roomNamesShown?.length > 1 ? roomNamesShown.map((n, i) => withFullName(n, roomNamesFull?.[i])).join(' · ') : withFullName(roomShown, roomFull), booking.meal].filter(Boolean).join(' · ');
  // "Check your booking" numbers the sections it SHOWS, in order: an optional section that is
  // absent leaves no gap ("6 Travellers" after insurance when no bag was bought). The list
  // below carries the same conditions as the sections themselves, in the order they are drawn.
  const reviewSections = [
    'trip',
    booking.flight && 'flights',
    booking.room && 'room',
    pickedOption && 'transfer',
    (travelOption || cancelOption) && 'insurance',
    baggageRows.length > 0 && 'baggage',
    'travellers',
    'contact',
    wishSent && 'wish',
    noteSent && 'note',
  ].filter(Boolean);
  const reviewN = (id) => reviewSections.indexOf(id) + 1;

  /* The description of the trip (checkout T&C spec V1.3 §3.1): dates, flights and baggage,
     accommodation, room and board, transfers, insurance and the travellers. The review step
     shows it, and "beschrijving van mijn reis" opens the very same block, so the two can
     never disagree. */
  const tripDescription = (
    <>
                  {/* the trip itself */}
                  <div className="ck-rv-sec">
                    <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('trip')}</span>{isFlight ? ICON.plane : ICON.bed}
                      <h3 className="ck-rv-t hd">{t('checkout:review.tripOverview', 'Travel overview')}</h3></div>
                    <div className="ck-rv-rows">
                      {/* A flight on its own has a route, no accommodation and no rooms (Levent,
                          23 Dec 2026, point 09). */}
                      {isFlight ? (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.route', 'Route')}</span>
                        <span className="ck-rv-v">{booking.route || booking.hotelName}</span>
                      </div>
                      ) : (
                        <>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:overview.accommodation', 'Accommodation')}</span>
                        <span className="ck-rv-v">{booking.hotelName}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:overview.destination', 'Destination')}</span>
                        <span className="ck-rv-v">{booking.loc || '—'}</span>
                      </div>
                        </>
                      )}
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.travelPeriod', 'Travel period')}</span>
                        <span className="ck-rv-v">{tripPeriod}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.travelDuration', 'Travel duration')}</span>
                        <span className="ck-rv-v">{t('checkout:duration.days', { count: travelDays, defaultValue_one: '{{count}} day', defaultValue_other: '{{count}} days' })}</span>
                      </div>
                      {trip && hotelPeriod && (
                        <div className="ck-rv-row">
                          <span className="ck-rv-k">{t('checkout:review.hotelStay', 'Hotel stay')}</span>
                          <span className="ck-rv-v">{hotelPeriod} · {t('checkout:duration.nights', { count: booking.nights, defaultValue_one: '{{count}} night', defaultValue_other: '{{count}} nights' })}</span>
                        </div>
                      )}
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.party', 'Travel party')}</span>
                        <span className="ck-rv-v">{t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}</span>
                      </div>
                      {!isFlight && (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:overview.rooms', 'Rooms')}</span>
                        <span className="ck-rv-v">{t('checkout:review.roomsCount', { count: Number(srch.rooms) || 1, defaultValue_one: '{{count}} room', defaultValue_other: '{{count}} rooms' })}</span>
                      </div>
                      )}
                    </div>
                  </div>

                  {/* flights, one block per direction */}
                  {booking.flight && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('flights')}</span>{ICON.plane}
                        <h3 className="ck-rv-t hd">{t('checkout:summary.flights', 'Flights')}</h3></div>
                      {reviewFlights.map((f) => (
                        <div className="ck-rv-leg" key={f.key}>
                          <div className="ck-rv-leg-head">
                            <span className={`ck-rv-dir${f.key === 'ret' ? ' ret' : ''}`}>{f.label}</span>
                            <span className="ck-rv-date">{f.date}</span>
                          </div>
                          <div className="ck-rv-leg-body">
                            <div className="ck-rv-end">
                              <span className="ck-rv-time">{f.dep}</span>
                              <span className="ck-rv-place">{f.fromLabel}</span>
                            </div>
                            <div className="ck-rv-mid">
                              <span className="ck-rv-rule" />
                              <span className="ck-rv-stops">{f.stopsLabel}{f.dur ? ` · ${f.dur}` : null}</span>
                            </div>
                            <div className="ck-rv-end ck-rv-end-r">
                              {/* A flight that lands the next day says so here, where the
                                  time is read, rather than in a footnote under it. */}
                              <span className="ck-rv-time">{f.arr}{f.plusDays ? <sup className="ck-rv-plus">{plusDaysLabel(f.plusDays, f.landsOn)}</sup> : null}</span>
                              <span className="ck-rv-place">{f.toLabel}</span>
                            </div>
                            <div className="ck-rv-facts">
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.airline', 'Airline')}</span>
                        <span className="ck-rv-v">{f.airlineCode ? <AirlineMark code={f.airlineCode} className="ck-air-mark" nameClassName="ck-air-name" /> : (f.airline || '—')}</span>
                      </div>
                              {f.flightNumber && (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.flightNumber', 'Flight number')}</span>
                        <span className="ck-rv-v">{f.flightNumber}</span>
                      </div>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                      <p className="ck-rv-terms"><b>{t('common:ticketTerms.title', 'Cancelling the flight')}</b> {ticketTerms}</p>
                    </div>
                  )}

                  {/* room and board */}
                  {booking.room && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('room')}</span>{ICON.bed}
                        <h3 className="ck-rv-t hd">{t('checkout:review.roomAndBoard', 'Room & board')}</h3></div>
                      <div className="ck-rv-rows">
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.roomType', 'Room type')}</span>
                        <span className="ck-rv-v">{roomLines}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.occupancy', 'Occupancy')}</span>
                        <span className="ck-rv-v">{`${t('checkout:review.roomsCount', { count: Number(srch.rooms) || 1, defaultValue_one: '{{count}} room', defaultValue_other: '{{count}} rooms' })} · ${t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}`}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:overview.board', 'Board')}</span>
                        <span className="ck-rv-v">{<span className="ck-caps">{boardInfo(booking.api?.hotel?.boardCode, booking.board || booking.meal).label}</span>}</span>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* transfer, only when one was taken */}
                  {pickedOption && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('transfer')}</span>{ICON.van}
                        <h3 className="ck-rv-t hd">{t('checkout:summary.transfer', 'Transfer')}</h3></div>
                      <div className="ck-rv-rows">
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.transferType', 'Transfer type')}</span>
                        <span className="ck-rv-v">{[pickedOption.lead.vehicle, pickedOption.lead.category].filter(Boolean).join(' · ') || t('checkout:transfer.transfer', 'Transfer')}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.route', 'Route')}</span>
                        <span className="ck-rv-v">{`${pickedOption.lead.pickup?.from || transferFrom} → ${pickedOption.lead.pickup?.to || booking.hotelName}`}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.direction', 'Direction')}</span>
                        <span className="ck-rv-v">{pickedOption.roundTrip ? t('checkout:review.bothWays', 'Arrival and return') : t('checkout:review.arrivalOnly', 'Arrival only')}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:review.passengers', 'Passengers')}</span>
                        <span className="ck-rv-v">{t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}</span>
                      </div>
                      </div>
                    </div>
                  )}

                  {/* insurance: a status per traveller, and one line for the booking */}
                  {(travelOption || cancelOption) && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('insurance')}</span>{ICON.shield}
                        <h3 className="ck-rv-t hd">{t('checkout:review.insurance', 'Insurance')}</h3></div>
                      <div className="ck-rv-rows">
                        {travelOption && (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:insurance.travelTitle', 'Travel insurance')}</span>
                        <span className="ck-rv-v">{travelCount ? `${insName(travelOption)} (${t('checkout:duration.travellers', { count: travelCount, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })})` : t('checkout:insurance.noTravel', 'Not selected')}</span>
                      </div>
                        )}
                        {cancelOption && (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:insurance.cancellationTitle', 'Cancellation insurance')}</span>
                        <span className="ck-rv-v">{cancelIns ? insName(cancelOption) : t('checkout:insurance.noTravel', 'Not selected')}</span>
                      </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* extra baggage, only what was actually bought */}
                  {baggageRows.length > 0 && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('baggage')}</span>{ICON.checkedBag}
                        <h3 className="ck-rv-t hd">{t('checkout:review.extraBaggage', 'Extra baggage')}</h3></div>
                      <div className="ck-rv-rows">
                        {baggageRows.map((b) => (
                          <div className="ck-rv-row" key={b.label}>
                            <span className="ck-rv-k">{b.label}</span>
                            <span className="ck-rv-v">{t('checkout:baggage.pieces', { count: b.count, defaultValue_one: '{{count}} piece', defaultValue_other: '{{count}} pieces' })}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* who is travelling, as the ticket will read */}
                  <div className="ck-rv-sec">
                    <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('travellers')}</span>{ICON.users}
                      <h3 className="ck-rv-t hd">{t('checkout:review.travellers', 'Travellers')}</h3></div>
                    <div className="ck-rv-pax">
                      {travellers.map((trav, i) => (
                        <div className="ck-rv-person" key={i}>
                          <span className="ck-rv-pn">{i + 1}</span>
                          <span className="ck-rv-pbody">
                            <b>
                              {[trav.firstName, trav.lastName].filter(Boolean).join(' ') || t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })}
                              {i === 0 && <em>({t('checkout:travellers.lead', 'Lead traveller')})</em>}
                            </b>
                            <span>{trav.dateOfBirth ? dmy(trav.dateOfBirth) : '—'}</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
    </>
  );

  /* "Belangrijke reisinformatie" (§3.1, §8): only what applies to this booking. Essential
     supplier conditions, local charges and the non-refundable rate stay reachable here even
     when full supplier remarks are not shown elsewhere. */
  const importantInfo = (
    <div className="ck-terms-important">
      {/* The same as the hotel page's "Read more" (Levent, 5 Dec 2026): the selected room, the
          hotel information box (local charges, transfer notice, deposit, age), then the rate
          comments exactly as the supplier sent them. */}
      {(hotelBoxShown || hotelRemarks) && (
        <section className="ck-terms-hotel-info">
          {selectedRoomLabel && <div className="ck-terms-room-label">{t('checkout:terms.forSelectedRoom', { room: selectedRoomLabel, defaultValue: 'Voor je gekozen kamer: {{room}}' })}</div>}
          {hotelBoxShown && <HotelInfoBox info={hotelInfo} localCharges={hotelCharges} partyHasChildren={(Number(srch.children) || 0) > 0} />}
          {hotelRemarks && <SupplierRemarks text={hotelRemarks} />}
        </section>
      )}
      {terms?.legalRoleLabel && (
        <section>
          <h3 className="hd">{t('checkout:terms.roleTitle', 'De rol van SUNSKY')}</h3>
          <p>{t('checkout:terms.roleText', { role: terms.legalRoleLabel.charAt(0).toLowerCase() + terms.legalRoleLabel.slice(1), defaultValue: 'Voor deze boeking treedt SUNSKY op als {{role}}.' })}</p>
        </section>
      )}
      {hasFlight && (
        <section>
          <h3 className="hd">{t('common:ticketTerms.title', 'Cancelling the flight')}</h3>
          <p>{ticketTerms}</p>
        </section>
      )}
      {nonRefundable && (
        <section>
          <h3 className="hd">{t('checkout:nonRefundable.title', 'Non-refundable accommodation')}</h3>
          <p>{NR_CONSENT.notice()}</p>
        </section>
      )}
      {!isFlight && !isTransfer && quote.localCost && (
        <section>
          <h3 className="hd">{t('checkout:terms.localCostsTitle', 'Ter plaatse te betalen')}</h3>
          <LocalCosts cost={quote.localCost} />
        </section>
      )}
      {/* Check-in (Levent, 17 Dec 2026): the same text as on the hotel voucher. */}
      {!isFlight && !isTransfer && (
        <section>
          <h3 className="hd">{t('checkout:terms.checkInTitle', 'Inchecken')}</h3>
          <p>{t('checkout:terms.checkInText', 'Let op: de kamer is beschikbaar vanaf de officiële inchecktijd van het hotel. Bij een vroege aankomst is onmiddellijke toegang tot de kamer niet gegarandeerd.')}</p>
        </section>
      )}
      <section>
        <h3 className="hd">{t('checkout:terms.documentsTitle', 'Paspoort, visum en gezondheid')}</h3>
        <p>{t('checkout:terms.documentsText', 'Controleer op tijd welke reisdocumenten, visa en vaccinaties je voor je bestemming nodig hebt. Iedere reiziger heeft een geldig paspoort of een geldige identiteitskaart nodig.')}</p>
        {terms?.links?.TRAVEL_ADVICE?.url && (
          <p><DocLink doc={terms.links.TRAVEL_ADVICE}>{t('checkout:terms.travelAdvice', 'Actueel reisadvies')}</DocLink></p>
        )}
        {(terms?.links?.IMPORTANT_TRAVEL_INFO_DOCS || []).map((d) => (
          <p key={d.versionId || d.documentId}><DocLink doc={d} /></p>
        ))}
      </section>
    </div>
  );

  return (
    <div className="ck">
      {/* ═══ HERO ═══ */}
      <header className="ck-hero">
        <div className="ck-hero-bg"><span className="ck-hero-glow" /><span className="ck-hero-grid" /></div>
        <div className="ck-hero-inner">
          <div className="ck-bc">
            <Link to="/">{t('common:nav.home', 'Home')}</Link><span className="ck-bc-sep">›</span>
            <a onClick={() => navigate(-1)}>{booking.hotelName}</a><span className="ck-bc-sep">›</span>
            <span className="ck-bc-here">{t('checkout:breadcrumb.checkout', 'Checkout')}</span>
          </div>
          <div className="ck-hero-row">
            <div className="ck-hero-left">
              <div className="ck-eyebrow">{ICON.lock} {t('checkout:hero.secureCheckout', 'Secure checkout')}</div>
              <h1 className="ck-title hd">{t('checkout:hero.title', 'Complete your booking')}</h1>
              <p className="ck-hero-sub">
                {t('checkout:hero.momentsAway', 'You\'re moments away from')} {isFlight ? t('checkout:hero.yourFlight', 'your flight') : isTransfer ? t('checkout:hero.yourTransfer', 'your transfer') : booking.hotelName} — {(booking.loc || '').split(',')[0]}
              </p>
            </div>
            <div className="ck-hero-badges">
              <span className="ck-hbadge">{ICON.lock} {t('checkout:hero.ssl', '256-bit SSL')}</span>
              <span className="ck-hbadge">{ICON.check} {t('checkout:hero.instantConfirmation', 'Instant confirmation')}</span>
            </div>
          </div>
        </div>
      </header>

      <div className="ck-main">
        {/* ═══ STEPPER ═══ */}
        <div className="ck-stepper-wrap">
          <div className="ck-stepper">
            {STEPS.map((s, i) => ({ s, i })).filter(({ i }) => stepVisible(i)).map(({ s, i }, shown, all) => (
              <Fragment key={s.id}>
                <button
                  className={`ck-step${i === step ? ' act' : ''}${i < step ? ' done' : ''}${i <= furthest ? ' reach' : ''}`}
                  onClick={() => goStep(i)}>
                  <span className="ck-step-dot">{i < step ? ICON.check : s.icon}</span>
                  <span className="ck-step-meta">
                    <span className="ck-step-name hd">{shown + 1}. {s.name()}</span>
                    <span className="ck-step-sub">{s.sub()}</span>
                  </span>
                </button>
                {shown < all.length - 1 && <span className={`ck-step-line${i < step ? ' done' : ''}`} />}
              </Fragment>
            ))}
          </div>
        </div>

        <div className="ck-grid">
          {/* ═══ LEFT — STEP PANES ═══ */}
          <div className="ck-col" ref={paneRef}>
            <div key={step} className={`ck-pane ${step === STEP.ADDONS ? 'ck-still' : dir === 1 ? 'ck-fwd' : 'ck-back'}`}>
              {stayMismatch && (
                <div className="ck-submit-err" role="alert">{ICON.ban} {stayMismatchMsg}</div>
              )}

              {/* ──────── STEP 1 : INFO ──────── */}
              {step === STEP.INFO && (
                <>
                  {/* Keyed apart so signing in on this page swaps the element rather than
                      reusing it: a reused node would lose the `vis` class the reveal observer
                      added and sit at opacity 0 (the observer re-runs on auth change too). */}
                  {isAuthenticated ? (
                    <div key="signed-in" className="ck-auth-banner ck-reveal" ref={authBannerRef} tabIndex={-1}>
                      <div className="ck-auth-avatar">{accountInitials}</div>
                      <div className="ck-auth-text">
                        <b>{t('checkout:auth.welcomeBack', { name: accountFirstName ? `, ${accountFirstName}` : '', defaultValue: 'Welcome back{{name}}!' })}</b>
                        <span>
                          {accountFill === 'filled'
                            ? t('checkout:auth.prefilled', 'We\'ve pre-filled your customer details from your account — just review and complete what\'s missing.')
                            : t('checkout:auth.signedInAs', { email: user?.email || '', defaultValue: 'You are signed in as {{email}}. This booking will be saved to your account.' })}
                        </span>
                      </div>
                      <span className="ck-auth-check">{ICON.check}</span>
                    </div>
                  ) : (
                    <div key="guest" className="ck-signin-invite ck-reveal">
                      <div className="ck-si-ico">{ICON.sparkle}</div>
                      <div className="ck-auth-text">
                        <b>{t('checkout:auth.haveAccount', 'Have a SunSky account?')}</b>
                        <span>{t('checkout:auth.signInKeepBooking', 'Sign in here: your booking stays exactly as it is and we fill in your details.')}</span>
                      </div>
                      <button type="button" className="ck-si-btn" onClick={() => openSignIn()}>{ICON.user} {t('checkout:auth.signIn', 'Sign in')}</button>
                    </div>
                  )}

                  {/* ── Contact person details ──
                      One form. The private/professional tabs are gone: a traveller does not
                      arrive thinking "which kind of customer am I", and making them choose
                      before typing anything sent half of them into a nine-field company form
                      they did not need. It is the same shape as signup now — the person, then
                      an optional "I am a business customer" tick that asks the two things a
                      company can always answer and registers them as a professional customer
                      exactly as signup does.

                      Boxed fields (label inside the frame) for this card only: it is the
                      densest form on the site and the label-above layout doubled its height. */}
                  <section className="ck-card ck-reveal">
                    <div className="ck-card-head">
                      <div className="ck-ico">{isCompany ? ICON.briefcase : ICON.user}</div>
                      <div className="ck-card-titles">
                        <h2 className="ck-card-title hd">{t('checkout:contact.title', 'Contact person details')}</h2>
                        <p className="ck-card-sub">{t('checkout:contact.sub', 'The person we contact about this booking')}</p>
                      </div>
                    </div>

                    <label className={`ck-biz${isCompany ? ' on' : ''}`}>
                      <input type="checkbox" checked={isCompany}
                        onChange={(e) => { companyTouched.current = true; setIsCompany(e.target.checked); setErrors({}); }} />
                      <span className="ck-biz-box">{isCompany && ICON.check}</span>
                      <span className="ck-biz-text">
                        <b>{t('checkout:contact.businessCustomer', 'I am a business customer')}</b>
                        <span>{t('checkout:contact.businessCustomerHint', 'Booking on behalf of a company. You stay the contact person on the booking.')}</span>
                      </span>
                      <span className="ck-biz-ico">{ICON.briefcase}</span>
                    </label>

                    <div className="ck-form ck-boxed">
                      {isCompany && (
                        <div className="ck-row">
                          <Field label={t('checkout:fields.companyName', 'Company name')} req err={errors['pro.legalName']} ok={!!pro.legalName.trim()}>
                            <input className="ck-input" value={pro.legalName} onChange={(e) => setB('legalName')(e.target.value)} placeholder="SunSky Travel BV" maxLength={150} />
                          </Field>
                          <Field label={t('checkout:fields.vatNumber', 'VAT number')} req err={errors['pro.vatNumber']} ok={pro.vatNumber.trim().length > 2}>
                            <input className="ck-input" value={pro.vatNumber} onChange={(e) => setB('vatNumber')(e.target.value)} placeholder="BE 0123.456.789" maxLength={50} />
                          </Field>
                        </div>
                      )}

                      {/* Identity. While traveller 1 is also the booker these five are ONE
                          set of facts shown in two places — type here or on the traveller
                          card, both move. Everything the traveller form does not hold
                          (company, address, phone, email, emergency contact) is filled in
                          here regardless of the tick. */}
                      <div className="ck-row">
                        <Field label={t('checkout:fields.firstName', 'First name')} req err={errors['priv.firstName']} ok={!!priv.firstName.trim()}
                          hint={leadIsBooker ? t('checkout:fields.sharedWithTraveller1', 'Shared with traveller 1') : undefined}>
                          <input className="ck-input" value={priv.firstName}
                            onChange={(e) => setShared('firstName')(e.target.value)} placeholder="John" maxLength={100} />
                        </Field>
                        <Field label={t('checkout:fields.lastName', 'Last name')} req err={errors['priv.lastName']} ok={!!priv.lastName.trim()}
                          hint={leadIsBooker ? t('checkout:fields.sharedWithTraveller1', 'Shared with traveller 1') : undefined}>
                          <input className="ck-input" value={priv.lastName}
                            onChange={(e) => setShared('lastName')(e.target.value)} placeholder="Doe" maxLength={100} />
                        </Field>
                      </div>

                      <div className="ck-row">
                        <Field label={t('checkout:fields.gender', 'Gender')} err={errors['priv.gender']} ok={!!priv.gender}
                          hint={leadIsBooker ? t('checkout:fields.sharedWithTraveller1', 'Shared with traveller 1') : undefined}>
                          <CkSelect label={t('checkout:fields.gender', 'Gender')} value={priv.gender}
                            onChange={(v) => setShared('gender')(v)}
                            placeholder={t('checkout:fields.selectPlaceholder', 'Select…')}
                            options={GENDERS_CUSTOMER.map((g) => ({ value: g.v, label: g.l() }))} />
                        </Field>
                        <Field label={t('checkout:fields.dateOfBirth', 'Date of birth')} req err={errors['priv.dateOfBirth']} ok={!!priv.dateOfBirth && !bookerUnderage(priv.dateOfBirth)}
                          hint={leadIsBooker ? t('checkout:fields.sharedWithTraveller1', 'Shared with traveller 1') : undefined}>
                          <DateInput className="ck-dateinput" inputClassName="ck-input" value={priv.dateOfBirth} max={TODAY_ISO}
                            min="1900-01-01" openAt={ADULT_DOB_OPEN_AT} autoComplete="bday"
                            onChange={(iso) => setShared('dateOfBirth')(iso)} />
                        </Field>
                      </div>

                      <div className="ck-row">
                        <Field label={t('checkout:fields.nationality', 'Nationality')} req err={errors['priv.nationality']} ok={!!priv.nationality}
                          hint={leadIsBooker ? t('checkout:fields.sharedWithTraveller1', 'Shared with traveller 1') : undefined}>
                          <CkSelect label={t('checkout:fields.nationality', 'Nationality')} value={priv.nationality}
                            onChange={(v) => setShared('nationality')(v)}
                            placeholder={t('checkout:fields.selectPlaceholder', 'Select…')}
                            searchPlaceholder={t('checkout:fields.searchNationality', 'Search nationality…')}
                            options={NATIONALITIES.map((n) => ({ value: n, label: nationalityLabel(n) }))} />
                        </Field>
                        <span />
                      </div>
                    </div>
                  </section>

                  {/* ── Address ──
                      Its own card, because it is a different kind of fact from a name and
                      because a company booking addresses the COMPANY. The ways to reach this
                      person live here too: they are the booking's contact details, not the
                      traveller's identity. */}
                  <section className="ck-card ck-reveal">
                    <div className="ck-card-head">
                      <div className="ck-ico">{ICON.pin}</div>
                      <div className="ck-card-titles">
                        <h2 className="ck-card-title hd">{t('checkout:address.title', 'Address')}</h2>
                        <p className="ck-card-sub">{isCompany ? t('checkout:address.companyAddress', 'Company address') : t('checkout:address.whereWeSendInvoice', 'Where we send the invoice')}</p>
                      </div>
                    </div>

                    <div className="ck-form ck-boxed">
                      <div className="ck-row-3">
                        <Field label={t('checkout:fields.streetName', 'Street name')} span={2} req err={errors['priv.street']} ok={!!priv.street.trim()}>
                          <input className="ck-input" value={priv.street} onChange={(e) => setP('street')(e.target.value)} placeholder="Rue de la Loi" maxLength={255} />
                        </Field>
                        <Field label={t('checkout:fields.houseNo', 'House no.')} req err={errors['priv.houseNumber']} ok={!!priv.houseNumber.trim()}>
                          <input className="ck-input" value={priv.houseNumber} onChange={(e) => setP('houseNumber')(e.target.value)} placeholder="42" maxLength={20} />
                        </Field>
                        <Field label={t('checkout:fields.boxNo', 'Box no.')} hint={t('checkout:fields.boxNoHint', 'Apartment, suite or bus')}>
                          <input className="ck-input" value={priv.boxNumber} onChange={(e) => setP('boxNumber')(e.target.value)} placeholder="3A" maxLength={20} />
                        </Field>
                      </div>
                      <div className="ck-row-3 ck-addr">
                        <Field label={t('checkout:fields.postalCode', 'Postal code')} req err={errors['priv.postalCode']} ok={!!priv.postalCode.trim()}>
                          <input className="ck-input" value={priv.postalCode} onChange={(e) => setP('postalCode')(e.target.value)} placeholder="1000" maxLength={20} />
                        </Field>
                        <Field label={t('checkout:fields.city', 'City')} req err={errors['priv.city']} ok={!!priv.city.trim()}>
                          <input className="ck-input" value={priv.city} onChange={(e) => setP('city')(e.target.value)} placeholder={t('checkout:fields.cityExample', 'Brussels')} maxLength={100} />
                        </Field>
                        {/* Required, as at signup: it is the invoice country, and a company
                            record cannot be created without one. */}
                        <Field label={t('checkout:fields.country', 'Country')} req err={errors['priv.country']} ok={!!priv.country}>
                          <CkSelect label={t('checkout:fields.country', 'Country')} value={priv.country}
                            onChange={(v) => setCountryWithDialCode(v)}
                            placeholder={t('checkout:fields.selectPlaceholder', 'Select…')}
                            searchPlaceholder={t('checkout:fields.searchCountry', 'Search country…')}
                            options={COUNTRIES.map((c) => ({ value: c, label: countryLabel(c) }))} />
                        </Field>
                      </div>

                      <div className="ck-row">
                        <Field label={t('checkout:fields.phoneNumber', 'Phone number')} req err={errors['priv.phone']} ok={phoneOk(priv.phone)}
                          hint={t('checkout:fields.phoneFormatHint', 'International format, e.g. +32 475 12 34 56')}>
                          <input className="ck-input" type="tel" value={priv.phone} onChange={(e) => setP('phone')(e.target.value)} placeholder="+32475123456" maxLength={30} />
                        </Field>
                        <Field label={t('checkout:fields.emailAddress', 'Email address')} req err={errors['priv.email']}
                          ok={emailOk(priv.email) && (isAuthenticated || emailTaken === false)}
                          hint={isAuthenticated ? t('checkout:fields.emailFromAccount', 'The email address of your account, so this booking shows up there.') : undefined}>
                          <input className="ck-input" type="email" value={priv.email}
                            onChange={(e) => setP('email')(e.target.value)}
                            onBlur={(e) => checkEmail(e.target.value)}
                            readOnly={isAuthenticated} aria-readonly={isAuthenticated || undefined}
                            placeholder="john@example.com" />
                        </Field>
                      </div>

                      {/* This address already has a login. Said once, plainly, with the two
                          things that actually help — and nothing about the account itself:
                          not the name on it, not when it was made. Whoever typed the address
                          learns only what they would learn by trying to sign in. */}
                      {emailTaken === true && !isAuthenticated && (
                        <div className="ck-email-known" role="status">
                          <span className="ck-email-known-ico">{ICON.user}</span>
                          <div className="ck-email-known-text">
                            <b>{t('checkout:email.accountExists', 'An account already exists with this email address.')}</b>
                            <span>{t('checkout:email.logInToContinue', 'Please log in to continue — we\'ll bring your details into this booking.')}</span>
                          </div>
                          <div className="ck-email-known-btns">
                            <button type="button" className="ck-email-login" onClick={() => openSignIn({ email: priv.email })}>
                              {t('checkout:email.logIn', 'Log in')}
                            </button>
                            <button type="button" className="ck-email-forgot" onClick={() => openSignIn({ mode: 'forgot', email: priv.email })}>
                              {t('checkout:email.forgotPassword', 'Forgot your password?')}
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Someone to call who is NOT on the trip. Required, because the moment
                          it is needed is the moment nobody has time to look for it. */}
                      <Field label={t('checkout:fields.emergencyPhone', 'Emergency contact phone number')} req
                        err={errors['priv.emergencyPhone']} ok={phoneOk(priv.emergencyPhone)}
                        hint={t('checkout:fields.emergencyPhoneHint', 'Someone we can reach who is not travelling with you')}>
                        <input className="ck-input" type="tel" value={priv.emergencyPhone}
                          onChange={(e) => setP('emergencyPhone')(e.target.value)}
                          placeholder="+32476987654" maxLength={30} />
                      </Field>
                    </div>
                  </section>

                  {/* travellers */}
                  <section className="ck-card ck-reveal">
                    <div className="ck-card-head">
                      <div className="ck-ico">{ICON.users}</div>
                      <div className="ck-card-titles">
                        <h2 className="ck-card-title hd">{t('checkout:travellers.title', 'Travellers')} <span className="ck-count-badge">{pax}</span></h2>
                        <p className="ck-card-sub">{t('checkout:travellers.sub', 'Enter names exactly as they appear in the passport')}</p>
                      </div>
                    </div>

                    {travellers.map((trav, i) => {
                      const at = trav.dateOfBirth ? ageType(trav.dateOfBirth) : null;
                      return (
                        <div className="ck-trav" key={i} style={{ animationDelay: `${i * 0.07}s` }}>
                          {/* The heading names the person as they will appear on the ticket —
                              "Traveller 2 — Mr Ilhan Vanli" — so a party of four never becomes
                              four identical blocks of fields. The courtesy title comes from the
                              gender rather than from a fourth dropdown nobody wants to fill. */}
                          <div className="ck-trav-head">
                            <div className="ck-trav-name hd">
                              {t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })}
                              {(trav.firstName || trav.lastName) && (
                                <span className="ck-trav-who"> — {[titleFor(trav.gender), trav.firstName, trav.lastName].filter(Boolean).join(' ')}</span>
                              )}
                            </div>
                            {i === 0 && <span className="ck-lead-badge">{ICON.sparkle} {t('checkout:travellers.lead', 'Lead')}</span>}
                            {at && <span className={`ck-age-badge ${at.code.toLowerCase()}`} key={at.code}>{at.label}</span>}
                          </div>

                          {/* Only on traveller 1. While it is ticked this row and the booker card
                              are one person: type in either, both move. Unticking separates them
                              — the two are the same person by default, not by assumption. */}
                          {i === 0 && (
                            <label className={`ck-biz ck-leadbook${leadIsBooker ? ' on' : ''}`}>
                              <input type="checkbox" checked={leadIsBooker}
                                onChange={(e) => joinLeadAndBooker(e.target.checked)} />
                              <span className="ck-biz-box">{leadIsBooker && ICON.check}</span>
                              <span className="ck-biz-text">
                                <b>{t('checkout:travellers.alsoLeadBooker', 'This traveller is also the lead booker')}</b>
                                <span>{t('checkout:travellers.alsoLeadBookerHint', 'Name, gender, date of birth and nationality are shared with the lead booker section — fill in either one.')}</span>
                              </span>
                            </label>
                          )}

                          {/* Labels ABOVE the field here, not inside it. A boxed label is fine
                              over one input; over three side-by-side date lists it collides
                              with the first one and the row stops reading as a single date.
                              The tick sits OUTSIDE the control, in a column of its own, so
                              nothing shifts sideways when it appears. */}
                          <div className="ck-tvf-grid">
                            <div className={`ck-tvf ck-tvf-full${errors[`t${i}.gender`] ? ' ck-err' : ''}`}>
                              <label className="ck-tvf-label">{t('checkout:fields.gender', 'Gender')} <span className="ck-req">*</span></label>
                              <GenderPick name={`ck-gender-${i}`} value={trav.gender} onChange={setT(i, 'gender')} />
                              {errors[`t${i}.gender`] && <div className="ck-errmsg">{errors[`t${i}.gender`]}</div>}
                            </div>

                            <TravField label={t('checkout:fields.firstName', 'First name')} req err={errors[`t${i}.firstName`]} ok={!!trav.firstName.trim()}>
                              <input className="ck-input" value={trav.firstName} onChange={(e) => setT(i, 'firstName')(e.target.value)} placeholder={t('checkout:fields.asInPassport', 'As in passport')} maxLength={100} />
                            </TravField>
                            <TravField label={t('checkout:fields.lastName', 'Last name')} req err={errors[`t${i}.lastName`]} ok={!!trav.lastName.trim()}>
                              <input className="ck-input" value={trav.lastName} onChange={(e) => setT(i, 'lastName')(e.target.value)} placeholder={t('checkout:fields.asInPassport', 'As in passport')} maxLength={100} />
                            </TravField>

                            {/* A child whose date of birth came from the search opens READ-ONLY.
                                That date is what the stay and the fare were priced on, so it is
                                not a field to be casually retyped — but it is also the one thing
                                a traveller might genuinely need to fix, so there is a way in,
                                behind a warning that says what will happen. */}
                            <TravField label={t('checkout:fields.dateOfBirth', 'Date of birth')} req err={errors[`t${i}.dateOfBirth`]}
                              ok={!trav.dobLocked && !!trav.dateOfBirth}
                              hint={trav.dobLocked ? t('checkout:travellers.dobFromSearch', 'From your search — this set the price')
                                : trav.searchDob ? t('checkout:travellers.dobRecheckHint', 'Changing this re-checks price and availability')
                                : trav.isSearchChild && trav.searchAge != null
                                  ? t('checkout:travellers.pricedAsAge', { age: trav.searchAge, defaultValue: 'Priced as a {{age}}-year-old — another age re-checks the price' })
                                  : undefined}>
                              {trav.dobLocked ? (
                                <div className="ck-dob-lock">
                                  <span className="ck-dob-val">{dmy(trav.dateOfBirth)}</span>
                                  <span className="ck-dob-age">{ageType(trav.dateOfBirth).label}</span>
                                  <button type="button" className="ck-dob-change" onClick={() => setDobPrompt(i)}>
                                    {t('checkout:travellers.change', 'Change')}
                                  </button>
                                </div>
                              ) : (
                                <DateInput className="ck-dateinput" inputClassName="ck-input" value={trav.dateOfBirth}
                                  max={TODAY_ISO} min="1900-01-01" openAt={ADULT_DOB_OPEN_AT}
                                  autoFocus={dobUnlocked === i}
                                  onChange={(iso) => setT(i, 'dateOfBirth')(iso)} />
                              )}
                            </TravField>
                            <TravField label={t('checkout:fields.nationality', 'Nationality')} req err={errors[`t${i}.nationality`]} ok={!!trav.nationality}>
                              <CkSelect label={t('checkout:fields.nationality', 'Nationality')} value={trav.nationality}
                                onChange={(v) => setT(i, 'nationality')(v)}
                                placeholder={t('checkout:fields.selectPlaceholder', 'Select…')}
                                searchPlaceholder={t('checkout:fields.searchNationality', 'Search nationality…')}
                                options={NATIONALITIES.map((n) => ({ value: n, label: nationalityLabel(n) }))} />
                            </TravField>
                          </div>

                          {/* The warning the traveller sees BEFORE the field opens — the whole
                              point is that changing this is not free, and saying so afterwards
                              would be too late. Wording is the client's. */}
                          {dobPrompt === i && (
                            <div className="ck-dob-warn" role="alertdialog" aria-labelledby={`ck-dobw-${i}`}>
                              <div className="ck-dob-warn-head">
                                <span className="ck-dob-warn-ico">{ICON.clock}</span>
                                <p id={`ck-dobw-${i}`}>
                                  {t('checkout:travellers.dobWarning', 'Changing the date of birth may affect the price or availability of your trip. We will check this automatically before you continue.')}
                                </p>
                              </div>
                              <div className="ck-dob-warn-btns">
                                <button type="button" className="ck-dob-keep" onClick={() => setDobPrompt(null)}>
                                  {t('checkout:travellers.keepDate', { date: dmy(trav.searchDob), defaultValue: 'Keep {{date}}' })}
                                </button>
                                <button type="button" className="ck-dob-go" onClick={() => unlockDob(i)}>
                                  {t('checkout:travellers.changeDob', 'Change date of birth')}
                                </button>
                              </div>
                            </div>
                          )}

                        </div>
                      );
                    })}

                    {/* ── what the supplier said about the corrected party ──
                        Every branch of the spec lands here: waiting, unchanged, dearer or
                        cheaper, gone, or unreachable. The traveller stays in the checkout in
                        all of them — nothing sends them back to the search. */}
                    {reprice && (
                      <div className={`ck-rp ck-rp-${reprice.status}`} role="status" aria-live="polite">
                        {reprice.status === 'checking' && (
                          <div className="ck-rp-row">
                            <span className="ck-spin ck-rp-spin" />
                            <div>
                              <b>{t('checkout:reprice.checking', 'Re-checking price and availability…')}</b>
                              <span>{isFlight ? t('checkout:reprice.flightCheckingSub', 'The dates of birth do not match the travellers this fare was quoted for, so we are asking the airline again. You can finish the rest of the form meanwhile.') : t('checkout:reprice.checkingSub', { andAirline: booking.api?.flight ? t('checkout:reprice.andTheAirline', ' and the airline') : '', defaultValue: 'The dates of birth changed, so we are asking the hotel{{andAirline}} again. You can finish the rest of the form meanwhile.' })}</span>
                            </div>
                          </div>
                        )}
                        {(reprice.status === 'same' || reprice.status === 'accepted') && (
                          <div className="ck-rp-row">
                            <span className="ck-rp-ok">{ICON.check}</span>
                            <div>
                              <b>{reprice.status === 'same' ? t('checkout:reprice.unchanged', 'Your price is unchanged') : t('checkout:reprice.accepted', 'New price accepted')}</b>
                              <span>{t('checkout:reprice.confirmedFor', 'Confirmed for the updated traveller details')}{reprice.status === 'accepted' ? ` — ${t('checkout:reprice.total', { amount: money(total), defaultValue: '{{amount}} total' })}` : ''}.</span>
                            </div>
                          </div>
                        )}
                        {reprice.status === 'changed' && (
                          <>
                            <div className="ck-rp-row">
                              <span className="ck-rp-warn">{ICON.clock}</span>
                              <div>
                                <b>{isFlight ? t('checkout:reprice.flightPriceChanged', 'The price or conditions of this flight have changed') : t('checkout:reprice.priceChanged', 'The price for this holiday has changed')}</b>
                                <span>{canRestoreDob
                                  ? t('checkout:reprice.priceChangedSub', 'The updated dates of birth change what the supplier charges. Accept the new price to continue, or put the original date back.')
                                  : t('checkout:reprice.priceChangedCorrectSub', 'The dates of birth change what the supplier charges. Accept the new price to continue, or correct the date of birth above.')}
                                  {reprice.lessBaggage && ` ${t('checkout:reprice.lessBaggage', 'This fare does not include checked baggage.')}`}</span>
                              </div>
                            </div>
                            <div className="ck-rp-prices">
                              <span className="ck-rp-was">{money(repriceTotal(reprice.was))}</span>
                              <span className="ck-rp-arrow">{ICON.arrow}</span>
                              <span className="ck-rp-now">{money(repriceTotal(reprice.now))}</span>
                              <span className={`ck-rp-diff${reprice.now > reprice.was ? ' up' : ' down'}`}>
                                {reprice.now > reprice.was ? '+' : '−'}{money(Math.abs(repriceTotal(reprice.now) - repriceTotal(reprice.was)))}
                              </span>
                            </div>
                            <div className="ck-rp-btns">
                              {canRestoreDob && <button type="button" className="ck-rp-restore" onClick={restoreSearchDob}>{t('checkout:reprice.keepOriginalDate', 'Keep the original date')}</button>}
                              <button type="button" className="ck-rp-accept" onClick={acceptNewPrice}>{t('checkout:reprice.acceptNewPrice', 'Accept the new price')}</button>
                            </div>
                          </>
                        )}
                        {reprice.status === 'unavailable' && (
                          <>
                            <div className="ck-rp-row">
                              <span className="ck-rp-no">{ICON.ban}</span>
                              <div>
                                <b>{t('checkout:reprice.unavailableTitle', 'This trip is not available for the updated traveller details')}</b>
                                <span>
                                  {reprice.reason === 'flight'
                                    ? t('checkout:reprice.noSeats', 'The airline has no seats for this party on these flights.')
                                    : t('checkout:reprice.noRoom', 'The hotel has no room for this party on these dates.')}
                                  {' '}{isFlight ? t('checkout:reprice.correctOrOtherFlight', 'Correct the date of birth above, or choose another flight.')
                                    : canRestoreDob ? t('checkout:reprice.putBackOrChangeDates', 'You can put the original date of birth back, or change your dates on the hotel page.')
                                      : t('checkout:reprice.correctOrChangeDates', 'Correct the date of birth above, or change your dates on the hotel page.')}
                                </span>
                              </div>
                            </div>
                            <div className="ck-rp-btns">
                              {canRestoreDob && <button type="button" className="ck-rp-restore" onClick={restoreSearchDob}>{t('checkout:reprice.putBackOriginalDate', 'Put the original date back')}</button>}
                              <button type="button" className="ck-rp-accept" onClick={() => navigate(-1)}>{isFlight ? t('checkout:reprice.otherFlight', 'Choose another flight') : t('checkout:reprice.changeDates', 'Change dates')}</button>
                            </div>
                          </>
                        )}
                        {reprice.status === 'error' && (
                          <>
                            <div className="ck-rp-row">
                              <span className="ck-rp-warn">{ICON.ban}</span>
                              <div>
                                <b>{reprice.message}</b>
                                <span>{t('checkout:reprice.willNotChargeUnverified', 'We will not take a payment on a price we could not verify. Try again in a moment.')}</span>
                              </div>
                            </div>
                            <div className="ck-rp-btns">
                              {canRestoreDob && <button type="button" className="ck-rp-restore" onClick={restoreSearchDob}>{t('checkout:reprice.putBackOriginalDate', 'Put the original date back')}</button>}
                              <button type="button" className="ck-rp-accept" onClick={() => runReprice(currentAges)}>{t('checkout:reprice.tryAgain', 'Try again')}</button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </section>
                </>
              )}

              {/* ──────── STEP 2 : ADD-ONS ────────
                  Baggage first (it belongs to the flight the traveller just chose), then the
                  transfer, then the two insurance decisions. The client's order. */}
              {step === STEP.ADDONS && hasFlight && bagRates?.enabled !== false && (
                <>
                  {/* A. Personal item — stated, never sold: every fare carries one, and an
                      "add" button next to something already included is a trap.
                      Names and notes of the bags come from the site's own translations, not from
                      the dashboard's pricing labels: those are one English text for both languages,
                      and printed "Personal item" on the Dutch checkout (Levent, batch 5). */}
                  {bagRates?.personalItem?.included !== false && (
                    <BaggageCard
                      icon={ICON.bag}
                      title={t('checkout:baggage.personalItem', 'Personal item')}
                      note={t('checkout:baggage.personalItemNote', 'A small personal item that fits under the seat in front of you.')}
                      hint={t('checkout:baggage.airlineVaries', 'Permitted dimensions and weight vary by airline. Check the website of the airline you are flying with for the correct information.')}
                      legend={<><span className="ck-lg ok">{ICON.check} {t('checkout:baggage.includedInTicket', 'Included in your ticket')}</span></>}>
                      {travellers.map((trav, i) => (
                        <BagTraveller key={i} index={i} name={travellerName(trav)}>
                          {directions.map((d) => (
                            <div className="ck-bagrow" key={d.key}>
                              <span className="ck-bagrow-dir">{d.icon} {d.label}</span>
                              <span className="ck-bagrow-item">{ICON.bag} {t('checkout:baggage.personalItem', 'Personal item')}</span>
                              <span className="ck-bagrow-state"><span className="ck-chip-inc">{t('checkout:baggage.included', 'Included')}</span>{ICON.checkCircle}</span>
                            </div>
                          ))}
                        </BagTraveller>
                      ))}
                    </BaggageCard>
                  )}

                  {/* B. Cabin baggage. Included when the fare states a hand allowance OR when
                      it carries hold baggage — a ticket with a suitcase has a cabin bag, and
                      Airtuerk reports handLuggage as 0 on every option, so reading it
                      literally would sell a bag the traveller already has. An airline that
                      offers extra cabin bags is offered here too, even on an included row. */}
                  {(cabinAddOns.length > 0 || bagKnown) && (
                    <BaggageCard
                      icon={ICON.cabinBag}
                      title={t('checkout:baggage.cabinBaggage', 'Cabin baggage')}
                      note={t('checkout:baggage.cabinBaggageNote', 'A cabin bag that is stored in the overhead compartment.')}
                      hint={t('checkout:baggage.airlineVaries', 'Permitted dimensions and weight vary by airline. Check the website of the airline you are flying with for the correct information.')}
                      legend={<><span className="ck-lg ok">{ICON.check} {t('checkout:baggage.includedInTicket', 'Included in your ticket')}</span><span className="ck-lg add">{ICON.plusCircle} {t('checkout:baggage.availableToAdd', 'Available to add')}</span></>}>
                      {travellers.map((trav, i) => (
                        <BagTraveller key={i} index={i} name={travellerName(trav)}>
                          {directions.map((d) => {
                            const added = !!bags[bagKey(i, d.key)]?.cabin;
                            const price = Number(cabinAddOns[0]?.price) || 0;
                            /* The row counts bags ("2 stuks handbagage") and says "Inbegrepen"
                               ONCE, in the green chip, which also carries what was added:
                               "Inbegrepen + 1 extra". A grey line repeating it under the count
                               said the same thing twice (client, 4 Nov 2026). Only a row with
                               no allowance keeps a grey line, because it has no chip. */
                            const count = (cabinIncluded ? 1 : 0) + (added ? 1 : 0);
                            const main = count > 0
                              ? t('checkout:baggage.cabinPieces', { count, defaultValue_one: '{{count}} cabin bag', defaultValue_other: '{{count}} cabin bags' })
                              : t('checkout:baggage.cabinBaggage', 'Cabin baggage');
                            const sub = cabinIncluded ? null
                              : added ? t('checkout:baggage.extra', 'Extra')
                              : bagKnown ? t('checkout:baggage.notIncluded', 'Not included') : t('checkout:baggage.notConfirmed', 'Not confirmed');
                            return (
                              <div className="ck-bagrow" key={d.key}>
                                <span className="ck-bagrow-dir">{d.icon} {d.label}</span>
                                <BagDesc icon={ICON.cabinBag} main={main} sub={sub} muted={count === 0} />
                                <span className="ck-bagrow-state">
                                  {/* The state, then (separately) whether more can be bought.
                                      An included bag and a second bag are different questions. */}
                                  {cabinIncluded && (
                                    <span className="ck-chip-inc">
                                      {added
                                        ? t('checkout:baggage.includedPlusOneExtra', 'Included + 1 extra')
                                        : t('checkout:baggage.included', 'Included')}
                                    </span>
                                  )}
                                  {added ? (
                                    <>
                                      {/* `ck-chip-added` is the marker the tests read for "a bag was bought here". */}
                                      <span className="ck-chip-added">+ {money(price)}</span>
                                      <span className="ck-bag-sep" aria-hidden="true" />
                                      <button type="button" className="ck-bag-remove"
                                        aria-label={cabinIncluded ? t('checkout:baggage.removeExtraBag', 'Remove extra bag') : t('checkout:baggage.remove', 'Remove')}
                                        onClick={() => setBag(i, d.key, { cabin: false })}>
                                        {BAG_ICON.trash}
                                        <span>{t('checkout:baggage.remove', 'Remove')}</span>
                                      </button>
                                    </>
                                  ) : cabinAddOns.length > 0 ? (
                                    <button type="button" className="ck-bag-add" onClick={() => setBag(i, d.key, { cabin: true })}>
                                      {ICON.plusCircle}
                                      <span>{cabinIncluded ? t('checkout:baggage.extraCabinBaggage', 'Extra cabin bag') : t('checkout:baggage.addCabinBaggage', 'Add cabin baggage')} · {money(price)}</span>
                                    </button>
                                  ) : null}
                                </span>
                              </div>
                            );
                          })}
                        </BagTraveller>
                      ))}
                    </BaggageCard>
                  )}

                  {/* C. Checked baggage — the allowance the fare carries, in the airline's own
                      kilos or pieces, and a weight menu wherever more can be bought: on a leg
                      with none, and on a leg that has some but allows a second bag. */}
                  {(checkedAddOns.length > 0 || bagKnown) && (
                    <BaggageCard
                      icon={ICON.checkedBag}
                      title={t('checkout:baggage.checkedBaggage', 'Checked baggage')}
                      note={t('checkout:baggage.checkedBaggageNote', 'Baggage transported in the aircraft hold.')}
                      legend={<><span className="ck-lg ok">{ICON.check} {t('checkout:baggage.includedInTicket', 'Included in your ticket')}</span><span className="ck-lg add">{ICON.plusCircle} {t('checkout:baggage.availableToAdd', 'Available to add')}</span></>}>
                      {travellers.map((trav, i) => (
                        <BagTraveller key={i} index={i} name={travellerName(trav)}>
                          {directions.map((d) => {
                            const kg = checkedIncludedKg;
                            const pieces = checkedIncludedPieces;
                            const included = checkedIncluded;
                            /* A choice only counts while the airline still sells it: the
                               pricing (extraLines) drops a draft's stale weight the same way,
                               and a row that printed "+ 20 kg" for a bag nobody is charged
                               for would be a lie. The dropped weight stays in `bags` until
                               the next pick overwrites it, which is harmless. */
                            const chosenRow = checkedAddOns.find((r) => Number(r.kg) === Number(bags[bagKey(i, d.key)]?.checked)) || null;
                            const extra = chosenRow ? Number(chosenRow.kg) : 0;
                            /* The row totals the hold allowance ("35 kg ruimbagage"), so the
                               traveller reads what they can pack without adding it up, and the
                               green chip says once what the ticket includes and what was added:
                               "Inbegrepen + 15 kg extra". An airline that counts pieces instead
                               of kilos keeps its pieces in the total ("1 stuk + 15 kg"),
                               because 1 piece + 15 kg is not 16 of anything. */
                            const piecesLabel = t('checkout:baggage.pieces', { count: pieces, defaultValue_one: '{{count}} piece', defaultValue_other: '{{count}} pieces' });
                            let main;
                            let sub;
                            if (included && kg > 0) {
                              main = t('checkout:baggage.checkedTotalKg', { kg: kg + extra, defaultValue: '{{kg}} kg checked baggage' });
                              sub = null;
                            } else if (included) {
                              main = extra
                                ? t('checkout:baggage.checkedPiecesPlusKg', { pieces: piecesLabel, kg: extra, defaultValue: '{{pieces}} + {{kg}} kg checked baggage' })
                                : t('checkout:baggage.checkedPiecesTotal', { pieces: piecesLabel, defaultValue: '{{pieces}} checked baggage' });
                              sub = null;
                            } else if (extra) {
                              main = t('checkout:baggage.checkedTotalKg', { kg: extra, defaultValue: '{{kg}} kg checked baggage' });
                              sub = t('checkout:baggage.extra', 'Extra');
                            } else {
                              main = t('checkout:baggage.checkedBaggage', 'Checked baggage');
                              sub = bagKnown ? t('checkout:baggage.notIncluded', 'Not included') : t('checkout:baggage.notConfirmed', 'Not confirmed');
                            }
                            return (
                              <div className="ck-bagrow" key={d.key}>
                                <span className="ck-bagrow-dir">{d.icon} {d.label}</span>
                                <BagDesc icon={ICON.checkedBag} main={main} sub={sub} muted={!included && !extra} />
                                <span className="ck-bagrow-state">
                                  {/* What the ticket carries, then (separately) what can be
                                      added. An included allowance does not end the question:
                                      a traveller with 20 kg may still want a second bag, and
                                      the airline (or our table) may sell one. */}
                                  {included && (
                                    <span className="ck-chip-inc">
                                      {extra
                                        ? t('checkout:baggage.includedPlusExtraKgChip', { kg: extra, defaultValue: 'Included + {{kg}} kg extra' })
                                        : t('checkout:baggage.included', 'Included')}
                                    </span>
                                  )}
                                  {chosenRow ? (
                                    <>
                                      <span className="ck-chip-added">+ {money(chosenRow.price)}</span>
                                      <span className="ck-bag-sep" aria-hidden="true" />
                                      <button type="button" className="ck-bag-remove"
                                        aria-label={included ? t('checkout:baggage.removeExtraChecked', 'Remove extra checked baggage') : t('checkout:baggage.remove', 'Remove')}
                                        onClick={() => setBag(i, d.key, { checked: null })}>
                                        {BAG_ICON.trash}
                                        <span>{t('checkout:baggage.remove', 'Remove')}</span>
                                      </button>
                                    </>
                                  ) : checkedAddOns.length > 0 ? (
                                    <BagMenu
                                      label={included ? t('checkout:baggage.addMoreBaggage', 'Add more baggage') : t('checkout:baggage.addCheckedBaggage', 'Add checked baggage')}
                                      ariaLabel={t('checkout:baggage.addCheckedAria', { number: i + 1, direction: d.label.toLowerCase(), defaultValue: 'Add checked baggage for traveller {{number}}, {{direction}}' })}
                                      options={checkedAddOns}
                                      money={money}
                                      onPick={(weight) => setBag(i, d.key, { checked: weight })} />
                                  ) : null}
                                </span>
                              </div>
                            );
                          })}
                        </BagTraveller>
                      ))}
                    </BaggageCard>
                  )}
                </>
              )}

              {/* No transfer through SUNSKY for this trip, whatever the reason (hotel only, no
                  supplier offer for the hotel or the date, the search failing): one fixed
                  explanation instead of an empty choice (Levent, 21 Nov 2026). */}
              {step === STEP.ADDONS && transferUnavailable && (
                <section className="ck-card ck-reveal ck-tr-none" data-testid="transfer-unavailable">
                  <div className="ck-card-head">
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:transfer.airportTransfer', 'Airport transfer')}</h2>
                    </div>
                  </div>
                  <div className="ck-tr-none-box">
                    <span className="ck-tr-none-ico">{ICON.van}</span>
                    <div className="ck-tr-none-text">
                      <b>{t('checkout:transfer.notViaSunsky', 'No transfer available through SUNSKY')}</b>
                      <p>{t('checkout:transfer.notViaSunskyText', 'For this trip you cannot add a separate airport transfer through SUNSKY. If you need transport to your accommodation, you can arrange this yourself. Check the important hotel information for any additional transfer requirements, costs and instructions from the accommodation.')}</p>
                    </div>
                  </div>
                </section>
              )}

              {step === STEP.ADDONS && wantsTransfer && !transferUnavailable && (
                /* The airport transfer. One choice for everyone in the booking — the vehicle
                   carries the party, so it is priced per vehicle and never per traveller.
                   "No transfer" is the default: an opt-in extra that arrives pre-selected is
                   a charge nobody agreed to. */
                <section className="ck-card ck-reveal">
                  <div className="ck-card-head">
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:transfer.chooseYourTransfer', 'Choose your transfer')}</h2>
                      <p className="ck-card-sub">{t('checkout:transfer.selectOneOption', 'Select one transfer option for all travellers.')}</p>
                    </div>
                  </div>
                  <div className="ck-bagkind">
                    <span className="ck-bagkind-ico">{ICON.van}</span>
                    <div className="ck-bagkind-text">
                      <b>{t('checkout:transfer.airportTransfer', 'Airport transfer')}</b>
                      <span>
                        {t('checkout:transfer.fromAirportTo', { destination: transferFrom, hotel: booking.hotelName, defaultValue: 'From {{destination}} airport to {{hotel}}' })}
                        {transfers?.pickupISO && arrivalISO ? ` — ${t('checkout:transfer.pickupTimed', { time: transfers.pickupISO.slice(11, 16), defaultValue: 'pickup ~{{time}}, timed to your arrival' })}` : ''}
                      </span>
                      <span className="ck-kind-chips">
                        <span className="ck-kind-chip">{ICON.users} {t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}</span>
                        <span className="ck-kind-chip">{ICON.check} {t('checkout:transfer.arrivalTransfer', 'Arrival transfer')}</span>
                      </span>
                    </div>
                  </div>

                  {transfers?.loading ? (
                    <div className="ck-tr-wait"><span className="ck-spin" /> {t('checkout:transfer.checkingPrices', 'Checking transfer prices…')}</div>
                  ) : transfers?.services?.length ? (
                    <div className="ck-tr-list">
                      {transferOptions.slice(0, 5).map((opt, ti) => (
                        <button type="button" key={opt.id}
                          className={`ck-tr${transferPick === ti ? ' act' : ''}`}
                          onClick={() => setTransferPick(ti)}>
                          <span className="ck-tr-radio">{transferPick === ti && <i />}</span>
                          <span className="ck-tr-main">
                            <span className="ck-tr-name hd">
                              {opt.lead.vehicle || t('checkout:transfer.transfer', 'Transfer')}
                              {/* Two shuttles at two prices are two products, and the category
                                  is the only thing that says which is which. Without it the
                                  rows read as the same transfer listed twice. */}
                              {opt.lead.category && <span className="ck-tr-cat">{opt.lead.category}</span>}
                              <em>{opt.lead.transferType === 'SHARED' ? t('checkout:transfer.shared', 'Shared') : t('checkout:transfer.private', 'Private')}</em>
                            </span>
                            <span className="ck-tr-sub">
                              {opt.lead.pickup?.from || t('checkout:transfer.destinationAirport', { destination: transferFrom, defaultValue: '{{destination}} Airport' })} → {opt.lead.pickup?.to || booking.hotelName}
                              {opt.lead.maxPax ? ` · ${t('checkout:transfer.upToPassengers', { count: opt.lead.maxPax, defaultValue: 'up to {{count}} passengers' })}` : ''}
                            </span>
                            {/* What the price buys, named leg by leg. A return that is not
                                offered says so here rather than being discovered later. */}
                            <span className="ck-tr-legs">
                              {opt.arrival && <span className="ck-tr-leg">{ICON.check} {t('checkout:transfer.legArrival', 'Airport → hotel')}</span>}
                              {opt.departure
                                ? <span className="ck-tr-leg">{ICON.check} {t('checkout:transfer.legReturn', 'Hotel → airport')}</span>
                                : <span className="ck-tr-leg off">{t('checkout:transfer.arrivalOnly', 'Arrival only — no return offered')}</span>}
                            </span>
                          </span>
                          <span className="ck-tr-price">
                            <small>{opt.roundTrip ? t('checkout:transfer.returnTotal', 'return, total') : t('checkout:transfer.total', 'total')}</small>{money(extraLine(Number(opt.price) || 0))}
                          </span>
                        </button>
                      ))}
                      <button type="button" className={`ck-tr${transferPick === -1 ? ' act' : ''}`}
                        onClick={() => setTransferPick(-1)}>
                        <span className="ck-tr-radio">{transferPick === -1 && <i />}</span>
                        <span className="ck-tr-main">
                          <span className="ck-tr-name hd">{t('checkout:transfer.noTransfer', 'No transfer')}</span>
                          <span className="ck-tr-sub">{t('checkout:transfer.ownWayToHotel', 'I\'ll arrange my own way to the hotel')}</span>
                        </span>
                        <span className="ck-tr-price"><small>{t('checkout:transfer.total', 'total')}</small>{money(0)}</span>
                      </button>
                      <p className="ck-tr-note">{ICON.check} {transferOptions.some((o) => o.roundTrip)
                        ? t('checkout:transfer.pricesReturnWholeParty', 'Prices are for the whole party and cover both the airport pickup on arrival and the return to the airport.')
                        : t('checkout:transfer.pricesForWholeParty', 'Prices are for the whole party and cover the airport pickup on arrival day.')}</p>
                    </div>
                  ) : null}
                </section>
              )}

              {/* D. Cancellation insurance — ONE decision for the booking. If one traveller
                  cancels the holiday, the holiday is cancelled, so it is not a per-person
                  choice; the client's screen says exactly that and so does this. */}
              {step === STEP.ADDONS && cancelOption && (
                <section className="ck-card ck-reveal">
                  <div className="ck-card-head">
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:insurance.cancellationTitle', 'Cancellation insurance')}</h2>
                      <p className="ck-card-sub">{t('checkout:insurance.cancellationSub', 'Choose whether you would like cancellation insurance for all travellers.')}</p>
                    </div>
                  </div>
                  <div className="ck-bagkind">
                    <span className="ck-bagkind-ico">{ICON.shield}</span>
                    <div className="ck-bagkind-text">
                      <b>{t('checkout:insurance.protectYourTrip', 'Protect your trip')}</b>
                      <span>{t('checkout:insurance.oneSelectionForAll', 'One selection applies to all travellers in this booking.')}</span>
                      <span className="ck-kind-chips">
                        <span className="ck-kind-chip">{ICON.users} {t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}</span>
                      </span>
                    </div>
                  </div>

                  <div className="ck-tr-list">
                    <button type="button" className={`ck-tr${cancelIns === true ? ' act' : ''}`}
                      onClick={() => setCancelIns(true)}>
                      <span className="ck-tr-radio">{cancelIns === true && <i />}</span>
                      <span className="ck-tr-main">
                        <span className="ck-tr-name hd">{insName(cancelOption)}</span>
                        <span className="ck-tr-sub">{t('checkout:insurance.cancellationForAll', 'Cancellation insurance for all travellers')}</span>
                        {cancelOption.provider && <span className="ck-ins-by">{t('checkout:insurance.providedBy', { provider: cancelOption.provider, defaultValue: 'Provided by {{provider}}' })}</span>}
                      </span>
                      <span className="ck-tr-price">
                        <small>{t('checkout:transfer.total', 'total')}</small>
                        {money(extraLine(priceInsurance(cancelOption, { pax, nights: insuranceDays, baseSubtotal: insuranceBase })))}
                      </span>
                    </button>
                    <button type="button" className={`ck-tr${cancelIns === false ? ' act' : ''}`}
                      onClick={() => setCancelIns(false)}>
                      <span className="ck-tr-radio">{cancelIns === false && <i />}</span>
                      <span className="ck-tr-main">
                        <span className="ck-tr-name hd">{t('checkout:insurance.noCancellation', 'No cancellation insurance')}</span>
                        <span className="ck-tr-sub">{t('checkout:insurance.continueWithoutCancellation', 'Continue without cancellation cover')}</span>
                      </span>
                      <span className="ck-tr-price"><small>{t('checkout:transfer.total', 'total')}</small>{money(0)}</span>
                    </button>
                  </div>

                  {cancelOption.provider && (
                    <div className="ck-ins-legal">
                      {ICON.shield}
                      <p>
                        {t('checkout:insurance.intermediaryNoticeCancel', { provider: cancelOption.provider, defaultValue: "SUNSKY offers this cancellation insurance as an exempt ancillary insurance intermediary, in cooperation with {{provider}}. For information about the cover, exclusions and conditions, please consult the insurance documents of {{provider}}." })}
                        {/* The conditions themselves. A notice that points at documents and
                            then does not hand them over is the half that matters missing — so
                            the link shows when one is configured, and never as dead text. */}
                        {cancelOption.termsUrl && (
                          <>
                            {' '}
                            <a className="ck-ins-terms" href={cancelOption.termsUrl} target="_blank" rel="noopener noreferrer">
                              {t('checkout:insurance.viewCover', 'View the cover and policy conditions')}
                            </a>
                          </>
                        )}
                        {(insuranceDocs.CANCELLATION || []).map((d, i) => (
                          <Fragment key={d.versionId || d.documentId}>{i ? ' · ' : ' '}<DocLink doc={d} /></Fragment>
                        ))}
                      </p>
                    </div>
                  )}
                </section>
              )}

              {/* E. Travel insurance — PER TRAVELLER, because it insures a person: one of a
                  party may already be covered by a card or by a policy of their own. */}
              {step === STEP.ADDONS && travelOption && (
                <section className="ck-card ck-reveal">
                  <div className="ck-card-head">
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:insurance.travelTitle', 'Travel insurance')}</h2>
                      <p className="ck-card-sub">{t('checkout:insurance.travelSub', 'Choose travel insurance separately for each traveller.')}</p>
                    </div>
                  </div>
                  <div className="ck-bagkind">
                    <span className="ck-bagkind-ico">{ICON.umbrella}</span>
                    <div className="ck-bagkind-text">
                      <b>{insName(travelOption)}</b>
                      <span>{t('checkout:insurance.travelDesc', 'Travel insurance per traveller per day')}</span>
                      <span className="ck-kind-chips">
                        {/* The days the cover is CHARGED for, not the hotel nights. A one-way
                            flight has no nights, and "0 reisdagen" beside a EUR 4 total read
                            as a bug even though the price was right. */}
                        <span className="ck-kind-chip">{ICON.cal} {t('checkout:duration.travelDays', { count: insuredDays(insuranceDays), defaultValue_one: '{{count}} travel day', defaultValue_other: '{{count}} travel days' })}</span>
                        <span className="ck-kind-chip">{ICON.shieldCheck} {insBasis(travelOption)}</span>
                      </span>
                      <span className="ck-kind-note">{t('checkout:insurance.eachTravellerDifferentChoice', 'Each traveller can make a different choice.')}</span>
                    </div>
                  </div>

                  {travellers.map((trav, i) => {
                    const each = priceInsurance(travelOption, { pax: 1, nights: insuranceDays, baseSubtotal: insuranceBase });
                    return (
                      <div className="ck-bagtrav" key={i}>
                        <div className="ck-bagtrav-head">
                          <span className="ck-bagtrav-n">{i + 1}</span>
                          <span className="ck-bagtrav-name hd">
                            {t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })}{travellerName(trav) ? <span className="ck-trav-who"> — {travellerName(trav)}</span> : null}
                          </span>
                        </div>
                        <div className="ck-tr-list">
                          <button type="button" className={`ck-tr${travelIns[i] === true ? ' act' : ''}`}
                            onClick={() => setTravelIns((v) => ({ ...v, [i]: true }))}>
                            <span className="ck-tr-radio">{travelIns[i] === true && <i />}</span>
                            <span className="ck-tr-main">
                              <span className="ck-tr-name hd">{insName(travelOption)}</span>
                              <span className="ck-tr-sub">{insBasis(travelOption)} × {t('checkout:duration.days', { count: insuredDays(insuranceDays), defaultValue_one: '{{count}} day', defaultValue_other: '{{count}} days' })}</span>
                              {travelOption.provider && <span className="ck-ins-by">{t('checkout:insurance.providedBy', { provider: travelOption.provider, defaultValue: 'Provided by {{provider}}' })}</span>}
                            </span>
                            <span className="ck-tr-price"><small>{t('checkout:transfer.total', 'total')}</small>{money(each)}</span>
                          </button>
                          <button type="button" className={`ck-tr${travelIns[i] !== true ? ' act' : ''}`}
                            onClick={() => setTravelIns((v) => ({ ...v, [i]: false }))}>
                            <span className="ck-tr-radio">{travelIns[i] !== true && <i />}</span>
                            <span className="ck-tr-main">
                              <span className="ck-tr-name hd">{t('checkout:insurance.noTravel', 'No travel insurance')}</span>
                              <span className="ck-tr-sub">{t('checkout:insurance.continueWithoutTravel', 'Continue without travel insurance')}</span>
                            </span>
                            <span className="ck-tr-price"><small>{t('checkout:transfer.total', 'total')}</small>{money(0)}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {travelOption.provider && (
                    <div className="ck-ins-legal">
                      {ICON.shield}
                      <p>
                        {t('checkout:insurance.intermediaryNoticeTravel', { provider: travelOption.provider, defaultValue: "SUNSKY offers this travel insurance as an exempt ancillary insurance intermediary, in cooperation with {{provider}}. For information about the cover, exclusions and conditions, please consult the insurance documents of {{provider}}." })}
                        {/* The conditions themselves. A notice that points at documents and
                            then does not hand them over is the half that matters missing — so
                            the link shows when one is configured, and never as dead text. */}
                        {travelOption.termsUrl && (
                          <>
                            {' '}
                            <a className="ck-ins-terms" href={travelOption.termsUrl} target="_blank" rel="noopener noreferrer">
                              {t('checkout:insurance.viewCover', 'View the cover and policy conditions')}
                            </a>
                          </>
                        )}
                        {(insuranceDocs.ASSISTANCE || []).map((d, i) => (
                          <Fragment key={d.versionId || d.documentId}>{i ? ' · ' : ' '}<DocLink doc={d} /></Fragment>
                        ))}
                      </p>
                    </div>
                  )}
                </section>
              )}


              {/* ──────── SPECIAL REQUESTS FOR THE STAY ────────
                  A wish, not a purchase: free of charge, never priced, and never a promise.
                  It travels to the accommodation with the reservation, but whether the hotel
                  can honour it is theirs to answer on the day — which is why availability is
                  named twice here rather than once. */}
              {step === STEP.ADDONS && !isFlight && (
                <section className={`ck-card ck-reveal ck-wish${wishOn ? '' : ' ck-yn-closed'}`}>
                  <div className="ck-bagkind">
                    <span className="ck-bagkind-ico">{ICON.chat}</span>
                    <div className="ck-bagkind-text">
                      <b>
                        {t('checkout:wishes.title', 'Special requests for your stay')}
                        <span className="ck-opt">{t('checkout:wishes.optional', 'Optional')}</span>
                      </b>
                      <span>{t('checkout:wishes.question', 'Do you have special requests you would like to pass on to the accommodation?')}</span>
                      <YesNo value={wishOn} onChange={setWishOn} label={t('checkout:wishes.question', 'Do you have special requests you would like to pass on to the accommodation?')} />
                    </div>
                  </div>
                  {wishOn && (
                  <div className="ck-yn-body">
                  <p className="ck-yn-lead">{t('checkout:wishes.letUsKnow', 'Let us know your special requests. We will pass them on to the accommodation.')}</p>
                  <textarea className="ck-area" rows={3} maxLength={WISH_MAX}
                    placeholder={t('checkout:wishes.placeholder', 'For example: a quiet room, rooms next to each other, or a high floor.')}
                    value={hotelWish}
                    onChange={(e) => setHotelWish(e.target.value.slice(0, WISH_MAX))} />
                  <div className="ck-area-foot">
                    <span>{t('checkout:wishes.maxChars', { count: WISH_MAX, defaultValue: 'Maximum {{count}} characters' })}</span>
                    <span>{hotelWish.length}/{WISH_MAX}</span>
                  </div>
                  <div className="ck-ins-legal ck-wish-note">
                    {ICON.infoCircle}
                    <p>{t('checkout:wishes.passedOn', 'We pass your requests on to the accommodation. Whether they can be carried out depends on availability and cannot be guaranteed.')}</p>
                  </div>
                  </div>
                  )}
                </section>
              )}

              {/* ──────── MESSAGE TO SUNSKY ────────
                  Addressed to us, never to the hotel — the two are kept apart on purpose, so
                  a request for wheelchair assistance does not travel to an accommodation that
                  can neither act on it nor confirm it. Assistance names the traveller it is
                  for, because "someone in the party needs help boarding" is not something an
                  airline can act on. */}
              {step === STEP.ADDONS && (
                <section className={`ck-card ck-reveal ck-note${noteOn ? '' : ' ck-yn-closed'}`}>
                  <div className="ck-bagkind">
                    <span className="ck-bagkind-ico">{ICON.lifebuoy}</span>
                    <div className="ck-bagkind-text">
                      <b>
                        {t('checkout:note.title', 'Message to SUNSKY')}
                        <span className="ck-opt">{t('checkout:wishes.optional', 'Optional')}</span>
                      </b>
                      <span>{t('checkout:note.intro', 'Do you have a question, a particular wish or do you need extra help during your trip? Let us know and our team will help you further.')}</span>
                    </div>
                  </div>

                  <div className="ck-sub-label ck-yn-q">{t('checkout:note.question', 'Would you like to send a question, remark or request to SUNSKY?')}</div>
                  <YesNo wide value={noteOn} onChange={setNoteOn} label={t('checkout:note.question', 'Would you like to send a question, remark or request to SUNSKY?')} />
                  {noteOn && (
                  <div className="ck-yn-body">
                  <div className="ck-sub-label">{t('checkout:note.whatAbout', 'What is your message about?')}</div>
                  <div className="ck-tr-list ck-note-kinds">
                    {NOTE_KINDS.map((k) => (
                      <button type="button" key={k.id}
                        className={`ck-tr${noteKind === k.id ? ' act' : ''}`}
                        onClick={() => setNoteKind(k.id)}>
                        <span className="ck-tr-radio">{noteKind === k.id && <i />}</span>
                        <span className="ck-tr-main">
                          <span className="ck-tr-name hd">{t(`checkout:note.kind.${k.id}.name`, k.name)}</span>
                          <span className="ck-tr-sub">{t(`checkout:note.kind.${k.id}.example`, k.example)}</span>
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Only assistance asks WHO. A general question is about the booking. */}
                  {noteKind === 'assistance' && (
                    <div className="ck-note-who">
                      <div>
                        <div className="ck-sub-label">{t('checkout:note.forWhichTraveller', 'For which traveller?')}</div>
                        <div className="ck-note-picks">
                          {travellers.map((trav, i) => (
                            <label key={i} className={`ck-biz ck-note-pick${noteFor.includes(i) ? ' on' : ''}`}>
                              <input type="checkbox" checked={noteFor.includes(i)}
                                onChange={(e) => setNoteFor((cur) => (e.target.checked
                                  ? [...cur, i].sort((a, b) => a - b)
                                  : cur.filter((n) => n !== i)))} />
                              <span className="ck-biz-box">{noteFor.includes(i) && ICON.check}</span>
                              <span className="ck-biz-text">
                                <b>{travellerName(trav) || t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })}</b>
                              </span>
                            </label>
                          ))}
                        </div>
                      </div>
                      <div className="ck-ins-legal ck-note-hint">
                        {ICON.infoCircle}
                        <p>{t('checkout:note.assistanceHint', 'For example wheelchair assistance at the airport or support with boarding. SUNSKY will contact you when more information is needed.')}</p>
                      </div>
                    </div>
                  )}

                  <div className="ck-sub-label">{t('checkout:note.yourMessage', 'Your message')}</div>
                  <textarea className="ck-area" rows={4} maxLength={NOTE_MAX}
                    placeholder={t('checkout:note.placeholder', 'Write your question, remark or request to SUNSKY here.')}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value.slice(0, NOTE_MAX))} />
                  <div className="ck-area-foot">
                    <span />
                    <span>{noteText.length}/{NOTE_MAX} {t('checkout:note.chars', 'characters')}</span>
                  </div>
                  <div className="ck-ins-legal ck-wish-note">
                    {ICON.infoCircle}
                    <p>
                      {t('checkout:note.weRead', 'We read your message and contact you if anything needs arranging.')}{' '}
                      {t('checkout:note.onlyConfirmed', 'Requested services are only confirmed once SUNSKY or the service provider responsible has confirmed them.')}
                    </p>
                  </div>
                  </div>
                  )}
                </section>
              )}

              {/* ──────── STEP : SUPPORT PACKAGE ────────
                  Support spec v1.0 §3 and §5, drawn to the client's two designs (18 Nov 2026):
                  SupportStep.jsx. Every word on the cards is dashboard configuration; the server
                  prices the chosen level itself. */}
              {step === STEP.SUPPORT && (
                <SupportStep
                  product={supportProduct}
                  levels={supportLevels}
                  loaded={supportLoaded}
                  pickedCode={supportCode}
                  onPick={setSupportCode}
                  pax={pax}
                  money={money}
                  t={t}
                />
              )}

              {/* ──────── STEP : CHECK YOUR BOOKING ────────
                  The last read before the card comes out, and the only screen that holds the
                  whole booking at once. Deliberately plain: no photographs, no prices, no
                  edit buttons. Prices live in the summary beside it, and a change is made
                  where it was made the first time — a second way to edit the same field is a
                  second way for the two to disagree.

                  Every section is built from the booking itself, and the optional ones are
                  absent rather than empty: a heading over "—" reads as something missing. */}
              {step === STEP.REVIEW && (
                <section className="ck-card ck-reveal ck-rv">
                  <div className="ck-card-head">
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:review.title', 'Check your booking')}</h2>
                      <p className="ck-card-sub">{t('checkout:review.sub', 'Check all the details of your trip below before you pay.')}</p>
                    </div>
                  </div>

                  {tripDescription}
                  {/* Before anything is accepted (BE-018 Rev 1.2); a loose flight or transfer has its own terms. */}
                  {booking.room && <NoCoolingOff className="ck-cooling" />}

                  {/* §3.5: the official form is in reach before the payment page, not only on it. */}
                  {terms?.travelDocuments?.some((d) => d.documentType === 'STANDARD_INFO_FORM') && (
                    <p className="ck-terms-precontract">
                      {t('checkout:terms.standardInfoBefore', 'Voor deze reis geldt:')}{' '}
                      {terms.travelDocuments.filter((d) => d.documentType === 'STANDARD_INFO_FORM').map((d, i) => (
                        <Fragment key={d.versionId || i}>{i > 0 && ', '}<DocLink doc={d}>{d.label}</DocLink></Fragment>
                      ))}
                    </p>
                  )}

                  {/* who we contact about it */}
                  <div className="ck-rv-sec">
                    <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('contact')}</span>{ICON.mail}
                      <h3 className="ck-rv-t hd">{t('checkout:review.bookingContact', 'Booking contact')}</h3></div>
                    <div className="ck-rv-rows">
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:fields.emailAddress', 'Email address')}</span>
                        <span className="ck-rv-v">{customerEmail || '—'}</span>
                      </div>
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:fields.phoneNumber', 'Phone number')}</span>
                        <span className="ck-rv-v">{contactPhoneShown || '—'}</span>
                      </div>
                    </div>
                  </div>

                  {/* the hotel's own remarks for this rate, in full and open, before payment
                      (Levent, 20 Nov 2026); absent when the supplier sent none */}
                  {/* No information box in the shopping cart ("Controleer je boeking"): Levent, 27 Nov
                      2026, superseding V1.1/V1.2. It is shown on the payment step, before booking. */}
                  {/* No rate comments in the cart either (Levent, 27-28 Nov 2026): they are shown on
                      the payment step, before final booking. */}

                  {/* the stay request, only when there is one */}
                  {wishSent && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('wish')}</span>{ICON.chat}
                        <h3 className="ck-rv-t hd">{t('checkout:wishes.title', 'Special requests for your stay')}</h3>
                        <span className="ck-rv-tag">{t('checkout:wishes.forwarded', 'Forwarded to the accommodation')}</span></div>
                      <p className="ck-rv-quote">{wishSent}</p>
                      <p className="ck-rv-foot">{ICON.infoCircle} {t('checkout:wishes.notGuaranteed', 'Requests depend on availability and cannot be guaranteed.')}</p>
                    </div>
                  )}

                  {/* the message to us, kept apart from the hotel request above */}
                  {noteSent && (
                    <div className="ck-rv-sec">
                      <div className="ck-rv-head"><span className="ck-rv-n">{reviewN('note')}</span>{ICON.lifebuoy}
                        <h3 className="ck-rv-t hd">{t('checkout:note.title', 'Message to SUNSKY')}</h3></div>
                      <div className="ck-rv-rows">
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:note.type', 'Message type')}</span>
                        <span className="ck-rv-v">{t(`checkout:note.kind.${noteKind}.name`, NOTE_KINDS.find((k) => k.id === noteKind)?.name || noteKind)}</span>
                      </div>
                        {noteKind === 'assistance' && noteFor.length > 0 && (
                      <div className="ck-rv-row">
                        <span className="ck-rv-k">{t('checkout:note.forTravellers', 'For which traveller(s)')}</span>
                        <span className="ck-rv-v">{noteFor.map((i) => travellerName(travellers[i]) || t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })).join(', ')}</span>
                      </div>
                        )}
                      </div>
                      <p className="ck-rv-quote">{noteSent}</p>
                      <p className="ck-rv-foot">{ICON.infoCircle} {t('checkout:note.onlyConfirmed', 'Requested services are only confirmed once SUNSKY or the service provider responsible has confirmed them.')}</p>
                    </div>
                  )}
                </section>
              )}


              {/* ──────── STEP 3 : PAYMENT ──────── */}
              {step === STEP.PAYMENT && (
                <section className="ck-card ck-reveal">
                  <div className="ck-card-head">
                    <div className="ck-ico">{ICON.card}</div>
                    <div className="ck-card-titles">
                      <h2 className="ck-card-title hd">{t('checkout:payment.title', 'Payment')}</h2>
                      <p className="ck-card-sub">{t('checkout:payment.sub', 'All transactions are encrypted and processed securely')}</p>
                    </div>
                    <div className="ck-secure-pill">{ICON.lock} {t('checkout:payment.secure', 'Secure')}</div>
                  </div>

                  {/* How much to pay now: shown only when SUNSKY offers a deposit on this trip. */}
                  {depositOffer && (
                    <div className="ck-plan-wrap">
                      <div className="ck-plan-lbl">{t('checkout:deposit.howToPay', 'How would you like to pay?')}</div>
                      <div className="ck-plan" role="radiogroup" aria-label={t('checkout:deposit.howToPay', 'How would you like to pay?')}>
                        <button type="button" role="radio" aria-checked={!usingDeposit}
                          className={`ck-plan-opt${!usingDeposit ? ' act' : ''}`}
                          onClick={() => { setPayPlan('full'); setErrors({}); }}>
                          <span className="ck-plan-radio">{!usingDeposit && <i />}</span>
                          <span className="ck-plan-text">
                            <b>{t('checkout:deposit.payFull', 'Pay in full')}</b>
                            <small>{t('checkout:deposit.payFullSub', 'Nothing left to pay later')}</small>
                          </span>
                          <span className="ck-plan-amt">{totalPending ? calculating : money(total)}</span>
                        </button>
                        <button type="button" role="radio" aria-checked={usingDeposit}
                          className={`ck-plan-opt${usingDeposit ? ' act' : ''}`}
                          onClick={() => { setPayPlan('deposit'); setErrors({}); }}>
                          <span className="ck-plan-radio">{usingDeposit && <i />}</span>
                          <span className="ck-plan-text">
                            <b>{t('checkout:deposit.payDeposit', 'Pay a deposit')}</b>
                            <small>
                              {depositOffer.balanceDueDate
                                ? t('checkout:deposit.payDepositSub', { amount: money(depositOffer.balance), date: dmy(depositOffer.balanceDueDate), defaultValue: '{{amount}} later, by {{date}}' })
                                : t('checkout:deposit.payDepositSubNoDate', { amount: money(depositOffer.balance), defaultValue: '{{amount}} later, before departure' })}
                            </small>
                          </span>
                          <span className="ck-plan-amt">{totalPending ? calculating : money(depositOffer.amount)}<small>{t('checkout:deposit.now', 'now')}</small></span>
                        </button>
                      </div>
                      {usingDeposit && (
                        <p className="ck-plan-note">
                          {ICON.cal}
                          <span>
                            {depositOffer.balanceDueDate
                              ? t('checkout:deposit.note', { amount: money(depositOffer.balance), date: dmy(depositOffer.balanceDueDate), defaultValue: 'The deposit secures your booking. Pay the remaining {{amount}} by {{date}} from My Bookings, signed in with the email address of this booking.' })
                              : t('checkout:deposit.noteNoDate', { amount: money(depositOffer.balance), defaultValue: 'The deposit secures your booking. Pay the remaining {{amount}} before departure from My Bookings, signed in with the email address of this booking.' })}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  <div className="ck-pm-row">
                    {[
                      { id: 'card', label: t('checkout:payment.card', 'Card'), logo: <span className="ck-pm-cards"><i className="v">VISA</i><i className="m"><b /><b /></i></span> },
                      { id: 'ideal', label: t('checkout:payment.ideal', 'iDEAL'), logo: <span className="ck-pm-ideal">iDEAL</span> },
                      { id: 'bancontact', label: t('checkout:payment.bancontact', 'Bancontact'), logo: <span className="ck-pm-bc">B<i>ancontact</i></span> },
                      { id: 'paypal', label: t('checkout:payment.paypal', 'PayPal'), logo: <span className="ck-pm-pp">Pay<i>Pal</i></span> },
                    ].map((m) => (
                      <button key={m.id} className={`ck-pm${payMethod === m.id ? ' act' : ''}`} onClick={() => { setPayMethod(m.id); setErrors({}); }}>
                        {m.logo}
                        <span className="ck-pm-label">{m.label}</span>
                        <span className="ck-pm-radio">{payMethod === m.id && <i />}</span>
                      </button>
                    ))}
                  </div>

                  {payMethod === 'card' && (
                    <div className="ck-cc-zone">
                      {/* animated card preview */}
                      <div className="ck-cc-wrap">
                        <div className={`ck-cc${cvcFocus ? ' flip' : ''}`}>
                          <div className="ck-cc-front">
                            <div className="ck-cc-top">
                              <span className="ck-cc-chip" />
                              <S size={26} sw={1.6}><path d="M5 12.55a11 11 0 0114.08 0" /><path d="M8.53 16.11a6 6 0 016.95 0" /><line x1="12" y1="20" x2="12.01" y2="20" /></S>
                            </div>
                            <div className="ck-cc-num">{stripe ? '•••• •••• •••• ••••' : (card.number || '•••• •••• •••• ••••')}</div>
                            <div className="ck-cc-bottom">
                              <div><small>{t('checkout:card.cardHolder', 'Card holder')}</small><span>{card.name || t('checkout:card.yourName', 'YOUR NAME')}</span></div>
                              <div><small>{t('checkout:card.expires', 'Expires')}</small><span>{stripe ? '••/••' : (card.expiry || 'MM/YY')}</span></div>
                              <div className={`ck-cc-brand ${stripe ? stripeBrand : brand}`}>
                                {(stripe ? stripeBrand : brand) === 'visa' && 'VISA'}
                                {(stripe ? stripeBrand : brand) === 'mastercard' && <span className="ck-mc"><b /><b /></span>}
                                {(stripe ? stripeBrand : brand) === 'amex' && 'AMEX'}
                                {(stripe ? stripeBrand : brand) === 'discover' && 'DISC'}
                              </div>
                            </div>
                          </div>
                          <div className="ck-cc-back">
                            <div className="ck-cc-mag" />
                            <div className="ck-cc-sig"><span>{stripe ? '•••' : (card.cvc || 'CVC')}</span></div>
                            <div className="ck-cc-back-note">{t('checkout:card.cvcHint', 'Your CVC is the 3–4 digit code on the back of your card')}</div>
                          </div>
                        </div>
                      </div>

                      <div className="ck-pay-form">
                        <Field label={t('checkout:fields.cardholderName', 'Cardholder name')} req err={errors['card.name']}>
                          <input className="ck-input" value={card.name} onChange={(e) => { setCard((c) => ({ ...c, name: e.target.value.toUpperCase() })); setErrors((er) => ({ ...er, 'card.name': undefined })); }} placeholder={t('checkout:fields.nameOnCard', 'NAME ON CARD')} />
                        </Field>
                        {stripe ? (
                          <>
                            <Field label={t('checkout:fields.cardNumber', 'Card number')} req err={errors['card.number']}>
                              <div className="ck-input ck-stripe-el">
                                <CardNumberElement options={{ style: STRIPE_ELEMENT_STYLE, showIcon: true }}
                                  onChange={(e) => {
                                    setStripeBrand(e.brand === 'unknown' ? '' : e.brand);
                                    setStripeReady((r) => ({ ...r, number: e.complete }));
                                    setErrors((er) => ({ ...er, 'card.number': e.error ? e.error.message : undefined }));
                                  }} />
                              </div>
                            </Field>
                            <div className="ck-row">
                              <Field label={t('checkout:fields.expiryDate', 'Expiry date')} req err={errors['card.expiry']}>
                                <div className="ck-input ck-stripe-el">
                                  <CardExpiryElement options={{ style: STRIPE_ELEMENT_STYLE }}
                                    onChange={(e) => {
                                      setStripeReady((r) => ({ ...r, expiry: e.complete }));
                                      setErrors((er) => ({ ...er, 'card.expiry': e.error ? e.error.message : undefined }));
                                    }} />
                                </div>
                              </Field>
                              <Field label={t('checkout:fields.cvc', 'CVC')} req err={errors['card.cvc']}>
                                <div className="ck-input ck-stripe-el">
                                  <CardCvcElement options={{ style: STRIPE_ELEMENT_STYLE }}
                                    onFocus={() => setCvcFocus(true)} onBlur={() => setCvcFocus(false)}
                                    onChange={(e) => {
                                      setStripeReady((r) => ({ ...r, cvc: e.complete }));
                                      setErrors((er) => ({ ...er, 'card.cvc': e.error ? e.error.message : undefined }));
                                    }} />
                                </div>
                              </Field>
                            </div>
                          </>
                        ) : (
                          <>
                            <Field label={t('checkout:fields.cardNumber', 'Card number')} req err={errors['card.number']}>
                              <div className="ck-input-ico">
                                <input className="ck-input" inputMode="numeric" value={card.number}
                                  onChange={(e) => { const b = detectBrand(e.target.value); setCard((c) => ({ ...c, number: formatCardNum(e.target.value, b) })); setErrors((er) => ({ ...er, 'card.number': undefined })); }}
                                  placeholder="1234 5678 9012 3456" />
                                <span className="ck-input-brand">{brand ? brand.toUpperCase().slice(0, 4) : ICON.card}</span>
                              </div>
                            </Field>
                            <div className="ck-row">
                              <Field label={t('checkout:fields.expiryDate', 'Expiry date')} req err={errors['card.expiry']}>
                                <input className="ck-input" inputMode="numeric" value={card.expiry}
                                  onChange={(e) => { setCard((c) => ({ ...c, expiry: formatExpiry(e.target.value) })); setErrors((er) => ({ ...er, 'card.expiry': undefined })); }}
                                  placeholder="MM/YY" maxLength={5} />
                              </Field>
                              <Field label={t('checkout:fields.cvc', 'CVC')} req err={errors['card.cvc']}>
                                <input className="ck-input" inputMode="numeric" value={card.cvc}
                                  onFocus={() => setCvcFocus(true)} onBlur={() => setCvcFocus(false)}
                                  onChange={(e) => { setCard((c) => ({ ...c, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })); setErrors((er) => ({ ...er, 'card.cvc': undefined })); }}
                                  placeholder="123" maxLength={4} />
                              </Field>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {payMethod === 'ideal' && (
                    <div className="ck-alt-pay">
                      <Field label={t('checkout:fields.chooseYourBank', 'Choose your bank')} req err={errors.idealBank}>
                        <CkSelect label={t('checkout:fields.chooseYourBank', 'Choose your bank')} value={idealBank}
                          onChange={(v) => { setIdealBank(v); setErrors((er) => ({ ...er, idealBank: undefined })); }}
                          placeholder={t('checkout:fields.selectYourBank', 'Select your bank…')}
                          options={IDEAL_BANKS} />
                      </Field>
                      <div className="ck-redirect-note">{ICON.bank} <span><Trans i18nKey="checkout:payment.redirectToBank" t={t}>After clicking <b>Book and pay</b> you'll be securely redirected to your bank to confirm the payment.</Trans></span></div>
                    </div>
                  )}

                  {(payMethod === 'bancontact' || payMethod === 'paypal') && (
                    <div className="ck-alt-pay">
                      <div className="ck-redirect-note">
                        {ICON.lock} <span>{t('checkout:payment.afterClicking', 'After clicking')} <b>{t('checkout:payment.payWord', 'Book and pay')}</b> {t('checkout:payment.redirectedToProvider', { provider: payMethod === 'paypal' ? 'PayPal' : 'Bancontact', defaultValue: 'you\'ll be securely redirected to {{provider}} to complete your payment.' })}</span>
                      </div>
                    </div>
                  )}

                  <div className="ck-divider" />

                  {/* ── non-refundable accommodation ──
                      Said once on the room card, and again HERE, because this is the last
                      moment it can still be avoided. Scoped deliberately to the accommodation:
                      the flight, the transfer and the insurance have their own terms, and
                      telling someone their whole holiday is non-refundable when only the hotel
                      is would be a worse error than saying nothing. */}
                  {/* The flight ticket's own term, on the last screen before paying (Levent, 23 Dec
                      2026, point 10): information, like the rest of the flight's conditions. */}
                  {hasFlight && (
                    <div className="ck-nr ck-nr-flight">
                      <div className="ck-nr-head">
                        <span className="ck-nr-ico">{ICON.plane}</span>
                        <div>
                          <b>{t('common:ticketTerms.title', 'Cancelling the flight')}</b>
                          <p>{ticketTerms}</p>
                        </div>
                      </div>
                    </div>
                  )}
                  {nonRefundable && (
                    <div className={`ck-nr${errors.nrAccept ? ' ck-err' : ''}`}>
                      <div className="ck-nr-head">
                        <span className="ck-nr-ico">{ICON.ban}</span>
                        <div>
                          <b>{t('checkout:nonRefundable.title', 'Non-refundable accommodation')}</b>
                          <p>{NR_CONSENT.notice()}</p>
                        </div>
                      </div>
                      <div className="ck-nr-check">
                        <Check checked={nrAccept} onChange={(v) => { setNrAccept(v); setErrors((er) => ({ ...er, nrAccept: undefined })); }}>
                          {NR_CONSENT.accept()}
                        </Check>
                        {errors.nrAccept && <div className="ck-errmsg" style={{ marginLeft: 30 }}>{errors.nrAccept}</div>}
                      </div>
                    </div>
                  )}

                  <Check checked={billingSame} onChange={setBillingSame}>
                    {t('checkout:payment.billingAddressSame', 'Billing address is the same as my customer details')}
                  </Check>

                  {/* The hotel's information box and remarks are in "Belangrijke reisinformatie"
                      (Levent, 5 Dec 2026), the dialog the travel acceptance below links to, no
                      longer on the page above it. */}

                  {/* ── Garantie en voorwaarden (checkout T&C spec V1.3) ──
                      Travel information and the documents behind it, ONE mandatory travel
                      acceptance, the Allianz section only when cover was chosen, then privacy and
                      insolvency information. All of it from the server, for this booking. */}
                  <TermsSection
                    terms={terms}
                    loading={termsState.loading}
                    failed={termsState.failed}
                    onRetry={() => setTermsRetry((n) => n + 1)}
                    travelAccepted={travelAccepted}
                    insuranceAccepted={insuranceAccepted}
                    onTravel={acceptTravel}
                    onInsurance={acceptInsurance}
                    errors={{ travel: errors.terms, insurance: errors.termsInsurance }}
                    notice={termsNotice}
                    onOpen={setTermsDialog}
                  />



                  {errors.submit && (
                    <div className="ck-submit-err">{ICON.ban} {errors.submit}</div>
                  )}

                  <div className="ck-secure-row">
                    <span className="ck-stripe-badge">{t('checkout:payment.poweredBy', 'Powered by')} <b>stripe</b></span>
                    <span className="ck-ssl">{ICON.lock} {t('checkout:hero.ssl256', '256-bit SSL encrypted')}</span>
                    <span className="ck-ssl">{ICON.shieldCheck} {t('checkout:payment.pciCompliant', 'PCI-DSS compliant')}</span>
                  </div>
                </section>
              )}

              {/* §10.2: the final booking declaration sits directly above the payment button. */}
              {step === STEP.PAYMENT && <FinalDeclaration terms={terms} onOpen={setTermsDialog} />}
              {step === STEP.PAYMENT && !agree && !paying && terms && !terms.blocked && (
                <p className="ck-terms-hint">{t('checkout:terms.acceptHint', 'Tick the mandatory conditions above to book.')}</p>
              )}

              {/* ──────── NAV BUTTONS ──────── */}
              <div className="ck-navbtns">
                {step > 0
                  ? <button className="ck-back-btn" onClick={back}>{ICON.arrowL} {step === STEP.REVIEW && !showSupportStep ? t('checkout:nav.backToExtras', "Back to extras") : t('checkout:nav.back', 'Back')}</button>
                  : <button className="ck-back-btn" onClick={() => navigate(-1)}>{ICON.arrowL} {isFlight ? t('checkout:nav.backToFlight', 'Back to flight') : isTransfer ? t('checkout:nav.backToTransfers', 'Back to transfers') : t('checkout:nav.backToHotel', 'Back to hotel')}</button>}
                <button className={`ck-next-btn${paying ? ' busy' : ''}${repriceBlocks ? ' held' : ''}`}
                  onClick={ctaAction} disabled={ctaBlocked}>
                  {paying
                    ? <><span className="ck-spin" /> {t('checkout:nav.processingPayment', 'Processing payment…')}</>
                    : repriceBlocks && repriceStatus === 'checking'
                      ? <><span className="ck-spin" /> {ctaLabel}</>
                      : <>{step === STEP.PAYMENT && ICON.lock} {ctaLabel} {step < LAST_STEP && ICON.arrow}</>}
                </button>
              </div>
            </div>
          </div>

          {/* ═══ RIGHT — SUMMARY ═══ */}
          <aside className="ck-aside">
            <div className={`ck-sum${hotelCart ? ' ck-cart' : ''}`}>
              <div className="ck-sum-img">
                {/* A hotel with no photo set arrives with no `img`, and a CDN error hides the
                    <img>; either way the illustrated stand-in sits behind it, so the band is
                    never empty under the hotel name. */}
                {booking.img
                  ? <img src={booking.img} alt={booking.hotelName} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  : null}
                <div className="hotel-fallback-fill"><HotelPhotoFallback variant="tile" seed={booking.hotelCode || booking.hotelName} /></div>
                <div className="ck-sum-imgov" />
                <div className="ck-sum-imgtxt">
                  <div className="ck-sum-stars">{'★'.repeat(Math.min(booking.stars, 5))}</div>
                  <div className="ck-sum-name hd">{booking.hotelName}</div>
                  <div className="ck-sum-loc">{ICON.pin} {booking.loc}</div>
                </div>
              </div>

              <div className="ck-sum-body">
                {hotelCart ? (
                  <>
                    <div className="ck-cart-trip">
                      <b>{[cartPeriod[0] && cartPeriod[1] ? `${cartPeriod[0]} – ${cartPeriod[1]}` : booking.dateLabel,
                        trip ? t('checkout:duration.days', { count: travelDays, defaultValue_one: '{{count}} day', defaultValue_other: '{{count}} days' }) : nightsText].filter(Boolean).join(' · ')}</b>
                      {trip && stayFrom && stayTo && (
                        <span className={`ck-cart-stay${sumOpen ? ' open' : ''}`}>{[`${t('checkout:cart.hotelStay', 'Hotel stay')}: ${stayFrom} – ${stayTo}`, nightsText].filter(Boolean).join(' · ')}</span>
                      )}
                      <span>{t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })} · {t('checkout:review.roomsCount', { count: cartRooms, defaultValue_one: '{{count}} room', defaultValue_other: '{{count}} rooms' })}</span>
                    </div>
                    {/* Phones only: the same summary, folded under the trip (SC-01, chapter 4). */}
                    <button type="button" className="ck-cart-toggle" aria-expanded={sumOpen} aria-controls="ck-cart-more" onClick={() => setSumOpen((v) => !v)}>
                      {sumOpen ? t('checkout:cart.hide', 'Hide trip summary') : t('checkout:cart.view', 'View trip summary')}
                      <span className="ck-cart-chev" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                <div className="ck-sum-chips">
                  <span className="ck-sum-chip">{ICON.cal} {booking.dateLabel}</span>
                  {isFlight && <span className="ck-sum-chip">{ICON.plane} {booking.loc}</span>}
                  {isTransfer && <span className="ck-sum-chip">{ICON.pin} {booking.transfer?.type === 'SHARED' ? t('checkout:transfer.shared', 'Shared') : t('checkout:transfer.private', 'Private')} {t('checkout:confirmation.transfer', 'transfer')}</span>}
                  <span className="ck-sum-chip">{ICON.users} {t('checkout:duration.travellers', { count: pax, defaultValue_one: '{{count}} traveller', defaultValue_other: '{{count}} travellers' })}</span>
                </div>
                )}

                <div id="ck-cart-more" className={hotelCart ? `ck-cart-more${sumOpen ? ' open' : ''}` : undefined}>
                {hotelCart && (
                  <div className="ck-cart-sec ck-sum-room">
                    <h4>{t('checkout:summary.roomAndBoard', 'Room & board')}</h4>
                    {cartRoomRows.map((room, i) => (
                      <div className="ck-cart-room" key={i}>
                        {cartRooms > 1 && (
                          <div className="ck-cart-line"><b>{t('checkout:review.roomN', { n: i + 1, defaultValue: `Room ${i + 1}` })}</b>{room.who && <span>{room.who}</span>}</div>
                        )}
                        <div className="ck-cart-roomname">{room.name}{room.full && <span className="ck-room-full">{room.full}</span>}</div>
                        {cartBoard && <div className="ck-cart-line"><span>{cartBoard.label}</span>{boardIncluded && includedMark}</div>}
                      </div>
                    ))}
                  </div>
                )}

                {booking.transfer && (
                  <>
                    <div className="ck-sum-sec">{ICON.pin} {t('checkout:summary.transfer', 'Transfer')}</div>
                    <div className="ck-sum-flight">
                      <div className="ck-sum-leg">
                        <span className="ck-sum-leg-dir">{t('checkout:confirmation.out', 'OUT')}</span>
                        <span className="ck-sum-leg-time">{booking.transfer.time || ''}</span>
                        <span className="ck-sum-leg-route">{booking.transfer.from} → {booking.transfer.to}</span>
                      </div>
                      {booking.transfer.retDate && (
                        <div className="ck-sum-leg">
                          <span className="ck-sum-leg-dir ret">{t('checkout:confirmation.ret', 'RET')}</span>
                          <span className="ck-sum-leg-time" />
                          <span className="ck-sum-leg-route">{booking.transfer.retDate}</span>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {cartFlights.length > 0 && (
                  <div className="ck-cart-sec">
                    <h4>{t('checkout:summary.flights', 'Flights')}</h4>
                    {cartFlights.map((f) => (
                      <div className="ck-cart-flight" key={f.key}>
                        <div className="ck-cart-line"><b>{f.label} · {f.day}</b>{f.number && <b>{f.number}</b>}</div>
                        <div className="ck-cart-times">
                          <span>{f.dep}</span>
                          <i aria-hidden="true">{ICON.arrow}</i>
                          <span>{f.arr}</span>
                        </div>
                        <div className="ck-cart-line"><span>{f.from}</span><span>{f.to}</span></div>
                        {(f.plusDays > 0 || f.stops > 0) && (
                          <div className="ck-cart-line"><span>{f.stops > 0 ? f.stopsLabel : ''}</span>{f.plusDays > 0 && <span>{plusDaysLabel(f.plusDays, f.landsOn)}</span>}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {cartBags.length > 0 && (
                  <div className="ck-cart-sec">
                    <h4>{t('checkout:cart.baggage', 'Baggage')}</h4>
                    {cartBags.map((b) => <div className="ck-cart-line" key={b}><span>{b}</span>{includedMark}</div>)}
                  </div>
                )}

                {!hotelCart && booking.flight && (
                  <>
                    <div className="ck-sum-sec">{ICON.plane} {t('checkout:summary.flights', 'Flights')}</div>
                    <div className="ck-sum-flight">
                      <div className="ck-sum-leg">
                        <span className="ck-sum-leg-dir">{t('checkout:confirmation.out', 'OUT')}</span>
                        <span className="ck-sum-leg-time">{booking.flight.outDep} → {booking.flight.outArr}</span>
                        <span className="ck-sum-leg-route">{booking.flight.outFrom.split(' ')[0]} – {booking.flight.outTo.split(' ')[0]}</span>
                        {cartFlightNo.out && <span className="ck-sum-leg-flno">{cartFlightNo.out}</span>}
                      </div>
                      {booking.flight.retDep && (
                        <div className="ck-sum-leg">
                          <span className="ck-sum-leg-dir ret">{t('checkout:confirmation.ret', 'RET')}</span>
                          <span className="ck-sum-leg-time">{booking.flight.retDep} → {booking.flight.retArr}</span>
                          <span className="ck-sum-leg-route">{booking.flight.retFrom.split(' ')[0]} – {booking.flight.retTo.split(' ')[0]}</span>
                          {cartFlightNo.ret && <span className="ck-sum-leg-flno">{cartFlightNo.ret}</span>}
                        </div>
                      )}
                    </div>
                  </>
                )}

                {hotelCart
                  ? <div className="ck-cart-sec ck-cart-price"><h4>{t('checkout:summary.priceBreakdown', 'Price breakdown')}</h4></div>
                  : <div className="ck-sum-sec">{ICON.card} {t('checkout:summary.priceBreakdown', 'Price breakdown')}</div>}
                <div className="ck-sum-rows">
                  {isTransfer
                    ? <div className="ck-sum-row"><span>{t('checkout:summary.transferUpToPax', { count: booking.maxPax || pax, defaultValue: 'Transfer (per vehicle, up to {{count}} pax)' })}</span><b>{money(base)}</b></div>
                    // Hotel Only: the total of the stay, never a per-person sum (Levent, 23 Dec 2026).
                    : booking.api?.hotel && !booking.api?.flight
                    ? <div className="ck-sum-row"><span>{t('checkout:summary.hotelStayTotal', 'Hotel, total stay')}</span><b>{money(base + baseUplift)}</b></div>
                    : hotelCart
                    ? (
                      <div className="ck-sum-row">
                        <span className="ck-cart-base">
                          {t('checkout:cart.tripFor', { count: pax, defaultValue_one: 'Trip price for {{count}} traveller', defaultValue_other: 'Trip price for {{count}} travellers' })}
                          {/* An average, never a tariff per traveller; with a discount below, the total says it. */}
                          {!promo && ppHeads > 1 && <small>{t('checkout:cart.average', { price: moneyFull(cents((base + baseUplift) / ppHeads)), defaultValue: 'Average {{price}} p.p.' })}</small>}
                        </span>
                        <b>{money(base + baseUplift)}</b>
                      </div>
                    )
                    : <div className="ck-sum-row"><span>{t('checkout:summary.paxTimesPrice', { count: ppHeads, price: money(baseUplift || ppHeads !== pax ? cents((base + baseUplift) / ppHeads) : booking.ppPrice), defaultValue: '{{count}} × {{price}} p.p.' })}</span><b>{money(base + baseUplift)}</b></div>}
                  {roomExtraTotal > 0 && <div className="ck-sum-row"><span>{t('checkout:summary.roomUpgrade', 'Room upgrade')}</span><b>{money(roomExtraTotal)}</b></div>}
                  {transferTotal > 0 && <div className="ck-sum-row"><span>{t('checkout:summary.airportTransfer', 'Airport transfer (per vehicle)')}</span><b>{money(transferTotal)}</b></div>}
                  {baggageRows.map((g) => (
                    <div className="ck-sum-row" key={g.label}>
                      <span>{g.label}{g.count > 1 ? ` × ${g.count}` : ''}</span><b>{money(g.total)}</b>
                    </div>
                  ))}
                  {/* One row per policy: they are separate policies, and a merged
                      "Insurance €91" says nothing about what was actually bought. */}
                  {cancelAmount > 0 && (
                    <div className="ck-sum-row ck-sum-row-ins">
                      <span>{ICON.shieldCheck} {insName(cancelOption) || t('checkout:insurance.cancellationFallback', 'Cancellation insurance')}</span><b>{money(cancelAmount)}</b>
                    </div>
                  )}
                  {travelAmount > 0 && (
                    <div className="ck-sum-row ck-sum-row-ins">
                      <span>{ICON.shieldCheck} {insName(travelOption) || t('checkout:insurance.travelFallback', 'Travel insurance')} × {travelCount}</span><b>{money(travelAmount)}</b>
                    </div>
                  )}
                  {supportCharge.amount > 0 && supportLevel && (
                    <div className="ck-sum-row ck-sum-row-ins ck-sum-row-sup">
                      <span>
                        {ICON.lifebuoy} {supportLevel.title}
                        {supportLevel.pricingUnit === 'PER_PERSON' && supportCharge.chargedPersons > 1
                          ? ` ${t('checkout:support.forTravellers', { count: supportCharge.chargedPersons, defaultValue: '({{count}} travellers)' })}`
                          : ''}
                      </span>
                      <b>{money(supportCharge.amount)}</b>
                    </div>
                  )}
                  {/* The promotion: ONE line under its own name; every other line stays as it was. */}
                  {promo && (
                    <div className="ck-sum-row ck-sum-row-promo" data-testid="promotion-line">
                      <span>{promo.name}</span><b>{formatDiscount(promo.amount)}</b>
                    </div>
                  )}
                </div>

                {/* A compact promo code field (spec v1.2 §5). Automatic promotions need no code. */}
                {promoProduct && (
                  <div className="ck-promo">
                    {promoCode && promoNotice?.kind === 'ok' ? (
                      <div className="ck-promo-applied">
                        <span>{ICON.check} {t('checkout:promo.applied', { code: promoCode, defaultValue: 'Code {{code}} applied' })}</span>
                        <button type="button" className="ck-promo-remove" onClick={removePromoCode}>{t('checkout:promo.remove', 'Remove')}</button>
                      </div>
                    ) : !promoOpen && !promoCode ? (
                      <button type="button" className="ck-promo-toggle" onClick={() => setPromoOpen(true)}>
                        {t('checkout:promo.haveCode', 'Have a promo code?')}
                      </button>
                    ) : (
                      <form className="ck-promo-form" onSubmit={applyPromoCode}>
                        <input
                          type="text"
                          value={promoField}
                          onChange={(e) => setPromoField(e.target.value.toUpperCase())}
                          placeholder={t('checkout:promo.placeholder', 'Promo code')}
                          aria-label={t('checkout:promo.label', 'Promo code')}
                          maxLength={40}
                          autoComplete="off"
                        />
                        <button type="submit" disabled={!promoField.trim() || (promoCode && promoQuote.loading)}>
                          {promoCode && promoQuote.loading ? t('checkout:promo.checking', 'Checking…') : t('checkout:promo.apply', 'Apply')}
                        </button>
                      </form>
                    )}
                    {promoNotice?.kind === 'info' && (
                      <p className="ck-promo-note">{t('checkout:promo.notBetter', { code: promoNotice.code, defaultValue: 'Code {{code}} is valid, but the current offer gives you more. You keep the best discount.' })}</p>
                    )}
                    {promoNotice?.kind === 'error' && (
                      <p className="ck-promo-note ck-promo-err" role="alert">
                        {t(`checkout:promo.reason.${promoNotice.reason}`, { defaultValue: t('checkout:promo.reason.default', 'This code cannot be used for this booking.') })}
                      </p>
                    )}
                  </div>
                )}

                <div className="ck-sum-total">
                  <div>
                    <span className="ck-sum-total-label">{hotelCart ? t('checkout:cart.total', 'Total trip price') : t('checkout:summary.total', 'Total')}</span>
                    <span className="ck-sum-total-sub">{hotelCart && <>{t('checkout:cart.toSunsky', 'To SUNSKY')} · </>}{t('checkout:summary.inclVatTaxes', 'incl. VAT & taxes')}</span>
                  </div>
                  <span className="ck-sum-total-val hd">{totalShown}</span>
                </div>
                {/* The deposit split, once the traveller has chosen it: what is charged now and
                    what is left for later. Both add up to the total above as it is printed. */}
                {usingDeposit && (
                  <div className="ck-sum-split" aria-live="polite">
                    <div className="ck-sum-split-row now">
                      <span>{ICON.card} {t('checkout:deposit.dueNow', 'Deposit, paid now')}</span>
                      <b>{totalPending ? calculating : money(depositOffer.amount)}</b>
                    </div>
                    <div className="ck-sum-split-row">
                      <span>
                        {ICON.clock}{' '}
                        {depositOffer.balanceDueDate
                          ? t('checkout:deposit.balanceBy', { date: dmy(depositOffer.balanceDueDate), defaultValue: 'Balance, by {{date}}' })
                          : t('checkout:deposit.balanceLater', 'Balance, before departure')}
                      </span>
                      <b>{totalPending ? calculating : moneyTotal(depositOffer.balance)}</b>
                    </div>
                  </div>
                )}
                {/* What the hotel collects on arrival (UI-09): under the total, before the
                    payment, to the cent and never in the total, the deposit or the Stripe amount. */}
                {!isFlight && !isTransfer && <LocalCosts cost={quote.localCost} className="ck-sum-local" />}

                {/* Neutral (SC-01, 5): a real change or failure has its own notice with the re-price. */}
                <p className="ck-cart-note">{t('checkout:summary.checkedBeforePayment', 'Price and availability are checked before payment.')}</p>

                <div className="ck-trust">
                  <span className="ck-trust-item">{ICON.check} {t('checkout:summary.trustStripe', 'Secure Stripe payment')}</span>
                  <span className="ck-trust-item">{ICON.check} {t('checkout:summary.trustEmail', 'Instant confirmation by email')}</span>
                </div>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* ═══ MOBILE STICKY BAR ═══ */}
      <div className={`ck-mbar${hotelCart ? ' ck-mbar-cart' : ''}`}>
        <div className="ck-mbar-price">
          {usingDeposit
            ? <><small>{hotelCart ? t('checkout:cart.dueNow', 'Due now') : t('checkout:deposit.nowShort', 'deposit now')}</small>{totalPending ? calculating : money(depositOffer.amount)}</>
            : <><small>{hotelCart ? t('checkout:cart.total', 'Total trip price') : t('checkout:transfer.total', 'total')}</small>{totalShown}</>}
        </div>
        <button className="ck-mbar-btn" onClick={ctaAction} disabled={ctaBlocked}>
          {paying || (repriceBlocks && repriceStatus === 'checking')
            ? <span className="ck-spin" />
            : <>{ctaLabel} {ICON.arrow}</>}
        </button>
      </div>

      {/* Signing in without leaving the checkout (see "signing in without leaving the page"). */}
      <CheckoutSignIn
        open={!!signIn && !isAuthenticated}
        initialMode={signIn?.mode || 'signin'}
        initialEmail={signIn?.email || ''}
        onClose={() => setSignIn(null)}
        onSignedIn={handleSignedIn}
        onCreateAccount={createAccount}
      />

      <TermsDialog
        open={termsDialog === 'TRAVEL_DESCRIPTION'}
        title={t('checkout:terms.descriptionTitle', 'Beschrijving van je reis')}
        onClose={() => setTermsDialog(null)}
      >
        <div className="ck-rv ck-terms-trip">{tripDescription}</div>
      </TermsDialog>
      <TermsDialog
        open={termsDialog === 'IMPORTANT_TRAVEL_INFO'}
        title={t('checkout:terms.importantTitle', 'Belangrijke reisinformatie')}
        onClose={() => setTermsDialog(null)}
      >
        {importantInfo}
      </TermsDialog>

      {/* ═══ REVIEW YOUR DETAILS — the gate out of step 1 ═══
          Deliberately a modal and not another card: the traveller has just spent five
          minutes typing and is in "next, next, next" mode, and a panel further down the
          same page is read at that speed. What they are agreeing to is on the left, why it
          matters on the right, and the only way forward needs every name ticked. */}
      {reviewOpen && (
        <div className="ck-modal-wrap" onClick={() => setReviewOpen(false)}>
          <div ref={reviewRef} className="ck-modal" role="dialog" aria-modal="true" aria-labelledby="ck-review-title"
            onClick={(e) => e.stopPropagation()}>
            <div className="ck-modal-head">
              <h2 className="ck-modal-title hd" id="ck-review-title">{t('checkout:review.title', 'Review your details')}</h2>
              <button className="ck-modal-x" onClick={() => setReviewOpen(false)} aria-label={t('common:actions.close', 'Close')}>{ICON.x}</button>
            </div>

            <div className="ck-modal-body">
              <div className="ck-rv-main">
                <p className="ck-rv-lede">
                  {t('checkout:review.lede', 'It is important to review your details before you continue. Names and dates of birth cannot be changed free of charge once the booking is made — please check them against each traveller\'s passport or identity card.')}
                </p>

                {travellers.map((trav, i) => {
                  const name = [titleFor(trav.gender), trav.firstName, trav.lastName].filter(Boolean).join(' ').trim();
                  return (
                    <div className={`ck-rv-trav${reviewOk[i] ? ' ok' : ''}`} key={i}>
                      <div className="ck-rv-name hd">
                        {name || t('checkout:travellers.traveller', { number: i + 1, defaultValue: 'Traveller {{number}}' })}
                        {trav.dateOfBirth && <span className="ck-rv-dob"> ({dmy(trav.dateOfBirth)})</span>}
                      </div>
                      <Check checked={!!reviewOk[i]} onChange={(v) => setReviewOk((r) => ({ ...r, [i]: v }))}>
                        {t('checkout:review.confirmMatch', 'Yes, this is my first name, last name and date of birth exactly as they appear on my passport or identity card.')}
                      </Check>
                    </div>
                  );
                })}
              </div>

              <aside className="ck-rv-aside">
                <div className="ck-rv-tip">
                  <span className="ck-rv-tick">{ICON.check}</span>
                  <p><Trans i18nKey="checkout:review.tipNames" t={t}>Enter only the <b>first (given) name</b> and the <b>last name</b> as shown on the travel document. No nicknames, no initials, no middle names.</Trans></p>
                </div>
                <div className="ck-rv-tip">
                  <span className="ck-rv-tick">{ICON.check}</span>
                  <p><Trans i18nKey="checkout:review.tipDob" t={t}>Check the <b>date of birth</b> too — it sets the fare type for each traveller, so a wrong year can change the price of the trip.</Trans></p>
                </div>
              </aside>
            </div>

            <div className="ck-modal-foot">
              <button className="ck-rv-edit" onClick={() => setReviewOpen(false)}>{t('checkout:review.editDetails', 'Edit details')}</button>
              <button className="ck-rv-confirm" onClick={confirmReview} disabled={!allReviewed}>
                {allReviewed
                  ? <>{t('checkout:review.checkedAndConfirmed', 'Yes, I have checked and confirmed')} {ICON.arrow}</>
                  : <>{t('checkout:review.tickEveryTraveller', 'Tick every traveller to continue')}</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CheckoutWithStripe() {
  const stripe = useStripe();
  const elements = useElements();
  return <CheckoutContent stripe={stripe} elements={elements} />;
}

export default function Checkout() {
  // Stripe's own hosted UI (card errors, the iDEAL bank picker) follows this locale.
  const stripeLocale = i18n.language === 'nl' ? 'nl' : 'en';
  if (stripePromise) {
    return (
      <Elements stripe={stripePromise} options={{ locale: stripeLocale }}>
        <CheckoutWithStripe />
      </Elements>
    );
  }
  return <CheckoutContent stripe={null} elements={null} />;
}
