import { describe, it, expect } from 'vitest';
import {
  CONSENT_COOKIE,
  SCHEMA_VERSION,
  POLICY_VERSION,
  MAX_AGE_DAYS,
  PURPOSES,
  OPTIONAL_PURPOSES,
  OPTIONAL_IN_USE,
  purposeHash,
  parseConsent,
  buildRecord,
  serializeConsent,
  consentCookie,
  clearedConsentCookie,
  emptyCategories,
  allCategories,
  COOKIE_INVENTORY,
  inventoryFor,
} from './consentStore';
import { DRAFT_KEY, DRAFT_TTL_MS } from './checkoutDraft';
import { PREFERENCE_KEYS, CACHE_KEYS, CACHE_PREFIXES } from './deviceStorage';

// The consent record is the evidence that a visitor agreed to something. Every test here is
// about one of two failure modes: acting on consent nobody gave, or treating a refusal as
// worth less than an acceptance.

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-08-25T12:00:00.000Z');

const cookieOf = (rec) => `${CONSENT_COOKIE}=${serializeConsent(rec)}`;

describe('reading a stored decision', () => {
  it('round-trips a record it wrote itself', () => {
    const rec = buildRecord('accept_all', allCategories(), NOW);
    expect(parseConsent(cookieOf(rec), NOW)).toEqual(rec);
  });

  it('finds its own cookie among others', () => {
    const rec = buildRecord('reject_all', emptyCategories(), NOW);
    const jar = `foo=1; ${cookieOf(rec)}; accessToken=abc`;
    expect(parseConsent(jar, NOW).src).toBe('reject_all');
  });

  it('asks again when there is no cookie at all', () => {
    expect(parseConsent('', NOW)).toBeNull();
    expect(parseConsent('other=1', NOW)).toBeNull();
  });

  it('asks again rather than throwing on a malformed value', () => {
    expect(parseConsent(`${CONSENT_COOKIE}=not-json`, NOW)).toBeNull();
    expect(parseConsent(`${CONSENT_COOKIE}=%7Bbroken`, NOW)).toBeNull();
  });
});

// Every one of these fails toward showing the banner again. Over-asking is an annoyance;
// under-asking means acting on permission that was never given for this thing.
describe('a decision that no longer covers what we do', () => {
  it('is ignored when the record shape has changed', () => {
    const rec = { ...buildRecord('accept_all', allCategories(), NOW), v: SCHEMA_VERSION + 1 };
    expect(parseConsent(cookieOf(rec), NOW)).toBeNull();
  });

  it('is ignored when the cookie policy has moved on', () => {
    const rec = { ...buildRecord('accept_all', allCategories(), NOW), pv: POLICY_VERSION - 1 };
    expect(parseConsent(cookieOf(rec), NOW)).toBeNull();
  });

  // The safety net for the mistake everyone makes: adding a vendor and forgetting to bump the
  // policy version. The hash changes on its own, so everyone is re-asked anyway.
  it('is ignored when the list of purposes has changed underneath it', () => {
    const rec = { ...buildRecord('accept_all', allCategories(), NOW), ph: 'deadbe' };
    expect(parseConsent(cookieOf(rec), NOW)).toBeNull();
  });

  it('is ignored once it is older than the retention period', () => {
    const rec = buildRecord('accept_all', allCategories(), NOW);
    const justInside = NOW + (MAX_AGE_DAYS - 1) * DAY;
    const justOutside = NOW + (MAX_AGE_DAYS + 1) * DAY;
    expect(parseConsent(cookieOf(rec), justInside)).not.toBeNull();
    expect(parseConsent(cookieOf(rec), justOutside)).toBeNull();
  });

  it('is ignored when it carries no timestamp to age', () => {
    const rec = { ...buildRecord('accept_all', allCategories(), NOW), ts: 'whenever' };
    expect(parseConsent(cookieOf(rec), NOW)).toBeNull();
  });
});

describe('what a decision records', () => {
  it('never stores an optional purpose as true unless it was chosen', () => {
    const rec = buildRecord('reject_all', emptyCategories(), NOW);
    for (const p of OPTIONAL_IN_USE) expect(rec.cat[p.key]).toBe(false);
  });

  it('ignores keys that are not registered purposes', () => {
    const rec = buildRecord('granular', { external_media: true, nonsense: true }, NOW);
    expect(rec.cat.external_media).toBe(true);
    expect(rec.cat.nonsense).toBeUndefined();
  });

  it('does not store the non-optional purpose as a choice', () => {
    expect(buildRecord('accept_all', allCategories(), NOW).cat.necessary).toBeUndefined();
  });

  it('says how the decision was made, not merely that it was', () => {
    expect(buildRecord('withdrawn', emptyCategories(), NOW).src).toBe('withdrawn');
  });
});

describe('the cookie itself', () => {
  it('is scoped to the whole site and not sent cross-site', () => {
    const c = consentCookie(buildRecord('accept_all', allCategories(), NOW));
    expect(c).toContain('Path=/');
    expect(c).toContain('SameSite=Lax');
  });

  it('is only marked Secure where the browser would accept it', () => {
    const rec = buildRecord('accept_all', allCategories(), NOW);
    expect(consentCookie(rec, { secure: true })).toContain('Secure');
    expect(consentCookie(rec, { secure: false })).not.toContain('Secure');
  });

  // Remembering "yes" for six months and "no" until the next page load is a nagging pattern,
  // and it is visible from outside in about thirty seconds. If anyone ever tunes one of these
  // paths, this is the test that stops them.
  it('remembers a refusal for exactly as long as an acceptance', () => {
    const yes = consentCookie(buildRecord('accept_all', allCategories(), NOW));
    const no = consentCookie(buildRecord('reject_all', emptyCategories(), NOW));
    const maxAge = (s) => /Max-Age=(\d+)/.exec(s)[1];
    expect(maxAge(no)).toBe(maxAge(yes));
    expect(Number(maxAge(yes))).toBe(MAX_AGE_DAYS * 24 * 60 * 60);
  });

  it('can be expired', () => {
    expect(clearedConsentCookie()).toContain('Max-Age=0');
  });

  it('carries nothing that identifies anyone', () => {
    const value = decodeURIComponent(serializeConsent(buildRecord('accept_all', allCategories(), NOW)));
    expect(Object.keys(JSON.parse(value)).sort()).toEqual(['cat', 'ph', 'pv', 'src', 'ts', 'v']);
  });
});

describe('the purpose registry', () => {
  it('hashes stably, so nobody is re-asked for no reason', () => {
    expect(purposeHash()).toBe(purposeHash());
  });

  // The specification says twice: show only the categories actually present, and never display
  // an empty one. A dormant category must therefore stay out of everything the visitor is asked
  // about and everything a decision records. This fails the day somebody marks a category as in
  // use without a real service behind it.
  /**
   * All four in use since the cookie review of 2 Dec 2026: functional for the conveniences
   * utils/deviceStorage keeps between visits, analytics and marketing for what the GTM
   * container carries, external_media for Trustpilot.
   */
  it('asks about only the categories actually in use', () => {
    const inUse = ['functional', 'analytics', 'marketing', 'external_media'];
    expect(OPTIONAL_IN_USE.map((p) => p.key)).toEqual(inUse);
    expect(Object.keys(allCategories())).toEqual(inUse);
    expect(Object.keys(emptyCategories())).toEqual(inUse);
  });

  // A category in use must have something behind it in the list, or it is an empty box.
  it('lists at least one cookie or storage key for every category it asks about', () => {
    for (const p of PURPOSES.filter((x) => x.inUse)) {
      expect(inventoryFor(p.key).length, p.key).toBeGreaterThan(0);
    }
  });

  /**
   * Analytics and marketing are asked SEPARATELY, and that is not a formality: one is
   * statistics and the other is advertising, and a visitor is entitled to accept the first
   * without the second. Collapsing them into one toggle would make the granular screen a lie.
   */
  it('keeps analytics and marketing as separate choices', () => {
    const keys = OPTIONAL_IN_USE.map((p) => p.key);
    expect(keys).toContain('analytics');
    expect(keys).toContain('marketing');
    const granular = buildRecord('granular', { analytics: true, marketing: false });
    expect(granular.cat.analytics).toBe(true);
    expect(granular.cat.marketing).toBe(false);
  });

  // The registry keeps its fixed order, and today every optional category is asked about.
  it('keeps the categories in the order the visitor sees them', () => {
    expect(PURPOSES.map((p) => p.key)).toEqual([
      'necessary', 'functional', 'analytics', 'marketing', 'external_media',
    ]);
    expect(OPTIONAL_PURPOSES.length).toBe(OPTIONAL_IN_USE.length);
  });
});

// The inventory is what the settings screen and the Cookiebeleid promise the browser holds. A
// row that names a key the code no longer writes is as wrong as a key with no row at all.
describe('the storage inventory', () => {
  it('lists the checkout draft as strictly necessary, first-party session storage', () => {
    const row = COOKIE_INVENTORY.find((c) => c.name.split(', ').includes(DRAFT_KEY));
    expect(row).toBeDefined();
    expect(row).toMatchObject({ category: 'necessary', party: 'SUNSKY', type: 'Session storage' });
    expect(inventoryFor('necessary')).toContain(row);
    // The duration shown must be the one the code enforces.
    expect(row.duration).toContain(`${DRAFT_TTL_MS / 60000} minuten`);
  });

  // The settings screen keys each row by its name.
  it('names every row once', () => {
    const names = COOKIE_INVENTORY.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  // Every row says who sets it, what for and for how long (the policy's four columns).
  it('gives every row a provider, a purpose and a retention period', () => {
    for (const c of COOKIE_INVENTORY) {
      expect(c.party, c.name).toBeTruthy();
      expect(c.purpose, c.name).toBeTruthy();
      expect(c.duration, c.name).toBeTruthy();
    }
  });

  // The list and utils/deviceStorage describe the same keys: a convenience the code gates on
  // functional consent must be listed as functional, and nothing listed as functional may be
  // stored outside that gate.
  const keysIn = (category) => inventoryFor(category).flatMap((c) => c.name.split(', '));
  it('lists every convenience utils/deviceStorage gates as functional, and nothing else', () => {
    const listed = keysIn('functional');
    const gated = [...PREFERENCE_KEYS, ...CACHE_KEYS, ...CACHE_PREFIXES.map((p) => `${p}*`)];
    expect([...listed].sort()).toEqual([...gated].sort());
    for (const key of gated) expect(keysIn('necessary')).not.toContain(key);
  });

  // What the live site actually set when everything was accepted (audit, 2 Dec 2026).
  it('names the Google Analytics and Google Ads cookies under their own categories', () => {
    expect(keysIn('analytics')).toEqual(expect.arrayContaining(['_ga', '_ga_X4N72FR2YL']));
    expect(keysIn('marketing')).toEqual(expect.arrayContaining(['_gcl_aw', '_gcl_gb', '_gcl_ag', '_gcl_ls']));
    for (const c of [...inventoryFor('analytics'), ...inventoryFor('marketing')]) {
      if (c.party.startsWith('Google')) expect(c.recipient).toBe('Google Ireland Limited');
    }
  });
});
