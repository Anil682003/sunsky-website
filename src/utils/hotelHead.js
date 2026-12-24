/**
 * What a hotel page is called in the browser tab, in search results and in a share card.
 *
 * ONE RULE FOR THE SERVER AND THE BROWSER (08.21 §3, 22 Dec 2026). `server/index.js` writes
 * these into the HTML a crawler reads; the hotel page writes the same ones whenever the
 * visitor moves to another hotel inside the site. They used to live only in the server, so
 * the page itself never set a title and the tab kept the first hotel's name after the
 * visitor opened a second one.
 *
 * PURE AND NODE-SAFE: the server imports this file directly (no packages, no DOM, no
 * `import.meta.env`), as it already does `hotelImage.js`.
 */

/** The site-wide title and description in index.html. Kept equal by hotelHead.test.js. */
export const SITE_TITLE = 'Sunsky — Waar ga jij de zon achterna?';
export const SITE_DESCRIPTION =
  'Zonvakanties met vlucht, hotel en transfer in één boeking. Veilig betalen, geen boekingskosten, directe bevestiging.';

/**
 * "Lara Beach & Kundu, Turkse Riviera": the hotel's district, then its city. The district is
 * left off when it only repeats the city.
 */
export function hotelPlace({ zoneName = '', city = '' } = {}) {
  const c = String(city || '').trim();
  const z = String(zoneName || '').trim();
  const zone = z && z.toLowerCase() !== c.toLowerCase() ? z : '';
  return [zone, c].filter(Boolean).join(', ');
}

/** "Delphin Imperial — Lara Beach & Kundu, Turkse Riviera | Sunsky". */
export function hotelTitle(name, place = '') {
  const n = String(name || '').trim();
  if (!n) return SITE_TITLE;
  return place ? `${n} — ${place} | Sunsky` : `${n} | Sunsky`;
}

/**
 * "5-sterren in Lara Beach & Kundu, Turkse Riviera. <stay>. <the hotel's own words>", at most
 * 200 characters. Dutch, the site's language; a crawler tells us nothing about its reader's.
 * No price, ever: a search engine or a share card keeps this text far longer than any fare holds.
 */
export function hotelDescription({ name = '', stars = 0, place = '', stay = '', blurb = '' } = {}) {
  const lead = [
    Number(stars) > 0 ? `${Number(stars)}-sterren` : '',
    place ? `in ${place}` : '',
  ].filter(Boolean).join(' ');
  const text = String(blurb || '').replace(/\s+/g, ' ').trim();
  let description = [lead ? `${lead[0].toUpperCase()}${lead.slice(1)}.` : '', stay ? `${stay}.` : '', text]
    .filter(Boolean).join(' ');
  if (description.length > 200) description = `${description.slice(0, 197).trimEnd()}…`;
  const n = String(name || '').trim();
  return description || (n ? `Boek ${n} bij Sunsky. Veilig betalen, geen boekingskosten, directe bevestiging.` : SITE_DESCRIPTION);
}
