import { describe, it, expect, beforeEach } from 'vitest';
import { buildRecord, consentCookie, clearedConsentCookie } from './consentStore';
import {
  preferenceStorage,
  cacheStorage,
  functionalAllowed,
  measurementAllowed,
  enforceFunctionalConsent,
} from './deviceStorage';
import { saveSearch, loadSearch } from './searchStore';

// Cookie review, 2 Dec 2026: remembering a search between visits and caching site content are
// conveniences, so they need the Functionele cookies consent. Without it they last the visit.

const decide = (cat) => {
  document.cookie = consentCookie(buildRecord('granular', cat), { secure: false });
};
const undecided = () => { document.cookie = clearedConsentCookie(); };

beforeEach(() => {
  undecided();
  localStorage.clear();
  sessionStorage.clear();
});

describe('where a convenience is kept', () => {
  it('before any decision: for this visit only, and no cache at all', () => {
    expect(functionalAllowed()).toBe(false);
    expect(preferenceStorage()).toBe(sessionStorage);
    expect(cacheStorage()).toBeNull();
  });

  it('refused: the same as no decision', () => {
    decide({ functional: false, analytics: true });
    expect(preferenceStorage()).toBe(sessionStorage);
    expect(cacheStorage()).toBeNull();
  });

  it('accepted: between visits', () => {
    decide({ functional: true });
    expect(preferenceStorage()).toBe(localStorage);
    expect(cacheStorage()).toBe(localStorage);
  });

  it('a measurement helper needs analytics or marketing, not functional', () => {
    decide({ functional: true });
    expect(measurementAllowed()).toBe(false);
    decide({ marketing: true });
    expect(measurementAllowed()).toBe(true);
  });
});

describe('the last search', () => {
  const search = { destination: 'AYT', destinationName: 'Antalya', date: '2099-06-01', nights: '7' };

  it('without consent: still there on the next page of this visit, never in localStorage', () => {
    saveSearch(search);
    expect(localStorage.getItem('sunsky.lastSearch')).toBeNull();
    expect(sessionStorage.getItem('sunsky.lastSearch')).not.toBeNull();
    expect(loadSearch()).not.toBeNull();
  });

  it('with consent: kept between visits', () => {
    decide({ functional: true });
    saveSearch(search);
    expect(localStorage.getItem('sunsky.lastSearch')).not.toBeNull();
  });
});

describe('bringing the device in line with the choice', () => {
  it('removes every convenience and cache stored without consent (also from before this existed)', () => {
    localStorage.setItem('sunsky.lastSearch', '{}');
    localStorage.setItem('sunsky.pax', '{}');
    localStorage.setItem('sunsky.headerConfig.v1', '{}');
    localStorage.setItem('sunsky.shared.v1:/cms/layout/footer-config', '{}');
    // Necessary storage is not touched.
    localStorage.setItem('accessToken', 'x');
    localStorage.setItem('sunsky.lang', 'en');
    localStorage.setItem('sunsky_booking_access', '{}');

    enforceFunctionalConsent();

    expect(localStorage.getItem('sunsky.lastSearch')).toBeNull();
    expect(localStorage.getItem('sunsky.pax')).toBeNull();
    expect(localStorage.getItem('sunsky.headerConfig.v1')).toBeNull();
    expect(localStorage.getItem('sunsky.shared.v1:/cms/layout/footer-config')).toBeNull();
    expect(localStorage.getItem('accessToken')).toBe('x');
    expect(localStorage.getItem('sunsky.lang')).toBe('en');
    expect(localStorage.getItem('sunsky_booking_access')).toBe('{}');
  });

  it('accepting halfway through a visit keeps what was entered so far', () => {
    sessionStorage.setItem('sunsky.pax', '{"adults":"2"}');
    decide({ functional: true });
    enforceFunctionalConsent();
    expect(localStorage.getItem('sunsky.pax')).toBe('{"adults":"2"}');
    expect(sessionStorage.getItem('sunsky.pax')).toBeNull();
  });

  it('removes the purchase-measurement helper once analytics and marketing are both off', () => {
    decide({ analytics: true });
    localStorage.setItem('sunsky_purchase_sent', '["1"]');
    enforceFunctionalConsent();
    expect(localStorage.getItem('sunsky_purchase_sent')).toBe('["1"]');
    decide({ analytics: false, marketing: false });
    enforceFunctionalConsent();
    expect(localStorage.getItem('sunsky_purchase_sent')).toBeNull();
  });

  it('withdrawing removes what was kept between visits', () => {
    decide({ functional: true });
    localStorage.setItem('sunsky.recentSearches', '[]');
    decide({ functional: false });
    enforceFunctionalConsent();
    expect(localStorage.getItem('sunsky.recentSearches')).toBeNull();
  });
});
