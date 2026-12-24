import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './Hero.module.css';
import { useHomepageConfig, useCountries } from '../../../api';
import DestinationModal from '../../../components/DestinationModal/DestinationModal';
import DateCalendar from '../../../components/DateCalendar/DateCalendar';
import { resolveCmsImageUrl } from '../../../utils/cmsImage';
import { cmsText } from '../../../utils/cmsText';
import { DURATION_BANDS, bandByLabel, stayDaysToNights, stayCheckOut, packageReturnDate } from '../../../utils/durations';
import AirportSearch from '../../../components/AirportSearch/AirportSearch';
import { DEFAULT_ORIGIN, airportCity, airportLabel, airportToValue, airportIso, departureGroups } from '../../../utils/airports';
import { flagUrl, flagSrc } from '../../../utils/countryFlag';
import { heroTitleNode } from './heroTitle';
import { heroCopy } from './heroCopy';
import { countryName, geoCountryName } from '../../../utils/countryName';
import { localLabel } from '../../../utils/englishLabel';
import { useDialogFocus, pressable } from '../../../hooks/useDialogFocus';
import { useDepartureAirports } from '../../../hooks/useDepartureAirports';
import {
  useDestinationFeasibility, isAirportUnreachable, visibleAirportGroups,
  useAirportClash, pickedDestinationCodes,
} from '../../../hooks/useDestinationFeasibility';
import AirportClashPanel from '../../../components/AirportClashPanel/AirportClashPanel';
import { usePackageDepartureDates, makeIsUnavailable, departureSummary } from '../../../hooks/usePackageDepartureDates';
import { usePackageAirports } from '../../../hooks/usePackageAirports';
import { useOriginPackages } from '../../../hooks/useOriginPackages';
import { searchGate } from '../../../utils/searchGate';

// Ticked airports checked one by one for destination greying; more than this greys nothing.
const MAX_FEASIBILITY_ORIGINS = 6;

// One definition of ISO date arithmetic, shared with the results page and the feasibility hooks.
import { isoAddDays } from '../../Results/packageResults';
import { earliestCheckInISO, lastDepartureISO, lastDateFor } from '../../../utils/leadTime';
import { loadPax, savePax, occupancyOf, roomsFromOccupancy } from '../../../utils/paxStore';
import { loadSearch, saveSearch } from '../../../utils/searchStore';
import { navHeightPx } from '../../../utils/navHeight';
import ChildDobInput from '../../../components/DobPicker/ChildDobInput';
import { ageAtCheckIn, hasChildDobProblem, cleanChildDobs } from '../../../utils/childDob';

// Duration bands shown in the search box. Each band is a day-range with a representative stay
// length in nights — the concrete duration the search prices for that band. Picking a band + a
// departure date therefore "picks the dates": checkOut = checkIn + that band's nights.
// (minNights/maxNights ride along in the URL so the results page can offer the full range later.)
//
// Shared with the hotel page's Duration filter — see utils/durations. They were separate lists
// speaking different languages ("6-10 days" here, "7 nights · 8 days" there), so a search made
// on this page appeared to have been lost by the time the traveller reached a hotel.
const DURATIONS = DURATION_BANDS;
const findBand = bandByLabel;

const MAX_ROOMS = 8;

/**
 * The rooms this search starts with: the party last committed anywhere on the site if it is
 * still within its 8 days (utils/paxStore), otherwise the two adults this has always
 * assumed. Nothing arrives by link here — the home page carries no occupancy in its URL — so
 * the store is the only thing that can answer, and a traveller who searched yesterday should
 * not have to re-enter their children's birthdays to search again.
 *
 * The rooms come back exactly as they were arranged when the party carries its allocation
 * (Levent, 2 Dec 2026). An older record has only the counts, which are spread back across the
 * rooms the same way the results page spreads them, biggest first.
 */
const initialRooms = () => {
  const pax = loadPax();
  if (!pax) return [{ adults: 2, children: 0, dobs: [] }];
  const arranged = roomsFromOccupancy(pax.occupancy, pax.childDobs);
  if (arranged && arranged.length <= MAX_ROOMS) return arranged;
  const nRooms = Math.max(1, Math.min(MAX_ROOMS, parseInt(pax.rooms, 10) || 1));
  const nAdults = Math.max(1, parseInt(pax.adults, 10) || 2);
  const nChildren = Math.max(0, parseInt(pax.children, 10) || 0);
  const dobs = pax.childDobs ? pax.childDobs.split(',').map((d) => d.trim()) : [];
  const rooms = Array.from({ length: nRooms }, () => ({ adults: 0, children: 0, dobs: [] }));
  for (let i = 0; i < nAdults; i++) rooms[i % nRooms].adults++;
  for (let i = 0; i < nChildren; i++) {
    const r = rooms[i % nRooms];
    r.children++;
    // A blank keeps the child's row — a date that was never given is asked for again here
    // rather than quietly dropping the child from the ones with birthdays.
    r.dobs.push(dobs[i] || '');
  }
  for (const r of rooms) if (r.adults < 1) r.adults = 1;   // every room needs ≥1 adult
  return rooms;
};

// Where the agency actually sells seats — the whole of the Flights-only tab's "Going to"
// list, not a shortlist in front of a search: the panels are pick-from-a-list now, so a
// destination that is not here cannot be flown to from this tab. "Hurghada, Egypt" is city +
// country, not an airport name, so it maps to city/country and leaves `name` empty rather
// than inventing one. (The departure side is built from the live §25 master list instead —
// see `departureOptions` in the component.)
const DESTINATION_OPTIONS = [
  { code: 'HRG', city: 'Hurghada',  country: 'Egypt',     flag: '🇪🇬' },
  { code: 'AYT', city: 'Antalya',   country: 'Turkey',    flag: '🇹🇷' },
  { code: 'HER', city: 'Heraklion', country: 'Crete',     flag: '🇬🇷' },
  { code: 'TFS', city: 'Tenerife',  country: 'Spain',     flag: '🇪🇸' },
  { code: 'MLE', city: 'Malé',      country: 'Maldives',  flag: '🇲🇻' },
  { code: 'HKT', city: 'Phuket',    country: 'Thailand',  flag: '🇹🇭' },
  { code: 'RAK', city: 'Marrakech', country: 'Morocco',   flag: '🇲🇦' },
  { code: 'FAO', city: 'Faro',      country: 'Portugal',  flag: '🇵🇹' },
].map((a) => ({ ...a, name: '' }));

// A cabin selector used to sit on this tab, offering Economy / Premium Economy / Business /
// First. Airtuerk — the only flight supplier wired up — has no cabin filter on its search:
// CabinClass, cabinClass, CabinType and ClassType are each accepted and silently ignored,
// returning byte-identical option sets and prices (probed BRU→AYT and BRU→IST, 2026-10-15).
// Its responses report cabinClass 0 on every option of every route, across XQ/PC/XC/VF/TK.
// So the control changed nothing, and the fare it produced was then labelled with whatever
// the traveller had picked — a Business search returned, and displayed, economy fares. What
// really separates two fares on one flight is the airline's fare NAME (ECOJET, SUNVALUE,
// Saver), which the results now show instead.

const TRIP_TYPES = ['roundtrip', 'oneway', 'multicity'];
const TRIP_TYPE_EN = { roundtrip: 'Round trip', oneway: 'One way', multicity: 'Multi-city' };

// A multi-city trip is at least two flights — one flight is a one-way — and five is where the
// stack of rows stops being readable; past that it is a phone call to the agency.
const MIN_LEGS = 2;
const MAX_LEGS = 5;

// The fields whose panel is the airport typeahead: the two on the round-trip row, plus a From
// and a To for every multi-city leg.
const AIRPORT_FIELD = /^(?:flightFrom|flightTo|leg\d+(?:From|To))$/;

// At and below this width both search cards stack their fields into one column (the 1024px
// block in Hero.module.css), which is when a panel has to hang under its own field.
const STACKED_QUERY = '(max-width: 1024px)';

// Field icons, hoisted out of the markup: the same handful of drawings appears on up to
// sixteen fields once a five-leg multi-city trip is open, and inlining them buried the fields
// they label.
const ICON_PLANE = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
);
const ICON_PIN = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
);
const ICON_CAL = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
);
const ICON_PAX = (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
);
const ICON_SWAP = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M7 16l-4-4 4-4"/><path d="M17 8l4 4-4 4"/><path d="M3 12h18"/></svg>
);
const ICON_TRASH = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
);
const ICON_SEARCH = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
);
const ICON_X = (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
);

/** The IATA code a From/To field is holding, or '' while it is empty or still half-typed. */
const airportCodeOf = (str) => (/\(([A-Za-z]{3})\)\s*$/.exec(String(str || '').trim())?.[1] || '').toUpperCase();
/** Both ends name the same airport: no flight leaves from where it lands. */
const sameAirport = (a, b) => !!airportCodeOf(a) && airportCodeOf(a) === airportCodeOf(b);

// The little scene beside "No preference": five map pins strung along a dashed flight arc,
// standing for "we'll look from all of them". Pin tips sit ON the curve (they are placed at
// t = 0, .25, .5, .75, 1 of the same quadratic), so the drawing reads as one route rather
// than as five markers that happen to be near a line. Decorative only — the card's text
// carries the meaning, and the wrapper is aria-hidden.
const ANY_AIRPORT_ART = (
  <svg width="152" height="46" viewBox="0 0 152 46" fill="none" aria-hidden="true">
    <path d="M6 36Q76 4 146 36" stroke="#B9D0F2" strokeWidth="1.5" strokeDasharray="4 4" strokeLinecap="round" />
    {[
      { x: 0,   y: 19, c: '#A9C9F5' },
      { x: 35,  y: 7,  c: '#1F4FD8' },
      { x: 70,  y: 3,  c: '#1F4FD8' },
      { x: 105, y: 7,  c: '#1F4FD8' },
      { x: 140, y: 19, c: '#A9C9F5' },
    ].map((p) => (
      <g key={p.x} transform={`translate(${p.x} ${p.y})`}>
        <path d="M6 0C2.7 0 0 2.7 0 6c0 4.4 6 11 6 11s6-6.6 6-11c0-3.3-2.7-6-6-6z" fill={p.c} />
        <circle cx="6" cy="6" r="2.1" fill="#fff" />
      </g>
    ))}
  </svg>
);

// Human label for the multi-destination selection shown in the search field.
// {countries:[...], places:[...]} → "Mallorca, Spain" / "Spain · 3 places" /
// "Spain, Greece +1 · 4 places". Country names go through geoCountryName(), the same rule as
// DestinationModal's own countryLabel(): in Dutch the name as entered in Geo Data, in English
// the ISO code's name. This label also becomes the results page's `destinationLabel` URL param,
// so it must read the same as the picker it came from.
function selectionLabel({ countries = [], places = [] } = {}, language, t) {
  if (!countries.length) return '';
  const cName = (c) => geoCountryName(c.isoCode, language, c.name);
  if (countries.length === 1) {
    const c = countries[0];
    if (places.length === 0) return cName(c);
    if (places.length === 1) return `${places[0].name}, ${cName(c)}`;
    if (places.length === 2) return `${places[0].name} & ${places[1].name}, ${cName(c)}`;
    return t('hero.destSelectionPlacesIn', { count: places.length, country: cName(c), defaultValue: '{{country}} · {{count}} places' });
  }
  const names = countries.map(cName);
  const shown = names.slice(0, 2).join(', ');
  const more = names.length > 2 ? ` +${names.length - 2}` : '';
  const suffix = places.length ? ` · ${t('hero.destSelectionPlaces', { count: places.length, defaultValue_one: '{{count}} place', defaultValue_other: '{{count}} places' })}` : '';
  return shown + more + suffix;
}

// The hero heading shows part of its text in the gold Caveat script. The client
// controls WHICH part from the CMS by wrapping it in *asterisks* — any word or
// phrase, any language: "Waar ga jij de *zon* achterna?", "*Jouw droomreis* wacht".
//
// Split on *…* keeps the delimiters via the capture group, so String.split hands
// back [text, highlighted, text, highlighted, …] — every odd index is a marked
// segment. A stray unmatched "*" simply stays as literal text.
//
// Legacy safety net: a title saved before this syntax (no asterisks at all) still
// highlights the literal sun/zon, so the flourish never silently disappears.

/**
 * The homepage hero and search. `flightsOnly` (03H.6, /vliegtickets): the same hero opened on the
 * Flights Only search, without the Package tab, under the page's own heading and intro (the SEO
 * page's H1 and intro, passed in). Nothing searches until the visitor does.
 */
export default function Hero({ flightsOnly = false, heading = null, intro = null } = {}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation('home');
  // Dates and country names are formatted by the browser, so they need the
  // reader's locale rather than a hard-coded en-GB.
  const dateLocale = i18n.language === 'nl' ? 'nl-BE' : 'en-GB';

  const { data: cmsConfig } = useHomepageConfig();

  // The dashboard's hero copy; null until it answers.
  const [cmsBadge, setCmsBadge]         = useState(null);
  const [cmsTitle, setCmsTitle]         = useState(null);
  // The dashboard's three-part title, once it has one. Null means it is still on
  // the older single field and renderHeroTitle reads that instead.
  const [cmsTitleParts, setCmsTitleParts] = useState(null);
  const [cmsSubtitle, setCmsSubtitle]   = useState(null);
  const [cmsSearchBtn, setCmsSearchBtn] = useState('');
  // The dashboard's button text is Dutch; an English visitor reads the site's own.
  const searchBtnText = String(i18n.language || '').startsWith('en') ? '' : cmsSearchBtn;

  useEffect(() => {
    const hero = cmsConfig?.hero;
    if (!hero) return;
    // != null, not truthiness: the API sends badgeText:"" for a badge the dashboard
  // cleared, and a truthy test threw that answer away and re-showed the built-in text.
    if (hero.badgeText != null) setCmsBadge(hero.badgeText);
    // != null: title:"" is the dashboard clearing the headline (heroTitleNode).
    if (hero.title != null)    setCmsTitle(hero.title);
    // An empty highlight is a real choice (a title with no accent), so the parts
    // count as set when ANY of the three has been written, not when all have.
    if (
      hero.titleBefore != null ||
      hero.titleHighlight != null ||
      hero.titleAfter != null
    ) {
      setCmsTitleParts({
        before: hero.titleBefore ?? '',
        highlight: hero.titleHighlight ?? '',
        after: hero.titleAfter ?? '',
      });
    }
    // Same as the badge: subtitle:"" is the dashboard clearing it, not leaving it unset.
    if (hero.subtitle != null) setCmsSubtitle(hero.subtitle);
    if (hero.searchButtonText) setCmsSearchBtn(hero.searchButtonText);
  }, [cmsConfig]);

  // Default to the new "Search" (typeahead) tab — our change.
  // The trip last searched from this page, still within its week (utils/searchStore). Read
  // once, on mount: the traveller may change any of these fields afterwards and a later
  // re-read would fight them for control of the form. Who is travelling is NOT in here —
  // that stays in paxStore on its shorter window and reaches the form through initialRooms.
  const [remembered] = useState(loadSearch);

  // The home page always opens on Package, whatever was searched last. Packages are the
  // product the agency leads with, so the landing state is a decision about what is being
  // sold rather than a reflection of one visitor's last click. The remembered search still
  // fills BOTH tabs' fields (see `remembered` above) — someone who was pricing flights finds
  // their route already there the moment they open that tab, they just are not dropped onto
  // it on arrival.
  const [searchMode, setSearchMode] = useState(flightsOnly ? 'flights' : 'package');

  // Hero background: the CMS image (resolveCmsImageUrl makes a dashboard upload absolute). Until it
  // is known the hero keeps its plain gradient; there is no built-in photo.
  const packageBgUrl = resolveCmsImageUrl(cmsConfig?.hero?.backgroundImageUrl);
  // The Flights-only tab may have a photo of its own; without one it keeps the CMS photo.
  const flightBgUrl = resolveCmsImageUrl(cmsConfig?.hero?.flightBackgroundImageUrl) || packageBgUrl;
  const flightsTab = searchMode === 'flights';
  const heroBgUrl = flightsTab ? flightBgUrl : packageBgUrl;

  // Both photos are mounted at once and cross-faded by opacity, rather than one layer being
  // swapped for the other. Swapping meant the outgoing photo vanished the instant the tab
  // changed and the new one faded up from the dark page behind it — a blink between two
  // images that are meant to dissolve into each other. Keeping both mounted also means the
  // second tab's photo is already decoded, so the switch never re-runs the loading shimmer.
  const [loadedBgs, setLoadedBgs] = useState(() => new Set());
  const requestedBgs = useRef(new Set());

  useEffect(() => {
    let alive = true;
    for (const url of [packageBgUrl, flightBgUrl]) {
      // Fetch each photo once per URL, whichever tab is showing: the other tab's image is
      // warmed while the traveller reads this one, so switching is instant.
      if (!url || requestedBgs.current.has(url)) continue;
      requestedBgs.current.add(url);
      const img = new Image();
      img.onload = () => {
        if (alive) setLoadedBgs((prev) => (prev.has(url) ? prev : new Set(prev).add(url)));
      };
      img.src = url;
    }
    return () => { alive = false; };
  }, [packageBgUrl, flightBgUrl]);

  // Badge, headline and subtitle: the CMS wording, or nothing.
  const badgeText = heroCopy(cmsBadge);
  const subtitleText = heroCopy(cmsSubtitle);
  const heroTitle = heroTitleNode({ parts: cmsTitleParts, title: cmsTitle }, styles.script);

  // A layer shows once its CMS photo has decoded, or once the CMS says there is none.
  const layerReady = (url) => (url ? loadedBgs.has(url) : !!cmsConfig);
  const heroBgReady = layerReady(heroBgUrl);

  // Multi-destination selection committed from the picker modal:
  // countries the traveller ticked, plus any regions/cities inside them
  // (empty places for a country = "anywhere in it").
  const [destSelection, setDestSelection] = useState(() => (
    remembered ? { countries: remembered.countries, places: remembered.places } : { countries: [], places: [] }
  ));
  // A remembered departure date that has since passed comes back empty (searchStore rule 3),
  // so the traveller picks new dates rather than being handed a trip that cannot be taken.
  const [date, setDate] = useState(() => remembered?.date ?? '');
  // How far either side of that departure the traveller will look: 0 = exact dates, up to ±3
  // days. Chosen on the calendar itself and carried to /results as `flex`.
  const [flexDays, setFlexDays] = useState(() => remembered?.flexDays ?? 0);
  // Only a band this build still offers is restored — the list can change between visits.
  const [duration, setDuration] = useState(
    // '' = Any length (Levent, 25 Oct 2026): an undated search with no length chosen is answered
    // from the nightly 12-month search (cheapest package over every date and length). A pre-filled
    // band made every homepage search a 30-day 7-night one.
    () => (remembered?.duration && bandByLabel(remembered.duration) ? remembered.duration : '')
  );
  // How the traveller gets there + from which airport. Defaults to FLIGHT INCLUDED: a package
  // is the product being sold, so an untouched search should price the trip the way most
  // travellers actually buy it rather than making them find the toggle first. Choosing
  // "Hotel only" is the deliberate opt-OUT.
  // This decision travels the whole journey (results sidebar → hotel page flight search →
  // checkout) and rides the /results URL alongside `origin`, which the results page and the
  // hotel page already read from there.
  const [transport, setTransport] = useState(() => (remembered?.transport === 'hotel_only' ? 'hotel_only' : 'package'));
  // Airports the traveller can leave from — MULTI-select, because "Brussels or Charleroi,
  // whichever works out" is how people actually shop. The whole list rides in the URL as
  // `origin` (the first) + `origins`.
  //
  // NONE CHOSEN MEANS "NO PREFERENCE": every active departure airport (spec 3.2). That is the
  // default, so a search nobody narrowed compares all airports instead of quietly pricing
  // from Brussels, and a search with no preference puts no airport in the URL at all.
  const [origins, setOrigins] = useState(() => (remembered?.origins?.length ? remembered.origins : []));
  // §25 departure master list from the admin dashboard (seed fallback until it loads).
  const { airports: allAirports } = useDepartureAirports();
  // Only airports still on the dashboard's active list count as chosen (spec 3.6): one the
  // team deactivated since this search was saved simply drops out rather than being offered.
  const knownOrigins = new Set(allAirports.map((a) => a.code));
  const chosenOrigins = origins.filter((c) => knownOrigins.has(c));
  // Un-ticking the last airport leaves none chosen, which is No preference, not an error.
  const toggleOrigin = (code) =>
    setOrigins((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  // "Clear all" goes back to No preference.
  const clearOrigins = () => setOrigins([]);
  // No preference is nothing chosen, or every airport ticked by hand, which says the same.
  const noPreference = chosenOrigins.length === 0
    || (allAirports.length > 1 && allAirports.every((a) => chosenOrigins.includes(a.code)));
  const selectAllOrigins = () => setOrigins([]);
  // Clicking an airport while "No preference" is on is the traveller narrowing from
  // "anywhere" down to one airport, not un-ticking one row of nineteen — so it starts their
  // selection fresh rather than leaving the other eighteen silently still selected.
  const pickOrigin = (code) => (noPreference ? setOrigins([code]) : toggleOrigin(code));
  // Occupancy is per room — each room carries its own adults, children and one
  // date-of-birth slot per child. The search still sends totals.
  const [roomsList, setRoomsList] = useState(initialRooms);
  const [openField, setOpenField] = useState(null);

  const [tripType, setTripType] = useState(() => remembered?.tripType ?? 'roundtrip');
  const [directOnly, setDirectOnly] = useState(() => remembered?.directOnly ?? false);
  // The flights tab starts where the agency's flights start, same as the package tab's
  // `origins` default — an empty "From" made every visitor re-type the one obvious answer.
  const [flightFrom, setFlightFrom] = useState(
    () => remembered?.flightFrom || `${airportLabel(DEFAULT_ORIGIN)} (${DEFAULT_ORIGIN})`
  );
  const [flightTo, setFlightTo] = useState(() => remembered?.flightTo ?? '');
  const [flightDate, setFlightDate] = useState(() => remembered?.flightDate ?? '');
  const [flightReturnDate, setFlightReturnDate] = useState(() => remembered?.flightReturnDate ?? '');
  const [flightAdults, setFlightAdults] = useState(1);
  const [flightChildren, setFlightChildren] = useState(0);
  const [flightInfants, setFlightInfants] = useState(0);
  // Multi-city is a LIST of flights, not a second row bolted under the first: the traveller
  // adds and removes legs, and each one carries its own From, To and departure date.
  const [legs, setLegs] = useState([
    { from: `${airportLabel(DEFAULT_ORIGIN)} (${DEFAULT_ORIGIN})`, to: '', date: '' },
    { from: '', to: '', date: '' },
  ]);
  // What is typed into whichever From/To field is open. ONE piece of state, because only one
  // panel is ever open — a term per field would be sixteen strings kept in step for nothing.
  const [airportQuery, setAirportQuery] = useState('');
  // The open field's <input> forwards its arrow keys and Enter into the panel below it.
  const airportNavRef = useRef(null);
  const airportInputRef = useRef(null);
  // Written by a pick, read by the close that follows it: the field the traveller should land
  // in next. Naming an origin means the next question is the destination, and the search
  // should ask it rather than sit there waiting to be clicked.
  const advanceRef = useRef(null);

  // Destinations are picked from the multi-select modal — the field itself is
  // not typeable.
  const { data: countriesData, loading: countriesLoading, error: countriesError } = useCountries();
  const countries = countriesData ?? [];
  const [destModalOpen, setDestModalOpen] = useState(false);

  const openDestModal = () => {
    setOpenField(null);   // close any other dropdown first
    // Reopening the picker while a clash question is open is answering it with "keep": the
    // modal opens on the committed selection, so the held pick would otherwise linger
    // underneath, unseen, waiting to be applied.
    destClash.settle();
    setDestModalOpen(true);
  };

  /**
   * UI-06: a pick that may strand some of the ticked airports is HELD, not applied, until we
   * know (see useAirportClash). Only with two or more airports ticked. With exactly one, UI-05
   * has already greyed every destination that airport provably cannot reach, through the
   * per-origin answer that tells "no route" from "cannot judge", and asking again here off a
   * different answer would overrule it. No preference has nothing to clash.
   *
   * A pick we cannot check (a whole country, a region: pickedDestinationCodes) and one that
   * names the same destinations as before go straight through.
   */
  const handleDestinationApply = (selection) => {
    setDestModalOpen(false);
    const codes = transport === 'package' && !noPreference && chosenOrigins.length >= 2
      ? pickedDestinationCodes(selection)
      : null;
    const sameAsNow = (pickedDestinationCodes(destSelection) || []).slice().sort().join(',')
      === (codes || []).slice().sort().join(',');
    if (codes && !sameAsNow) {
      destClash.hold({ value: selection, destinations: codes, names: selection.places.map((p) => p.name) });
      return;
    }
    destClash.settle();
    setDestSelection(selection);
  };

  /**
   * A remembered selection, re-joined against the live country list.
   *
   * What the store keeps is IDENTITY (id and code) plus a name to show before the catalogue
   * has loaded. Everything else a country draws with — its flag, its isoCode — is catalogue
   * data, and reading it back out of a week-old record is how it goes wrong: a record written
   * before the store kept flags has none, and nothing the traveller does short of picking the
   * country again will give it one. So the catalogue wins wherever it has an answer, and the
   * stored row is the fallback rather than the source.
   *
   * This is also what makes the flag survive a country being renamed or re-flagged in the
   * dashboard, which a stored copy never could.
   */
  const hydratedSelection = useMemo(() => {
    if (!countries.length) return destSelection;
    const byId = new Map(countries.map((c) => [String(c.id), c]));
    const byCode = new Map(countries.map((c) => [String(c.code ?? c.isoCode ?? '').toUpperCase(), c]));
    const hydrated = destSelection.countries.map((c) => {
      const live = byId.get(String(c.id)) || byCode.get(String(c.code ?? '').toUpperCase());
      // Keep the stored name: it is what the traveller picked and what the field already shows.
      return live ? { ...live, ...c, flag: live.flag ?? c.flag, flagUrl: live.flagUrl ?? c.flagUrl, isoCode: live.isoCode ?? c.isoCode } : c;
    });
    const changed = hydrated.some((c, i) => c !== destSelection.countries[i]);
    return changed ? { ...destSelection, countries: hydrated } : destSelection;
  }, [countries, destSelection]);

  const destinationLabel = selectionLabel(hydratedSelection, i18n.language, t);
  // Small flag strip rendered ahead of the label (first few picked countries) in the modal field.
  const destFlags = hydratedSelection.countries.slice(0, 4);

  const searchBarRef = useRef(null);
  const flightsRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (searchBarRef.current && !searchBarRef.current.contains(e.target)) {
        setOpenField(null);
      }
      if (flightsRef.current && !flightsRef.current.contains(e.target)) {
        setOpenField(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Where an open panel hangs. On a wide screen each search card is one row, and every panel
  // drops from the card's bottom edge (the stylesheet's default). Once the card stacks its
  // fields into a column, that bottom edge sits under the Search button, a whole card away
  // from the field that was tapped: on a phone the Departure calendar opened below Travellers
  // and the button. So on a stacked card the open panel is pinned under its own field
  // (`data-field` / `data-panel`), and if it then runs off the bottom of the screen the page
  // scrolls that field up to just under the fixed navbar.
  useLayoutEffect(() => {
    const wrap = searchMode === 'package' ? searchBarRef.current : flightsRef.current;
    const field = openField ? wrap?.querySelector(`[data-field="${openField}"]`) : null;
    const panel = field ? wrap.querySelector('[data-panel]') : null;
    const stacked = panel ? window.matchMedia?.(STACKED_QUERY) : null;
    if (!stacked) return undefined;
    // A panel the stylesheet turns into a BOTTOM SHEET on a phone (position:fixed, bottom:0)
    // positions itself against the viewport and needs none of this. Writing an inline `top`
    // onto one is actively harmful: with both a top and a bottom set and no height, it
    // stretches between them, which squeezed the scrolling list to 4px and pushed the footer
    // — the Save button — clean off the bottom of the screen.
    const isSheet = () => getComputedStyle(panel).position === 'fixed';
    const place = () => {
      if (isSheet()) { panel.style.top = ''; return; }
      panel.style.top = stacked.matches
        ? `${field.getBoundingClientRect().bottom - wrap.getBoundingClientRect().top + 8}px`
        : '';
    };
    place();
    // Nor does a sheet need the page scrolled under it: it is already against the viewport.
    if (!isSheet() && stacked.matches && panel.getBoundingClientRect().bottom > window.innerHeight) {
      // The bar plus the announcement strip, when one shows (--nav-h is a calc, see navHeight.js).
      const navH = navHeightPx(0);
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({
        top: window.scrollY + field.getBoundingClientRect().top - navH - 8,
        behavior: reduce ? 'instant' : 'smooth',
      });
    }
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [openField, searchMode]);

  // The airport panel has a Save button, so only Save (or Search, which searches what is on
  // screen) keeps what was changed in it: closed any other way, the previously saved airports and
  // travel type come back (Levent, 24 Dec 2026).
  const keepTransport = useRef(false);
  useLayoutEffect(() => {
    if (openField !== 'transport') return undefined;
    const saved = { origins, transport };
    keepTransport.current = false;
    return () => {
      if (keepTransport.current) return;
      setOrigins(saved.origins);
      setTransport(saved.transport);
    };
    // Only opening and closing count: the ticks in between are the unsaved change itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openField]);
  const saveTransport = () => {
    keepTransport.current = true;
    setOpenField(null);
  };

  // Keyboard: focus goes into the panel that opens, Escape closes it, and focus returns to its
  // field. The From/To fields have their own typing panel and only need the way back.
  const panelRef = useRef(null);
  useDialogFocus(panelRef, openField && !AIRPORT_FIELD.test(openField) ? openField : null, {
    modal: false, onClose: () => setOpenField(null),
  });
  const lastAirportField = useRef(null);
  useEffect(() => {
    const was = lastAirportField.current;
    lastAirportField.current = openField && AIRPORT_FIELD.test(openField) ? openField : null;
    if (!was || openField || document.activeElement !== document.body) return;
    flightsRef.current?.querySelector(`[data-airport="${was}"] [role="button"]`)?.focus({ preventScroll: true });
  }, [openField]);
  /** What makes a search field open from the keyboard too. */
  const fieldKeys = (id) => ({ ...pressable(() => toggleField(id)), 'aria-haspopup': 'dialog', 'aria-expanded': openField === id });

  const toggleField = (field) => {
    setAirportQuery('');
    setOpenField((prev) => (prev === field ? null : field));
  };

  // An airport field OPENS on click, it never toggles: the click that lands in its own text
  // box, or on the × beside it, must not shut the panel being typed into.
  const openAirportField = (id) => {
    if (!id) { setOpenField(null); return; }
    setAirportQuery('');
    setOpenField(id);
  };

  // Opening a From/To field puts the caret in it — the field IS the search box here, so
  // without this it would open a panel with nowhere to type.
  useEffect(() => {
    if (openField && AIRPORT_FIELD.test(openField)) {
      airportInputRef.current?.focus({ preventScroll: true });
    }
  }, [openField]);

  const setLeg = (i, patch) =>
    setLegs((prev) => prev.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  // A new leg starts where the last one landed — a multi-city trip is a chain, and typing
  // "Antalya" again as the next From is work the search can do for the traveller.
  const addLeg = () =>
    setLegs((prev) => (prev.length >= MAX_LEGS
      ? prev
      : [...prev, { from: prev[prev.length - 1].to, to: '', date: '' }]));
  const removeLeg = (i) =>
    setLegs((prev) => (prev.length <= MIN_LEGS ? prev : prev.filter((_, j) => j !== i)));

  // Switching trip type carries the route across rather than emptying it: the flight already
  // described is the same flight whichever shape the trip turns out to take. The form being left
  // wins on both ways: the first flight used to keep its preset Brussels beside a "To" taken from
  // a swapped route, which made it Brussels–Brussels (Levent, 23 Dec 2026, 04C-D.18).
  const selectTripType = (id) => {
    if (id === tripType) return;
    setOpenField(null);
    setAirportQuery('');
    if (id === 'multicity') {
      setLegs((prev) => {
        const from = flightFrom || (flightTo ? '' : prev[0].from);
        return [
          { from, to: sameAirport(from, flightTo) ? '' : flightTo, date: flightDate || prev[0].date },
          ...prev.slice(1),
        ];
      });
    } else if (tripType === 'multicity') {
      const [first] = legs;
      if (first.from || first.to) {
        setFlightFrom(first.from);
        setFlightTo(sameAirport(first.from, first.to) ? '' : first.to);
      }
      if (first.date) setFlightDate(first.date);
    }
    setTripType(id);
  };

  // Not today: the earliest departure anyone may pick is 24 hours out, in Belgian time
  // (utils/leadTime.js). The name stays for the calendar code that reads it as "the floor".
  const todayISO = earliestCheckInISO();
  // The last date each calendar offers (Levent, 2 Dec 2026): Flight + Hotel the 12-month search
  // horizon, Hotel only and Flight only 16 months. A remembered date past it is dropped, not kept.
  const stayMaxDate = lastDateFor(transport === 'package' ? 'package' : 'hotel');
  const flightMaxDate = lastDateFor('flight');
  useEffect(() => {
    if (date && date > stayMaxDate) setDate('');
  }, [date, stayMaxDate]);
  useEffect(() => {
    if (flightDate && flightDate > flightMaxDate) setFlightDate('');
    if (flightReturnDate && flightReturnDate > flightMaxDate) setFlightReturnDate('');
  }, [flightDate, flightReturnDate, flightMaxDate]);

  const totalAdults   = roomsList.reduce((n, r) => n + r.adults, 0);
  const totalChildren = roomsList.reduce((n, r) => n + r.children, 0);

  /**
   * Destinations this departure airport cannot reach (UI-05 / Ch1 §9A, case 19).
   *
   * Asked only for a Flight + Hotel search with EXACTLY ONE airport chosen. The endpoint takes
   * one origin, and with several picked a destination is reachable when any of them reaches it
   * — answering that needs a request per airport, and until it exists greying nothing is the
   * honest answer rather than greying on the first airport alone. No preference means every
   * airport, so nothing is narrowed either.
   *
   * `travelDays` is deliberately not sent. A narrower question produces more NOT_FEASIBLE
   * answers, and the failure that costs us money is greying a destination the traveller could
   * in fact have flown, not leaving one selectable that a later search rules out.
   */
  // Several ticked airports (4 Nov 2026): one check per airport, and a destination is greyed only
  // when none of them reaches it. Capped, so a long list cannot fire a burst of requests; above
  // the cap nothing is greyed (unknown is not impossible).
  const feasibilityOrigins = (transport === 'package' && chosenOrigins.length >= 1 && chosenOrigins.length <= MAX_FEASIBILITY_ORIGINS)
    ? chosenOrigins
    : [];
  const feasibilityOrigin = feasibilityOrigins.length === 1 ? feasibilityOrigins[0] : '';
  // No date chosen: every flight check below looks at the whole 12 months (`span: 'year'`, the
  // admin's route check). Before 27 Nov 2026 it looked at the next 31 days only, which greyed
  // every summer-only route in winter (Brussels: Bodrum, Marmaris, Fethiye…).
  const checkSpan = date ? undefined : 'year';
  // A trip length the traveller chose counts for the Search check (Levent, 27 Nov 2026); "Geen
  // voorkeur" asks about every length.
  const durationBand = duration ? findBand(duration) : null;
  const checkTravelDays = durationBand
    ? Array.from({ length: durationBand.maxDays - durationBand.minDays + 1 }, (_, i) => durationBand.minDays + i).join(',')
    : undefined;
  const { unreachable: unreachableDests } = useDestinationFeasibility({
    enabled: feasibilityOrigins.length > 0,
    origins: feasibilityOrigins,
    // Only a date the traveller actually chose narrows the window; otherwise the whole year.
    from: date || undefined,
    to: date ? isoAddDays(date, Math.max(0, Number(flexDays) || 0)) : undefined,
    span: checkSpan,
    adults: totalAdults,
    children: totalChildren,
  });

  /** A place the chosen airport cannot reach. Matched on the destination code the API keys by. */
  const placeUnavailable = (item) =>
    !!unreachableDests && !!item?.code && unreachableDests.has(String(item.code).toUpperCase());

  /**
   * The other direction (UI-05, case 20): departure airports that can reach what was chosen.
   *
   * Only CITY picks carry a hotel destination code — `p.code` on a city is `hotels
   * .destinationCode`, which is exactly what this endpoint keys on. A whole country or a region
   * carries its own code (`Country.code`, not even the ISO one), and the destination codes
   * underneath it live in the modal's lazily-fetched places, not here. So with only a country
   * picked we ask nothing and grey nothing.
   *
   * That is not a gap, it is case 20: "Turkey picked: ANR selectable when another Turkish
   * destination works". With the country as a whole chosen, any Turkish destination keeps every
   * airport in play, which is precisely what greying nothing says. Pick Antalya specifically and
   * the question becomes answerable, so ANR greys.
   *
   * `origins` is the union over every destination asked about, so picking two cities keeps an
   * airport that serves either of them.
   */
  const destinationCodes = destSelection.places
    .filter((p) => p.type === 'city' && p.code)
    .map((p) => String(p.code));
  /**
   * The departure days this search can actually fly (UI-01 / Ch1 §7, §9A).
   *
   * The homepage was the one calendar of the three still offering every day. It asks about the
   * same destinations as the airport question below, and only once the traveller has named at
   * least one: with nothing chosen there is no question to ask, and a calendar greyed on a
   * search nobody has described yet would be greyed on nothing.
   *
   * The whole 12-month search horizon (Levent, 1 Dec 2026: Mykonos in winter greyed, its summer
   * selectable). The hook asks a quarter at a time, nearest first, so the first months grey as
   * fast as before and the later ones follow; until a month is answered its days stay selectable
   * (`makeIsUnavailable` judges only the answered range).
   *
   * Judged for the departure airport(s) and the trip length the traveller chose, the same ones
   * the search will use: no airport chosen is every airport, no length is every length.
   */
  const heroDates = usePackageDepartureDates({
    enabled: transport === 'package' && destinationCodes.length > 0,
    destinations: destinationCodes,
    origins: transport === 'package' ? chosenOrigins : [],
    travelDays: checkTravelDays,
    from: todayISO,
    to: lastDepartureISO(),
    adults: totalAdults,
    children: totalChildren,
  });
  const heroSummary = useMemo(() => departureSummary(heroDates.dates), [heroDates.dates]);
  const departureUnavailable = useMemo(
    // The traveller's ± window counts: a day flies if any day inside it does, which is exactly
    // what the search will do with it.
    () => makeIsUnavailable(heroDates.dates, flexDays, heroDates.range),
    [heroDates.dates, heroDates.range, flexDays]
  );

  // A whole country (no place inside it ticked) is checked too since 27 Nov 2026 (Levent: Cologne
  // + Barbados): the admin expands it to its destinations, and an airport serves it when it
  // reaches ANY of them, which is case 20 above. A region still cannot be checked, so a pick with
  // a region in it is not judged at all (unknown is not impossible).
  const pickedCountryIdsNow = new Set(destSelection.places.map((p) => String(p.countryId)));
  const wholeCountryCodes = destSelection.countries
    .filter((c) => c?.code && !pickedCountryIdsNow.has(String(c.id)))
    .map((c) => String(c.code));
  const regionPicked = destSelection.places.some((p) => p.type === 'region');
  const { origins: reachableOrigins, state: reachableState } = usePackageAirports({
    enabled: transport === 'package' && !regionPicked && (destinationCodes.length > 0 || wholeCountryCodes.length > 0),
    destinations: destinationCodes,
    countries: wholeCountryCodes,
    from: date || undefined,
    to: date ? isoAddDays(date, Math.max(0, Number(flexDays) || 0)) : undefined,
    span: checkSpan,
    travelDays: checkTravelDays,
    adults: totalAdults,
    children: totalChildren,
  });

  /**
   * UI-06 (Ch1 §9A, Ch3 §4A): a destination pick held back while we check it against the
   * airports already ticked. The SAME question as `reachableOrigins` just above, asked about the
   * pick before it is applied instead of after, so the answer the panel gives is the one the
   * airport list would give a moment later.
   *
   * `selected` is read live, so the traveller can also answer by changing airports: untick
   * Antwerp, and nothing clashes any more.
   */
  // Bumped to send focus back to the question (Search pressed while it is still open).
  const [clashFocus, setClashFocus] = useState(0);
  const destClash = useAirportClash({
    selected: transport === 'package' && !noPreference ? chosenOrigins : [],
    query: {
      from: date || undefined,
      to: date ? isoAddDays(date, Math.max(0, Number(flexDays) || 0)) : undefined,
      span: checkSpan,
      travelDays: checkTravelDays,
      adults: totalAdults,
      children: totalChildren,
    },
  });
  // Nothing clashes, or the check could not say: the pick goes through as it was made. Done
  // while rendering (React's "adjust state when a value changes" pattern), so the field never
  // paints the old destination for a frame after the answer arrived.
  if (destClash.clear) {
    setDestSelection(destClash.pending.value);
    destClash.settle();
  }

  // "Remove ANR and continue": untick exactly the airports that cannot fly there, apply the
  // pick, and nothing else. `verdict.keep` is never empty here ('some'), so this can never
  // turn the search into No preference behind the traveller's back.
  const removeClashingAirports = () => {
    const drop = new Set(destClash.verdict.clashing);
    setOrigins((prev) => prev.filter((c) => !drop.has(String(c).toUpperCase())));
    setDestSelection(destClash.pending.value);
    destClash.settle();
  };

  const setRoomAdults = (roomIdx, next) =>
    setRoomsList((prev) =>
      prev.map((r, i) => (i === roomIdx ? { ...r, adults: Math.max(1, Math.min(9, next)) } : r))
    );

  // keep one date-of-birth slot per child in the room
  const setRoomChildren = (roomIdx, next) =>
    setRoomsList((prev) =>
      prev.map((r, i) => {
        if (i !== roomIdx) return r;
        const n = Math.max(0, Math.min(6, next));
        const dobs = r.dobs.slice(0, n);
        while (dobs.length < n) dobs.push('');
        return { ...r, children: n, dobs };
      })
    );

  const updateChildDob = (roomIdx, childIdx, val) =>
    setRoomsList((prev) =>
      prev.map((r, i) =>
        i === roomIdx ? { ...r, dobs: r.dobs.map((d, j) => (j === childIdx ? val : d)) } : r
      )
    );

  const addRoom = () =>
    setRoomsList((prev) => (prev.length >= MAX_ROOMS ? prev : [...prev, { adults: 2, children: 0, dobs: [] }]));

  const removeRoom = (roomIdx) =>
    setRoomsList((prev) => (prev.length === 1 ? prev : prev.filter((_, i) => i !== roomIdx)));

  const ageFromDob = (dob) => ageAtCheckIn(dob, date);
  // A date of birth that is no child's on the travel date (in the future, or 18 and older): the
  // field says which and why, and nothing is searched or remembered with it.
  const dobsWrong = hasChildDobProblem(roomsList.flatMap((r) => r.dobs), date);

  // Remember the party as it stands in the panel (utils/paxStore): who travels, which room each
  // is in, and the children's dates. Positional, blanks kept: the store pairs dates and ages by
  // index, so a first child with no birthday must not take the second child's age.
  // 8 is the pages' CHILD_AGE_DEFAULT, used for the same reason: a price needs an age.
  const commitPax = (list = roomsList) => {
    const dobs = list.flatMap((r) => (cleanChildDobs(r.dobs.join(','), date) || r.dobs.map(() => '').join(',')).split(',').slice(0, r.dobs.length));
    savePax({
      adults: String(list.reduce((n, r) => n + r.adults, 0)),
      children: String(list.reduce((n, r) => n + r.children, 0)),
      rooms: String(list.length),
      occupancy: occupancyOf(list),
      childAges: dobs.map((d) => ageFromDob(d) ?? 8).join(','),
      childDobs: dobs.join(','),
    });
  };

  // The travellers panel's Save (or closing it by clicking away) commits the party, not only
  // the Search button: Levent (2 Dec 2026) saved his family here, then went to a hotel by its
  // name and the hotel page had nothing, because nothing had been stored.
  const travelersWasOpen = useRef(false);
  useEffect(() => {
    if (openField === 'travelers') { travelersWasOpen.current = true; return; }
    if (travelersWasOpen.current) { travelersWasOpen.current = false; commitPax(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openField]);

  // Params common to every search (dates, occupancy, duration band). `sel` is the destination
  // being searched, which is the committed one unless a held UI-06 pick goes through with it.
  const buildBaseParams = (sel = destSelection) => {
    // Any length with a date still needs a stay to price: the week band, as before.
    const band = findBand(duration) || findBand('6-10 days');
    // Day counting is per product (spec 3.4). Hotel Only: the band counts STAY days, so 8 days
    // from 25 Oct checks out on 1 Nov. Package: it counts TRAVEL days, outbound to return
    // departure inclusive, so the same 8 days fly home on 1 Nov, while the hotel nights come
    // from the flight times, which only the backend knows. Same date today, named for what it
    // is. Both helpers count in local dates, so no timezone can shift the day.
    let checkOut = '';
    if (date) {
      checkOut = (transport === 'hotel_only'
        ? stayCheckOut(date, band.days)
        : packageReturnDate(date, band.days)) || '';
    }
    // Ages are what the supplier prices on; the DATES are what gets booked and what the
    // checkout has to pre-fill, so both ride along from the one place they were typed.
    // Positions kept: a first child without a date must not take the second child's.
    const childDobs = roomsList.flatMap((r) => r.dobs);
    const childAges = childDobs.map((d) => ageFromDob(d) ?? 8);
    const qs = new URLSearchParams({
      checkIn:  date || '',
      checkOut: checkOut || '',
      adults:   String(totalAdults),
      children: String(totalChildren),
      rooms:    String(roomsList.length),
    });
    // Any length and no date: no duration at all, so the 12-month answer is used.
    const sendBand = !!duration || !!date;
    if (sendBand) qs.set('duration', band.label);
    // "± 2 days" travels with the search rather than being forgotten at the calendar: the
    // results page reads the dates it is given, and this says how firm those dates are.
    if (flexDays > 0) qs.set('flex', String(flexDays));
    // The results "Travel time" filter reads these as NIGHTS, so convert the band's day range.
    if (sendBand) {
      qs.set('minNights', String(stayDaysToNights(band.minDays)));
      qs.set('maxNights', String(stayDaysToNights(band.maxDays)));
    }
    if (childAges.length) qs.set('childAges', childAges.join(','));
    if (childDobs.some(Boolean)) qs.set('childDobs', childDobs.join(','));
    // The traveller has just pressed search, so this party is their answer, not a draft:
    // remember it for 8 days (utils/paxStore). Every search handler on this page routes
    // through here, so there is one place this can be forgotten.
    commitPax();
    // Who sleeps in which room travels with the search (several rooms only).
    if (roomsList.length > 1) qs.set('occupancy', occupancyOf(roomsList));
    // The transport decision, carried to the results sidebar and on into every hotel
    // page's flight search. Origin rides even in own-transport mode so flipping to
    // "incl. flight" later starts from the airport picked here, not from the default.
    qs.set('transport', transport === 'package' ? 'package' : 'hotel_only');
    // No preference sends no airport: the results page reads a missing origin as "every
    // active departure airport" (spec 3.2), not as Brussels.
    if (!noPreference) {
      qs.set('origin', chosenOrigins[0]);
      if (chosenOrigins.length > 1) qs.set('origins', chosenOrigins.join(','));
    }

    // The trip itself, kept for a week (utils/searchStore) so a holiday shopped over several
    // visits does not start from an empty form each time. The party is deliberately NOT
    // included: it lives in paxStore on its own 8-day window because it carries children's
    // dates of birth, and folding it in here would tie the two windows together.
    saveSearch({
      mode: 'package',
      countries: sel.countries,
      places: sel.places,
      date,
      flexDays,
      duration,
      transport: transport === 'package' ? 'package' : 'hotel_only',
      origins: noPreference ? [] : chosenOrigins,
    });

    return qs;
  };

  // Ticked airports with no package at all in the next 12 months (Levent, 25 Nov 2026: Lille).
  // Asked whatever the destination; only a proven NONE blocks, a running or failed check never does.
  const { noPackage: originsWithoutPackage } = useOriginPackages({
    enabled: transport === 'package' && !noPreference && chosenOrigins.length > 0 && chosenOrigins.length <= MAX_FEASIBILITY_ORIGINS,
    origins: chosenOrigins,
    adults: totalAdults,
    children: totalChildren,
  });

  // Search only for a combination that can fly (Levent, 4 Nov 2026): proven "no package" disables
  // it with the reason, the check still running holds it briefly, a failed check never blocks.
  // Choices are left exactly as they are. Whole countries count as asked-about destinations
  // (27 Nov 2026); with a region in the pick nothing was asked, so nothing blocks.
  const gate = searchGate({
    transport,
    chosenOrigins: noPreference ? [] : chosenOrigins,
    destinationCodes: [...destinationCodes, ...wholeCountryCodes],
    reachable: reachableOrigins,
    state: reachableState,
    originsWithoutPackage,
  });

  // PACKAGE search — destination chosen via the country → destination modal (unchanged behaviour).
  const handleSearch = () => {
    if (openField === 'transport') saveTransport();
    if (gate !== 'ok') return;
    if (dobsWrong) { setOpenField('travelers'); return; }
    // UI-06: a clash question still open has not been answered, and searching would answer it
    // for the traveller (either way). Take them back to it instead.
    if (destClash.asking) {
      setClashFocus((n) => n + 1);
      return;
    }
    // A pick still being checked is not a no: unknown is not impossible, so it is searched as
    // picked rather than the search quietly running on the destination it replaced.
    let sel = destSelection;
    if (destClash.pending) {
      sel = destClash.pending.value;
      setDestSelection(sel);
      destClash.settle();
    }
    const selCities    = sel.places.filter((p) => p.type === 'city');
    const selRegions   = sel.places.filter((p) => p.type === 'region');
    // A country is searched WHOLE only when no specific place inside it was picked; if the
    // traveller ticked cities/regions in a country, those represent it instead (this mirrors the
    // DestinationModal's own "Entire country vs N places" semantics).
    const pickedCountryIds = new Set(sel.places.map((p) => p.countryId));
    const wholeCountries   = sel.countries.filter((c) => !pickedCountryIds.has(c.id));
    // countries match hotels.countryCode (== Country.code — NOT the ISO code; e.g. Cyprus is 'NY'
    // not 'CY', UK is 'UK' not 'GB'); cities match hotels.destinationCode. Send the exact codes.
    const destParam = selCities[0]?.code || wholeCountries[0]?.code || sel.countries[0]?.code || '';
    const qs = buildBaseParams(sel);
    qs.set('destination', destParam);
    qs.set('destinationLabel', sel === destSelection ? destinationLabel : selectionLabel(sel, i18n.language, t));
    if (wholeCountries.length) qs.set('countries', wholeCountries.map((c) => c.code).join(','));
    if (selCities.length)      qs.set('cities',    selCities.map((p) => p.code).join(','));
    if (selRegions.length)     qs.set('regions',   selRegions.map((p) => p.code).join(','));
    navigate(`/results?${qs.toString()}`);
  };

  // The route IS the search: both airports named, and a date for every flight. A search that
  // is not ready yet OPENS the field it is missing instead of leaving for the results page
  // with a date nobody chose — the traveller pressed Search, so answer the next question.
  const firstUnanswered = () => {
    if (tripType === 'multicity') {
      for (let i = 0; i < legs.length; i++) {
        if (!airportCodeOf(legs[i].from)) return `leg${i}From`;
        if (!airportCodeOf(legs[i].to) || sameAirport(legs[i].from, legs[i].to)) return `leg${i}To`;
        if (!legs[i].date)                return `leg${i}Date`;
      }
      return null;
    }
    if (!fromCode)   return 'flightFrom';
    if (!toCode || toCode === fromCode) return 'flightTo';
    if (!flightDate) return 'flightDate';
    if (tripType === 'roundtrip' && !flightReturnDate) return 'flightReturn';
    return null;
  };

  const handleFlightSearch = () => {
    const missing = firstUnanswered();
    if (missing) {
      if (AIRPORT_FIELD.test(missing)) openAirportField(missing);
      else setOpenField(missing);
      return;
    }

    // Same week-long memory as the package tab, and the same reason: a flights-only search is
    // re-run across visits too. Saved only once the form is complete — the guard above means
    // a half-filled search never reaches here. Passenger counts stay out of it, as above.
    saveSearch({
      mode: 'flight',
      flightFrom, flightTo, flightDate, flightReturnDate,
      tripType, directOnly,
    });
    // Leg one is the search the /flights page runs; the rest of a multi-city trip rides along
    // in `legs` so nothing the traveller typed is dropped on the way there.
    const lead = tripType === 'multicity' ? legs[0] : { from: flightFrom, to: flightTo, date: flightDate };
    const qs = new URLSearchParams({
      from: lead.from,
      to: lead.to,
      date: lead.date,
      returnDate: tripType === 'roundtrip' ? flightReturnDate : '',
      adults: String(flightAdults),
      children: String(flightChildren),
      infants: String(flightInfants),
      tripType,
      direct: String(directOnly),
    });
    if (tripType === 'multicity') {
      qs.set('legs', legs.map((l) => `${airportCodeOf(l.from)}-${airportCodeOf(l.to)}-${l.date}`).join('|'));
    }
    navigate(`/flights?${qs.toString()}`);
  };

  const swapFlightFields = (fromSetter, toSetter, fromVal, toVal) => {
    fromSetter(toVal);
    toSetter(fromVal);
  };

  const durationLabel = (label) => {
    if (!label) return t('hero.anyLength', 'Any length');
    const band = DURATIONS.find((d) => d.label === label);
    return band ? t(`hero.durations.${band.key}`, band.label) : label;
  };

  const roomsLabel = t('hero.roomCount', {
    count: roomsList.length,
    defaultValue_one: '{{count}} room',
    defaultValue_other: '{{count}} rooms',
  });

  // Compact for the search-bar field, which has limited width. The full
  // adults/children breakdown is shown in the dropdown's footer instead.
  const travelersLabel = totalChildren > 0
    ? `${t('hero.travellerCount', {
        count: totalAdults + totalChildren,
        defaultValue_one: '{{count}} traveller',
        defaultValue_other: '{{count}} travellers',
      })} · ${roomsLabel}`
    : `${t('hero.adultCount', {
        count: totalAdults,
        defaultValue_one: '{{count}} adult',
        defaultValue_other: '{{count}} adults',
      })} · ${roomsLabel}`;

  const adultsText = t('hero.adultCount', {
    count: totalAdults,
    defaultValue_one: '{{count}} adult',
    defaultValue_other: '{{count}} adults',
  });
  const childrenText = t('hero.childCount', {
    count: totalChildren,
    defaultValue_one: '{{count}} child',
    defaultValue_other: '{{count}} children',
  });
  const travelersDetail = `${adultsText}${totalChildren > 0 ? `, ${childrenText}` : ''} · ${roomsLabel}`;

  // "1 Adult · Economy" / "2 Adults, 1 Child · Business" — the party spelled out rather than
  // totalled, because who is flying changes the fare as much as how many.
  const flightPaxLabel = [
    t('hero.flights.paxAdult', {
      count: flightAdults,
      defaultValue_one: '{{count}} Adult',
      defaultValue_other: '{{count}} Adults',
    }),
    flightChildren
      ? t('hero.flights.paxChild', {
          count: flightChildren,
          defaultValue_one: '{{count}} Child',
          defaultValue_other: '{{count}} Children',
        })
      : '',
    flightInfants
      ? t('hero.flights.paxInfant', {
          count: flightInfants,
          defaultValue_one: '{{count}} Infant',
          defaultValue_other: '{{count}} Infants',
        })
      : '',
  ].filter(Boolean).join(', ');

  const formatDate = (dateStr) => {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', year: 'numeric' });
  };

  /**
   * Split an airport string into the two lines the field shows: the short name with its code
   * on the value line, the full name underneath. "Brussels Airport (BRU)" reads as
   * "Brussels (BRU)" over "Brussels Airport"; "Hurghada, Egypt (HRG)" as "Hurghada (HRG)"
   * over "Hurghada, Egypt". Anything that isn't in that shape is left alone.
   */
  const airportParts = (str) => {
    const m = /^(.*?)\s*\(([A-Za-z]{3})\)$/.exec(String(str || '').trim());
    if (!m) return { value: str || '', hint: '' };
    const full = m[1];
    const short = full.split(',')[0].replace(/\s+Airport$/i, '').trim() || full;
    return { value: `${short} (${m[2].toUpperCase()})`, hint: full };
  };
  const fromCode = airportCodeOf(flightFrom);
  const toCode   = airportCodeOf(flightTo);

  // The flights tab asks its questions IN ORDER, the way an airline's own site does: where
  // from and where to first, and only once there is a route does the rest of the search —
  // dates and who is flying — appears to be filled in. A first-time visitor meets two fields
  // and a button rather than six fields they must read past to find the two that matter.
  // Multi-city is the exception: its dates live on the legs themselves, and the party
  // underneath belongs to the whole trip, so that row is always there.
  const showDetails = tripType === 'multicity' || Boolean(fromCode && toCode);

  // Which airport panel belongs to an open field, and what picking a row in it does. Every
  // From/To on this tab resolves through here — the round-trip pair and the multi-city legs
  // alike — so the two can never drift apart. Picking the airport the other end already has
  // clears that end and asks for it again: no flight leaves from where it lands.
  const airportPanelFor = (id) => {
    const departures = {
      title: t('hero.flights.departingFrom', 'Departing from'),
      fallback: departureOptions,
      fallbackLabel: t('hero.flights.departureAirports', 'Departure airports'),
    };
    const arrivals = {
      title: t('hero.flights.goingTo', 'Going to'),
      // The shortlist keeps its English country as the lookup key and shows the
      // reader's word for it.
      fallback: DESTINATION_OPTIONS.map((a) => ({
        ...a,
        country: t(`hero.countries.${a.country}`, a.country),
      })),
      fallbackLabel: t('hero.flights.popularSearches', 'Popular searches'),
    };
    if (id === 'flightFrom') {
      return { ...departures, onPick: (a) => {
        const clash = sameAirport(airportToValue(a), flightTo);
        setFlightFrom(airportToValue(a));
        if (clash) setFlightTo('');
        advanceRef.current = toCode && !clash ? null : 'flightTo';
      } };
    }
    if (id === 'flightTo') {
      return { ...arrivals, onPick: (a) => {
        const clash = sameAirport(airportToValue(a), flightFrom);
        setFlightTo(airportToValue(a));
        if (clash) setFlightFrom('');
        advanceRef.current = clash ? 'flightFrom' : flightDate ? null : 'flightDate';
      } };
    }
    const m = /^leg(\d+)(From|To)$/.exec(id || '');
    if (!m) return null;
    const i = Number(m[1]);
    const side = m[2] === 'From' ? 'from' : 'to';
    // Only the first leg leaves from home; every later one leaves from wherever the traveller
    // has flown to, so its shortlist is destinations rather than departure airports.
    const base = side === 'from' && i === 0 ? departures : arrivals;
    return {
      ...base,
      onPick: (a) => {
        const leg = legs[i] || {};
        const other = side === 'from' ? 'to' : 'from';
        const clash = sameAirport(airportToValue(a), leg[other]);
        setLeg(i, { [side]: airportToValue(a), ...(clash ? { [other]: '' } : {}) });
        advanceRef.current = side === 'from'
          ? (airportCodeOf(leg.to) && !clash ? null : `leg${i}To`)
          : clash ? `leg${i}From` : (leg.date ? null : `leg${i}Date`);
      },
    };
  };

  // Closing an airport panel lands on whatever the pick queued up — the next blank field, or
  // nothing at all when the traveller only changed their mind about one already answered.
  const closeAirportPanel = () => {
    const next = advanceRef.current;
    advanceRef.current = null;
    openAirportField(next);
  };

  /**
   * One From/To field. Closed it reads as three lines — FROM / "Brussels (BRU)" / "Brussels
   * Airport". Open, the middle line becomes a text box and the panel hangs under it, because
   * this tab is TYPE-then-pick: the airports it sells are a 1,300-row table in the dashboard,
   * not a shortlist anyone can scroll, and the package tab's pick-from-a-list panel cannot
   * reach the ones no shortlist names.
   */
  const airportField = ({ id, value, label, icon, placeholder, hint, extraClass = '', onClear }) => {
    const open = openField === id;
    const parts = airportParts(value);
    const panel = open ? airportPanelFor(id) : null;
    return (
      <div
        key={id}
        data-airport={id}
        className={`${styles.sf} ${extraClass} ${open ? styles.sfActive : ''}`}
        onClick={() => openAirportField(id)}
      >
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>{icon}</span>
          <span className={styles.sfLabel}>{label}</span>
        </div>
        <div className={styles.sfBody}>
          {open ? (
            <input
              ref={airportInputRef}
              className={styles.sfInput}
              value={airportQuery}
              /* The airport already chosen stays readable as the placeholder, so opening the
                 field to change it never looks like it has been wiped. */
              placeholder={parts.value || placeholder}
              onChange={(e) => setAirportQuery(e.target.value)}
              onKeyDown={(e) => airportNavRef.current?.(e)}
              aria-label={label}
              autoComplete="off"
            />
          ) : (
            <span className={`${styles.sfValue} ${!value ? styles.sfPlaceholder : ''}`}
              {...pressable(() => openAirportField(id))} aria-label={`${label}: ${parts.value || placeholder}`}>
              {parts.value || placeholder}
            </span>
          )}
          {(value || (open && airportQuery)) && (
            <button
              type="button"
              className={styles.sfClear}
              aria-label={t('hero.flights.clearField', {
                field: String(label).toLowerCase(),
                defaultValue: 'Clear {{field}}',
              })}
              onClick={(e) => { e.stopPropagation(); onClear(); advanceRef.current = null; openAirportField(id); }}
            >
              {ICON_X}
            </button>
          )}
        </div>
        <span className={styles.sfHint}>
          {open ? t('hero.flights.typeAirport', 'Type a city, airport or code') : (parts.hint || hint)}
        </span>
        {panel && (
          <div className={styles.sfPanel}>
            <AirportSearch
              title={panel.title}
              fallback={panel.fallback}
              fallbackLabel={panel.fallbackLabel}
              query={airportQuery}
              navRef={airportNavRef}
              onPick={panel.onPick}
              onClose={closeAirportPanel}
            />
          </div>
        )}
      </div>
    );
  };

  /** A date field. The calendar itself floats under the whole card — see `datePanel`. */
  const dateField = ({ id, value, label, hint }) => {
    const open = openField === id;
    return (
      <div
        key={id}
        data-field={id}
        className={`${styles.sf} ${open ? styles.sfActive : ''}`}
        onClick={() => toggleField(id)}
        {...fieldKeys(id)}
      >
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>{ICON_CAL}</span>
          <span className={styles.sfLabel}>{label}</span>
        </div>
        <div className={styles.sfBody}>
          <span className={`${styles.sfValue} ${!value ? styles.sfPlaceholder : ''}`}>
            {formatDate(value) || t('hero.flights.selectDate', 'Select date')}
          </span>
          {caret(open)}
        </div>
        <span className={styles.sfHint}>{hint}</span>
      </div>
    );
  };

  // The open date field's calendar: what it shows, how far back it may go, and what a picked
  // day invalidates. A leg cannot leave before the leg in front of it has landed, and a return
  // cannot come home before the outbound has left — a date that a new choice has just made
  // impossible is CLEARED rather than left sitting there quietly wrong.
  const datePanel = (() => {
    if (openField === 'flightDate') {
      return {
        value: flightDate,
        min: todayISO,
        onChange: (iso) => {
          setFlightDate(iso);
          if (flightReturnDate && flightReturnDate < iso) setFlightReturnDate('');
        },
      };
    }
    if (openField === 'flightReturn') {
      return { value: flightReturnDate, min: flightDate || todayISO, onChange: setFlightReturnDate };
    }
    const m = /^leg(\d+)Date$/.exec(openField || '');
    if (!m) return null;
    const i = Number(m[1]);
    return {
      value: legs[i]?.date || '',
      min: legs[i - 1]?.date || todayISO,
      onChange: (iso) => setLegs((prev) => prev.map((l, j) => {
        if (j === i) return { ...l, date: iso };
        return j > i && l.date && l.date < iso ? { ...l, date: '' } : l;
      })),
    };
  })();

  const directOnlyToggle = (
    <button
      className={`${styles.directCheck} ${directOnly ? styles.directCheckActive : ''}`}
      onClick={() => setDirectOnly((v) => !v)}
      aria-pressed={directOnly}
    >
      <span className={styles.directCb}>
        {directOnly && (
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
        )}
      </span>
      {t('hero.flights.directOnly', 'Direct flights only')}
      <span
        className={styles.infoDot}
        title={t(
          'hero.flights.directOnlyInfo',
          'Hides any flight with a stopover — fewer results, no connections.'
        )}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
      </span>
    </button>
  );

  const flightSearchButton = (
    <button className={styles.searchBtn} onClick={handleFlightSearch}>
      {ICON_SEARCH}
      {/* The homepage's button text is written for holidays ("Toon vakanties"); the flights
          page (/vliegtickets) says what it does. */}
      {flightsOnly ? t('hero.searchFlights', 'Search flights') : (searchBtnText || t('hero.search', 'Search'))}
    </button>
  );

  // "Flying from" field text: one airport reads as itself, several read as a count —
  // "4 airports" tells the traveller their whole selection is held, in space one name takes.
  const originsLabel = noPreference
    ? t('hero.transport.noPreference', 'No preference')
    : chosenOrigins.length === 1
      ? `${airportCity(chosenOrigins[0])} (${chosenOrigins[0]})`
      : t('hero.airportCount', {
          count: chosenOrigins.length,
          defaultValue_one: '{{count}} airport',
          defaultValue_other: '{{count}} airports',
        });

  // Second line under each field's value: what the field is FOR, in the traveller's words.
  // Where the answer is already known it says the answer instead of the instruction — the
  // "Flying from" hint names the airport whose code sits above it.
  const originsHint = transport === 'hotel_only'
    ? t('hero.noFlightHotelOnly', 'No flight, hotel only')
    : noPreference ? t('hero.allDepartureAirports', 'All departure airports')
    : chosenOrigins.length === 1 ? airportLabel(chosenOrigins[0])
    : t('hero.airportsSelected', {
        count: chosenOrigins.length,
        defaultValue_one: '{{count}} airport selected',
        defaultValue_other: '{{count}} airports selected',
      });
  const dateHint = flexDays > 0
    ? t('hero.flexibleDays', {
        count: flexDays,
        defaultValue_one: 'Flexible ± {{count}} day',
        defaultValue_other: 'Flexible ± {{count}} days',
      })
    : t('hero.selectDepartureDate', 'Select departure date');

  // The little chevron on the fields that open a panel — pointing down, and up while open.
  const caret = (open) => (
    <svg className={`${styles.sfCaret} ${open ? styles.sfCaretOpen : ''}`} width="16" height="16"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
  );

  // Airports arrive knowing their country (an ISO code from the dashboard, or the flag emoji
  // the seed carries) but not what to call it — the picker groups them under the flag AND the
  // country's name. Order is the agency's, not the alphabet's: Belgium, the home market,
  // always leads. Any other country the dashboard adds is named by the browser and falls in
  // behind them, so a new departure country needs no website release.
  const COUNTRY_ORDER = { BE: 1, NL: 2, DE: 3, FR: 4, LU: 5, GB: 6 };
  // Shared with the destination picker — see utils/countryName for why the ISO code
  // decides the word rather than whatever the dashboard stored.
  const groupName = (iso) => countryName(iso, i18n.language, iso || '');

  // The groups the panel shows, popular airports leading — see departureGroups in
  // utils/airports for why the country grouping made the dashboard's Popular setting invisible.
  const countryGroups = departureGroups(allAirports, {
    popularLabel: t('hero.transport.popularAirports', 'Popular departure airports'),
    labelFor: groupName,
    countryOrder: COUNTRY_ORDER,
  });

  // An airport this search cannot fly from is left out rather than shown dead. The rule, and
  // why dropping rows is safe when greying them was the contract's wording, is in
  // visibleAirportGroups.
  const { groups: visibleCountryGroups, hiddenCount: hiddenAirportCount } = visibleAirportGroups(
    countryGroups,
    reachableOrigins,
    (code) => !noPreference && chosenOrigins.includes(code)
  );

  // The country flag beside a name: a real image (flagcdn), because Windows has no flag
  // glyphs and would print the emoji as the bare letters "BE". The emoji stays as the
  // fallback for a country flagcdn doesn't know.
  const countryFlag = (g, className) => {
    const url = flagUrl(g.iso);
    return url
      ? <img className={className} src={url} alt="" decoding="async" aria-hidden="true" />
      : <span className={className}>{g.emoji}</span>;
  };

  // Airport lookup used by the "Your selection" sidebar to render the picked codes.
  const airportByCode = (code) => allAirports.find((a) => a.code === code) || null;

  // The Flights-only tab's "Departing from" list, in the shape /website/geo/airports returns.
  // It is the LIVE §25 master list, not the seed the shortlist used to be built from, so an
  // airport the team adds in the dashboard shows up on this tab too. The dashboard writes a
  // terminal as "City, Airport name" and the city is already its own field here, so the
  // duplicate city is trimmed off the front of the name rather than printed twice.
  const departureOptions = allAirports.map((a) => {
    const city = a.city || '';
    const name = city && a.label?.startsWith(`${city},`) ? a.label.slice(city.length + 1).trim() : a.label;
    return { code: a.code, name, city, country: '', flag: a.country, isoCode: airportIso(a) };
  });

  // One airport row of the picker — a CHECKBOX, not a radio: several can be on at once,
  // and clicking one must not close the panel mid-selection. The flag lives on the country
  // group header now, so the row itself is CITY / IATA code / tick circle — the city, not
  // the terminal's name, because "Brussels BRU" says everything "Brussels Airport" does in
  // half the width, and the code is what distinguishes two airports of the same city.
  const airportRow = (a) => {
    const on = !noPreference && chosenOrigins.includes(a.code);
    // No package reaches the chosen destination from here (UI-05). The rule, including why a
    // ticked airport is never greyed, lives in useDestinationFeasibility.
    const blocked = isAirportUnreachable(a.code, reachableOrigins, on);
    const blockedLabel = t('common:availability.notForSelection', 'Not available for your selection');
    return (
      <button type="button" key={a.code} role="checkbox" aria-checked={on}
        title={blocked ? `${a.label} — ${blockedLabel}` : a.label}
        disabled={blocked}
        aria-disabled={blocked || undefined}
        className={`${styles.tspRow} ${on ? styles.tspRowOn : ''} ${blocked ? styles.tspRowBlocked : ''}`}
        onClick={() => !blocked && pickOrigin(a.code)}>
        <span className={styles.tspName}>{localLabel(a.city || a.label)}</span>
        <span className={styles.tspCode}>{a.code}</span>
        <span className={`${styles.tspTick} ${on ? styles.tspTickOn : ''}`} aria-hidden="true">
          {on && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>}
        </span>
      </button>
    );
  };

  // Shared "Departure + Duration + Travelers" fields — used by BOTH the Package and Search tabs
  // (same state), so the two tabs differ only in how the destination is chosen.
  const stayFields = (
    <>
      <div className={styles.sfDivider} />
      {/* Departure — opens the site's own two-month calendar (components/DateCalendar), not
          the browser's date picker, so the ± flexible-days choice can sit beside the dates. */}
      <div data-field="date" className={`${styles.sf} ${styles.sfDate} ${openField === 'date' ? styles.sfActive : ''}`} onClick={() => toggleField('date')} {...fieldKeys('date')}>
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
          </span>
          <span className={styles.sfLabel}>{t('hero.departure', 'Departure')}</span>
        </div>
        <div className={styles.sfBody}>
          <span className={`${styles.sfValue} ${!date ? styles.sfPlaceholder : ''}`}>{formatDate(date) || t('hero.pickDate', 'Pick a date')}</span>
          {caret(openField === 'date')}
        </div>
        <span className={styles.sfHint}>{dateHint}</span>
      </div>
      <div className={styles.sfDivider} />
      <div data-field="duration" className={`${styles.sf} ${openField === 'duration' ? styles.sfActive : ''}`} onClick={() => toggleField('duration')} {...fieldKeys('duration')}>
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
          </span>
          <span className={styles.sfLabel}>{t('hero.duration', 'Duration')}</span>
        </div>
        <div className={styles.sfBody}>
          <span className={styles.sfValue}>{durationLabel(duration)}</span>
          {caret(openField === 'duration')}
        </div>
        <span className={styles.sfHint}>{t('hero.durationHint', 'Choose length of stay')}</span>
      </div>
      <div className={styles.sfDivider} />
      {/* Flying from — the transport decision made HERE travels the whole journey:
          results sidebar, hotel-page flight search, checkout. Value reads the mode,
          not just an airport, so "Hotel only" never masquerades as a flight.
          The picker itself lives with the other stay dropdowns (below), where it is
          centred under the whole search bar; a 960px panel nested inside this narrow
          field would either overflow the bar or hug its right edge oddly. */}
      <div data-field="transport" className={`${styles.sf} ${openField === 'transport' ? styles.sfActive : ''}`} onClick={() => toggleField('transport')} {...fieldKeys('transport')}>
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
          </span>
          <span className={styles.sfLabel}>{t('hero.flyingFrom', 'Flying from')}</span>
        </div>
        <div className={styles.sfBody}>
          <span className={styles.sfValue}>{transport === 'hotel_only' ? t('hero.hotelOnly', 'Hotel only') : originsLabel}</span>
          {caret(openField === 'transport')}
        </div>
        <span className={styles.sfHint}>{originsHint}</span>
      </div>
      <div className={styles.sfDivider} />
      <div data-field="travelers" className={`${styles.sf} ${styles.sfTravelers} ${openField === 'travelers' ? styles.sfActive : ''}`} onClick={() => toggleField('travelers')} {...fieldKeys('travelers')}>
        <div className={styles.sfHead}>
          <span className={styles.sfIcon}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>
          </span>
          <span className={styles.sfLabel}>{t('hero.travellersRooms', 'Travellers & rooms')}</span>
        </div>
        <div className={styles.sfBody}>
          <span className={styles.sfValue}>{travelersLabel}</span>
        </div>
        <span className={styles.sfHint}>{t('hero.changeTravellersRooms', 'Change travellers & rooms')}</span>
      </div>
    </>
  );

  const stayDropdowns = (
    <>
      {openField === 'transport' && (
        <div data-panel ref={panelRef} className={styles.tspPanel} onClick={(e) => e.stopPropagation()}>
          <div className={styles.tspHead}>
            <div>
              <div className={styles.tspTitle}>{t('hero.flyingFrom', 'Flying from')}</div>
              <div className={styles.tspSubtitle}>{t('hero.transport.subtitle', 'Select one or more departure airports')}</div>
            </div>
            <button type="button" className={styles.tspClose} onClick={() => setOpenField(null)} aria-label={t('hero.transport.close', 'Close')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div className={styles.tspTabs} role="radiogroup" aria-label={t('hero.transport.mode', 'Transport mode')}>
            <button type="button" role="radio" aria-checked={transport === 'package'}
              className={`${styles.tspTab} ${transport === 'package' ? styles.tspTabOn : ''}`}
              onClick={() => setTransport('package')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
              {t('hero.transport.inclFlight', 'Incl. flight')}
            </button>
            <button type="button" role="radio" aria-checked={transport === 'hotel_only'}
              className={`${styles.tspTab} ${transport === 'hotel_only' ? styles.tspTabOn : ''}`}
              onClick={() => setTransport('hotel_only')}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8"/><path d="M4 10V6a2 2 0 012-2h12a2 2 0 012 2v4"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
              {t('hero.hotelOnly', 'Hotel only')}
            </button>
          </div>
          {transport === 'package' && (
            <>
              {/* No search field: the agency flies from a couple of dozen airports and the
                  whole list is on screen at once, so a search box only adds a step between
                  the traveller and the row they can already see. */}
              {/* The way OUT of picking airports at all. It sits above the list rather than
                  as a row inside it because it is not a nineteenth airport — it is the
                  alternative to choosing any, which is what the OR rule underneath says. */}
              <button
                type="button"
                role="radio"
                aria-checked={noPreference}
                className={`${styles.tspAny} ${noPreference ? styles.tspAnyOn : ''}`}
                onClick={selectAllOrigins}
              >
                <span className={`${styles.tspAnyDot} ${noPreference ? styles.tspAnyDotOn : ''}`} aria-hidden="true" />
                <span className={styles.tspAnyText}>
                  <span className={styles.tspAnyTitle}>{t('hero.transport.noPreference', 'No preference')}</span>
                  <span className={styles.tspAnySub}>{t('hero.transport.noPreferenceSub', 'Search all available departure airports')}</span>
                </span>
                <span className={styles.tspAnyArt} aria-hidden="true">{ANY_AIRPORT_ART}</span>
              </button>

              <div className={styles.tspOr}><span>{t('hero.transport.or', 'or')}</span></div>

              <div className={styles.tspBody}>
                <div className={styles.tspList}>
                  <div className={styles.tspSectionLabel}>{t('hero.allDepartureAirports', 'All departure airports')}</div>
                  {countryGroups.length === 0 ? (
                    <div className={styles.tspEmpty}>{t('hero.transport.loading', 'Departure airports are loading…')}</div>
                  ) : visibleCountryGroups.length === 0 ? (
                    /* Every airport was ruled out. Saying so beats an empty panel that looks
                       like a failed load, and "No preference" above still works. */
                    <div className={styles.tspEmpty}>
                      {t('hero.transport.noneForSearch', 'No departure airport can fly this search. Try other dates or another destination.')}
                    </div>
                  ) : (
                    <div className={styles.tspCountryCols}>
                      {visibleCountryGroups.map((g) => (
                        <div className={styles.tspCountryGroup} key={g.popular ? 'popular' : g.iso + g.name}>
                          <div className={styles.tspCountryHead}>
                            {/* The popular group has no country, so it wears a star where the
                                others wear a flag. */}
                            {g.popular
                              ? <svg className={styles.tspCountryFlag} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>
                              : countryFlag(g, styles.tspCountryFlag)}
                            <span className={styles.tspCountryName}>{g.name}</span>
                          </div>
                          <div className={styles.tspCountryList}>
                            {g.airports.map(airportRow)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* The airports are gone from the list but the fact is not: without this the
                      traveller cannot tell a shorter list from a site that has forgotten
                      Charleroi exists. */}
                  {hiddenAirportCount > 0 && visibleCountryGroups.length > 0 && (
                    <div className={styles.tspHiddenNote}>
                      {t('hero.transport.hiddenAirports', {
                        count: hiddenAirportCount,
                        defaultValue_one: '{{count}} airport is not shown: it has no flights for this search.',
                        defaultValue_other: '{{count}} airports are not shown: they have no flights for this search.',
                      })}
                    </div>
                  )}
                </div>
                <aside className={styles.tspSidebar}>
                  <div className={styles.tspSidebarTitle}>
                    {t('hero.transport.yourSelection', 'Your selection')}{noPreference ? '' : ` (${chosenOrigins.length})`}
                  </div>
                  {/* Nineteen chips is not a summary of "anywhere" — it reads as a list the
                      traveller assembled by hand. One card says the same thing truthfully. */}
                  {noPreference ? (
                    <div className={`${styles.tspChip} ${styles.tspChipAny}`}>
                      <span className={styles.tspChipAnyIcon}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
                      </span>
                      <div className={styles.tspChipMain}>
                        <div className={styles.tspChipName}>{t('hero.transport.noPreference', 'No preference')}</div>
                        <div className={styles.tspChipNote}>{t('hero.transport.noPreferenceNote', "We'll search all available departure airports")}</div>
                      </div>
                    </div>
                  ) : (
                  <div className={styles.tspSidebarList}>
                    {chosenOrigins.map((code) => {
                      const a = airportByCode(code);
                      if (!a) return null;
                      return (
                        <div className={styles.tspChip} key={code}>
                          {countryFlag({ iso: airportIso(a), emoji: a.country }, styles.tspChipFlag)}
                          <div className={styles.tspChipMain}>
                            <div className={styles.tspChipName}>{localLabel(a.city || a.label)}</div>
                            <div className={styles.tspChipCode}>{a.code}</div>
                          </div>
                          <button
                            type="button"
                            className={styles.tspChipRemove}
                            onClick={() => toggleOrigin(code)}
                            aria-label={t('hero.transport.remove', {
                              name: a.label,
                              defaultValue: 'Remove {{name}}',
                            })}
                                  >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  )}
                </aside>
              </div>
              <div className={styles.tspFoot}>
                <div className={styles.tspFootInfo}>
                  <span className={styles.tspFootIcon}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
                  </span>
                  <div className={styles.tspFootText}>
                    <div className={styles.tspFootMain}>
                      {noPreference
                        ? t('hero.transport.noPreference', 'No preference')
                        : t('hero.airportsSelected', {
                            count: chosenOrigins.length,
                            defaultValue_one: '{{count}} airport selected',
                            defaultValue_other: '{{count}} airports selected',
                          })}
                    </div>
                    <div className={styles.tspFootHint}>
                      {noPreference
                        ? t('hero.transport.searchingEvery', 'Searching every departure airport')
                        : t('hero.transport.canSelectMore', 'You can select more airports')}
                    </div>
                  </div>
                </div>
                {/* Picking airports is a multi-select, so nothing can close the panel for the
                    traveller the way "Hotel only" does — Save is how they say they're done. */}
                <div className={styles.tspFootActions}>
                  <button
                    type="button"
                    className={styles.tspSave}
                    onClick={saveTransport}
                  >
                    {t('hero.transport.save', 'Save')}
                  </button>
                  <button
                    type="button"
                    className={styles.tspClearAll}
                    onClick={clearOrigins}
                    disabled={noPreference}
                  >
                    {t('hero.transport.clearAll', 'Clear all')}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/></svg>
                  </button>
                </div>
              </div>
            </>
          )}
          {transport === 'hotel_only' && (
            /* Picking "Hotel only" used to close the panel on the spot. It was the only control
               on the page that decided for the traveller that they were finished, it gave them
               no moment to read what they had just chosen or to change their mind, and the tab
               beside it behaved the other way. The panel stays open now and Save closes it, as
               everywhere else. There is no airport list to show, so this says plainly why. */
            <>
              <div className={styles.tspHotelOnly}>
                <span className={styles.tspHotelOnlyIcon} aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8"/><path d="M4 10V6a2 2 0 012-2h12a2 2 0 012 2v4"/><line x1="2" y1="20" x2="22" y2="20"/></svg>
                </span>
                <div>
                  <div className={styles.tspHotelOnlyTitle}>
                    {t('hero.transport.hotelOnlyTitle', 'No flight included')}
                  </div>
                  <div className={styles.tspHotelOnlySub}>
                    {t('hero.transport.hotelOnlySub', "We'll search accommodation only, so there is no departure airport to choose.")}
                  </div>
                </div>
              </div>
              <div className={styles.tspFoot}>
                <div className={styles.tspFootActions}>
                  <button type="button" className={styles.tspSave} onClick={saveTransport}>
                    {t('hero.transport.save', 'Save')}
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
      {openField === 'date' && (
        <div data-panel ref={panelRef} className={`${styles.dropdown} ${styles.calDropdown}`}>
          <DateCalendar
            value={date}
            onChange={setDate}
            min={todayISO}
            max={stayMaxDate}
            months={2}
            isUnavailable={departureUnavailable}
            earliestAvailable={heroSummary?.earliest ?? null}
            availableCount={heroSummary?.count ?? null}
            reopenOnFirstAvailable
            flex={flexDays}
            onFlexChange={setFlexDays}
            onDone={() => setOpenField(null)}
          />
        </div>
      )}
      {openField === 'duration' && (
        <div data-panel ref={panelRef} className={`${styles.dropdown} ${styles.durDropdown}`}>
          <div className={styles.durList}>
            {[{ label: '' }, ...DURATIONS].map((d) => (
              <div key={d.label} className={`${styles.durOpt} ${duration === d.label ? styles.durOptActive : ''}`} onClick={() => { setDuration(d.label); setOpenField(null); }}
                {...pressable(() => { setDuration(d.label); setOpenField(null); })} aria-pressed={duration === d.label}>
                <span>{durationLabel(d.label)}</span>
                {duration === d.label && (
                  <svg className={styles.durCheck} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
      {openField === 'travelers' && (
        <div data-panel ref={panelRef} className={`${styles.dropdown} ${styles.travDropdown}`}>
          <div className={styles.travScroll}>
            {roomsList.map((room, ri) => (
              <div className={styles.roomCard} key={ri}>
                <div className={styles.roomHead}>
                  <span className={styles.roomTitle}>
                    <span className={styles.roomBadge}>{ri + 1}</span>
                    {t('hero.rooms.room', { number: ri + 1, defaultValue: 'Room {{number}}' })}
                  </span>
                  {ri > 0 && (
                    <button className={styles.roomRemove} onClick={() => removeRoom(ri)}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
                      {t('hero.rooms.remove', 'Remove')}
                    </button>
                  )}
                </div>
                <div className={styles.travRow}>
                  <div className={styles.travLabelWrap}>
                    <span className={styles.travLabel}>{t('hero.rooms.adults', 'Adults')}</span>
                    <span className={styles.travSubInline}>{t('hero.rooms.adultsAge', '(from 18 years)')}</span>
                  </div>
                  <div className={styles.stepper}>
                    <button className={styles.stepperBtn} disabled={room.adults <= 1} onClick={() => setRoomAdults(ri, room.adults - 1)} aria-label={t('hero.rooms.removeAdult', 'Remove adult')}>−</button>
                    <span className={styles.stepperCount}>{room.adults}</span>
                    <button className={styles.stepperBtn} disabled={room.adults >= 9} onClick={() => setRoomAdults(ri, room.adults + 1)} aria-label={t('hero.rooms.addAdult', 'Add adult')}>+</button>
                  </div>
                </div>
                <div className={styles.travRow}>
                  <div className={styles.travLabelWrap}>
                    <span className={styles.travLabel}>{t('hero.rooms.children', 'Children')}</span>
                    <span className={styles.travSubInline}>{t('hero.rooms.childrenAge', '(0 to 17 years)')}</span>
                  </div>
                  <div className={styles.stepper}>
                    <button className={styles.stepperBtn} disabled={room.children <= 0} onClick={() => setRoomChildren(ri, room.children - 1)} aria-label={t('hero.rooms.removeChild', 'Remove child')}>−</button>
                    <span className={styles.stepperCount}>{room.children}</span>
                    <button className={styles.stepperBtn} disabled={room.children >= 6} onClick={() => setRoomChildren(ri, room.children + 1)} aria-label={t('hero.rooms.addChild', 'Add child')}>+</button>
                  </div>
                </div>
                {room.children > 0 && (
                  <div className={styles.travDobs}>
                    <span className={styles.travDobsTitle}>{t('hero.rooms.dobTitle', "Children's date of birth")}</span>
                    {room.dobs.map((dob, ci) => {
                      const age = ageFromDob(dob);
                      return (
                        <div className={styles.travDobRow} key={ci}>
                          <span className={styles.travDobLabel}>
                            {t('hero.rooms.child', { number: ci + 1, defaultValue: 'Child {{number}}' })}
                            {age != null ? (
                              <em className={styles.travDobAge}>
                                {t('hero.rooms.years', {
                                  count: age,
                                  defaultValue_one: '{{count}} yr',
                                  defaultValue_other: '{{count}} yrs',
                                })}
                              </em>
                            ) : ''}
                          </span>
                          <span className={styles.travDobField}>
                            <ChildDobInput id={`hero-dob-${ri}-${ci}`} className={styles.travDobWrap} inputClassName={styles.travDobInput}
                              value={dob} travelDate={date}
                              onChange={(iso) => updateChildDob(ri, ci, iso)} />
                          </span>
                        </div>
                      );
                    })}
                    <span className={styles.travDobHint}>
                      {t('hero.rooms.dobHint', "Children's ages help us price rooms & flights correctly.")}
                    </span>
                  </div>
                )}
              </div>
            ))}
            {roomsList.length < MAX_ROOMS && (
              <button className={styles.addRoomBtn} onClick={addRoom}>
                <span className={styles.addRoomIcon}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                </span>
                {t('hero.rooms.addRoom', 'Add extra room')}
              </button>
            )}
          </div>
          <div className={styles.travFoot}>
            <span className={styles.travSummary}>{travelersDetail}</span>
            <button className={styles.doneBtn} disabled={dobsWrong} onClick={() => setOpenField(null)}>{t('hero.rooms.save', 'Save')}</button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <section className={styles.hero}>
      {/* heroBgImage = client-uploaded photo shown as-is (no darkening filter or
          overlay), so every element on top must carry its own contrast. */}
      <div className={`${styles.heroBg} ${heroBgUrl ? styles.heroBgImage : ''}`}>
        {!heroBgReady && <div className={styles.bgShimmer} />}
        {/* One layer per tab, both always mounted, only their opacity changes — so Package ↔
            Flights dissolves instead of blinking through the page behind. */}
        {[
          { key: 'package', url: packageBgUrl, active: !flightsTab },
          { key: 'flights', url: flightBgUrl, active: flightsTab },
        ].map((layer) => (
          <div
            key={layer.key}
            aria-hidden="true"
            className={[
              styles.bg,
              layer.active && layerReady(layer.url) ? styles.bgActive : '',
            ].filter(Boolean).join(' ')}
            style={layer.url ? { backgroundImage: `url("${layer.url}")` } : undefined}
          />
        ))}
        <div className={styles.overlay} />
      </div>

      <div className={styles.content}>
        {/* The headline's place, held in neutral until the CMS answers. */}
        {!flightsOnly && !cmsConfig && (
          <div className={styles.copySkel} data-testid="hero-skeleton" aria-hidden="true"><span /><span /><span /></div>
        )}

        {!flightsOnly && badgeText && <div className={styles.badge}>{badgeText}</div>}

        {flightsOnly
          ? heading && <h1 className={styles.title}>{heading}</h1>
          : heroTitle && <h1 className={styles.title}>{heroTitle}</h1>}

        {flightsOnly
          ? intro && <p className={styles.subtitle}>{intro}</p>
          : subtitleText && <p className={styles.subtitle}>{cmsText(subtitleText)}</p>}

        {!flightsOnly && (
        <div className={styles.modeTabs}>
          <button
            className={`${styles.modeTab} ${searchMode === 'package' ? styles.modeTabActive : ''}`}
            onClick={() => { setSearchMode('package'); setOpenField(null); }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2"/></svg>
            {t('hero.tabPackage', 'Package')}
          </button>
          <button
            className={`${styles.modeTab} ${searchMode === 'flights' ? styles.modeTabActive : ''}`}
            onClick={() => { setSearchMode('flights'); setOpenField(null); }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>
            {t('hero.tabFlights', 'Flights Only')}
          </button>
        </div>
        )}

        {/* ── PACKAGE SEARCH — destination via country → destination modal (unchanged) ── */}
        {searchMode === 'package' && (
        <div className={styles.searchBarWrap} ref={searchBarRef}>
          <div className={styles.searchBar}>
            <div
              className={`${styles.sf} ${styles.sfDest} ${destModalOpen ? styles.sfActive : ''}`}
              onClick={openDestModal}
              {...pressable(openDestModal)} aria-haspopup="dialog" aria-expanded={destModalOpen}
            >
              <div className={styles.sfHead}>
                <span className={styles.sfIcon}>
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
                </span>
                <span className={styles.sfLabel}>{t('hero.destination', 'Destination')}</span>
              </div>
              <div className={styles.sfBody}>
                <span className={`${styles.sfValue} ${!destinationLabel ? styles.sfPlaceholder : ''}`}>
                  {destFlags.length > 0 && (
                    <span className={styles.sfFlags}>
                      {destFlags.map((c) => {
                        // Not c.flagUrl: four of the admin's country codes are Hotelbeds
                        // codes rather than ISO, so the URL built from them 404s (see
                        // utils/countryFlag).
                        const src = flagSrc(c);
                        return src
                          ? <img key={c.id ?? c.isoCode} className={styles.sfFlag} src={src} alt="" />
                          : <span key={c.id ?? c.isoCode} className={styles.sfFlagEmoji}>{c.flag || '🏳️'}</span>;
                      })}
                    </span>
                  )}
                  {destinationLabel || t('hero.whereTo', 'Where to?')}
                </span>
              </div>
              <span className={styles.sfHint}>{t('hero.destinationHint', 'Search city, region or hotel')}</span>
            </div>
            {stayFields}
            <button className={styles.searchBtn} onClick={handleSearch}
              disabled={gate !== 'ok'} aria-disabled={gate !== 'ok' || undefined} aria-busy={gate === 'checking' || undefined}
              aria-describedby={gate === 'none' ? 'hero-no-package' : undefined}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
              {gate === 'checking' ? t('hero.searchChecking', 'Checking…') : (searchBtnText || t('hero.search', 'Search'))}
            </button>
          </div>
          {gate === 'none' && !openField && (
            <p id="hero-no-package" className={styles.noPackage} role="status">
              {t('hero.noPackage', 'No flights found for this selection. Choose another departure airport, destination or travel date.')}
            </p>
          )}
          {/* UI-06: "Antwerpen (ANR) vliegt niet naar Antalya". Under the bar, where a field's
              panel would hang, and stepped aside while one of those panels is open so the two
              never stack. The held pick stays held meanwhile and is judged again on whatever
              the traveller changed in there: untick ANR and it simply goes through. */}
          {!openField && (
            <AirportClashPanel
              className={styles.clashPanel}
              verdict={destClash.verdict}
              checking={destClash.checking}
              destinations={destClash.pending?.names || []}
              focusKey={clashFocus}
              onRemove={removeClashingAirports}
              onKeep={destClash.settle}
            />
          )}
          {stayDropdowns}
        </div>
        )}

        {/* ── FLIGHTS ONLY SEARCH ──
            The tab asks its questions in the order an airline's own site asks them: the card
            opens as WHERE FROM / WHERE TO and a button, and the dates, the party and the cabin
            only appear once there is a route for them to describe. See `showDetails`. */}
        {searchMode === 'flights' && (
        <div className={styles.flightsWrap} ref={flightsRef}>
          <div className={styles.flightSearchCard}>
            {/* Trip type along the card's top edge. "Direct flights only" used to sit up here
                beside it and has moved down into the details row — it qualifies a search that
                does not exist yet while the route is still blank. */}
            <div className={styles.flightHead}>
              <div className={styles.tripTabs} role="tablist" aria-label={t('hero.flights.tripType', 'Trip type')}>
                {TRIP_TYPES.map((trip) => (
                  <button
                    key={trip}
                    role="tab"
                    aria-selected={tripType === trip}
                    className={`${styles.tripTab} ${tripType === trip ? styles.tripTabOn : ''}`}
                    onClick={() => selectTripType(trip)}
                  >
                    {t(`hero.flights.${trip}`, TRIP_TYPE_EN[trip])}
                  </button>
                ))}
              </div>
            </div>

            {tripType === 'multicity' ? (
              /* Multi-city: one row per flight, each with its own From, To and departure. */
              <div className={styles.legs}>
                {legs.map((leg, i) => (
                  <div className={styles.legRow} key={i}>
                    <span className={styles.legLabel}>{t('hero.flights.trip', { number: i + 1, defaultValue: 'Trip {{number}}' })}</span>
                    {airportField({
                      id: `leg${i}From`,
                      value: leg.from,
                      label: t('hero.flights.from', 'From'),
                      icon: ICON_PLANE,
                      placeholder: t('hero.flights.whereFrom', 'Where from?'),
                      hint: t('hero.flights.airportHint', 'Search city or airport'),
                      onClear: () => setLeg(i, { from: '' }),
                    })}
                    <button
                      type="button"
                      className={styles.flightSwapBtn}
                      title={t('hero.flights.swap', 'Swap')}
                      aria-label={t('hero.flights.swapTrip', { number: i + 1, defaultValue: "Swap trip {{number}}'s airports" })}
                      onClick={(e) => { e.stopPropagation(); setLeg(i, { from: leg.to, to: leg.from }); }}
                    >
                      {ICON_SWAP}
                    </button>
                    {airportField({
                      id: `leg${i}To`,
                      value: leg.to,
                      label: t('hero.flights.to', 'To'),
                      icon: ICON_PIN,
                      placeholder: t('hero.whereTo', 'Where to?'),
                      hint: t('hero.flights.airportHint', 'Search city or airport'),
                      extraClass: styles.sfTo,
                      onClear: () => setLeg(i, { to: '' }),
                    })}
                    <div className={styles.sfDivider} />
                    {dateField({
                      id: `leg${i}Date`,
                      value: leg.date,
                      label: t('hero.departure', 'Departure'),
                      hint: t('hero.flights.addDepartureDate', 'Add departure date'),
                    })}
                    <button
                      type="button"
                      className={styles.legDelete}
                      onClick={() => removeLeg(i)}
                      disabled={legs.length <= MIN_LEGS}
                      title={legs.length <= MIN_LEGS
                        ? t('hero.flights.minLegs', 'A multi-city trip needs at least two flights')
                        : t('hero.flights.removeTrip', { number: i + 1, defaultValue: 'Remove trip {{number}}' })}
                      aria-label={t('hero.flights.removeTrip', { number: i + 1, defaultValue: 'Remove trip {{number}}' })}
                    >
                      {ICON_TRASH}
                    </button>
                  </div>
                ))}
                <div className={styles.legsFoot}>
                  <button
                    type="button"
                    className={styles.addTripBtn}
                    onClick={addLeg}
                    disabled={legs.length >= MAX_LEGS}
                    title={legs.length >= MAX_LEGS
                      ? t('hero.flights.maxLegs', {
                          count: MAX_LEGS,
                          defaultValue: '{{count}} flights is the most this search takes',
                        })
                      : undefined}
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
                    {t('hero.flights.addTrip', 'Add trip')}
                  </button>
                </div>
              </div>
            ) : (
              <div className={styles.flightRow}>
                {airportField({
                  id: 'flightFrom',
                  value: flightFrom,
                  label: t('hero.flights.from', 'From'),
                  icon: ICON_PLANE,
                  placeholder: t('hero.flights.whereFromLong', 'Where are you flying from?'),
                  hint: t('hero.flights.airportHint', 'Search city or airport'),
                  onClear: () => setFlightFrom(''),
                })}
                <button
                  type="button"
                  className={styles.flightSwapBtn}
                  title={t('hero.flights.swap', 'Swap')}
                  aria-label={t('hero.flights.swapRoute', 'Swap departure and destination')}
                  onClick={(e) => { e.stopPropagation(); swapFlightFields(setFlightFrom, setFlightTo, flightFrom, flightTo); }}
                >
                  {ICON_SWAP}
                </button>
                {airportField({
                  id: 'flightTo',
                  value: flightTo,
                  label: t('hero.flights.to', 'To'),
                  icon: ICON_PIN,
                  placeholder: t('hero.flights.whereToLong', 'Where do you want to go?'),
                  hint: t('hero.flights.airportHint', 'Search city or airport'),
                  extraClass: styles.sfTo,
                  onClear: () => setFlightTo(''),
                })}
                {flightSearchButton}
              </div>
            )}

            {/* Step two — everything a route needs SAYING, once there is a route to say it
                about. Round trips and one-ways reach it by naming both airports; multi-city
                has it from the start, because its dates are up on the legs already. */}
            {showDetails && (
              <div className={styles.flightRow2}>
                {tripType !== 'multicity' && (
                  <>
                    {dateField({
                      id: 'flightDate',
                      value: flightDate,
                      label: t('hero.departure', 'Departure'),
                      hint: t('hero.flights.addDepartureDate', 'Add departure date'),
                    })}
                    <div className={styles.sfDivider} />
                  </>
                )}
                {/* One way asks one date — there is no journey home to price. */}
                {tripType === 'roundtrip' && (
                  <>
                    {dateField({
                      id: 'flightReturn',
                      value: flightReturnDate,
                      label: t('hero.flights.return', 'Return'),
                      hint: t('hero.flights.addReturnDate', 'Add return date'),
                    })}
                    <div className={styles.sfDivider} />
                  </>
                )}
                <div
                  data-field="flightTravelers"
                  className={`${styles.sf} ${openField === 'flightTravelers' ? styles.sfActive : ''}`}
                  onClick={() => toggleField('flightTravelers')}
                  {...fieldKeys('flightTravelers')}
                >
                  <div className={styles.sfHead}>
                    <span className={styles.sfIcon}>{ICON_PAX}</span>
                    <span className={styles.sfLabel}>{t('hero.flights.passengers', 'Passengers')}</span>
                  </div>
                  <div className={styles.sfBody}>
                    <span className={styles.sfValue}>{flightPaxLabel}</span>
                    {caret(openField === 'flightTravelers')}
                  </div>
                  <span className={styles.sfHint}>{t('hero.flights.whoIsFlying', 'Who is flying')}</span>
                </div>
                {directOnlyToggle}
                {/* Multi-city's Search sits down here: its own row is a stack of legs, and a
                    button beside leg one would read as searching that leg alone. */}
                {tripType === 'multicity' && flightSearchButton}
              </div>
            )}
          </div>

          {/* ── FLIGHT DROPDOWNS ──
              The airport panels hang off the fields themselves (see `airportField`) — a
              typeahead belongs under the box being typed into. The rest float under the whole
              card, where a two-month calendar and a stepper list have room to be read. */}

          {datePanel && (
            <div data-panel ref={panelRef} className={`${styles.flightDropdown} ${styles.calDropdownFlight}`}>
              <DateCalendar
                value={datePanel.value}
                onChange={datePanel.onChange}
                min={datePanel.min}
                max={flightMaxDate}
                months={2}
                onDone={() => setOpenField(null)}
              />
            </div>
          )}

          {openField === 'flightTravelers' && (
            <div data-panel ref={panelRef} className={`${styles.flightDropdown} ${styles.paxDropdown}`}>
              <div className={styles.travRow}>
                <div>
                  <span className={styles.travLabel}>{t('hero.flights.adults', 'Adults')}</span>
                  <span className={styles.travSub}>{t('hero.flights.adultsAge', '12+ years')}</span>
                </div>
                <div className={styles.stepper}>
                  <button className={styles.stepperBtn} onClick={() => setFlightAdults((v) => Math.max(1, v - 1))}>−</button>
                  <span className={styles.stepperCount}>{flightAdults}</span>
                  <button className={styles.stepperBtn} onClick={() => setFlightAdults((v) => Math.min(9, v + 1))}>+</button>
                </div>
              </div>
              <div className={styles.travRow}>
                <div>
                  <span className={styles.travLabel}>{t('hero.flights.children', 'Children')}</span>
                  <span className={styles.travSub}>{t('hero.flights.childrenAge', '2–11 years')}</span>
                </div>
                <div className={styles.stepper}>
                  <button className={styles.stepperBtn} onClick={() => setFlightChildren((v) => Math.max(0, v - 1))}>−</button>
                  <span className={styles.stepperCount}>{flightChildren}</span>
                  <button className={styles.stepperBtn} onClick={() => setFlightChildren((v) => Math.min(6, v + 1))}>+</button>
                </div>
              </div>
              <div className={styles.travRow}>
                <div>
                  <span className={styles.travLabel}>{t('hero.flights.infants', 'Infants')}</span>
                  <span className={styles.travSub}>{t('hero.flights.infantsAge', 'Under 2, on a lap')}</span>
                </div>
                <div className={styles.stepper}>
                  {/* An infant flies on an adult's lap, so there can never be more of them
                      than there are adults to hold them. */}
                  <button className={styles.stepperBtn} onClick={() => setFlightInfants((v) => Math.max(0, v - 1))}>−</button>
                  <span className={styles.stepperCount}>{flightInfants}</span>
                  <button className={styles.stepperBtn} onClick={() => setFlightInfants((v) => Math.min(flightAdults, v + 1))}>+</button>
                </div>
              </div>
              <button className={styles.doneBtn} onClick={() => setOpenField(null)}>{t('hero.flights.done', 'Done')}</button>
            </div>
          )}

        </div>
        )}

      </div>

      <DestinationModal
        open={destModalOpen}
        countries={countries}
        loading={countriesLoading}
        error={countriesError}
        value={hydratedSelection}
        isUnavailable={placeUnavailable}
        unavailableReason={feasibilityOrigin
          // `common:` because this page's `t` is bound to the home namespace while feasibility.*
          // lives in common.json. Without the prefix it finds nothing, falls back to the English
          // default, and shows a Dutch traveller "Not available from Charleroi".
          ? t('common:feasibility.notAvailableFrom', 'Not available from {{airport}}', { airport: airportLabel(feasibilityOrigin) })
          : ''}
        onApply={handleDestinationApply}
        onClose={() => setDestModalOpen(false)}
      />
    </section>
  );
}
