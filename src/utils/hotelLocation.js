import { countryName } from './countryName';

// Hotel country codes that are not ISO codes (Hotelbeds): Cyprus is NY, the UK is UK.
const ISO_OF = { NY: 'CY', UK: 'GB' };

/**
 * PURE. A homepage hotel card's location line with the country written out.
 *
 * The line is a text saved with the hotel in CMS → Homepage → Popular Hotels, "city, country".
 * When the CMS saved it before its country names had loaded, the country is a bare code
 * ("🇹🇷 ANTALYA, TR"); Levent, 11 Dec 2026: always the full name. A trailing two-letter code
 * becomes the country's name in the page's language; anything else is left exactly as saved.
 */
export function fullCountryInLocation(location, language) {
  const text = String(location ?? '');
  const m = text.match(/^(.*,\s*)([A-Za-z]{2})\s*$/);
  if (!m) return text;
  const code = m[2].toUpperCase();
  const name = countryName(ISO_OF[code] || code, language, '');
  return name ? `${m[1]}${name}` : text;
}
