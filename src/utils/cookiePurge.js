/**
 * Taking back the storage when an optional purpose is switched off.
 *
 * WHY THIS FILE EXISTS. Consent Mode going to `denied` stops the next `/g/collect` request,
 * and that part already worked: SUNSKY's consent testing (Dec 2026) confirmed nothing is sent
 * before consent, after a refusal, or after a withdrawal followed by a reload. What it also
 * found is that `_ga` and `_ga_<stream id>` were still in the browser afterwards. Blocking
 * the traffic is not the same as withdrawing the storage, and a visitor who opens their
 * cookie list after saying no is entitled to find it gone.
 *
 * THE PARENT-DOMAIN PROBLEM, which is the reason this is more than one line. gtag.js writes
 * `_ga` on the REGISTRABLE domain (`.sunsky.be`), not on the host it happens to run on, so
 * from `www.sunsky.be` the obvious `document.cookie = '_ga=; Max-Age=0'` deletes nothing at
 * all: a deletion only lands when the name, the domain and the path all match the cookie that
 * was set. And `document.cookie` hands back names and values — never the domain or path
 * behind them — so there is nothing to read and match against. The only reliable move is to
 * expire the name once per candidate scope: the host, every parent up to the registrable
 * domain, and each path from `/` down to the current one. Writes that match nothing are
 * ignored by the browser, which makes over-shooting free and under-shooting the only real
 * risk.
 *
 * NOT A PUBLIC SUFFIX LIST. Walking parents stops before the registry (`.be`, `.nl`, `co.uk`)
 * so this can never try to set a cookie for a whole TLD, which browsers refuse anyway. A full
 * PSL would be a dependency and a monthly update for a site on two known domains.
 *
 * PURE except for `purgeCookies()`, the single function that touches `document` — everything
 * it decides is computed by `purgeCookieStrings()`, which takes the cookie string, the
 * hostname and the path as arguments and can be tested without a browser.
 */

import { PURGEABLE_COOKIES, NEVER_PURGE } from './consentStore';

/**
 * Suffixes where the registrable domain is three labels deep, not two.
 *
 * SUNSKY serves sunsky.be, sunsky.nl and holidaybooking.be, none of which need this. It is
 * here so that the day a `.co.uk` is added nobody has to remember that the walk would
 * otherwise stop one label too late and skip the registrable domain entirely.
 */
const THREE_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'net.uk',
  'com.au', 'net.au', 'org.au', 'co.nz', 'co.za', 'co.jp', 'or.jp',
  'com.br', 'com.mx', 'com.tr', 'com.cn', 'co.in', 'com.sg',
]);

/** The names present in a `document.cookie`-style string, in the order they appear. */
export function cookieNames(cookieString) {
  const out = [];
  for (const part of String(cookieString || '').split(';')) {
    const bit = part.trim();
    if (!bit) continue;
    const eq = bit.indexOf('=');
    const name = eq === -1 ? bit : bit.slice(0, eq);
    if (name) out.push(name);
  }
  return out;
}

/** One name against one registry pattern: a trailing `*` is a prefix, otherwise exact. */
export function matchesName(name, pattern) {
  if (pattern.endsWith('*')) return name.startsWith(pattern.slice(0, -1));
  return name === pattern;
}

/**
 * The cookies actually in the jar that belong to one of `categories` and may be removed.
 *
 * Read from the jar rather than generated from the registry so the caller only writes
 * deletions for names that are really there, and so NEVER_PURGE is applied to the names
 * themselves rather than to the patterns.
 */
export function purgeableNames(cookieString, categories) {
  const wanted = new Set(categories || []);
  if (!wanted.size) return [];
  const patterns = PURGEABLE_COOKIES
    .filter((c) => wanted.has(c.category))
    .map((c) => c.match);
  if (!patterns.length) return [];

  const never = new Set(NEVER_PURGE);
  const seen = new Set();
  return cookieNames(cookieString).filter((name) => {
    if (never.has(name) || seen.has(name)) return false;
    if (!patterns.some((p) => matchesName(name, p))) return false;
    seen.add(name);
    return true;
  });
}

/**
 * Every domain a cookie on this host could have been scoped to, widest-reaching last:
 * `www.sunsky.be` -> ['www.sunsky.be', 'sunsky.be'].
 *
 * Empty for a hostname that cannot carry a Domain attribute — `localhost`, a bare label, an
 * IP address — where the host-only deletion is the whole story. RFC 6265 ignores a leading
 * dot, so `Domain=sunsky.be` and `Domain=.sunsky.be` delete the same cookie and only one
 * form is emitted.
 */
export function cookieDomains(hostname) {
  const host = String(hostname || '').trim().toLowerCase().replace(/\.+$/, '');
  if (!host || host.includes(':') || /^[\d.]+$/.test(host)) return [];

  const labels = host.split('.');
  if (labels.some((l) => l === '')) return [];
  const min = THREE_LABEL_SUFFIXES.has(labels.slice(-2).join('.')) ? 3 : 2;
  if (labels.length < min) return [];

  const out = [];
  for (let i = 0; i + min <= labels.length; i++) out.push(labels.slice(i).join('.'));
  return out;
}

/**
 * `/` plus each ancestor of the current path: `/hotel/123` -> ['/', '/hotel', '/hotel/123'].
 *
 * Google's tags all use `Path=/`, so in practice the first entry does the work. The rest cost
 * one ignored write each and cover a cookie scoped to a sub-path, which `document.cookie`
 * shows us by name but whose path we cannot see.
 */
export function cookiePaths(pathname) {
  const out = ['/'];
  let acc = '';
  for (const part of String(pathname || '/').split('/')) {
    if (!part) continue;
    acc += `/${part}`;
    out.push(acc);
  }
  return out;
}

/**
 * The exact `document.cookie` writes that remove every cookie of `categories` from the jar.
 *
 * Max-Age=0 rather than a past Expires: both work, and this is the form
 * `clearedConsentCookie()` already uses. No Secure, no HttpOnly — neither takes part in
 * matching a cookie for deletion, and HttpOnly cannot be set from script anyway.
 */
export function purgeCookieStrings({
  cookieString = '',
  hostname = '',
  pathname = '/',
  categories = [],
} = {}) {
  const names = purgeableNames(cookieString, categories);
  if (!names.length) return [];

  const domains = cookieDomains(hostname);
  const paths = cookiePaths(pathname);
  const out = [];
  for (const name of names) {
    for (const path of paths) {
      out.push(`${name}=; Path=${path}; Max-Age=0; SameSite=Lax`);
      for (const domain of domains) {
        out.push(`${name}=; Path=${path}; Domain=${domain}; Max-Age=0; SameSite=Lax`);
      }
    }
  }
  return out;
}

/**
 * Remove the cookies belonging to `categories` and report which names were there.
 *
 * Synchronous on purpose: ConsentContext reloads the page the moment a purpose is revoked,
 * and `document.cookie` assignment takes effect immediately, so the deletions are in before
 * the reload rather than racing it.
 *
 * Each write is guarded. A browser rejecting one Domain candidate (a mismatched host, an
 * origin that may not set cookies at all) must not stop the remaining ones, which are the
 * ones likely to match.
 */
export function purgeCookies(categories, { doc, loc } = {}) {
  const d = doc || (typeof document === 'undefined' ? null : document);
  const l = loc || (typeof window === 'undefined' ? null : window.location);
  if (!d) return [];

  const cookieString = d.cookie || '';
  const names = purgeableNames(cookieString, categories);
  if (!names.length) return [];

  for (const str of purgeCookieStrings({
    cookieString,
    hostname: l?.hostname || '',
    pathname: l?.pathname || '/',
    categories,
  })) {
    try {
      d.cookie = str;
    } catch {
      // Keep going: one refused scope says nothing about the next.
    }
  }
  return names;
}
