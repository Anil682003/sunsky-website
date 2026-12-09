// The homepage's SEO title and meta description from the dashboard (CMS → Homepage → Homepage
// SEO, stored as sectionHeaders.homepageSeo), kept current on this server and written into the
// homepage HTML (9 Dec 2026). Crawlers read the server's HTML, not React, so this is where the
// homepage title has to be set. One text for www.sunsky.be and www.sunsky.nl.
//
// Empty fields, no answer or a failed read: the shell's own title and description stay. A failed
// read keeps the last text known.

const REFRESH_MS = 2 * 60_000;
let current = { title: '', description: '' };
let timer = null;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** PURE. The dashboard's homepage SEO out of the homepage config answer. */
export function homepageSeoOf(config) {
  const seo = config?.sectionHeaders?.homepageSeo || {};
  return { title: clean(seo.title), description: clean(seo.description) };
}

/** PURE. The homepage HTML with the dashboard's title and description, where they are set. */
export function withHomepageSeo(html, seo = current) {
  let out = String(html);
  if (seo?.title) out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(seo.title)}</title>`);
  if (seo?.description) {
    out = out.replace(/(<meta\b[^>]*\bname="description"[^>]*\bcontent=")[^"]*(")/i, `$1${esc(seo.description)}$2`);
  }
  return out;
}

async function refresh(adminApi) {
  try {
    const r = await fetch(`${adminApi}/cms/layout/homepage-config`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5_000) });
    if (!r.ok) return;
    const config = (await r.json())?.data?.homepageConfig;
    if (config && typeof config === 'object') current = homepageSeoOf(config);
  } catch { /* keep the last text known */ }
}

export function startHomepageSeo(adminApi) {
  if (timer) return;
  refresh(adminApi);
  timer = setInterval(() => refresh(adminApi), REFRESH_MS);
  timer.unref?.();
}
