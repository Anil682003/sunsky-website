import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  APP_ROUTES, isKnownRoute, robotsTxt, sitemapXml, STATIC_SITEMAP_PATHS,
  organizationJsonLd, organizationScript, siteVerificationTag, holidayLandingRedirect,
  seoBodyHtml, withRootContent, staticPageHeadTags, placeholderRedirect, seoPageForHotel, canonicalForHotel,
} from './seo.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ORIGIN = 'https://holidaybooking.be';

/* ══════════════════ the anti-drift test ══════════════════ */

/**
 * THE ONE TEST IN THIS FILE THAT EARNS ITS KEEP LONG AFTER EVERYONE HAS FORGOTTEN WHY.
 *
 * The server decides 200-vs-404 from its own copy of the route list, because it cannot import
 * the JSX router. The day someone adds a route to `routes.config.jsx` and not to `APP_ROUTES`,
 * that new page starts answering HTTP 404 to Google while looking perfectly fine in a browser
 * - a failure nobody would notice for months. This fails the build instead.
 */
describe('the server route list matches the React router', () => {
  const config = fs.readFileSync(
    path.resolve(here, '..', 'src', 'routes', 'routes.config.jsx'), 'utf8',
  );
  const routerPaths = [...config.matchAll(/path:\s*'([^']+)'/g)]
    .map((m) => m[1])
    .filter((p) => p !== '*');

  it('found the routes to compare against', () => {
    // Guards the guard: a regex that silently matches nothing would make this suite pass
    // while comparing an empty list to an empty list.
    expect(routerPaths.length).toBeGreaterThan(20);
  });

  it('covers every route the router serves', () => {
    const missing = routerPaths.filter((p) => !APP_ROUTES.includes(p));
    expect(missing).toEqual([]);
  });

  it('lists no route the router does not have', () => {
    const extra = APP_ROUTES.filter((p) => !routerPaths.includes(p));
    expect(extra).toEqual([]);
  });

  /**
   * The SEO landing wildcards are the one deliberate exception, and this says so out loud
   * rather than leaving it to the regex above happening not to match them.
   *
   * `/:a`, `/:a/:b` and friends exist in the router so React can render a permanent SEO
   * page. They must NOT be in APP_ROUTES: `isKnownRoute` returning true for them would make
   * the server treat every unknown URL as one of its own routes, skip asking the resolver,
   * and go back to answering 200 with the app shell for everything, which is the soft-404
   * this file exists to prevent.
   */
  it('deliberately excludes the SEO landing wildcards', () => {
    for (const wildcard of ['/:a', '/:a/:b', '/:a/:b/:c', '/:a/:b/:c/:d']) {
      expect(APP_ROUTES).not.toContain(wildcard);
    }
    // And so an unknown path still falls through to the resolver.
    expect(isKnownRoute('/zonvakanties/turkije/antalya')).toBe(false);
    expect(isKnownRoute('/zonvakanties')).toBe(false);
  });
});

/* ══════════════════ 404 vs 200 ══════════════════ */

describe('isKnownRoute (SEO Master §12: no soft 404s)', () => {
  it('knows the real pages', () => {
    for (const p of ['/', '/about', '/contact', '/faq', '/results', '/packages']) {
      expect(isKnownRoute(p)).toBe(true);
    }
  });

  it('matches a parameterised route with any single segment', () => {
    expect(isKnownRoute('/hotel/12345')).toBe(true);
    expect(isKnownRoute('/p/privacy-policy')).toBe(true);
    expect(isKnownRoute('/holidays/zonvakanties')).toBe(true);
    expect(isKnownRoute('/booking/ORD-000049/confirmation')).toBe(true);
  });

  it('tolerates a trailing slash', () => {
    expect(isKnownRoute('/about/')).toBe(true);
  });

  /** The behaviour that was live until now: every typo answered 200 with the app shell. */
  it('does not know a page that does not exist', () => {
    for (const p of ['/this-page-is-fake', '/zonvakanties/turkije', '/hotel', '/wp-admin']) {
      expect(isKnownRoute(p)).toBe(false);
    }
  });

  it('does not let a parameter swallow extra path segments', () => {
    // `/hotel/:hotelCode` is one segment. Without the anchors, `[^/]+` plus a loose regex
    // would match this and report a 200 for a URL the router sends to NotFound.
    expect(isKnownRoute('/hotel/12345/extra')).toBe(false);
  });

  it('is not fooled by a path that merely starts with a real one', () => {
    expect(isKnownRoute('/aboutus')).toBe(false);
    expect(isKnownRoute('/contact-us')).toBe(false);
  });

  it('handles nonsense input without throwing', () => {
    expect(isKnownRoute('')).toBe(false);
    expect(isKnownRoute(null)).toBe(false);
    expect(isKnownRoute(undefined)).toBe(false);
  });
});

/* ══════════════════ robots.txt ══════════════════ */

describe('robotsTxt (SEO Master §12)', () => {
  const prod = robotsTxt(ORIGIN, true);

  it('references the sitemap', () => {
    expect(prod).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
  });

  /** The launch gate's own wording: "robots.txt correct; no accidental Disallow: /". */
  it('never blocks the whole production site', () => {
    expect(prod).not.toMatch(/^Disallow:\s*\/\s*$/m);
  });

  it('keeps SearchContext and transactional pages out (§9, §12)', () => {
    for (const p of ['/results', '/checkout', '/account', '/booking', '/voucher']) {
      expect(prod).toContain(`Disallow: ${p}`);
    }
  });

  it('leaves the real content pages crawlable', () => {
    for (const p of ['/about', '/faq', '/hotel', '/packages', '/holidays']) {
      expect(prod).not.toContain(`Disallow: ${p}`);
    }
  });

  describe('on staging', () => {
    const staging = robotsTxt(ORIGIN, false);

    it('blocks everything (launch gate: "Staging/UAT protected")', () => {
      expect(staging).toMatch(/^Disallow:\s*\/$/m);
    });

    /**
     * Naming a sitemap while refusing to be indexed is a contradiction that gets the URLs
     * discovered anyway. A blocked site advertises nothing.
     */
    it('does not advertise a sitemap', () => {
      expect(staging).not.toContain('Sitemap:');
    });
  });
});

/* ══════════════════ sitemap.xml ══════════════════ */

describe('sitemapXml (SEO Master §12)', () => {
  const xml = sitemapXml(ORIGIN, STATIC_SITEMAP_PATHS);

  it('is a valid-looking urlset with absolute URLs', () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain(`<loc>${ORIGIN}/</loc>`);
    expect(xml).toContain(`<loc>${ORIGIN}/faq</loc>`);
  });

  /**
   * §12: only PUBLISHED + INDEX + HTTP 200 canonical pages. Every path shipped in the
   * sitemap must therefore be a route that actually resolves - a sitemap of 404s is worse
   * than a short sitemap.
   */
  it('contains only paths the server will answer 200 for', () => {
    for (const p of STATIC_SITEMAP_PATHS) expect(isKnownRoute(p)).toBe(true);
  });

  it('never lists a page robots.txt disallows', () => {
    const prod = robotsTxt(ORIGIN, true);
    const disallowed = [...prod.matchAll(/^Disallow:\s*(\S+)$/gm)].map((m) => m[1]);
    for (const p of STATIC_SITEMAP_PATHS) {
      expect(disallowed.some((d) => p === d || p.startsWith(`${d}/`))).toBe(false);
    }
  });

  it('emits one canonical URL per page', () => {
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(new Set(locs).size).toBe(locs.length);
  });

  it('de-duplicates a repeated path', () => {
    const out = sitemapXml(ORIGIN, ['/about', '/about', '/faq']);
    expect([...out.matchAll(/<loc>/g)]).toHaveLength(2);
  });

  it('escapes XML-significant characters in a URL', () => {
    const out = sitemapXml(ORIGIN, ['/p/terms&conditions']);
    expect(out).toContain('terms&amp;conditions');
    expect(out).not.toMatch(/terms&conditions/);
  });

  /**
   * §12: "Sitemap lastmod changes for meaningful content changes, not for every price/
   * availability update." Stamping "now" on every fetch tells Google everything changed
   * every time, which destroys the signal.
   */
  it('omits lastmod unless a real content date is supplied', () => {
    expect(sitemapXml(ORIGIN, ['/about'])).not.toContain('<lastmod>');
    expect(sitemapXml(ORIGIN, [{ path: '/about', lastmod: '2026-09-14T10:00:00Z' }]))
      .toContain('<lastmod>2026-09-14</lastmod>');
  });

  it('ignores entries that are not usable paths', () => {
    const out = sitemapXml(ORIGIN, ['/ok', 'not-a-path', '', null, undefined, { path: 42 }]);
    expect([...out.matchAll(/<loc>/g)]).toHaveLength(1);
  });

  it('does not double the slash when the origin has a trailing one', () => {
    expect(sitemapXml('https://holidaybooking.be/', ['/about']))
      .toContain('<loc>https://holidaybooking.be/about</loc>');
  });
});

/* ══════════════════ Organization (§15) ══════════════════ */

describe('organizationJsonLd (SEO Master §15)', () => {
  const org = organizationJsonLd(ORIGIN, { trustpilotDomain: 'sunsky.be' });

  it('is the type §15 asks for', () => {
    expect(org['@context']).toBe('https://schema.org');
    // §15 lists "Organization". TravelAgency would be a valid, more specific subtype, but
    // broadening the type is a scope decision rather than a developer one.
    expect(org['@type']).toBe('Organization');
  });

  /**
   * THE POINT OF THIS SUITE. Every value is taken from SUNSKY's own published legal notices.
   * Structured data that disagrees with a company's own legal page is worse than none: it is
   * a machine-readable contradiction, and it is the kind of thing that drifts silently when
   * somebody edits one and forgets the other.
   */
  it('matches the registered details on the legal notices page', () => {
    expect(org.legalName).toBe('SUNSKY Belgium BV');
    expect(org.vatID).toBe('BE0544.295.209');
    expect(org.taxID).toBe('0544.295.209');
    expect(org.email).toBe('info@sunsky.be');
    expect(org.address).toMatchObject({
      '@type': 'PostalAddress',
      streetAddress: 'Koolmijnlaan 143 bus 11',
      postalCode: '3550',
      addressLocality: 'Heusden-Zolder',
      addressCountry: 'BE',
    });
  });

  it('gives the phone number in E.164, which is what schema.org expects', () => {
    // "+32 11 57 44 27" as printed; spaces are presentation, not part of the number.
    expect(org.telephone).toBe('+3211574427');
    expect(org.telephone).toMatch(/^\+[1-9]\d{6,14}$/);
  });

  it('points url and logo at this site, not at the agency site', () => {
    // The Organization is being described ON holidaybooking.be; sunsky.be is a sameAs.
    expect(org.url).toBe(`${ORIGIN}/`);
    expect(org.logo).toBe(`${ORIGIN}/sunsky-favicon.png`);
    expect(org.sameAs).toContain('https://www.sunsky.be');
  });

  it('takes the Trustpilot profile from the same domain the widget uses', () => {
    // So the structured data and the review widget can never name two different businesses.
    expect(org.sameAs).toContain('https://www.trustpilot.com/review/sunsky.be');
    const other = organizationJsonLd(ORIGIN, { trustpilotDomain: 'example.com' });
    expect(other.sameAs).toContain('https://www.trustpilot.com/review/example.com');
  });

  it('omits the Trustpilot profile entirely when no domain is configured', () => {
    const bare = organizationJsonLd(ORIGIN, {});
    expect(bare.sameAs).toEqual(['https://www.sunsky.be']);
  });
});

describe('organizationScript', () => {
  it('produces a parseable ld+json block', () => {
    const html = organizationScript(ORIGIN, { trustpilotDomain: 'sunsky.be' });
    expect(html).toContain('<script type="application/ld+json">');
    const json = html.replace(/^[\s\S]*?<script type="application\/ld\+json">/, '')
      .replace(/<\/script>[\s\S]*$/, '')
      .replace(/\u003c/g, '<');
    expect(() => JSON.parse(json)).not.toThrow();
    expect(JSON.parse(json).legalName).toBe('SUNSKY Belgium BV');
  });

  /**
   * A `<` inside JSON-LD would end the script element early and spill the rest of the block
   * into the document as markup. None of the business details contain one today; this is the
   * guard for the day somebody edits ORG and pastes in a tag.
   */
  it('escapes < so the block cannot break out of the script element', () => {
    expect(organizationScript(ORIGIN, { trustpilotDomain: 'a<b' })).not.toMatch(/[^\u0036]<(?!\/?script)/);
    expect(organizationScript(ORIGIN, { trustpilotDomain: 'a<b' })).toContain('\u003c');
  });
});

/* ══════════════════ Search Console verification ══════════════════ */

describe('siteVerificationTag', () => {
  it('emits the meta tag for a real token', () => {
    const t = 'AbCdEf1234567890_-xyzABCDEF';
    expect(siteVerificationTag(t)).toBe(`    <meta name="google-site-verification" content="${t}">`);
  });

  it('emits nothing when unconfigured, so the tag never appears empty', () => {
    expect(siteVerificationTag('')).toBe('');
    expect(siteVerificationTag(undefined)).toBe('');
    expect(siteVerificationTag(null)).toBe('');
    expect(siteVerificationTag('   ')).toBe('');
  });

  /**
   * The token comes from an environment variable and lands inside an HTML attribute in
   * <head>. A quote or an angle bracket would break out of it, so anything that is not
   * token-shaped is refused rather than escaped: a malformed token cannot verify anything
   * anyway, so there is nothing to salvage.
   */
  it('refuses a token that is not token-shaped', () => {
    expect(siteVerificationTag('short')).toBe('');
    expect(siteVerificationTag('has spaces in it and is long enough')).toBe('');
    expect(siteVerificationTag('abcdefghij1234567890"><script>')).toBe('');
    expect(siteVerificationTag('x'.repeat(200))).toBe('');
  });
});

// The two SUNSKY domains (24 Nov 2026): every address written is the request's own domain.
import { siteForHost, hreflangTags, SITE_DOMAINS } from './seo.js';
describe('siteForHost / hreflangTags', () => {
  it('each domain names itself; the old domain names www.sunsky.be; anything else the configured origin', () => {
    expect(siteForHost('www.sunsky.nl').origin).toBe('https://www.sunsky.nl');
    expect(siteForHost('sunsky.nl:443').market).toBe('NL');
    expect(siteForHost('www.sunsky.be').origin).toBe('https://www.sunsky.be');
    expect(siteForHost('holidaybooking.be').origin).toBe(SITE_DOMAINS.BE);
    expect(siteForHost('www.holidaybooking.be').locale).toBe('nl_BE');
    expect(siteForHost('localhost:8080', 'https://staging.example/').origin).toBe('https://staging.example');
  });
  it('names the page on both domains, Belgium as the default', () => {
    const esc = (s) => s;
    const t = hreflangTags('/hotel/turkije/antalya/x', esc);
    expect(t).toContain('hreflang="nl-BE" href="https://www.sunsky.be/hotel/turkije/antalya/x"');
    expect(t).toContain('hreflang="nl-NL" href="https://www.sunsky.nl/hotel/turkije/antalya/x"');
    expect(t).toContain('hreflang="x-default" href="https://www.sunsky.be/hotel/turkije/antalya/x"');
  });
});

describe('holidayLandingRedirect (one landing page per holiday type, 9 Dec 2026)', () => {
  it('sends /holidays/<slug> to /<slug>, with the query', () => {
    expect(holidayLandingRedirect('/holidays/zonvakanties', '')).toBe('/zonvakanties');
    expect(holidayLandingRedirect('/holidays/Last-Minute/', '?a=1')).toBe('/last-minute?a=1');
  });

  it('answers nothing for other paths or unsafe slugs', () => {
    expect(holidayLandingRedirect('/zonvakanties', '')).toBeNull();
    expect(holidayLandingRedirect('/holidays/', '')).toBeNull();
    expect(holidayLandingRedirect('/holidays/a/b', '')).toBeNull();
    expect(holidayLandingRedirect('/holidays/evil.com', '')).toBeNull();
    expect(holidayLandingRedirect('/holidays/' + String.fromCharCode(92) + 'evil.com', '')).toBeNull();
  });
});

/* ══════════════════ the SEO text in the initial HTML (Levent, 10 Dec 2026) ══════════════════ */

describe('seoBodyHtml', () => {
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  it('writes the published H1, intro and main content ("## " as H2), escaped', () => {
    const html = seoBodyHtml({ authored: true, h1: 'Zon & zee', intro: 'Ontdek <Turkije>.', content: '## Waarom\n\nOmdat het kan.' }, esc);
    expect(html).toContain('<h1>Zon &amp; zee</h1>');
    expect(html).toContain('<p>Ontdek &lt;Turkije&gt;.</p>');
    expect(html).toContain('<article><h2>Waarom</h2><p>Omdat het kan.</p></article>');
  });
  it('writes bullet lists and links as real HTML, escaped, an unsafe link as text', () => {
    const html = seoBodyHtml({ authored: true, content: 'Zie [Bodrum](/all-inclusive/turkije/bodrum) & meer:\n- [Site](https://x.be/"a")\n- [Nee](javascript:alert(1))' }, esc);
    expect(html).toContain('<p>Zie <a href="/all-inclusive/turkije/bodrum">Bodrum</a> &amp; meer:</p>');
    expect(html).toContain('<li><a href="https://x.be/&quot;a&quot;" target="_blank" rel="noopener noreferrer">Site</a></li>');
    expect(html).toContain('<li>[Nee](javascript:alert(1))</li>');
    expect(html).not.toContain('href="javascript');
  });
  it('writes nothing for a page without published text', () => {
    expect(seoBodyHtml({ authored: false, h1: 'Auto' }, esc)).toBe('');
    expect(seoBodyHtml(null, esc)).toBe('');
  });

  it('is hidden while the app starts, and shown where scripts do not run', () => {
    const html = seoBodyHtml({ authored: true, h1: 'Kempinski', content: 'Tekst.' }, esc);
    expect(html).toContain('@media (scripting:enabled){.seo-prerender{visibility:hidden}}');
    // Only by that rule: the text itself stays complete in the page, not hidden in its own markup.
    expect(html).toMatch(/<div class="seo-prerender" style="[^"]*">.*<h1>Kempinski<\/h1>.*Tekst\./);
    expect(html.match(/<div class="seo-prerender" style="([^"]*)"/)[1]).not.toMatch(/hidden|none/);
  });
  it('goes into the empty #root, and nowhere else', () => {
    const shell = '<body><div id="root"></div><script></script></body>';
    expect(withRootContent(shell, '<h1>x</h1>')).toBe('<body><div id="root"><h1>x</h1></div><script></script></body>');
    expect(withRootContent(shell, '')).toBe(shell);
    expect(withRootContent(shell, '$& $1')).toContain('<div id="root">$& $1</div>');
  });
});

/**
 * 08.21.09 V1.0: /hotel/:hotelCode must carry the same authored text as the readable URL, and
 * one request has to answer both what the canonical is and what the words are.
 */
describe('seoPageForHotel (the code form of a hotel URL)', () => {
  const page = {
    status: 'OK',
    canonicalPath: '/hotel/turkije/antalya/senza-the-inn-resort-spa',
    authored: true,
    intro: 'Ontdek Senza.',
    content: '## Op vakantie naar Senza\n\nVergelijk de vakanties.',
  };

  it('returns the whole page, and canonicalForHotel the path out of the same answer', async () => {
    let calls = 0;
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => { calls += 1; return { ok: true, status: 200, json: async () => ({ data: page }) }; };
    try {
      // A code of its own per test: the lookup caches by code for the life of the process.
      const got = await seoPageForHotel('http://admin.test/api', '770001');
      expect(got.canonicalPath).toBe(page.canonicalPath);
      expect(got.intro).toBe('Ontdek Senza.');
      // The second call is served from that cache, so a crawl does not ask twice.
      expect(await canonicalForHotel('http://admin.test/api', '770001')).toBe(page.canonicalPath);
      expect(calls).toBe(1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('answers null for a hotel the resolver does not know, and for a code that is not one', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
    try {
      expect(await seoPageForHotel('http://admin.test/api', '770002')).toBe(null);
      expect(await canonicalForHotel('http://admin.test/api', '770002')).toBe(null);
      expect(await seoPageForHotel('http://admin.test/api', 'senza')).toBe(null);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('staticPageHeadTags: the sitemap pages name their own domain', () => {
  const id = (s) => s;
  it('gives /faq on sunsky.nl a self canonical and the reciprocal hreflang trio', () => {
    const tags = staticPageHeadTags('/faq', 'https://www.sunsky.nl', id);
    expect(tags).toContain('<link rel="canonical" href="https://www.sunsky.nl/faq" />');
    expect(tags).toContain('hreflang="nl-BE" href="https://www.sunsky.be/faq"');
    expect(tags).toContain('hreflang="nl-NL" href="https://www.sunsky.nl/faq"');
    expect(tags).toContain('hreflang="x-default" href="https://www.sunsky.be/faq"');
  });
  it('gives the same page on sunsky.be its own canonical', () => {
    expect(staticPageHeadTags('/faq', 'https://www.sunsky.be', id))
      .toContain('<link rel="canonical" href="https://www.sunsky.be/faq" />');
  });
  it('covers every sitemap page except the homepage, which has its own branch', () => {
    for (const p of STATIC_SITEMAP_PATHS.filter((x) => x !== '/')) {
      expect(staticPageHeadTags(p, 'https://www.sunsky.nl', id)).toContain(`https://www.sunsky.nl${p}"`);
    }
    expect(staticPageHeadTags('/', 'https://www.sunsky.nl', id)).toBe('');
  });
  it('drops a trailing slash and leaves other app pages alone', () => {
    expect(staticPageHeadTags('/transfers/', 'https://www.sunsky.nl', id)).toContain('href="https://www.sunsky.nl/transfers" />');
    for (const p of ['/results', '/checkout', '/account', '/hotel/123', '/login']) expect(staticPageHeadTags(p, 'https://www.sunsky.nl', id)).toBe('');
  });
});

describe('placeholderRedirect: an address without a page of its own opens the published one', () => {
  it('sends the four of them on, with or without a trailing slash, and leaves every other path alone', () => {
    expect(placeholderRedirect('/about')).toBe('/p/about-sunsky');
    expect(placeholderRedirect('/contact/')).toBe('/p/about-sunsky#contact');
    expect(placeholderRedirect('/hotels')).toBe('/alleen-hotel-boeken');
    expect(placeholderRedirect('/packages')).toBe('/');
    for (const p of ['/', '/faq', '/flights', '/hotels-antalya', '/hotel/123', '/about/x', '//']) expect(placeholderRedirect(p)).toBeNull();
  });

  it('none of them is in the sitemap', () => {
    for (const p of STATIC_SITEMAP_PATHS) expect(placeholderRedirect(p)).toBeNull();
  });
});
