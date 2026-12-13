/**
 * Cookie-consent record: reading it, writing it, and deciding when it has gone stale.
 *
 * PURE. No DOM, no `import.meta.env`, no Vite-only imports — it takes a cookie string in and
 * hands cookie strings back. That keeps it unit-testable without jsdom, and keeps it safe to
 * import from `server/index.js` if the OG server ever needs to read consent (the same rule
 * `utils/hotelImage.js` already lives by).
 *
 * WHY A COOKIE AND NOT localStorage. Two reasons specific to this site. The browser enforces a
 * cookie's expiry itself, so a date-comparison bug cannot leave a stale decision sitting there
 * invisibly; and only a cookie reaches the server, which matters because `server/index.js`
 * rewrites <head> before React ever runs.
 *
 * WHAT THE LAW BEHIND THIS IS. Belgium moved the cookie rule to Article 10/2 of the Act of 30
 * July 2018, which is what makes the APD competent; the operative design guidance is the APD's
 * Cookie Checklist of 20 October 2023, which is guidance and says so itself. There is no
 * standing Belgian banner decision at the time of writing — the two that are usually cited
 * (Mediahuis 113/2024, RTL 131/2024) were annulled and withdrawn respectively.
 */

export const CONSENT_COOKIE = 'sunsky_consent';

/** Shape of the stored record. Bump only when the fields themselves change. */
export const SCHEMA_VERSION = 1;

/**
 * Bump when the cookie policy changes materially — a new vendor, a new purpose, a changed
 * retention. Every visitor is then asked again, because a decision given against the old
 * description is not a decision about the new one.
 */
// 3 (2 Dec 2026): Functionele cookies became a real category, conveniences moved out of
// "necessary", and Google Analytics / Google Ads were listed by name.
// 4 (13 Dec 2026): the Meta-pixel joined the GTM container. A new vendor under an existing
// purpose is still a new vendor: nobody who accepted "Google Ads" was told about Meta.
export const POLICY_VERSION = 4;

/**
 * 180 days. The APD calls six months "redelijk in beginsel" (reasonable in principle). It is
 * not a statutory cap and a longer term is not unlawful; this follows their guidance.
 */
export const MAX_AGE_DAYS = 180;
export const MAX_AGE_MS = MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
const MAX_AGE_SECONDS = MAX_AGE_DAYS * 24 * 60 * 60;

/**
 * Every category the site can have, in the order the visitor sees them.
 *
 * The five are the ones named in SUNSKY's cookie specification. `inUse` is the important
 * field: the spec says twice to show only categories that are actually present and never to
 * display an empty one, so a category sits here dormant until the site really uses it. That
 * keeps the registry honest AND makes turning one on a one-line change rather than a UI job.
 *
 * TODAY all four optional categories are in use (cookie review, 2 Dec 2026):
 *   - functional: conveniences the site works without (last search, party, recent searches,
 *     dismissed notices, cached site content). utils/deviceStorage keeps them between visits
 *     only with this consent.
 *   - analytics: Google Analytics 4, through the GTM container.
 *   - marketing: Google Ads click measurement, which GA4 does through its Google Ads link,
 *     and since 13 Dec 2026 the Meta-pixel in the same container.
 *   - external_media: the Trustpilot review widget.
 *
 * `necessary` is registered so the record is complete and auditable; it has no toggle, and
 * `has()` short-circuits it to true.
 *
 * Labels and descriptions are Dutch because the site is Dutch-only.
 */
export const PURPOSES = Object.freeze([
  Object.freeze({
    key: 'necessary',
    optional: false,
    inUse: true,
    label: 'Noodzakelijke cookies',
    description:
      'Inloggen, boeken en betalen, de taal die je zelf kiest en het bewaren van je cookiekeuze. Zonder deze werkt de website of de gevraagde functie niet.',
  }),
  Object.freeze({
    key: 'functional',
    optional: true,
    // IN USE since 2 Dec 2026: what used to be stored for everyone as "necessary" but is a
    // convenience. Without this consent it lasts only for the visit (utils/deviceStorage).
    inUse: true,
    label: 'Functionele cookies',
    description:
      'Onthouden je laatste zoekopdracht, reisgezelschap en voorkeuren voor je volgende bezoek, en laden de website sneller. Zonder toestemming onthouden we dit alleen tijdens je bezoek.',
  }),
  Object.freeze({
    key: 'analytics',
    // IN USE since the GTM container GTM-5S2JNLWZ went live. Google Analytics 4 measures
    // the visit through it, so the category is real and must be offered.
    optional: true,
    inUse: true,
    label: 'Analytische cookies',
    description: 'Google Analytics: bezoekersstatistieken en hoe de website wordt gebruikt, zodat we hem kunnen verbeteren.',
  }),
  Object.freeze({
    key: 'marketing',
    // IN USE alongside analytics: the same container carries Google Ads conversion
    // measurement and, since 13 December 2026, the Meta-pixel, which is advertising rather
    // than statistics and is asked separately so a visitor can accept one without the other.
    // Naming Meta is why POLICY_VERSION went to 4: a visitor who accepted the old wording was
    // told about Google Ads and nothing else.
    optional: true,
    inUse: true,
    label: 'Marketingcookies',
    description:
      'Google Ads en de Meta-pixel: meten welke advertenties bezoekers naar onze website brengen '
      + 'en tot een boeking leiden, en advertenties van SUNSKY afstemmen op je bezoek. De Meta-pixel '
      + 'geeft je bezoek door aan Meta voor advertenties op Facebook en Instagram.',
  }),
  Object.freeze({
    key: 'external_media',
    optional: true,
    inUse: true,
    label: 'Externe media',
    description:
      'Externe video’s, kaarten, social plugins of andere embeds die gegevens naar een andere partij sturen. Bij ons is dit de Trustpilot-reviewwidget.',
  }),
]);

export const OPTIONAL_PURPOSES = Object.freeze(PURPOSES.filter((p) => p.optional));

/** What the visitor is actually shown and asked about. */
export const VISIBLE_PURPOSES = Object.freeze(PURPOSES.filter((p) => p.inUse));
export const OPTIONAL_IN_USE = Object.freeze(PURPOSES.filter((p) => p.optional && p.inUse));

/**
 * A short stable hash of the optional categories ACTUALLY IN USE.
 *
 * This is the safety net for the mistake everyone makes: a developer adds a vendor, forgets to
 * bump POLICY_VERSION, and every existing visitor keeps a consent record that never mentioned
 * it. The hash changes the moment that list does, so the record stops validating and everyone
 * is asked again — automatically, without anyone having remembered anything.
 *
 * Hashed over the IN-USE set rather than all five on purpose. A dormant category was never put
 * to the visitor, so it is not part of what they agreed to; the day `inUse` flips to true a new
 * purpose genuinely starts, the hash moves, and everyone is re-asked. That is exactly what the
 * specification requires when a new purpose is added.
 */
export function purposeHash() {
  const src = OPTIONAL_IN_USE.map((p) => p.key).sort().join('|');
  // FNV-1a, 32-bit. Not cryptographic and does not need to be: it only has to change when the
  // input changes, and to produce the same value in every browser and in Node.
  let h = 0x811c9dc5;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

/** One cookie's value out of a `document.cookie`-style string, or null. */
export function readCookie(cookieString, name) {
  const target = `${name}=`;
  for (const part of String(cookieString || '').split(';')) {
    const bit = part.trim();
    if (bit.startsWith(target)) return bit.slice(target.length);
  }
  return null;
}

/** Every optional category in use set to false — what a refusal records. */
export function emptyCategories() {
  return Object.fromEntries(OPTIONAL_IN_USE.map((p) => [p.key, false]));
}

/**
 * Every optional category in use set to true — what "Alles accepteren" records.
 *
 * In-use only, because the specification is explicit: accepting all activates only the
 * categories and services the website actually uses. Writing `true` for a dormant category
 * would record consent for something nobody was asked about and nothing runs.
 */
export function allCategories() {
  return Object.fromEntries(OPTIONAL_IN_USE.map((p) => [p.key, true]));
}

/**
 * The stored decision, or null when there isn't a valid one and the banner must be shown.
 *
 * Null on ANY of: no cookie, unparseable, wrong schema, wrong policy version, wrong purpose
 * hash, older than 180 days. Every one of those fails toward ASKING AGAIN. Over-asking is a
 * small annoyance; under-asking means acting on consent nobody gave.
 */
export function parseConsent(cookieString, now = Date.now()) {
  const raw = readCookie(cookieString, CONSENT_COOKIE);
  if (!raw) return null;
  let rec;
  try {
    rec = JSON.parse(decodeURIComponent(raw));
  } catch {
    return null;
  }
  if (!rec || typeof rec !== 'object') return null;
  if (rec.v !== SCHEMA_VERSION) return null;
  if (rec.pv !== POLICY_VERSION) return null;
  if (rec.ph !== purposeHash()) return null;
  const ts = Date.parse(rec.ts);
  if (!Number.isFinite(ts)) return null;
  if (now - ts > MAX_AGE_MS) return null;
  if (!rec.cat || typeof rec.cat !== 'object') return null;
  return rec;
}

/**
 * A fresh record. `source` is how the decision was made — kept because the APD expects a
 * controller to be able to show HOW consent was obtained, not merely that it was.
 *
 * Nothing identifying goes in here. It is a cookie: it travels to the server on every request
 * and it is readable by any script on the origin.
 */
export function buildRecord(source, categories, now = Date.now()) {
  const cat = emptyCategories();
  for (const p of OPTIONAL_IN_USE) {
    if (categories && categories[p.key] === true) cat[p.key] = true;
  }
  return {
    v: SCHEMA_VERSION,
    pv: POLICY_VERSION,
    ph: purposeHash(),
    ts: new Date(now).toISOString(),
    src: source,
    cat,
  };
}

/** The cookie VALUE for a record (URI-encoded JSON). */
export function serializeConsent(record) {
  return encodeURIComponent(JSON.stringify(record));
}

/**
 * The full `Set-Cookie`-style string for a record.
 *
 * A REFUSAL IS STORED FOR EXACTLY AS LONG AS AN ACCEPTANCE. Remembering "yes" for six months
 * and "no" until the next page load is a nagging pattern, it is visible from outside in about
 * thirty seconds, and it undermines the claim that consent was freely given. There is one
 * Max-Age here on purpose, and a test asserts the two paths produce the same one.
 *
 * Not HttpOnly: the page itself has to read this to decide what to load.
 */
export function consentCookie(record, { secure = true } = {}) {
  return [
    `${CONSENT_COOKIE}=${serializeConsent(record)}`,
    'Path=/',
    `Max-Age=${MAX_AGE_SECONDS}`,
    'SameSite=Lax',
    secure ? 'Secure' : null,
  ].filter(Boolean).join('; ');
}

/** Expires the cookie immediately. */
export function clearedConsentCookie() {
  return `${CONSENT_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/**
 * What SUNSKY actually stores on the visitor's device, per category.
 *
 * Section 5 of the cookie specification: name, who sets it, category, purpose, duration. This
 * is the list the settings screen and the Cookiebeleid show (components/CookieBanner and
 * components/CookieOverview), and it has to MATCH what the browser really holds: a list that
 * disagrees with the network tab is worse than no list.
 *
 * Audited 2 Dec 2026 against the code AND against www.sunsky.be / www.sunsky.nl in a clean
 * browser: refusing everything leaves only `sunsky_consent`; accepting everything adds `_ga`,
 * `_ga_X4N72FR2YL` and, after an ad click, `_gcl_aw` / `_gcl_gb` / `_gcl_ag` plus `_gcl_ls`.
 * Google Ads measurement runs through GA4's Google Ads link (the GTM container has no separate
 * Ads tag), which is why `_gcl_au` is not set and not listed. `X4N72FR2YL` is the GA4
 * measurement id configured in GTM: if SUNSKY ever changes property, rename that row.
 *
 * NECESSARY means the site or a function the visitor asked for cannot work without it (signing
 * in, paying, the booking they are making, their own cookie or language choice). Anything that
 * only saves typing or time is FUNCTIONAL and lives in utils/deviceStorage, which keeps it
 * between visits only with that consent. consentStore.test.js holds the two lists together.
 *
 * Retention for Google and Stripe is stated by them; the figures here are their published
 * defaults. Trustpilot does not publish one, so it is marked as theirs.
 */
export const COOKIE_INVENTORY = Object.freeze([
  // ── Noodzakelijk ────────────────────────────────────────────────────────────────────────
  Object.freeze({
    category: 'necessary',
    name: CONSENT_COOKIE,
    party: 'SUNSKY',
    type: 'Cookie',
    purpose: 'Bewaart je cookiekeuze, zodat we het niet telkens opnieuw vragen.',
    duration: `${MAX_AGE_DAYS} dagen`,
  }),
  Object.freeze({
    category: 'necessary',
    name: 'accessToken, refreshToken, user',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Houdt je ingelogd en haalt je boekingen op in Mijn boeking. Alleen als je inlogt.',
    duration: 'Tot je uitlogt',
  }),
  Object.freeze({
    category: 'necessary',
    name: 'sunsky_booking_access',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Geeft alleen jou toegang tot je online boeking en de betaling ervan, ook als je bank je terugstuurt in een ander tabblad.',
    duration: '7 dagen',
  }),
  // The checkout draft (utils/checkoutDraft.js). Written out rather than imported: that module
  // touches sessionStorage as it loads, and this file has to stay importable without a DOM.
  // consentStore.test.js holds the two together: renaming the key in one place and not the
  // other fails that test.
  Object.freeze({
    category: 'necessary',
    name: 'sunsky.checkoutDraft.v1, sunsky.checkoutSession.v1',
    party: 'SUNSKY',
    type: 'Session storage',
    purpose: 'Bewaart wat je bij het boeken al hebt ingevuld en aanvaard, zodat je niets kwijtraakt als je inlogt of een account aanmaakt.',
    duration: '30 minuten, of tot je het tabblad sluit',
  }),
  Object.freeze({
    category: 'necessary',
    name: 'sunsky.lang',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Onthoudt de taal die je zelf kiest (Nederlands of Engels). Alleen als je van taal wisselt.',
    duration: 'Tot je je browseropslag wist',
  }),
  Object.freeze({
    category: 'necessary',
    name: 'sunsky.resultRandomSeed, sunsky.reloadedForBuild',
    party: 'SUNSKY',
    type: 'Session storage',
    purpose: 'Houdt de volgorde van de zoekresultaten gelijk tijdens je bezoek, en laadt de website één keer opnieuw na een update.',
    duration: 'Tot je het tabblad sluit',
  }),
  Object.freeze({
    category: 'necessary',
    name: '__stripe_mid, __stripe_sid',
    party: 'Stripe',
    type: 'Cookie',
    purpose: 'Verwerkt je betaling veilig en voorkomt fraude. Alleen op de betaalpagina.',
    duration: '__stripe_sid 30 minuten, __stripe_mid 1 jaar',
    recipient: 'Stripe Payments Europe, Ltd.',
  }),

  // ── Functioneel (utils/deviceStorage) ───────────────────────────────────────────────────
  Object.freeze({
    category: 'functional',
    name: 'sunsky.lastSearch',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Onthoudt je laatste zoekopdracht (bestemming, data, vertrekluchthaven), zodat je niet opnieuw hoeft te typen.',
    duration: '7 dagen (zonder toestemming: tot je het tabblad sluit)',
  }),
  Object.freeze({
    category: 'functional',
    name: 'sunsky.pax, sunsky.travellers',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Onthoudt je reisgezelschap (aantal reizigers, kamerverdeling en geboortedata van kinderen) en de namen en geboortedata die je bij het boeken bevestigde, zodat je ze niet opnieuw hoeft in te vullen.',
    duration: '8 dagen (zonder toestemming: tot je het tabblad sluit)',
  }),
  Object.freeze({
    category: 'functional',
    name: 'sunsky.recentSearches, sunsky:favDestCodes',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Toont je laatst gezochte bestemmingen en hotels, en opent een favoriet hotel met de juiste bestemming en prijzen.',
    duration: 'Tot je je browseropslag wist (zonder toestemming: tot je het tabblad sluit)',
  }),
  Object.freeze({
    category: 'functional',
    name: 'sunsky.siteSwitch, sunsky.announcementDismissed',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Onthoudt dat je de vraag over sunsky.be of sunsky.nl al hebt beantwoord, of een melding bovenaan hebt gesloten.',
    duration: 'Tot je je browseropslag wist (zonder toestemming: tot je het tabblad sluit)',
  }),
  Object.freeze({
    category: 'functional',
    name: 'sunsky.headerConfig.v1, sunsky.siteTheme, sunsky.shared.v1:*',
    party: 'SUNSKY',
    type: 'Local storage',
    purpose: 'Bewaart een kopie van de menu’s, kleuren en vaste website-inhoud, zodat de website bij je volgende bezoek sneller laadt.',
    duration: 'Tot je je browseropslag wist (zonder toestemming: niet bewaard)',
  }),

  // ── Analytisch ──────────────────────────────────────────────────────────────────────────
  Object.freeze({
    category: 'analytics',
    name: '_ga',
    party: 'Google Analytics',
    type: 'Cookie',
    purpose: 'Onderscheidt bezoekers met een willekeurig nummer, zodat Google Analytics bezoeken en terugkerende bezoekers kan tellen.',
    duration: '2 jaar',
    recipient: 'Google Ireland Limited',
  }),
  Object.freeze({
    category: 'analytics',
    name: '_ga_X4N72FR2YL',
    party: 'Google Analytics',
    type: 'Cookie',
    purpose: 'Houdt je bezoek bij (sessie): welke pagina’s je bekijkt en hoe lang, voor de statistieken van Google Analytics.',
    duration: '2 jaar',
    recipient: 'Google Ireland Limited',
  }),
  Object.freeze({
    category: 'analytics',
    name: 'sunsky_purchase_sent, sunsky_pending_purchase',
    party: 'SUNSKY',
    type: 'Local / session storage',
    purpose: 'Zorgt dat een boeking één keer als aankoop wordt gemeten, ook als je na een bankbetaling terugkeert of de bevestiging opnieuw opent.',
    duration: 'Tot je je browseropslag wist (sunsky_pending_purchase: tot je het tabblad sluit)',
  }),

  // ── Marketing ───────────────────────────────────────────────────────────────────────────
  Object.freeze({
    category: 'marketing',
    name: '_gcl_aw, _gcl_gb, _gcl_ag',
    party: 'Google Ads',
    type: 'Cookie',
    purpose: 'Onthoudt via welke Google-advertentie je op onze website kwam, zodat een boeking aan die advertentie gekoppeld kan worden. Alleen als je via een advertentie binnenkomt.',
    duration: '90 dagen',
    recipient: 'Google Ireland Limited',
  }),
  Object.freeze({
    category: 'marketing',
    name: '_gcl_ls',
    party: 'Google Ads',
    type: 'Local storage',
    purpose: 'Bewaart dezelfde advertentieklik als reservekopie van de cookies hierboven.',
    duration: 'Bepaald door Google',
    recipient: 'Google Ireland Limited',
  }),

  Object.freeze({
    // The Meta-pixel runs from the GTM container and writes these on sunsky.be itself, so
    // they are first-party cookies set by someone else's script: `party` names Meta, because
    // Meta is who receives what they identify. `_fbc` only appears when the visit started on
    // a Meta ad; it is listed anyway, because a notice that only describes some visits is not
    // a notice. Retention is Meta's published 90 days.
    category: 'marketing',
    name: '_fbp, _fbc',
    party: 'Meta',
    type: 'Cookie',
    purpose:
      'Herkent je browser voor advertenties op Facebook en Instagram en meet of een advertentie '
      + 'tot een boeking leidde.',
    duration: '90 dagen',
    recipient: 'Meta Platforms Ireland Ltd.',
  }),

  // ── Externe media ───────────────────────────────────────────────────────────────────────
  Object.freeze({
    category: 'external_media',
    name: 'TrustboxSplitTest_*',
    party: 'Trustpilot',
    type: 'Cookie',
    purpose: 'Toont de Trustpilot-reviewwidget en meet welke versie van de widget je ziet.',
    duration: 'Bepaald door Trustpilot',
    recipient: 'Trustpilot A/S',
  }),
]);

/** The inventory rows for one category, in display order. */
export const inventoryFor = (key) => COOKIE_INVENTORY.filter((c) => c.category === key);

/**
 * The cookies an optional purpose LEAVES BEHIND, and which purpose owns each one.
 *
 * WHY THIS LIST EXISTS. Denying Consent Mode stops the next request; it does not remove what
 * an earlier "yes" already wrote. A visitor who withdraws and then looks in their browser
 * still finds `_ga` and `_ga_<stream id>` sitting there, which is what SUNSKY's consent
 * testing found (Dec 2026). Withdrawal has to take the storage away too, so `cookiePurge.js`
 * expires every name here that belongs to a purpose that is now off.
 *
 * `match` is a NAME pattern, never a value: a trailing `*` makes it a prefix, otherwise it is
 * an exact name. It is deliberately WIDER than COOKIE_INVENTORY above. The inventory is a
 * disclosure — it lists what we know the browser holds — while this is a clean-up, and a
 * clean-up that only removes the names someone remembered to document is the bug it is meant
 * to fix. Expiring a cookie that was never set costs one ignored string.
 *
 * Only optional categories may appear here. A test asserts that, and asserts that nothing
 * here can match a name in NEVER_PURGE.
 */
export const PURGEABLE_COOKIES = Object.freeze([
  // Analytics: GA4 through the GTM container. `_ga` is the client id and `_ga_<stream id>`
  // the session state — the two SUNSKY's testing found surviving a withdrawal. The rest are
  // other things Google's measurement tags write, kept here so that a container change does
  // not quietly reintroduce the same bug: `_gid`/`_gat*` (classic gtag.js), `_dc_gtm_*` (a
  // GTM-loaded tag), `_gaexp` (Optimize), `FPID`/`FPLC` (first-party/server-side tagging,
  // which `VITE_GTM_SERVER_URL` in analytics/config.js already allows for).
  Object.freeze({ category: 'analytics', match: '_ga' }),
  Object.freeze({ category: 'analytics', match: '_ga_*' }),
  Object.freeze({ category: 'analytics', match: '_gid' }),
  Object.freeze({ category: 'analytics', match: '_gat*' }),
  Object.freeze({ category: 'analytics', match: '_dc_gtm_*' }),
  Object.freeze({ category: 'analytics', match: '_gaexp' }),
  Object.freeze({ category: 'analytics', match: 'FPID' }),
  Object.freeze({ category: 'analytics', match: 'FPLC' }),

  // Marketing: Google Ads conversion measurement in the same container. `_gcl_*` is the
  // conversion linker (au/aw/dc/gb), `_gac_*` the Analytics-side click id, and the `FP*`
  // pair their first-party equivalents.
  Object.freeze({ category: 'marketing', match: '_gcl_*' }),
  Object.freeze({ category: 'marketing', match: '_gac_*' }),
  Object.freeze({ category: 'marketing', match: 'FPAU' }),
  Object.freeze({ category: 'marketing', match: 'FPGCL*' }),

  // Marketing: the Meta-pixel. `_fbp` is the browser id Meta matches a visit on and `_fbc`
  // the click id from an `fbclid` landing. Both are written on our own domain by a script in
  // the container, so unlike what Meta holds on facebook.com they ARE ours to expire, and
  // withdrawal has to do it: leaving `_fbp` behind means the next grant resumes the same
  // identified visitor rather than starting over.
  Object.freeze({ category: 'marketing', match: '_fbp' }),
  Object.freeze({ category: 'marketing', match: '_fbc' }),

  // External media: Trustpilot's bootstrap runs in our page, so this one is ours to delete.
  // What its iframe stores on trustpilot.com is not reachable from here — the reload in
  // ConsentContext dropping the frame is all we can do about that.
  Object.freeze({ category: 'external_media', match: 'TrustboxSplitTest_*' }),
]);

/**
 * Names the purge may never expire, whatever a pattern above says.
 *
 * The consent record itself is first: a withdrawal that deleted it would turn "no" back into
 * "not asked yet" and show the banner again on the next page, which is the nagging pattern
 * `consentCookie()` goes out of its way to avoid. The Stripe pair is strictly necessary — it
 * is what makes a payment work — and is disclosed as such in COOKIE_INVENTORY.
 */
export const NEVER_PURGE = Object.freeze([CONSENT_COOKIE, '__stripe_mid', '__stripe_sid']);
