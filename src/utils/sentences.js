/**
 * Sentences of a supplier text, for layout only (Levent, batch 4, 6 Dec 2026): "start each new
 * sentence on a new line without breaking decimal numbers or abbreviations".
 *
 * A sentence ends at . ! or ? followed by white space and then a capital, a digit, an opening
 * bracket or quote. That rule alone already keeps "5.50", "13:00" and "info@sunsky.be" whole
 * (no space after the dot). On top of it, no break after:
 *   - a known abbreviation ("e.g.", "approx.", "incl.", "a.m.", "Mr.", "ca.", "bijv." …);
 *   - a dotted initialism ("U.S.", "B.V.") or a single letter ("J. Smith");
 *   - "No." / "Nr." when a number follows ("No. 5"), while "Car park NO. Check-out" still breaks.
 * Nothing is dropped or reworded: joining the result with a space gives the text back (white
 * space between sentences aside).
 *
 * @param {string} text one paragraph (line breaks inside it are kept as breaks)
 * @returns {string[]} the sentences, trimmed, in order
 */
const ABBR = new Set([
  'e.g', 'i.e', 'eg', 'ie', 'approx', 'appr', 'incl', 'excl', 'min', 'max', 'ca', 'etc', 'vs', 'resp',
  'mr', 'mrs', 'ms', 'dr', 'st', 'sr', 'jr', 'a.m', 'p.m', 'tel', 'ext', 'fig', 'dept', 'est',
  'bijv', 'bv', 'o.a', 'ong', 'evt', 'enz', 'nl', 'b.v', 'm.b.t', 'i.p.v', 'a.u.b', 'z.s.m', 'mvg', 'blz',
]);
const NUMBER_ABBR = new Set(['no', 'nr', 'nº', 'num']);

function keepsGoing(before, after) {
  const m = /(\S+)\.$/.exec(before);
  if (!m) return false; // ended on ! or ?
  const word = m[1].replace(/^[("'“‘[]+/, '');
  const low = word.toLowerCase();
  if (ABBR.has(low)) return true;
  if (/^(?:[A-Za-z]\.)+[A-Za-z]$/.test(word)) return true; // U.S. / B.V.
  if (/^[A-Z]$/.test(word)) return true;                  // J. Smith
  if (NUMBER_ABBR.has(low) && /^\d/.test(after)) return true;
  return false;
}

export function splitSentences(text) {
  const s = String(text ?? '');
  const out = [];
  let start = 0;
  // After the end mark: white space and a capital, digit or opening mark; or, with NO space (how
  // Hotelbeds joins its comments: "14:00-.Car park NO.Check-out hour"), a capitalised word.
  const re = /[.!?]+["')”’\]]*(?=\s+["'(“‘[]?[A-Z0-9À-ÖØ-Þ]|[A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ])/g;
  let m;
  while ((m = re.exec(s))) {
    const end = m.index + m[0].length;
    const before = s.slice(start, end);
    const after = s.slice(end).replace(/^\s+/, '');
    if (keepsGoing(before, after)) continue;
    out.push(before.trim());
    start = end;
  }
  const rest = s.slice(start).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/**
 * The same sentences, each with the white space the supplier put before it ("" for the first):
 * for a page that shows them on separate lines but keeps the text, copied, exactly as written.
 * @returns {{ gap: string, text: string }[]}
 */
export function splitSentenceParts(text) {
  const s = String(text ?? '');
  let pos = 0;
  return splitSentences(s).map((sen, i) => {
    const at = s.indexOf(sen, pos);
    const gap = i === 0 || at < 0 ? '' : (s.slice(pos, at) || '');
    pos = at < 0 ? pos : at + sen.length;
    return { gap, text: sen };
  });
}

export default splitSentences;
