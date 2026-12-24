// The favicon uploaded in the admin (CMS → Header → Logo → Favicon, Levent 11 Dec 2026, 03H.10B),
// kept current on this server and written into every page's <head> on sunsky.be and sunsky.nl.
//
// The built page carries the default icon (/sunsky-favicon.png). When a favicon is uploaded its
// address replaces that one in the icon and apple-touch-icon tags. Every upload gets a new file
// name, so a replaced favicon is a new address: browsers fetch it instead of keeping the old one.
// None uploaded, never answered, or a failed read: the page keeps the default icon (a failed read
// keeps the last favicon known). Refreshed every minute, like the rounding rule.

const REFRESH_MS = 60_000;
let current = '';   // the favicon's absolute address, or '' for the default icon
let timer = null;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * PURE. The favicon address from the admin's header settings, absolute, or '' for none.
 * A stored "/uploads/..." path lives on the admin host (the API base without /api).
 */
export function faviconAddress(siteHeader, adminApi) {
  const url = String(siteHeader?.favicon?.url ?? '').trim();
  if (!url || !/\.(png|ico)(\?[^#]*)?$/i.test(url)) return '';
  if (/^https:\/\//i.test(url)) return url;
  if (url.startsWith('/') && !url.startsWith('//')) {
    return `${String(adminApi || '').replace(/\/+$/, '').replace(/\/api$/, '')}${url}`;
  }
  return '';
}

/** PURE. The page with the favicon in place of the default icon (unchanged when there is none). */
export function withFavicon(html, url = current) {
  if (!url) return html;
  const ico = /\.ico(\?|$)/i.test(url);
  const out = String(html)
    .replace(/<link\s+rel="icon"[^>]*>/i, `<link rel="icon" type="${ico ? 'image/x-icon' : 'image/png'}" href="${esc(url)}" />`);
  // iPhones read only a PNG as the home-screen icon: an ICO leaves that one the default.
  return ico ? out : out.replace(/<link\s+rel="apple-touch-icon"[^>]*>/i, `<link rel="apple-touch-icon" href="${esc(url)}" />`);
}

async function refresh(adminApi) {
  try {
    const r = await fetch(`${adminApi}/cms/layout/header-config`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5_000) });
    if (!r.ok) return;
    const header = (await r.json())?.data?.headerConfig;
    if (header && typeof header === 'object') current = faviconAddress(header.siteHeader, adminApi);
  } catch { /* keep the last favicon known */ }
}

export function startFavicon(adminApi) {
  if (timer) return;
  refresh(adminApi);
  timer = setInterval(() => refresh(adminApi), REFRESH_MS);
  timer.unref?.();
}
