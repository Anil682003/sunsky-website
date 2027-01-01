import { useNavigate, useLocation } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import useApi from '../hooks/useApi';
import axiosInstance from '../services/axiosInstance';
import { loginSuccess, updateUser } from '../store/slices/authSlice';
import { ENDPOINTS } from './endpoints';
import i18n from '../i18n';

// ── Sending a visitor back where they came from ─────────────────────────────
// A page that sends someone to /login, /register or /forgot-password mid-task leaves router
// state behind: { from, resume }. `from` is where they were, as a path ('/checkout') or a whole
// Location (ProtectedRoute hands over the latter). `resume` is whatever that page needs to pick
// up again: the checkout's booking lives in router state and nowhere else, so a hop that drops
// it brings the customer back to an empty "nothing to check out" screen.

// Where a sign-in with nowhere to go back to ends up.
export const AFTER_SIGN_IN_PATH = '/account/bookings';

/**
 * The page to hand the visitor back to, or null when nobody sent them.
 *
 * In-app paths only. Router state is written by our own pages, but whatever is in it goes
 * straight to navigate(), so a value that is not a path on this site is ignored rather than
 * followed.
 *
 * @returns {{ path: string, state: any } | null}
 */
export const resumeTarget = (routerState) => {
  const from = routerState?.from;
  const path = typeof from === 'string'
    ? from
    : from?.pathname ? `${from.pathname}${from.search || ''}${from.hash || ''}` : '';
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  return { path, state: routerState.resume };
};

/**
 * Where "Continue as guest" goes from a sign-in page: back to the sending page when it handed
 * over something to carry on with (the checkout's booking), home otherwise. The sender with
 * nothing to resume is ProtectedRoute, and its pages need an account: a guest sent back there
 * would only bounce straight back to the sign-in.
 */
export const guestTarget = (routerState) => {
  const target = resumeTarget(routerState);
  return target && target.state != null ? target : { path: '/', state: undefined };
};

/**
 * The address to start an auth form with, so nobody types it twice. `email` is set by the
 * password reset when it hands over to sign-in (the address just reset); `resume.email` is
 * the one the checkout already had.
 */
export const prefillEmail = (routerState) =>
  String(routerState?.email || routerState?.resume?.email || '').trim();

/**
 * Keeps a fresh session: the refresh token on its own, the user and access token in the store
 * (which writes them to localStorage). Shared by the sign-in pages and the checkout's in-page
 * sign-in, which must not leave the page and so cannot use useLogin's navigation.
 */
export const persistSession = (dispatch, { accessToken, refreshToken, user }) => {
  if (refreshToken) localStorage.setItem('refreshToken', refreshToken);
  dispatch(loginSuccess({ user, accessToken }));
};

/**
 * POST the sign-in itself, without any of useLogin's navigation. Resolves to the axios
 * response, so the tokens are at `res.data.data`. The server lowercases the address but does
 * not trim it, and a pasted address often carries a space, so it is trimmed here.
 */
export const loginRequest = ({ email, password, rememberMe = false }) =>
  axiosInstance.post(ENDPOINTS.login, { email: String(email || '').trim(), password, rememberMe });

// Shared post-login side-effects used by both login and register
const useAuthSuccess = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  return (res) => {
    persistSession(dispatch, res.data);
    // Somebody sent here MID-TASK goes back to it, with what that page needs to resume.
    // PublicRoute makes the same choice and, firing last, is the one that actually lands
    // (see there); this one covers a sign-in page mounted without it.
    const target = resumeTarget(location.state);
    if (target) navigate(target.path, { state: target.state, replace: true });
    else navigate(AFTER_SIGN_IN_PATH);
  };
};

export const useLogin = () => {
  const onSuccess = useAuthSuccess();
  return useApi(ENDPOINTS.login, { method: 'POST', onSuccess });
};

export const useRegister = () => {
  const onSuccess = useAuthSuccess();
  return useApi(ENDPOINTS.register, { method: 'POST', onSuccess });
};

// Step 1 of signup. Takes the SAME payload as register (minus the code) so the
// server can reject a bad form before anyone waits on an email; resolving here
// means a code is genuinely on its way.
export const sendRegistrationCode = (payload) =>
  axiosInstance.post(ENDPOINTS.registerSendCode, payload);

// ── Password reset (forgot password) ────────────────────────────────────────
// Three imperative steps; the UI drives them, so no hook wrapper is needed.
// Step 1 always resolves for any well-formed email — the API deliberately does
// not reveal whether an account exists.
export const requestPasswordReset = (email) =>
  axiosInstance.post(ENDPOINTS.forgotPassword, { email });

export const verifyPasswordResetCode = (email, code) =>
  axiosInstance.post(ENDPOINTS.verifyResetCode, { email, code });

export const submitNewPassword = (email, code, newPassword) =>
  axiosInstance.post(ENDPOINTS.resetPassword, { email, code, newPassword });

export const useMe = () => {
  const dispatch = useDispatch();
  return useApi(ENDPOINTS.me, {
    immediate: true,
    transformResponse: (res) => res?.data ?? null,
    onSuccess: (profile) => {
      if (profile) dispatch(updateUser({ name: profile.name, email: profile.email }));
    },
  });
};

export const useMyBookings = () =>
  useApi(ENDPOINTS.myBookings, {
    immediate: true,
    transformResponse: (res) => res?.data ?? [],
  });

// Single booking detail by reference (e.g. ORD-000049)
export const useBooking = (ref) =>
  useApi(ENDPOINTS.bookingByRef(ref || '_'), {
    immediate: !!ref,
    transformResponse: (res) => res?.data ?? null,
  });

// The booking's documents (vouchers, invoices, confirmations) the customer may download:
// [{ id, type, title, detail, number, issueDate, filename }]. The server decides what is
// released, so a voucher only appears once SUNSKY releases it. Empty until documents are issued.
export const useBookingDocuments = (ref) =>
  useApi(ENDPOINTS.bookingDocuments(ref || '_'), {
    immediate: !!ref,
    transformResponse: (res) => res?.data ?? [],
  });

// A PDF can be rendered on the spot when no stored copy exists, which takes longer than the
// shared 15s budget allows on a cold server.
export const DOCUMENT_TIMEOUT = 60000;

// One document as a PDF Blob, through the shared client so the login travels with it.
// Imperative like the favourite toggles: every row on the page has its own loading state.
export const fetchBookingDocumentPdf = async (ref, id) => {
  const res = await axiosInstance.get(ENDPOINTS.bookingDocumentPdf(ref, id), {
    responseType: 'blob',
    timeout: DOCUMENT_TIMEOUT,
  });
  return res.data;
};

// Favourites — list (immediate) for the Favourites page
export const useFavourites = () =>
  useApi(ENDPOINTS.favourites, {
    immediate: true,
    transformResponse: (res) => res?.data ?? [],
  });

// Imperative helpers for the heart / save toggles (used across many cards).
export const addFavourite = (payload) =>
  axiosInstance.post(ENDPOINTS.favourites, payload);

export const removeFavourite = (hotelCode) =>
  axiosInstance.delete(ENDPOINTS.favouriteByCode(hotelCode));

// Fetch just the set of favourited hotelCodes (to mark hearts as filled).
export const fetchFavouriteCodes = async () => {
  try {
    const res = await axiosInstance.get(ENDPOINTS.favourites);
    const list = res?.data?.data ?? [];
    return new Set(list.map((f) => String(f.hotelCode)));
  } catch {
    return new Set();
  }
};

// CMS content has no built-in stand-in: until it answers the page shows a neutral state, and a
// failed call is asked again quietly (hooks/useApi retryMs).
const CMS_RETRY_MS = 15_000;
export const useHomepageConfig = () =>
  useApi(ENDPOINTS.homepageConfig, {
    immediate: true,
    shared: true,
    retryMs: CMS_RETRY_MS,
    transformResponse: (res) => (res?.success ? res.data.homepageConfig : null),
  });

// Insurance rates, baggage prices, the booking fee and the deposit rule, as set in the
// dashboard. The checkout falls back to DEFAULT_PRICING (utils/checkoutPricing.js) when this
// cannot be read — the same defaults the server prices with, so a failed config call quotes
// the right numbers rather than none. The defaults offer no deposit, though: one dropped
// connection hid "pay a deposit" on the payment step for the whole visit (1 Jan 2027), so a
// failed call is asked again until it answers.
const CHECKOUT_RETRY_MS = 1_000;
export const useCheckoutConfig = () =>
  useApi(ENDPOINTS.checkoutConfig, {
    immediate: true,
    retryMs: CHECKOUT_RETRY_MS,
    transformResponse: (res) => (res?.success ? res.data : null),
  });

// The agency's contact details from the dashboard's Company Settings: { name, legalName,
// email, phone }. Printed on the confirmation page and the voucher, which used to carry a
// placeholder number and email. null until it answers or when it fails: callers leave the line
// out rather than print a guess.
export const useCompanyContact = () =>
  useApi(ENDPOINTS.companyContact, {
    immediate: true,
    shared: true,
    transformResponse: (res) => (res?.success ? res.data : null),
  });

// Header content managed in the dashboard (CMS → Layout → Header Settings):
// the logo, its alt text and where it links.
export const useHeaderConfig = () =>
  useApi(ENDPOINTS.headerConfig, {
    immediate: true,
    shared: true,
    retryMs: CMS_RETRY_MS,
    transformResponse: (res) => (res?.success ? res.data?.headerConfig ?? res.data : null),
  });

// Footer content managed in the dashboard (CMS → Layout → Footer Settings):
// brand block, the navigation columns, payment icons and the copyright line.
export const useFooterConfig = () =>
  useApi(ENDPOINTS.footerConfig, {
    immediate: true,
    shared: true,
    retryMs: CMS_RETRY_MS,
    transformResponse: (res) => (res?.success ? res.data?.footerConfig ?? res.data : null),
  });

// Every active static/legal page plus the groups they are filed under (CMS →
// Static Pages). One fetch serves the whole /p/:slug family, so the sidebar can
// list a page's siblings without a second request.
export const useStaticPages = () =>
  useApi(ENDPOINTS.staticPages, {
    immediate: true,
    transformResponse: (res) => (res?.success ? res.data : null),
  });

export const useCitySearch = () =>
  useApi(ENDPOINTS.citySearch, {
    transformResponse: (res) => res?.data ?? [],
  });

// Every active country with its flag (emoji + flagcdn SVG url). Static reference
// data, so it is fetched once on mount rather than each time the picker opens.
export const useCountries = () =>
  useApi(ENDPOINTS.countries, {
    immediate: true,
    transformResponse: (res) => res?.data ?? [],
    errorMessage: 'Could not load countries',
  });

// Regions + cities of the given countries, grouped per country with its flag.
// Imperative (not a hook) — the destination picker fetches on demand as the
// user ticks countries and keeps its own per-country cache.
export const fetchGeoPlaces = async (countryIds) => {
  if (!countryIds?.length) return [];
  const res = await axiosInstance.get(ENDPOINTS.geoPlaces(countryIds));
  return res?.data?.data ?? [];
};

// The photo the dashboard set for each city in Geo Data (Cities), by destination code:
// [{ id, code, name, imageUrl }]. A failed call resolves EMPTY rather than throwing, so a page
// that asks simply keeps its drawn cards.
export const fetchCityImages = async (codes) => {
  if (!codes?.length) return [];
  try {
    const res = await axiosInstance.get(ENDPOINTS.geoCities(codes));
    return res?.data?.data ?? [];
  } catch {
    return [];
  }
};

/**
 * Airports matching a search term, from the dashboard's own airport list.
 *
 * Imperative, like the destination typeahead it sits beside: this fires per keystroke, so the
 * caller owns the debounce and passes an AbortSignal to drop a superseded request rather than
 * merely ignoring its answer. A failed or aborted call resolves EMPTY instead of throwing —
 * a dropdown that cannot reach the API shows its curated shortlist, not a crash.
 *
 * @returns {Promise<{code,name,city,country,isoCode,flag}[]>}
 */
export const searchAirports = async (q, limit = 8, { signal } = {}) => {
  const term = String(q ?? '').trim();
  if (term.length < 2) return [];
  try {
    const res = await axiosInstance.get(ENDPOINTS.airportSearch(term, limit), { signal });
    return res?.data?.data ?? [];
  } catch {
    return [];
  }
};

// Holiday/theme types as configured in the admin dashboard.
export const useHolidayTypes = () =>
  useApi(ENDPOINTS.holidayTypes, {
    immediate: true,
    shared: true,
    retryMs: CMS_RETRY_MS,
    transformResponse: (res) => res?.data ?? [],
    errorMessage: 'Could not load holiday types',
  });

// The countries linked to one holiday type. Resolves to { holidayType, countries }.
// Call execute(idOrSlug) — the slug comes from the /holidays/:slug route param.
export const useHolidayTypeCountries = () =>
  useApi(ENDPOINTS.holidayTypeCountries, {
    transformResponse: (res) => res?.data ?? null,
    errorMessage: 'Could not load destinations for this holiday type',
  });

/**
 * Where a holiday type applies: the destinations, zones and individually linked hotels.
 *
 * Separate from the countries call because the two answer different questions. The countries
 * are what the page DRAWS, and a country is listed when any destination inside it carries the
 * type. The scope is what "Show all" SEARCHES, and searching the whole country would return
 * stays that are not of this type at all.
 */
export const useHolidayTypeScope = () =>
  useApi(ENDPOINTS.holidayTypeScope, {
    transformResponse: (res) => res?.data ?? null,
    errorMessage: 'Could not resolve where this holiday type applies',
  });

/**
 * The language to ask the CMS for: whatever the visitor is currently reading.
 *
 * Read at call time rather than captured once, so switching language in the
 * header refetches the content in that language instead of leaving the previous
 * one on screen under a translated heading.
 *
 * The server falls back to whichever description a row actually has, so asking
 * for a language the CMS has not been filled in for yet returns the content that
 * exists rather than an empty page.
 */
const siteLang = () => i18n.resolvedLanguage || i18n.language || 'nl';

/* ── Help centre (CMS → FAQ) ──────────────────────────────────────────────
   Read straight off the admin CMS so SUNSKY can add, reword, reorder and retire
   questions without a deploy. Both calls resolve to null rather than throwing:
   the FAQ page ships with its own content and only OVERLAYS what the CMS holds,
   so an unreachable admin API costs the reader nothing. */

/**
 * Every ACTIVE FAQ, across as many pages as the server has.
 *
 * `/cms/faqs` caps a page at 100 and defaults to 10, so asking once and
 * rendering the answer would quietly drop question 101 the day the FAQ outgrew
 * a single page — the kind of bug nobody reports because the page still looks
 * fine. This follows `pagination.totalPages` instead.
 *
 * Resolves to [] on any failure, so the caller falls back to shipped content.
 */
export const fetchAllFaqs = async ({ signal } = {}) => {
  const PER_PAGE = 100;
  const readPage = async (page) => {
    const res = await axiosInstance.get(ENDPOINTS.faqs, {
      // The site is Dutch. The server falls back to whichever description a row
      // does have, so a question with no Dutch yet still answers rather than
      // disappearing while the CMS is being translated.
      params: { status: 'ACTIVE', limit: PER_PAGE, page, lang: siteLang() },
      signal,
    });
    const body = res?.data;
    if (!body?.success) return { rows: [], totalPages: 0 };
    return {
      rows: body.data?.faqs ?? [],
      totalPages: Number(body.pagination?.totalPages) || 1,
    };
  };

  try {
    const first = await readPage(1);
    if (first.totalPages <= 1) return first.rows;
    // Pages 2..n in parallel — there are at most a handful, and serialising
    // them would show the reader a half-built list for no reason.
    const rest = await Promise.all(
      Array.from({ length: first.totalPages - 1 }, (_, i) => readPage(i + 2))
    );
    return rest.reduce((all, p) => all.concat(p.rows), first.rows);
  } catch {
    return [];
  }
};

/** Every ACTIVE FAQ category, in the order the dashboard put them. [] on failure. */
export const fetchFaqCategories = async ({ signal } = {}) => {
  try {
    const res = await axiosInstance.get(ENDPOINTS.faqCategories, {
      params: { status: 'ACTIVE', lang: siteLang() },
      signal,
    });
    return res?.data?.success ? res.data.data?.faqCategories ?? [] : [];
  } catch {
    return [];
  }
};
