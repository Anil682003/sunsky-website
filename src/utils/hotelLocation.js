import { countryName } from './countryName';
import { englishLabel } from './englishLabel';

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

/** A flag emoji is a pair of regional indicators; Windows often draws it as the letters "EG". */
const FLAG = /^[\u{1F1E6}-\u{1F1FF}]{2}[\s‍️]*/u;

/**
 * Words that stay lowercase inside a name. Dutch, Spanish, Catalan, French and Portuguese,
 * because that is where our destinations are. A name that STARTS with one is still capitalised
 * ("Las Palmas", "De Panne"), so this applies from the second word on.
 */
const SMALL_WORDS = new Set([
  'de', 'del', 'della', 'den', 'der', 'des', 'di', 'do', 'dos', 'da', 'das', 'du',
  'el', 'la', 'las', 'le', 'les', 'lo', 'los', 'van', 'von', 'het', 'op', 'aan', 'ter', 'te',
  'en', 'y', 'i', 'of', 'the', 'and', 'sur', 'sous', 'am', 'an', 'auf', 'bij', 'a',
]);

/** II, IV, XII: a name's numeral keeps its capitals. Strict, so "MILL" is still a word. */
const ROMAN = /^(?=[IVXLCDM]{2,4}$)M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;

const letters = (token) => token.replace(/[^\p{L}']/gu, '');

/** Upper case with no lower case: "HURGHADA," yes, "Egypte" no, "," no. */
const isShouting = (token) => /\p{Lu}/u.test(token) && !/\p{Ll}/u.test(token);

function capitalise(token, atStart) {
  if (ROMAN.test(letters(token))) return token;
  const lower = token.toLocaleLowerCase('nl-NL');
  if (!atStart && SMALL_WORDS.has(letters(lower))) return lower;
  // Every run of letters gets its capital, so hyphens and apostrophes come out right:
  // "playa-blanca" -> "Playa-Blanca", "l'estartit" -> "L'Estartit". The exception is a leading
  // Dutch article, which stays lowercase: "'s-hertogenbosch" -> "'s-Hertogenbosch".
  let run = 0;
  return lower.replace(/\p{L}[\p{L}\p{M}]*/gu, (word) => {
    run += 1;
    if (run === 1 && lower.startsWith("'") && /^[stn]$/.test(word)) return word;
    return word.charAt(0).toLocaleUpperCase('nl-NL') + word.slice(1);
  });
}

/**
 * PURE. The card's location line as a reader expects it: the country written out, no country
 * code in front, and place names in normal capitalisation instead of the shouting the hotel
 * database stores (Levent, 13 Dec 2026).
 *
 *   "🇪🇬 HURGHADA, Egypte"      -> "Hurghada, Egypte"
 *   "🇪🇸 PLAYA DE MURO, Spanje" -> "Playa de Muro, Spanje"
 *   "🇹🇷 ANTALYA, TR"           -> "Antalya, Turkije"
 *   "Costa Adeje, Spanje"        -> unchanged
 *
 * A word that already carries a lower-case letter is left exactly as it was typed, so a
 * location someone wrote out properly in the CMS is never "corrected" into something worse.
 *
 * @param {string} location      the line saved in CMS → Homepage → Popular Hotels
 * @param {string} language      the page's language, for the country name
 * @param {string} [countryCode] the hotel's own country code, so a literal "EG " in front can
 *                               be dropped without ever eating part of a name
 */
export function readableLocation(location, language, countryCode) {
  let text = fullCountryInLocation(location, language).trim().replace(FLAG, '').trim();
  const code = String(countryCode ?? '').trim().toUpperCase();
  if (code.length === 2) {
    // Only the hotel's own country code, and only with a name behind it.
    text = text.replace(new RegExp(`^${code}\\b[\\s,]+(?=\\S)`, 'u'), '');
  }

  // The line is saved with its Dutch country ("Hurghada, Egypte"); another language names it.
  // A country written out in English already is left as it was typed.
  const last = /,\s*([^,]+)$/.exec(text)?.[1]?.trim();
  if (code.length === 2 && last && !/^nl\b/i.test(String(language || 'nl')) && englishLabel(last) !== last) {
    const name = countryName(ISO_OF[code] || code, language, '');
    if (name) text = text.replace(/,\s*[^,]+$/, `, ${name}`);
  }

  let afterBreak = true;
  return text
    .split(/(\s+)/)
    .map((token) => {
      if (token === '' || /^\s+$/.test(token)) return token;
      const atStart = afterBreak;
      afterBreak = /[,;:·|/]$/.test(token);
      return isShouting(token) ? capitalise(token, atStart) : token;
    })
    .join('')
    .trim();
}
