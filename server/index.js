/**
 * Production server for the built site.
 *
 * Two jobs:
 *   1. Serve `dist/` with SPA fallback — what the plain static server did before.
 *   2. Give /hotel/:code REAL Open Graph tags.
 *
 * Why (2) needs a server at all: this is a client-rendered Vite app, and the crawlers
 * behind WhatsApp / Facebook / iMessage / Slack previews do not run JavaScript. They
 * read the HTML as served, so every shared hotel link used to resolve to the generic
 * index.html — one identical "Sunsky — Where Will You Chase the Sun?" card for every
 * hotel in the catalogue. The hotel record is fetched here and stamped into the shell
 * before it goes out.
 *
 * Deliberately DEPENDENCY-FREE (node:http, not express): the deploy runs
 * `git pull && npm run build && pm2 restart 2` with no `npm install` step, so a server
 * that needs node_modules it doesn't already have would break the next deploy.
 *
 * Requires Node 18+ (global fetch). Env: PORT (8080), SITE_ORIGIN, VITE_CACHE_API_URL.
 *
 * Text responses (JS, CSS, HTML, JSON, SVG) are compressed — brotli when the browser takes it,
 * else gzip. The main bundle went out as 1.49 MB raw; brotli makes it ~0.3 MB. Assets are
 * content-hashed, so each is compressed once and kept in memory until its file changes.
 */
import http from 'node:http';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { hotelImage } from '../src/utils/hotelImage.js';
import { localizedDescription } from '../src/utils/hotelContentLanguage.js';
import { hotelDescription, hotelPlace, hotelTitle } from '../src/utils/hotelHead.js';
import { movedTo } from '../src/utils/movedTo.js';
import {
  robotsTxt, sitemapXml, isKnownRoute, holidayLandingRedirect, placeholderRedirect,
  seoHotelSitemapPaths, sitemapIndexXml, sitemapFiles, pagesSitemapPaths, PAGES_SITEMAP, hotelSitemapNumber, hotelSitemapChunk,
  resolveSeoPage, seoHeadTags, seoSitemapPaths, seoPageForHotel, organizationScript, siteVerificationTag, withHotelPageValues,
  seoBodyHtml, withRootContent,
  siteForHost, hreflangTags, staticPageHeadTags,
} from './seo.js';
import { countryOfIp, clientIp } from './geo.js';
import { startPricingRounding, withRoundingMeta } from './pricingRounding.js';
import { startHomepageSeo, withHomepageSeo } from './homepageSeo.js';
import { startFavicon, withFavicon } from './favicon.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 8080;
const SITE_ORIGIN = (process.env.SITE_ORIGIN || 'https://holidaybooking.be').replace(/\/+$/, '');
const CACHE_API = (process.env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be').replace(/\/+$/, '');
/**
 * Whether this deployment may be indexed at all.
 *
 * SEO Master launch gate asks for two opposite things from one file: "no accidental
 * Disallow: /" in production, and "Staging/UAT protected". So it is an explicit switch, not a
 * hostname guess - a staging box behind a production-looking domain is exactly how a UAT site
 * ends up in Google. Set SITE_INDEXABLE=false on anything that is not production.
 */
const SITE_INDEXABLE = String(process.env.SITE_INDEXABLE ?? 'true').toLowerCase() !== 'false';
/**
 * The Trustpilot profile the review widget points at, reused as the Organization's sameAs.
 * Same variable the bundle is built with, so the structured data and the widget can never
 * name two different businesses.
 */
const TRUSTPILOT_DOMAIN = (process.env.VITE_TRUSTPILOT_DOMAIN || 'sunsky.be').trim();
/**
 * The admin API, for resolving permanent SEO pages server-side.
 *
 * Same base URL the browser bundle talks to. Unset, SEO pages still render (React resolves
 * them itself) but without server-rendered head tags or real status codes, so set it.
 */
const ADMIN_API = (process.env.VITE_API_URL || 'https://admin.holidaybooking.be/api').replace(/\/+$/, '');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.avif': 'image/avif', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.pdf': 'application/pdf',
};

/* ── compression ── */
const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.map', '.svg', '.txt', '.xml', '.webmanifest']);
const MIN_COMPRESS_BYTES = 1024;   // below this, compression only adds bytes
// Brotli 9: ~4× smaller than raw for the bundle in ~170 ms, once per file (11 is 20× slower for 8%).
const BROTLI_OPTS = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } };

/** The encoding to answer with: brotli when accepted, else gzip, else none (`q=0` = refused). */
export function pickEncoding(acceptEncoding) {
  const accepted = new Set();
  for (const part of String(acceptEncoding || '').toLowerCase().split(',')) {
    const [name, ...params] = part.trim().split(';').map((x) => x.trim());
    const q = params.find((x) => x.startsWith('q='));
    if (name && !(q && Number(q.slice(2)) === 0)) accepted.add(name);
  }
  if (accepted.has('br')) return 'br';
  if (accepted.has('gzip')) return 'gzip';
  return null;
}

const compress = (body, enc) => (enc === 'br' ? brotli(body, BROTLI_OPTS) : gzip(body, { level: 9 }));

// file → { mtimeMs, br?: Promise<Buffer>, gzip?: Promise<Buffer> }. A failed compression is
// forgotten (the next request retries) and the file goes out uncompressed meanwhile.
const compressedFiles = new Map();
function compressedFile(file, mtimeMs, body, enc) {
  let entry = compressedFiles.get(file);
  if (!entry || entry.mtimeMs !== mtimeMs) { entry = { mtimeMs }; compressedFiles.set(file, entry); }
  if (!entry[enc]) entry[enc] = compress(body, enc).catch((err) => { delete entry[enc]; throw err; });
  return entry[enc];
}

/* Preview crawlers. They get to WAIT for the hotel record; a human never does. */
const CRAWLER_RE = /facebookexternalhit|facebookcatalog|whatsapp|twitterbot|telegrambot|linkedinbot|slackbot|slack-imgproxy|discordbot|pinterest|redditbot|skypeuripreview|applebot|googlebot|bingbot|yandex|duckduckbot|embedly|quora link preview|vkshare|w3c_validator|bitlybot|nuzzel|outbrain|flipboard|tumblr|iframely|google-inspectiontool|baiduspider/i;

const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* ── the built shell, re-read when a new build lands ── */
// One shell per domain (the addresses inside it are the domain's own, see siteForHost).
const shellCaches = new Map();   // origin → { mtime, html }
async function shell(origin = SITE_ORIGIN) {
  const file = path.join(DIST, 'index.html');
  const st = await fsp.stat(file);
  let shellCache = shellCaches.get(origin) || { mtime: 0, html: '' };
  if (st.mtimeMs !== shellCache.mtime) {
    const raw = await fsp.readFile(file, 'utf8');
    /* Organization structured data (SEO Master §15) goes in HERE, once per build rather than
       once per request. It describes the business, not the page, so it belongs on every HTML
       response the server makes, and it costs nothing because it is baked into the cached
       shell alongside the rest of <head>.
       Not in index.html itself: the data comes from SUNSKY's legal notices and belongs with
       the other server-side SEO concerns in seo.js, where the comment explaining the source
       can live next to it. It is inert JSON-LD, not a script that runs, so the standing rule
       about third-party tags in index.html does not apply either way. */
    const head = [
      siteVerificationTag(process.env.GOOGLE_SITE_VERIFICATION),
      organizationScript(origin, { trustpilotDomain: TRUSTPILOT_DOMAIN }),
    ].filter(Boolean).join('\n');
    // The built page names the old domain in its default share tags (og:url, og:image).
    const html = raw
      .replace(/https:\/\/(www\.)?holidaybooking\.be/g, origin)
      .replace(/[ \t]*<\/head>/i, `${head}\n  </head>`);
    shellCache = { mtime: st.mtimeMs, html };
    shellCaches.set(origin, shellCache);
  }
  // Pricing Logic's rounding rule, per request so a change shows within a minute (26 Nov 2026).
  // The favicon from CMS → Header → Logo, the same way (03H.10B, 11 Dec 2026).
  return withFavicon(withRoundingMeta(shellCache.html));
}

/* ── hotel records: 6h TTL, bounded LRU-ish ── */
const TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 1000;
const records = new Map();   // code → { at, rec }
const inflight = new Map();  // code → Promise, so a burst on one hotel makes one call

async function hotelRecord(code, { wait }) {
  const hit = records.get(code);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.rec;

  let job = inflight.get(code);
  if (!job) {
    job = (async () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      try {
        const r = await fetch(`${CACHE_API}/hotels/bulk`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hotelCodes: [String(code)] }),
          signal: ctrl.signal,
        });
        const rec = r.ok ? (await r.json())?.data?.[0] || null : null;
        if (records.size >= MAX_ENTRIES) records.delete(records.keys().next().value);
        records.set(code, { at: Date.now(), rec });
        return rec;
      } catch {
        return null;   // upstream down or slow — the page still renders, just without rich tags
      } finally {
        clearTimeout(timer);
        inflight.delete(code);
      }
    })();
    inflight.set(code, job);
  }
  // A human gets the shell immediately; the fetch keeps running and warms the cache for
  // the crawler that follows. Only crawlers pay the latency.
  return wait ? job : null;
}

/* ── copy ── */
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayMonth = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${Number(m[3])} ${MO[Number(m[2]) - 1]}` : '';
};

function hotelPreview(code, rec, qs) {
  const name = rec?.name?.trim() || qs.get('name')?.trim() || `Hotel ${code}`;
  // The same place, title and description the hotel page writes in the tab (src/utils/hotelHead.js).
  const place = hotelPlace({ zoneName: rec?.zoneName, city: rec?.cityName || rec?.city || qs.get('loc') || '' });
  const stars = Number(rec?.stars) || Number(qs.get('stars')) || 0;

  // Master image first — the admin's visualOrder is what the gallery honours, so the
  // preview card shows the same photo the page leads with.
  const ordered = Array.isArray(rec?.images)
    ? [...rec.images].sort((a, b) => (a?.visualOrder ?? a?.order ?? 999) - (b?.visualOrder ?? b?.order ?? 999))
    : [];
  const rawImg = ordered.find((im) => im?.url)?.url || '';
  // `bigger` (800x533, ~73KB) is the largest RELIABLE variant — `xl` 403s for many hotels
  // and a broken og:image renders a blank card that the platform then caches.
  const image = rawImg ? hotelImage(rawImg, 'bigger') : '';
  const sized = !!image && image !== rawImg;

  const nights = Number(qs.get('nights')) || 0;
  const adults = Number(qs.get('adults')) || 0;
  const children = Number(qs.get('children')) || 0;
  const inD = dayMonth(qs.get('checkIn'));
  const outD = dayMonth(qs.get('checkOut'));

  // Dutch, because that is the site's own language and a crawler tells us nothing about the
  // reader's. Each noun carries its own plural; Dutch does not form them the way English does.
  const stay = [
    nights ? `${nights} ${nights === 1 ? 'nacht' : 'nachten'}` : '',
    adults ? `${adults} ${adults > 1 ? 'volwassenen' : 'volwassene'}${children ? `, ${children} ${children > 1 ? 'kinderen' : 'kind'}` : ''}` : '',
    inD && outD ? `${inD} – ${outD}` : '',
  ].filter(Boolean).join(' · ');

  // The Dutch description row when the backfill has one for this hotel, English otherwise.
  const blurb = localizedDescription(rec, 'nl');
  const description = hotelDescription({ name, stars, place, stay, blurb });
  // No price in the card on purpose: a preview is cached by the platform for a long time
  // and the fare in the link is a search-time figure — a stale price on a permanent card
  // is a promise the booking flow can't keep.

  return {
    title: hotelTitle(name, place),
    description,
    image,
    imageSize: sized ? { w: 800, h: 533 } : null,
  };
}

function metaBlock({ title, description, image, imageSize, url, canonical, locale = 'nl_BE', canonicalPath = null }) {
  const out = [];
  const prop = (p, c) => { if (c) out.push(`    <meta property="${p}" content="${esc(c)}" />`); };
  const name = (n, c) => { if (c) out.push(`    <meta name="${n}" content="${esc(c)}" />`); };
  name('description', description);
  // canonical drops the query, og:url keeps it. Every share carries its own dates, and one
  // canonical per date permutation would split a hotel's ranking across thousands of URLs —
  // while the preview card still needs the dated link it was actually shared with.
  out.push(`    <link rel="canonical" href="${esc(canonical || url)}" />`);
  if (canonicalPath) out.push(hreflangTags(canonicalPath, esc));
  prop('og:type', 'website');
  prop('og:site_name', 'Sunsky');
  prop('og:locale', locale);
  prop('og:title', title);
  prop('og:description', description);
  prop('og:url', url);
  prop('og:image', image);
  prop('og:image:alt', title);
  if (image && imageSize) {
    prop('og:image:width', String(imageSize.w));
    prop('og:image:height', String(imageSize.h));
  }
  name('twitter:card', image ? 'summary_large_image' : 'summary');
  name('twitter:title', title);
  name('twitter:description', description);
  name('twitter:image', image);
  return out.join('\n');
}

// The shell ships DEFAULT og:/twitter: tags for every other route. They must come out
// before the hotel's go in: a head holding two og:title values is ambiguous, and the
// crawlers that resolve it by "first one wins" would show the generic card on every hotel.
const DEFAULT_META_RE = /[ \t]*<meta\b[^>]*\b(?:property="og:[^"]*"|name="twitter:[^"]*"|name="description")[^>]*>\r?\n?/gi;
const CANONICAL_RE = /[ \t]*<link\b[^>]*\brel="canonical"[^>]*>\r?\n?/gi;
/** Just the description, leaving the Open Graph tags alone. Used on SEO pages. */
const DESCRIPTION_RE = /[ \t]*<meta\b[^>]*\bname="description"[^>]*>\r?\n?/gi;

function stamp(html, preview, url, canonical, extra = {}) {
  return html
    .replace(DEFAULT_META_RE, '')
    .replace(CANONICAL_RE, '')
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(preview.title)}</title>`)
    .replace(/[ \t]*<\/head>/i, `${metaBlock({ ...preview, url, canonical, ...extra })}\n  </head>`);
}

/* ── responses ── */
async function sendHtml(req, res, html, method, status = 200) {
  let body = Buffer.from(html, 'utf8');
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    // The shell names hashed asset files — never let a proxy pin an old one.
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Accept-Encoding',
  };
  // The shell can differ per request (hotel preview tags), so it is compressed on the fly.
  const enc = method === 'GET' && body.length >= MIN_COMPRESS_BYTES ? pickEncoding(req.headers['accept-encoding']) : null;
  if (enc) {
    try { body = await compress(body, enc); headers['Content-Encoding'] = enc; } catch { /* send it raw */ }
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, headers);
  res.end(method === 'HEAD' ? undefined : body);
}

/**
 * robots.txt and sitemap.xml: plain text, short cache, never the HTML shell.
 *
 * Not compressed. Both are well under MIN_COMPRESS_BYTES, and a crawler fetching robots.txt
 * benefits from the simplest possible response.
 */
function sendText(res, text, method, contentType, maxAge) {
  const body = Buffer.from(text, 'utf8');
  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': body.length,
    'Cache-Control': `public, max-age=${maxAge}`,
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(method === 'HEAD' ? undefined : body);
}

async function sendFile(req, res, file, method) {
  const ext = path.extname(file).toLowerCase();
  const st = await fsp.stat(file);
  let body = method === 'HEAD' ? null : await fsp.readFile(file);
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    // Vite content-hashes everything under /assets, so those are safe to pin forever.
    'Cache-Control': file.includes(`${path.sep}assets${path.sep}`)
      ? 'public, max-age=31536000, immutable'
      : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  };
  if (COMPRESSIBLE.has(ext)) {
    headers.Vary = 'Accept-Encoding';
    const enc = body && body.length >= MIN_COMPRESS_BYTES ? pickEncoding(req.headers['accept-encoding']) : null;
    if (enc) {
      try { body = await compressedFile(file, st.mtimeMs, body, enc); headers['Content-Encoding'] = enc; } catch { /* send it raw */ }
    }
  }
  headers['Content-Length'] = body ? body.length : st.size;
  res.writeHead(200, headers);
  res.end(body ?? undefined);
}

async function staticFile(pathname) {
  if (pathname === '/' || pathname.endsWith('/')) return null;
  const abs = path.join(DIST, path.normalize(pathname).replace(/^[/\\]+/, ''));
  if (abs !== DIST && !abs.startsWith(DIST + path.sep)) return null;   // traversal guard
  try {
    const st = await fsp.stat(abs);
    return st.isFile() ? abs : null;
  } catch { return null; }
}

/**
 * Security headers on every response (security review, 29 Oct 2026). Set before anything else,
 * so the shell, assets, robots/sitemap, redirects and errors all carry them.
 *   HSTS: HTTPS only, a year; no includeSubDomains, so no other subdomain is forced onto HTTPS.
 *   Frames: the site is never framed (no admin preview does), so checkout cannot be clickjacked.
 *   Permissions: no camera, microphone or location; payment stays allowed for Stripe.
 * A Content-Security-Policy needs Stripe, GTM and Trustpilot tested first and comes separately.
 */
export const SECURITY_HEADERS = Object.freeze({
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), interest-cohort=()',
});

const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    // The domain this request came in on (www.sunsky.be / www.sunsky.nl): every address below.
    const site = siteForHost(req.headers.host, SITE_ORIGIN);

    // A path like /% or /%zz is not a valid percent-escape, and decodeURIComponent throws
    // URIError on it. That landed in the handler's catch, so every scanner probing malformed
    // URLs — and they probe constantly — was answered 500 Internal Server Error and logged with
    // a stack trace. Both are wrong: the request is the client's mistake, not ours, and the
    // noise buries real errors in the same log.
    let pathname;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
      res.end('Bad Request');
      return;
    }

    /* The visitor's country, for the "Belgian / Dutch website?" question (SiteSwitch.jsx):
       BE, NL or null, from a local IP list (geo.js). Nothing is stored or logged, and it is
       never cached, so it is always this visitor's own answer. */
    if (pathname === '/__site/country') {
      const body = JSON.stringify({ country: countryOfIp(clientIp(req)), market: site.market });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }

    const file = await staticFile(pathname);
    if (file) { await sendFile(req, res, file, req.method); return; }

    /* ── technical SEO, answered before the SPA shell ──
       Both of these previously fell through to the SPA fallback, so a crawler asking for
       /robots.txt got 200 with a React page as text/html. */
    if (pathname === '/robots.txt') {
      sendText(res, robotsTxt(site.origin, SITE_INDEXABLE), req.method,
        'text/plain; charset=utf-8', 3600);
      return;
    }
    /* The sitemap index and the files it names (08.21 §1). Every file is this domain's
       own: www.sunsky.be lists sunsky.be URLs, www.sunsky.nl its own. */
    if (pathname === '/sitemap.xml') {
      const hotelPaths = await seoHotelSitemapPaths(ADMIN_API);
      sendText(res, sitemapIndexXml(site.origin, sitemapFiles(hotelPaths.length)),
        req.method, 'application/xml; charset=utf-8', 3600);
      return;
    }
    if (pathname === PAGES_SITEMAP) {
      // The eight hand-written routes plus every permanent SEO page the resolver will
      // actually serve. §12: only PUBLISHED + INDEX + HTTP 200 canonical pages, which is
      // what /seo/urls already filters for, so nothing here can list a 404. Hotels are in
      // the hotel sitemaps, so not here as well.
      const [seoPaths, hotelPaths] = await Promise.all([seoSitemapPaths(ADMIN_API), seoHotelSitemapPaths(ADMIN_API)]);
      sendText(res, sitemapXml(site.origin, pagesSitemapPaths(seoPaths, hotelPaths)),
        req.method, 'application/xml; charset=utf-8', 3600);
      return;
    }
    // The old logo's address, still in shared links and search results, and the icon browsers ask for
    // by themselves: both answer with the approved icon (23 Dec 2026).
    if (pathname === '/sunsky-icon.png' || pathname === '/favicon.ico') {
      res.writeHead(301, { Location: '/sunsky-favicon.png', 'Cache-Control': 'no-cache' });
      res.end();
      return;
    }

    const hotelSitemap = hotelSitemapNumber(pathname);
    if (hotelSitemap) {
      const chunk = hotelSitemapChunk(await seoHotelSitemapPaths(ADMIN_API), hotelSitemap);
      if (chunk) {
        sendText(res, sitemapXml(site.origin, chunk), req.method, 'application/xml; charset=utf-8', 3600);
        return;
      }
    }

    /* /about, /contact, /hotels and /packages have no page of their own yet: the published one opens. */
    const published = placeholderRedirect(pathname);
    if (published) {
      const [to, hash] = published.split('#');
      res.writeHead(302, { Location: `${to}${url.search}${hash ? `#${hash}` : ''}`, 'Cache-Control': 'no-cache' });
      res.end();
      return;
    }
    /* A holiday type has ONE landing page, /<slug> (Levent, 9 Dec 2026): the destination
       cards with the SEO page's text in them. The old /holidays/<slug> answers a permanent
       redirect so links, bookmarks and Google all end up on that one URL. Only a plain slug
       is accepted, so the Location can never point at another site. */
    const legacyHoliday = holidayLandingRedirect(pathname, url.search);
    if (legacyHoliday) {
      res.writeHead(301, { Location: legacyHoliday, 'Cache-Control': 'no-cache' });
      res.end();
      return;
    }

    const html = await shell(site.origin);
    const hotel = /^\/hotel\/([^/]+)\/?$/.exec(pathname);
    if (hotel) {
      const code = hotel[1];
      const isCrawler = CRAWLER_RE.test(req.headers['user-agent'] || '');
      const rec = await hotelRecord(code, { wait: isCrawler });
      const cached = records.get(code);
      // A human with nothing cached yet gets the plain shell instantly — the SPA fetches
      // the same record on mount anyway, so nothing is lost but the tab title.
      const usable = rec || (cached && Date.now() - cached.at < TTL_MS ? cached.rec : null);
      if (usable || isCrawler) {
        /* The canonical points at the READABLE URL when the hotel has one.
           §8 allows one canonical page per Hotelbeds code, and
           /hotel/turkije/antalya/monart-city now serves the same page as /hotel/1672. This
           tells Google which of the two to keep without redirecting the code URLs already
           sitting in shares, favourites and emails. Falls back to self-canonical whenever
           the readable URL cannot be built or the admin API has no answer. */
        const seoPage = await seoPageForHotel(ADMIN_API, code);
        const readable = seoPage?.canonicalPath || null;
        const canonical = `${site.origin}${readable || pathname}`;
        // The permanent page's title, description and image where its author set them, as the
        // tab shows once the page starts (useHotelHead): one page under one name (08.21 §3, §6).
        const preview = withHotelPageValues(hotelPreview(code, usable, url.searchParams), seoPage);
        // A share card links to the PERMANENT URL (08.21 §7), still with the shared dates.
        const shared = `${site.origin}${readable || pathname}${url.search}`;
        /* The authored Intro and Main Content in the HTML, as on the readable URL
           (08.21.09 V1.0: the complete content in the initial page HTML). The same answer
           that gave the canonical above carries them, so this costs no second request, and
           React replaces the block with the same words when the page starts. */
        const shell = withRootContent(html, seoBodyHtml(seoPage, esc));
        await sendHtml(req, res, stamp(shell, preview, shared, canonical, { locale: site.locale, canonicalPath: readable || pathname }), req.method);
        return;
      }
    }
    /* ── permanent SEO pages (/zonvakanties/turkije/antalya and the rest of §5) ──
       Anything that is not one of the app's own routes might be one of these, and only the
       admin API knows: the URLs are built from live Geo Data. Asking it here is what puts a
       real <title>, description and canonical into the HTML a crawler reads (§12 wants them
       in the initial server-rendered output), and what lets a renamed slug answer a real
       301 and a dead URL a real 404. */
    if (!isKnownRoute(pathname)) {
      const page = await resolveSeoPage(ADMIN_API, pathname);

      const moved = page?.status === 'MOVED' ? movedTo(page.redirectTo, url.search) : null;
      if (moved) {
        // §8, §12: an old slug 301s to the current URL rather than serving two of them, and
        // keeps the visitor's travel selection (08.21 §2: dates, passengers, airports...).
        res.writeHead(301, { Location: moved, 'Cache-Control': 'no-cache' });
        res.end();
        return;
      }

      /* A HOTEL's permanent URL (08.21 §6, §7): the automatic description and the hotel's own
         share card (name, description, permanent URL, master photo), built from the hotel's
         record exactly as the code URL builds them, with the CMS's values on top. It used
         to carry the site's generic card: "Sunsky — Waar ga jij de zon achterna?", the
         homepage URL and the logo. A crawler waits for the record; a visitor with none
         cached yet gets the card from what the resolver knows, and the page fills in. */
      const hotelCode = page?.status === 'OK' && page.pageType === 'HOTEL' ? String(page.search?.hotelCode ?? '') : '';
      if (/^\d+$/.test(hotelCode) && page.canonicalPath) {
        const isCrawler = CRAWLER_RE.test(req.headers['user-agent'] || '');
        const rec = await hotelRecord(hotelCode, { wait: isCrawler });
        const cached = records.get(hotelCode);
        const usable = rec || (cached && Date.now() - cached.at < TTL_MS ? cached.rec : null)
          || { name: page.search?.hotelName || page.h1 || '' };
        const preview = withHotelPageValues(hotelPreview(hotelCode, usable, url.searchParams), page);
        const canonical = `${site.origin}${page.canonicalPath}`;
        const indexable = !/noindex/i.test(String(page.robots || ''));
        const shell = withRootContent(html, seoBodyHtml(page, esc));
        const head = stamp(shell, preview, `${canonical}${url.search}`, canonical, {
          locale: site.locale,
          // hreflang only for an indexable page, as seoHeadTags does.
          canonicalPath: indexable ? page.canonicalPath : null,
        });
        // The robots tag and the hotel-code hint, without a second description or canonical.
        const rest = seoHeadTags({ ...page, metaDescription: null, canonicalPath: null }, site.origin, esc);
        await sendHtml(req, res, rest ? head.replace(/[ \t]*<\/head>/i, `${rest}\n  </head>`) : head, req.method, 200);
        return;
      }

      if (page?.status === 'OK') {
        /* The site-wide description is REMOVED, not left as a fallback.
           §11 defines no automatic meta description and forbids inventing one, so a page
           with nothing written has none. Leaving the shell's generic line in place would
           give every one of these pages the same description, which is a duplicate signal
           across hundreds of URLs; with no description at all Google writes a snippet from
           the page itself, which is both better and what the CMS tells authors will happen.
           The Open Graph tags stay: a generic share card still beats no share card. */
        /* Only replace the title when there IS one. Stamping an empty <title> is worse than
           leaving the site-wide one: the tab shows nothing and Google picks a line of its
           own from the page. The resolver already falls back to the page's heading, so this
           is the last resort behind that. */
        const stamped = withRootContent(html, seoBodyHtml(page, esc))
          .replace(
            /<title>[\s\S]*?<\/title>/i,
            page.title ? `<title>${esc(page.title)}</title>` : '$&',
          )
          .replace(DESCRIPTION_RE, '')
          .replace(CANONICAL_RE, '')
          .replace(/[ \t]*<\/head>/i, `${seoHeadTags(page, site.origin, esc)}\n  </head>`);
        await sendHtml(req, res, stamped, req.method, 200);
        return;
      }

      // NOT_FOUND from the resolver, or no answer at all. Null means the admin API timed out
      // or is down, and an outage must not be turned into a 404 that Google will act on, so
      // only a confirmed NOT_FOUND gets one.
      const status = page?.status === 'NOT_FOUND' ? 404 : 200;
      await sendHtml(req, res, html, req.method, status);
      return;
    }

    /* ── SPA fallback for the app's own routes ── */
    // The homepage: its twin on the other domain (hreflang) and its own canonical address.
    if (pathname === '/') {
      // The dashboard's homepage SEO title and description (CMS → Homepage), where set.
      const home = withHomepageSeo(html).replace(CANONICAL_RE, '').replace(/[ \t]*<\/head>/i,
        `    <link rel="canonical" href="${esc(`${site.origin}/`)}" />\n${hreflangTags('/', esc)}\n  </head>`);
      await sendHtml(req, res, home, req.method, 200);
      return;
    }
    // The other pages the sitemap lists (/about, /faq ...): the same canonical + hreflang pair.
    const staticTags = staticPageHeadTags(pathname, site.origin, esc);
    if (staticTags) {
      const page = html.replace(CANONICAL_RE, '').replace(/[ \t]*<\/head>/i, `${staticTags}\n  </head>`);
      await sendHtml(req, res, page, req.method, 200);
      return;
    }
    await sendHtml(req, res, html, req.method, 200);
  } catch (err) {
    console.error('[server]', req.method, req.url, err);
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, () => {
  console.log(`[server] sunsky-website on :${PORT} — dist=${DIST}, og=${SITE_ORIGIN}, cache=${CACHE_API}`);
  // The admin's rounding rule, re-read every minute and written into each page (pricingRounding.js).
  startPricingRounding(ADMIN_API);
  startFavicon(ADMIN_API);
  // The homepage SEO title and description from the dashboard, re-read every two minutes.
  startHomepageSeo(ADMIN_API);
});
