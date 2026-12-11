import { Link } from 'react-router-dom';
import styles from './VacationTypes.module.css';
import SectionHead from './SectionHead';
import { useTranslation } from 'react-i18next';
import { useHolidayTypes } from '../../../api';
import { ruleParams } from '../../../utils/themeRule';
import { withThemeTicked } from '../../../utils/holidayThemes';
import {
  Sun, Flower2,
  Star, Moon, Umbrella, Waves, Droplets, Wifi, Utensils, UtensilsCrossed,
  Coffee, Baby, Dumbbell, PawPrint, Wind, BedDouble, Martini, Trees, Check,
} from 'lucide-react';

// Search links for the cards. The results page seeds these filters from the URL on entry, so a
// card lands on a list already narrowed to that vacation type (empty scope → popular destinations,
// then the filter applied). `?boards=` = board type, `?kids=` = kids amenity, `?adultsOnly=1` =
// adults-only hotels — all real, live filters (verified non-empty over the default scope).
const boardUrl = (code, label) => {
  const qs = new URLSearchParams();
  qs.set('boards', String(code).trim().toUpperCase());
  if (label) qs.set('boardLabel', label);
  qs.set('transport', 'package');   // homepage links open Flight + Hotel (utils/cmsDestinations)
  return `/results?${qs.toString()}`;
};
const searchUrl = (params) => `/results?${new URLSearchParams({ ...params, transport: 'package' }).toString()}`;

// A dashboard card can carry a list of filter criteria instead of a single board code. Each is
// { filterKey, value, label }; criteria sharing a filterKey OR together, which is exactly how the
// results sidebar already treats a multi-ticked group. Values stay verbatim — an activity may be
// group-qualified ("74:620"), and coercing it to a number would silently match another group.
const starGlyphs = (value) => {
  const n = Math.round(Number(value));
  return n >= 1 && n <= 5 ? '★'.repeat(n) : '';
};
// `label` is captured in the dashboard at pick time, so the homepage never has to load the
// facility catalogue just to name a filter — and never invents a name it cannot verify.
const criterionText = (c) => (c?.filterKey === 'stars' ? starGlyphs(c.value) : String(c?.label ?? '').trim());
const criterionLabel = (c) => String(c?.label ?? '').trim() || criterionText(c);

// On the card a star rating is one gold star and a numeral rather than five
// repeated glyphs: a single mark reads faster in a row of chips, and the
// shorter chip leaves room for the filters beside it. Only the card's wording
// changes — `criterionText` still spells the rating out for the URL's labels.
const chipText = (c) => {
  if (c?.filterKey !== 'stars') return criterionText(c);
  const n = Math.round(Number(c?.value));
  return n >= 1 && n <= 5 ? String(n) : '';
};

// The query string collapses a repeated criterion on its own, so drop it here too — otherwise the
// card prints the same chip twice while the link filters on it once.
const uniqueCriteria = (criteria) => {
  const seen = new Set();
  return criteria.filter((c) => {
    const k = `${c?.filterKey}:${c?.value}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

// `match: 'any'` (set on the card in the dashboard): the hotel needs only ONE of the content
// criteria, sent as `any=key:value;key:value`. Board stays a normal AND filter — it is matched on
// the priced rate, not the hotel record. `excludeAdultsOnly` drops Adults Only hotels.
export const criteriaUrl = (criteria, cardTitle, { match, min, excludeAdultsOnly, groups, info } = {}) => {
  const params = ruleParams(criteria, { match, min, excludeAdultsOnly, groups, info });
  // Nothing usable in the list — leave the card non-clickable rather than ship a button that
  // lands on an unfiltered search while claiming to be a vacation type.
  if (!params.length) return null;

  const qs = new URLSearchParams(params);
  // Results names what was applied from these two; without them it can only fall back to the
  // facet catalogue, which is not loaded yet on first paint.
  if (cardTitle) qs.set('cardLabel', cardTitle);
  const labels = criteria.map(criterionLabel).filter(Boolean);
  if (labels.length) qs.set('filterLabels', labels.join('|'));
  qs.set('transport', 'package');
  return `/results?${qs.toString()}`;
};

const FALLBACK_TYPES = [
  { key:'allInclusive', label:'Worry-Free',    title:'All Inclusive',    desc:'Everything taken care of. Just relax and enjoy.',     img:'https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=800&q=80', href: boardUrl('AI', 'All Inclusive') },
  { key:'adultsOnly', label:'Premium Escape',title:'Adults Only',      desc:'Tranquil retreats for couples and friends.',           img:'https://images.unsplash.com/photo-1540541338287-41700207dee6?w=800&q=80', href: searchUrl({ adultsOnly: '1' }) },
  { key:'family', label:'Family Fun',    title:'Family Friendly',  desc:"Fun for the whole family with kids' activities.",      img:'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?w=800&q=80', href: searchUrl({ kids: '340' }) },
];

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/* ── Marks for the filter chips ──
   The chip labels are typed in the dashboard, in either language, so these match on the
   words rather than on an id. Every pattern carries its Dutch spelling alongside its
   English one, and anything nobody listed still gets a mark, a generic one, rather than a
   bare pill. Accents are stripped first so "café" and "cafe" match the same rule.

   The badge on the photo has no mark: a crown, a heart or a sparkle in a colour of its own
   was decoration, and the client asked for the playful touches to go. Its words carry it. */
const norm = (s) => String(s ?? '')
  .normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase();

const CHIP_MARKS = [
  [/jacuzzi|whirlpool|hot ?tub|bubbelbad|sauna/,              Droplets],
  [/swim[ -]?up|pool|zwembad|aquapark|waterpark/,             Waves],
  [/beach|strand|seafront|zeezicht|sea ?view/,                Umbrella],
  [/spa|wellness|massage|hammam|thalasso/,                    Flower2],
  [/all[ -]?in|alles inbegrepen|full ?board|volpension/,      UtensilsCrossed],
  [/breakfast|ontbijt|half ?board|halfpension/,               Coffee],
  [/restaurant|dining|diner|buffet|a ?la ?carte/,             Utensils],
  [/\bbar\b|lounge|cocktail|apero/,                           Martini],
  [/kid|child|kinder|family|gezin|creche|playground|speeltuin/, Baby],
  [/adult|volwassen|no ?children|zonder kinderen/,            Moon],
  [/wifi|wi-fi|internet/,                                     Wifi],
  [/gym|fitness|sport|tennis|padel/,                          Dumbbell],
  [/pet|dog|huisdier|hond/,                                   PawPrint],
  [/air ?con|airco|climat|koeling/,                           Wind],
  [/room|kamer|suite|bed|junior/,                             BedDouble],
  [/garden|tuin|park|terras|terrace|palm/,                    Trees],
  [/sun|zon|solarium/,                                        Sun],
];

const chipMark = (chip) => {
  if (chip.star) return Star;
  const text = norm(chip.text);
  const hit = CHIP_MARKS.find(([re]) => re.test(text));
  return hit ? hit[1] : Check;
};

// The dashboard label ("Luxury Collection") often just repeats the title; a label only earns
// its badge when it says something the title does not.
const sameWords = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

// A card linked to a Holiday Type searches with that type's features (set in the dashboard under
// GeoData → Holiday Types), so the theme matches the same hotels here and on the Holiday Types
// page. A type without features, or a card without a type, keeps the card's own search.
export const cardSearch = (card, holidayTypes) => {
  if (card?.holidayTypeId != null && Array.isArray(holidayTypes)) {
    const type = holidayTypes.find((t) => String(t?.id) === String(card.holidayTypeId));
    if (type?.search?.criteria?.length) return { ...type.search, showFacts: card.search?.showFacts };
  }
  return card?.search;
};

/**
 * PURE. The SEO landing page of the holiday type a card is linked to (/adults-only,
 * /vroegboekvakanties), or null (Levent, 11 Dec 2026). It is the type's existing page: its
 * destination cards and "Search all destinations", which opens the results with the type's filter.
 * `type` is an active type from the website's list, so its page exists.
 */
export const typeLandingHref = (type) => {
  const slug = String(type?.slug ?? '').trim().toLowerCase();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? `/${slug}` : null;
};

export default function VacationTypes({ cms }) {
  const { t } = useTranslation('home');
  const { data: holidayTypes } = useHolidayTypes();
  const sh = cms?.sectionHeaders?.vacationTypes;
  const tag      = sh?.tag      || t('vacationTypes.tag', 'Curated');
  const title    = sh?.title    || t('vacationTypes.title', 'Your favorite type of vacation');
  const subtitle = sh?.subtitle || t('vacationTypes.subtitle', 'Curated experiences designed around how you love to travel.');

  // "Display on Sunsky website" (CMS → Homepage → Theme Holidays, 18 Nov 2026): an unticked card
  // stays in the CMS but is not shown. A card saved before the box existed is shown.
  const hasCmsCards = cms?.vacationTypes?.length > 0;
  const shownCards = hasCmsCards ? cms.vacationTypes.filter((v) => v && v.showOnWebsite !== false) : [];
  const types = hasCmsCards
    ? shownCards.map((v) => {
        const search = cardSearch(v, holidayTypes);
        const criteria = uniqueCriteria(Array.isArray(search?.criteria) ? search.criteria : []);
        // Criteria win over boardCode, which the dashboard keeps mirrored so a stale bundle that
        // predates criteria still links somewhere sane. With neither the card stays non-clickable.
        // A card linked to a THEME with a rule (Honeymoon, …) opens the results with that theme
        // TICKED under Holiday Themes, removable (Levent, 18 Nov 2026) — the same hotels its rule
        // finds, but visible. Otherwise: the card's own criteria / board, as before.
        // A card linked to a holiday type opens that type's SEO landing page first (/adults-only,
        // Levent 11 Dec 2026); the results link stays for a type the website does not list.
        const linked = v.holidayTypeId != null && Array.isArray(holidayTypes)
          ? holidayTypes.find((x) => String(x?.id) === String(v.holidayTypeId)) : null;
        const themeHref = linked?.category === 'Theme' && linked.search?.criteria?.length
          ? withThemeTicked(`/results?${new URLSearchParams({ cardLabel: v.title || linked.name || '', transport: 'package' })}`, linked.id)
          : null;
        const href = typeLandingHref(linked)
                   || themeHref
                   || (criteria.length ? criteriaUrl(criteria, v.title, { match: search?.match, min: search?.min, excludeAdultsOnly: search?.excludeAdultsOnly, groups: search?.groups, info: search?.info })
                   : v.boardCode    ? boardUrl(v.boardCode, v.title)
                   : null);
        return {
          label: v.label,
          title: v.title,
          desc:  v.description || v.desc || '',
          img:   v.imageUrl,
          buttonText: v.buttonText || t('vacationTypes.explore', 'Explore'),
          href,
          // The chips name what the link applies, so a criteria list that produced no usable
          // filter prints none of them rather than promising a search the button cannot run.
          chips: (href && criteria.length && search?.showFacts !== false)
            ? criteria.map((c) => ({ text: chipText(c), star: c?.filterKey === 'stars' }))
                      .filter((c) => c.text)
            : [],
        };
      })
    : FALLBACK_TYPES.map((v) => ({
        ...v,
        label: t(`vacationTypes.types.${v.key}.label`, v.label),
        title: t(`vacationTypes.types.${v.key}.title`, v.title),
        desc: t(`vacationTypes.types.${v.key}.desc`, v.desc),
        buttonText: t('vacationTypes.explore', 'Explore'),
      }));

  // Every CMS card switched off: no section at all (never the built-in sample cards).
  if (types.length === 0) return null;

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <SectionHead eyebrow={tag} title={title} subtitle={subtitle} />

        <div className={styles.grid}>
          {types.map((vac, i) => {
            const showBadge = Boolean(vac.label) && !sameWords(vac.label, vac.title);
            return (
            <article key={i} className={styles.card}>
              <div className={styles.media}>
                <img src={vac.img} alt={vac.title} loading="lazy" />
                {showBadge && <span className={styles.label}>{vac.label}</span>}
              </div>
              <div className={styles.body}>
                <h3 className={styles.vacTitle}>{vac.title}</h3>
                {vac.desc && <p className={styles.vacDesc}>{vac.desc}</p>}
                {/* the filters this card's link applies */}
                {vac.chips?.length > 0 && (
                  <div className={styles.chips}>
                    {vac.chips.map((c, ci) => {
                      const ChipIcon = chipMark(c);
                      return (
                        <span key={ci} className={`${styles.chip} ${c.star ? styles.chipStar : ''}`}>
                          <ChipIcon size={12} className={styles.chipIcon} aria-hidden="true" />
                          {c.text}
                        </span>
                      );
                    })}
                  </div>
                )}
                {/* No link, no call to action: a button that goes nowhere is worse than none. */}
                {vac.href && (
                  <div className={styles.foot}>
                    <Link className={styles.vacBtn} to={vac.href} title={t('vacationTypes.searchStays', {
                      type: vac.title,
                      defaultValue: 'Search {{type}} stays',
                    })}>
                      {vac.buttonText || t('vacationTypes.explore', 'Explore')}
                      <ArrowIcon />
                    </Link>
                  </div>
                )}
              </div>
            </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
