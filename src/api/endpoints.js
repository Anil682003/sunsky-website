export const ENDPOINTS = {
  // Auth
  login:           '/website/auth/login',
  register:        '/website/auth/register',
  // Step 1 of signup: validates the whole form and emails a 6-digit code. The
  // account is only created by `register`, once that code comes back.
  registerSendCode: '/website/auth/register/send-code',
  // "Does this address already have a login?" — answers one boolean and nothing else, so a
  // guest who already has an account is sent to sign in instead of creating a second one.
  emailCheck:      '/website/auth/email-check',
  me:              '/website/auth/me',
  refresh:         '/website/auth/refresh',
  forgotPassword:  '/website/auth/forgot-password',
  verifyResetCode: '/website/auth/verify-reset-code',
  resetPassword:   '/website/auth/reset-password',

  // Bookings
  myBookings:      '/website/bookings',
  bookingByRef:    (ref) => `/website/bookings/${encodeURIComponent(ref)}`,
  // The booking's documents SUNSKY released to the customer, and one of them as a PDF.
  bookingDocuments: (ref) => `/website/bookings/${encodeURIComponent(ref)}/documents`,
  bookingDocumentPdf: (ref, id) =>
    `/website/bookings/${encodeURIComponent(ref)}/documents/${encodeURIComponent(id)}/pdf`,

  // Favourites
  favourites:      '/website/favourites',
  favouriteByCode: (code) => `/website/favourites/${encodeURIComponent(code)}`,

  // CMS
  homepageConfig:  '/cms/layout/homepage-config',
  headerConfig:    '/cms/layout/header-config',
  footerConfig:    '/cms/layout/footer-config',
  staticPages:     '/cms/static-pages',
  // Help centre (CMS → FAQ). Categories come back unpaginated; FAQs do not, and
  // the server caps a page at 100 — see fetchAllFaqs in api/index.js.
  faqCategories:   '/cms/faq-categories',
  faqs:            '/cms/faqs',

  // Geo
  countries:       '/website/geo/countries',
  // Airport typeahead for the flight search — the dashboard's own airport list (terminals),
  // airports only, slimmed for a per-keystroke call. See sunsky-admin geoPublic.controller.
  airportSearch: (q, limit = 8) =>
    `/website/geo/airports?search=${encodeURIComponent(q)}&limit=${limit}`,
  geoPlaces: (countryIds) =>
    `/website/geo/places?countryIds=${countryIds.map((id) => encodeURIComponent(id)).join(',')}`,
  // Each city's Geo Data photo, by Hotelbeds destination code (sunsky-admin geoPublic.controller).
  geoCities: (codes) =>
    `/website/geo/cities?codes=${codes.map((c) => encodeURIComponent(c)).join(',')}`,

  // What SUNSKY charges for the things it sells itself — insurance rates, baggage prices,
  // the booking fee, the deposit rule. The SAME record the server re-prices bookings with,
  // so the checkout can never show a number the server will reject.
  checkoutConfig:  '/website/checkout-config',
  // The Margin Menu as live prices are built from it (sunsky-admin MARGINS_APPLY).
  margins:         '/website/margins',
  // The agency's own name, email and phone (admin System Settings -> Company Settings).
  companyContact:  '/website/company-contact',

  // Holiday types (linked to countries in the admin dashboard)
  holidayTypes:    '/website/holiday-types',
  holidayTypeCountries: (idOrSlug) =>
    `/website/holiday-types/${encodeURIComponent(idOrSlug)}/countries`,
  // Where a holiday type actually applies: { destinations, zones, hotelCodes }. The countries
  // endpoint above answers what to DRAW; this answers what to SEARCH, and they are not the same
  // list — a country is linked when any destination in it carries the type.
  holidayTypeScope: (idOrSlug) =>
    `/website/holiday-types/${encodeURIComponent(idOrSlug)}/scope`,

  // Geo — function so the search term is encoded into the URL at call time
  citySearch: (q) => `/geo/cities?search=${encodeURIComponent(q)}&active=true&limit=8`,

  /**
   * Permanent SEO pages (/zonvakanties/turkije/antalya and friends).
   *
   * The SAME endpoint `server/index.js` calls server-side to put the real title, description
   * and canonical into the HTML before it is sent, which is what makes what a crawler reads
   * and what a visitor sees the same thing.
   */
  seoResolve: (path) => `/website/seo/resolve?path=${encodeURIComponent(path)}`,

  /**
   * The same page, asked for by Hotelbeds code instead of by path: what /hotel/:hotelCode
   * uses to show the authored Intro and Main Content (08.21.09 V1.0). The resolver answers
   * with the identical payload, canonical URL included, so neither URL form of a hotel page
   * shows anything the other does not.
   */
  seoResolveHotel: (hotelCode) => `/website/seo/resolve?hotelCode=${encodeURIComponent(hotelCode)}`,
  /** The permanent URL of up to 24 hotels at once, by Hotelbeds code (08.21 §2: every hotel link). */
  seoHotelPaths: (codes) => `/website/seo/hotel-paths?codes=${codes.map(encodeURIComponent).join(',')}`,
};
