import { describe, it, expect } from 'vitest';
import {
  cookieNames,
  matchesName,
  purgeableNames,
  cookieDomains,
  cookiePaths,
  purgeCookieStrings,
  purgeCookies,
} from './cookiePurge';
import { CONSENT_COOKIE, PURGEABLE_COOKIES, NEVER_PURGE, OPTIONAL_PURPOSES } from './consentStore';

// The bug these tests exist for: SUNSKY's consent testing found `_ga` and `_ga_X4N72FR2YL`
// still in the browser after a withdrawal, because GA4 writes them on the registrable domain
// and a deletion that does not name that domain silently does nothing. Everything below is
// about one of two failure modes: leaving an optional cookie behind, or deleting one that the
// visitor's own choice or the payment flow depends on.

const GA_JAR = `${CONSENT_COOKIE}=%7B%7D; _ga=GA1.1.123.456; _ga_X4N72FR2YL=GS1.1.789; _gcl_au=1.1.22.33; __stripe_mid=abc`;

describe('reading the jar', () => {
  it('lists the names in it', () => {
    expect(cookieNames('a=1; b=2; c=3')).toEqual(['a', 'b', 'c']);
  });

  it('survives the shapes a real jar comes in', () => {
    expect(cookieNames('')).toEqual([]);
    expect(cookieNames(null)).toEqual([]);
    // A valueless cookie, stray whitespace, and a value containing '=' (base64, JSON).
    expect(cookieNames(' flag ; a=b=c; ; d=')).toEqual(['flag', 'a', 'd']);
  });
});

describe('matching a registry pattern', () => {
  it('is exact without a star', () => {
    expect(matchesName('_ga', '_ga')).toBe(true);
    expect(matchesName('_ga_X4N72FR2YL', '_ga')).toBe(false);
  });

  it('is a prefix with one', () => {
    expect(matchesName('_ga_X4N72FR2YL', '_ga_*')).toBe(true);
    expect(matchesName('_gcl_au', '_gcl_*')).toBe(true);
    expect(matchesName('_gclid', '_gcl_*')).toBe(false);
  });
});

describe('choosing what to remove', () => {
  it('takes the analytics cookies the client reported', () => {
    expect(purgeableNames(GA_JAR, ['analytics'])).toEqual(['_ga', '_ga_X4N72FR2YL']);
  });

  it('leaves another category alone', () => {
    expect(purgeableNames(GA_JAR, ['analytics'])).not.toContain('_gcl_au');
    expect(purgeableNames(GA_JAR, ['marketing'])).toEqual(['_gcl_au']);
  });

  it('takes every denied category at once', () => {
    expect(purgeableNames(GA_JAR, ['analytics', 'marketing', 'external_media']))
      .toEqual(['_ga', '_ga_X4N72FR2YL', '_gcl_au']);
  });

  it('never touches the consent record or the payment cookies', () => {
    const all = OPTIONAL_PURPOSES.map((p) => p.key);
    const doomed = purgeableNames(GA_JAR, all);
    for (const kept of NEVER_PURGE) expect(doomed).not.toContain(kept);
  });

  it('removes nothing when nothing is denied', () => {
    expect(purgeableNames(GA_JAR, [])).toEqual([]);
    expect(purgeableNames(GA_JAR, undefined)).toEqual([]);
  });

  it('reports each name once even if the jar repeats it', () => {
    expect(purgeableNames('_ga=1; _ga=2', ['analytics'])).toEqual(['_ga']);
  });
});

// The heart of it. `_ga` is set on `.sunsky.be`, so a deletion sent from www.sunsky.be
// without that Domain matches nothing at all and the cookie stays.
describe('the domains a cookie could be scoped to', () => {
  it('walks up to the registrable domain and stops', () => {
    expect(cookieDomains('www.sunsky.be')).toEqual(['www.sunsky.be', 'sunsky.be']);
    expect(cookieDomains('sunsky.nl')).toEqual(['sunsky.nl']);
    expect(cookieDomains('book.staging.holidaybooking.be'))
      .toEqual(['book.staging.holidaybooking.be', 'staging.holidaybooking.be', 'holidaybooking.be']);
  });

  it('never offers a registry suffix as a domain', () => {
    expect(cookieDomains('sunsky.be')).not.toContain('be');
    expect(cookieDomains('www.example.co.uk')).toEqual(['www.example.co.uk', 'example.co.uk']);
  });

  it('has nothing to say about a host that cannot carry a Domain', () => {
    expect(cookieDomains('localhost')).toEqual([]);
    expect(cookieDomains('127.0.0.1')).toEqual([]);
    expect(cookieDomains('')).toEqual([]);
    expect(cookieDomains(null)).toEqual([]);
  });

  it('is case- and trailing-dot-insensitive, as DNS is', () => {
    expect(cookieDomains('WWW.SunSky.be.')).toEqual(['www.sunsky.be', 'sunsky.be']);
  });
});

describe('the paths a cookie could be scoped to', () => {
  it('always includes the root, where Google sets everything', () => {
    expect(cookiePaths('/')).toEqual(['/']);
    expect(cookiePaths('')).toEqual(['/']);
  });

  it('adds each ancestor of the current page', () => {
    expect(cookiePaths('/hotel/12345')).toEqual(['/', '/hotel', '/hotel/12345']);
  });
});

describe('the writes a withdrawal makes', () => {
  const strings = purgeCookieStrings({
    cookieString: GA_JAR,
    hostname: 'www.sunsky.be',
    pathname: '/',
    categories: ['analytics'],
  });

  it('expires the cookie on the parent domain, which is the whole point', () => {
    expect(strings).toContain('_ga=; Path=/; Domain=sunsky.be; Max-Age=0; SameSite=Lax');
    expect(strings).toContain('_ga_X4N72FR2YL=; Path=/; Domain=sunsky.be; Max-Age=0; SameSite=Lax');
  });

  it('also covers the host itself and a host-only cookie', () => {
    expect(strings).toContain('_ga=; Path=/; Domain=www.sunsky.be; Max-Age=0; SameSite=Lax');
    expect(strings).toContain('_ga=; Path=/; Max-Age=0; SameSite=Lax');
  });

  it('expires them, never sets them', () => {
    for (const s of strings) expect(s).toContain('Max-Age=0');
  });

  it('writes nothing for a jar with nothing in it to remove', () => {
    expect(purgeCookieStrings({
      cookieString: `${CONSENT_COOKIE}=%7B%7D`,
      hostname: 'www.sunsky.be',
      categories: ['analytics', 'marketing'],
    })).toEqual([]);
    expect(purgeCookieStrings()).toEqual([]);
  });

  // sunsky.be and sunsky.nl run the same bundle; nothing about either domain is in the code.
  it('is derived from the host it runs on, not from a hard-coded domain', () => {
    const nl = purgeCookieStrings({
      cookieString: '_ga=GA1.1.1.1',
      hostname: 'www.sunsky.nl',
      categories: ['analytics'],
    });
    expect(nl).toContain('_ga=; Path=/; Domain=sunsky.nl; Max-Age=0; SameSite=Lax');
    expect(nl.join('\n')).not.toMatch(/sunsky\.be/);
  });
});

describe('purging for real', () => {
  /** A document double: a cookie jar that behaves like the browser's for deletion. */
  const fakeDoc = (initial) => {
    const jar = new Map(initial.map((n) => [n, 'v']));
    return {
      get cookie() {
        return [...jar].map(([n, v]) => `${n}=${v}`).join('; ');
      },
      set cookie(str) {
        const [pair] = str.split(';');
        const name = pair.split('=')[0].trim();
        if (/max-age=0/i.test(str)) jar.delete(name);
        else jar.set(name, pair.split('=').slice(1).join('='));
      },
      __names: () => [...jar.keys()],
    };
  };

  it('leaves the jar without the withdrawn cookies', () => {
    const doc = fakeDoc([CONSENT_COOKIE, '_ga', '_ga_X4N72FR2YL', '_gcl_au', '__stripe_mid']);
    const removed = purgeCookies(['analytics', 'marketing', 'external_media'], {
      doc,
      loc: { hostname: 'www.sunsky.be', pathname: '/results' },
    });

    expect(removed).toEqual(['_ga', '_ga_X4N72FR2YL', '_gcl_au']);
    expect(doc.__names()).toEqual([CONSENT_COOKIE, '__stripe_mid']);
  });

  it('keeps the stored decision and the payment cookies', () => {
    const doc = fakeDoc([CONSENT_COOKIE, '__stripe_mid', '__stripe_sid', '_ga']);
    purgeCookies(OPTIONAL_PURPOSES.map((p) => p.key), {
      doc,
      loc: { hostname: 'sunsky.be', pathname: '/' },
    });
    expect(doc.__names()).toEqual([CONSENT_COOKIE, '__stripe_mid', '__stripe_sid']);
  });

  it('carries on when the browser refuses one of the scopes', () => {
    const doc = fakeDoc([CONSENT_COOKIE, '_ga']);
    let calls = 0;
    const flaky = {
      get cookie() { return doc.cookie; },
      set cookie(str) {
        calls += 1;
        if (calls === 1) throw new Error('refused');
        doc.cookie = str;
      },
    };
    expect(() => purgeCookies(['analytics'], {
      doc: flaky,
      loc: { hostname: 'www.sunsky.be', pathname: '/' },
    })).not.toThrow();
    expect(doc.__names()).toEqual([CONSENT_COOKIE]);
  });

  it('does nothing at all without a document', () => {
    expect(purgeCookies(['analytics'], { doc: null, loc: null })).toEqual([]);
  });
});

// The registry is the thing a future developer edits when a vendor is added. These two keep an
// edit from quietly breaking the consent record or the checkout.
describe('the purge registry itself', () => {
  it('only ever names optional categories', () => {
    const optional = new Set(OPTIONAL_PURPOSES.map((p) => p.key));
    for (const entry of PURGEABLE_COOKIES) expect(optional.has(entry.category)).toBe(true);
  });

  it('cannot match anything on the keep list, by any pattern', () => {
    for (const kept of NEVER_PURGE) {
      for (const entry of PURGEABLE_COOKIES) {
        expect(matchesName(kept, entry.match)).toBe(false);
      }
    }
  });
});
