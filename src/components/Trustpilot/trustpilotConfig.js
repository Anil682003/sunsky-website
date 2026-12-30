/**
 * Trustpilot TrustBox configuration — the single place the business-unit id is read.
 *
 * NOTHING RENDERS UNTIL THE ID IS SET. There is no placeholder rating, no sample star count,
 * no "4.8 from 2,300 reviews" waiting to be swapped out. A review score is a real company's
 * real reputation; inventing one to fill a gap in a layout would be fabricating it.
 */

/**
 * Set on the SERVER, not here. `.env` and `.env.production` are tracked in git and the
 * server's copies are authoritative (see .claude/CLAUDE.md standing rules), so the variable is
 * added there and the site rebuilt — Vite bakes it in at build time, so a `pm2 restart` alone
 * will not pick it up.
 */
export const BUSINESS_UNIT_ID = String(import.meta.env.VITE_TRUSTPILOT_BU_ID || '').trim();

/** The dormancy gate. `REPLACE` mirrors how Checkout.jsx skips a placeholder Stripe key. */
export const TRUSTPILOT_ENABLED =
  BUSINESS_UNIT_ID !== '' && !/REPLACE/i.test(BUSINESS_UNIT_ID);

// The likeliest mistake by far is pasting the TEMPLATE id — same 24-hex shape — into the
// business-unit slot, which renders nothing and looks exactly like "not configured yet". Warn
// in development only, and never hard-fail: Trustpilot does not document the id format, so
// rejecting on shape could reject a valid id.
if (import.meta.env.DEV && BUSINESS_UNIT_ID && !/^[0-9a-f]{24}$/i.test(BUSINESS_UNIT_ID)) {
  console.warn(
    `[trustpilot] VITE_TRUSTPILOT_BU_ID is "${BUSINESS_UNIT_ID}", which is not the usual `
    + '24-character form. If the widget stays blank, check you copied the business unit id '
    + 'and not the template id.',
  );
}

/**
 * The TrustBox templates this site may show: the Review Collector, and nothing else.
 *
 * COMPLIANCE (30 Dec 2026): Trustpilot sent SUNSKY a second formal warning about an unofficial
 * rating on the site. The plan covers the Review Collector only. Do not add a score widget
 * (Micro Star, Micro Combo, Horizontal and so on) and never draw stars, a TrustScore or a review
 * count of Trustpilot's by hand. A new widget needs the plan AND SUNSKY's written go-ahead first.
 */
export const TEMPLATES = {
  reviewCollector: '56278e9abfbbba0bdcd568bc',
};

/**
 * MANDATORY on the container: the TrustBox constructor throws a bare string, "No locale
 * supplied for TrustBox", without it. `en-GB` because the site is English (<html lang="en">,
 * og:locale en_GB). `nl-BE` and `fr-BE` exist too, so a Dutch/French split is a one-prop change.
 */
export const DEFAULT_LOCALE = 'en-GB';

/** The widget's language follows the site's: Belgian Dutch on the Dutch site ("Beoordeel ons
 *  op Trustpilot" in the footer instead of "Review us on Trustpilot"), English otherwise. */
export const trustpilotLocale = (lang) => (String(lang || '').toLowerCase().startsWith('nl') ? 'nl-BE' : DEFAULT_LOCALE);

/**
 * The Trustpilot profile these reviews belong to.
 *
 * NOT holidaybooking.be. The agency's reviewed profile is sunsky.be — "Sunsky Vliegvakanties",
 * claimed by BVBA Sunsky Belgium, which is where their reviews actually live. holidaybooking.be
 * has an auto-generated Trustpilot page of its own with no reviews on it at all, so linking
 * there would send a traveller to an empty profile.
 *
 * It has to match whichever business unit VITE_TRUSTPILOT_BU_ID names: the widget shows one
 * profile's score and this link must open that same profile, or the two contradict each other.
 */
export const REVIEW_DOMAIN = String(import.meta.env.VITE_TRUSTPILOT_DOMAIN || 'sunsky.be').trim();

/** Where the fallback link goes when the script is blocked or has not loaded yet. */
export const REVIEW_URL = `https://nl-be.trustpilot.com/review/${REVIEW_DOMAIN}`;

/**
 * Explicit `https:`, not the protocol-relative `//` in Trustpilot's own docs — protocol-
 * relative is wrong for a script injected through createElement.
 */
export const BOOTSTRAP_SRC = 'https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js';
