/**
 * How the CMS footer's navigation sections become the two areas of the footer:
 * the commercial block of search links at the top, and the company and legal
 * block beneath it (SUNSKY handoff 06R.08.07.02 V2.0).
 *
 * WHICH IS WHICH IS CONFIGURATION, NOT CODE. A section carries `group`
 * ('commercial' or 'legal'), set in CMS → Layout → Footer, so the agency can
 * move a group between the two areas, add a sixth commercial group or retire
 * one without a release. No category title and no URL is written down here.
 *
 * Sections saved before that field existed have no group at all, and the site
 * cannot wait for somebody to open the dashboard, so those fall back to a
 * structural reading: a commercial group is one whose links are all ordinary
 * search paths on this site, while the company and legal groups are the ones
 * carrying a static page (/p/…), a PDF or the cookie-settings token. That is a
 * property of the links themselves, not a list of names, and it classifies all
 * ten groups in the live configuration correctly.
 */

import { englishLabel } from '../../utils/englishLabel';

/** The cookie-settings token, which opens the consent dialog instead of going anywhere. */
const CONSENT_PREFIX = '#';

/** A link that is live and worth drawing. */
export const activeLinks = (section) =>
  (section?.links ?? []).filter((l) => l && l.active !== false && l.label);

/**
 * A commercial link: a path on this site that is not a static/legal page.
 * Anything with a scheme (https://, mailto:) or an anchor token is not one.
 */
const isCommercialLink = (url) => {
  const href = String(url ?? '').trim();
  if (!href || href.startsWith(CONSENT_PREFIX)) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return false;
  if (!href.startsWith('/')) return false;
  return !/^\/p\//i.test(href);
};

/**
 * 'commercial' or 'legal' for one section. The CMS field decides; the structure
 * of the links only answers for sections that have not been given one yet.
 */
export function sectionGroup(section) {
  const set = String(section?.group ?? '').trim().toLowerCase();
  if (set === 'commercial' || set === 'legal') return set;

  const links = activeLinks(section);
  if (!links.length) return 'legal';
  return links.every((l) => isCommercialLink(l.url)) ? 'commercial' : 'legal';
}

/** The ISO-3166 alpha-2 code of a section's flag, or null when it has none. */
export function sectionFlag(section) {
  const code = String(section?.flag ?? '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

/**
 * The CMS sections, cleaned up and split into the footer's two areas.
 *
 * A section with no title or no active link is dropped: an empty column is
 * worse than no column, and on a phone it would be an accordion that opens on
 * nothing. `lang` 'en' shows the English words (utils/englishLabel.js); the areas and links are the same.
 */
export function footerGroups(sections, lang = 'nl') {
  const english = String(lang || '').startsWith('en');
  const usable = (Array.isArray(sections) ? sections : [])
    .map((s) => ({
      key: s?.key || s?.title || '',
      title: english ? englishLabel(s?.title, s?.titleEn) : s?.title || '',
      flag: sectionFlag(s),
      group: sectionGroup(s),
      links: english ? activeLinks(s).map((l) => ({ ...l, label: englishLabel(l.label, l.labelEn) })) : activeLinks(s),
    }))
    .filter((s) => s.title && s.links.length);

  return {
    commercial: usable.filter((s) => s.group === 'commercial'),
    legal: usable.filter((s) => s.group === 'legal'),
  };
}

/**
 * The commercial groups, split into the two rows of the approved design: the
 * country cards, then the wider cards whose links run in two columns.
 *
 * A country card is one with a flag, which is again the CMS's decision. Until
 * the flags are filled in, the first three carry the row — the order in the
 * dashboard is the order on the page, and that is the order the design was
 * approved in.
 */
export function commercialRows(commercial, countrySlots = 3) {
  const list = Array.isArray(commercial) ? commercial : [];
  const flagged = list.filter((s) => s.flag);

  if (flagged.length) {
    return { countries: flagged, wide: list.filter((s) => !s.flag) };
  }
  return { countries: list.slice(0, countrySlots), wide: list.slice(countrySlots) };
}
