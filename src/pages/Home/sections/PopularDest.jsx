import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './PopularDest.module.css';
import SectionHead from './SectionHead';
import { groupLinkUrl, groupLinkLabel, linkEntry, isThemeType, groupLinkLanding } from '../../../utils/cmsDestinations';
import { useLandingPaths } from '../../../utils/seoPlacePaths';
import { popularLinkLabel, popularGroupTitle } from '../../../utils/popularLabels';
import { ALL_INCLUSIVE } from '../../../utils/entryRules';
import { useHolidayTypes } from '../../../api';
import { TONES, inferGroupStyle, isGlyph } from '../../../utils/travelIcons';
import { TravelGlyph } from '../../../components/TravelIcon/TravelIcon';

// Shown only while the dashboard has no groups of its own. Their icons and tones come from
// the same automatic rules as a dashboard card left without them.
const FALLBACK_CARDS = [
  { key: 'distant', title: 'Distant Destinations', count: '480+ holidays',
    links: ['Bali', 'Thailand', 'Maldives', 'Sri Lanka', 'Mexico', 'Dominican Republic'] },
  { key: 'allInclusive', title: 'All Inclusive', count: '1,200+ holidays',
    links: ['Turkey All Inclusive', 'Egypt All Inclusive', 'Greece All Inclusive', 'Spain All Inclusive', 'Cape Verde'] },
  { key: 'lastMinute', title: 'Last Minutes', count: '320+ deals',
    links: ['Last Minute Spain', 'Last Minute Turkey', 'Last Minute Greece', 'Last Minute Egypt', 'Last Minute Canary Islands'] },
  { key: 'cities', title: 'Cities', count: '890+ trips',
    links: ['Paris', 'Rome', 'Barcelona', 'London', 'Prague', 'Amsterdam'] },
];

const ChevronIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18l6-6-6-6" />
  </svg>
);

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

// Link names and card titles, the fallback cards' and the dashboard's alike, go through
// utils/popularLabels, so the known English names read in the visitor's language.

/**
 * The search behind a card's "View all" when the dashboard has not set one: every place in
 * the card at once, plus the board type or holiday type if all of its links share it, so
 * "View all all-inclusive" keeps the All Inclusive board and "View all cities" searches
 * every city listed. Null when no link filters by anything.
 *
 * A shared value that is a door travels as `entry=`, by the same rule as a single link (see
 * linkEntry in utils/cmsDestinations). "View all Last Minutes" is where it matters most: it
 * is the one search that would otherwise ask for every place in the card at once AND a
 * holiday type tagged on no hotel, so it was both the slowest and the emptiest link we had.
 */
const combinedSearchUrl = (links, title, types) => {
  const objects = links.filter((l) => l && typeof l === 'object');
  const countries = new Set();
  const destinations = new Set();
  objects.forEach(({ dest }) => {
    if (!dest?.code) return;
    const code = String(dest.code).trim().toUpperCase();
    if (dest.type === 'country') countries.add(code);
    else if (dest.type === 'city') destinations.add(code);
  });
  const shared = (key) => {
    const values = objects.map((l) => l[key]).filter((v) => v != null && v !== '').map(String);
    return values.length && values.length === objects.length && new Set(values).size === 1 ? values[0] : null;
  };
  const board = shared('boardCode');
  const theme = shared('holidayTypeId');
  const door = linkEntry({ boardCode: board, holidayTypeId: theme }, types);
  const themeIsDoor = theme != null && linkEntry({ holidayTypeId: theme }, types) != null;

  const qs = new URLSearchParams();
  if (countries.size) qs.set('countries', [...countries].join(','));
  if (destinations.size) qs.set('destinations', [...destinations].join(','));
  if (door) qs.set('entry', door);
  if (board && !(door === ALL_INCLUSIVE && board.toUpperCase() === 'AI')) qs.set('boards', board.toUpperCase());
  if (theme && !themeIsDoor) qs.set(isThemeType(theme, types) ? 'hthemes' : 'themes', theme);
  if ([...qs.keys()].length === 0) return null;
  if (title) qs.set('destinationLabel', title);
  qs.set('transport', 'package');   // homepage links open Flight + Hotel (utils/cmsDestinations)
  return `/results?${qs.toString()}`;
};

/**
 * One card, with everything the dashboard can set and a sensible stand-in for whatever it
 * left blank: the header glyph from the title.
 *
 * The links carry no emoji. A palm tree, a camel or a guardsman on every row read as
 * childish, and the client asked for the playful touches to go; the place name says it.
 */
const resolveCard = (group, index, t, types, landingFor = () => null) => {
  const auto = inferGroupStyle(group.title) || {};
  const links = (Array.isArray(group.links) ? group.links : []).map((l) => {
    const isObj = l && typeof l === 'object';
    const label = popularLinkLabel(t, isObj ? groupLinkLabel(l) : l);
    // The results page heads with the link's label, so it gets the translated one too.
    // One holiday type + one place, nothing else: that place's SEO landing page (Levent, 10 Dec
    // 2026); every other link keeps its /results search.
    const landing = isObj ? groupLinkLanding(l, types, landingFor) : null;
    return { label, href: landing || groupLinkUrl(isObj && label ? { ...l, label } : l, types) };
  });

  const title = popularGroupTitle(t, group.title || '');
  const custom = group.viewAll && typeof group.viewAll === 'object' ? group.viewAll : null;
  const viewAllHref = (custom && groupLinkUrl({ ...custom, label: title }, types)) || combinedSearchUrl(group.links || [], title, types);
  const viewAllLabel = custom?.label?.trim()
    || t('popular.viewAll', { title: title.toLowerCase(), defaultValue: 'View all {{title}}' });

  return {
    title,
    count: group.count,
    glyph: isGlyph(group.icon) ? group.icon : auto.glyph || 'map-marker',
    tone: TONES.includes(group.tone) ? group.tone : auto.tone || TONES[index % TONES.length],
    // Any colour picked in the CMS ('#RRGGBB') wins over the tone.
    colour: /^#[0-9a-fA-F]{6}$/.test(String(group.tone || '')) ? group.tone : null,
    links,
    viewAll: viewAllHref ? { href: viewAllHref, label: viewAllLabel } : null,
  };
};

export default function PopularDest({ cms }) {
  const { t } = useTranslation('home');
  // Shared across the page, so this costs no extra request: the catalogue is what turns a
  // holiday-type id stored by the dashboard into the slug that says whether it is a door.
  const { data: types } = useHolidayTypes();
  const sh = cms?.sectionHeaders?.popularDest;
  const tag      = sh?.tag      || t('popular.tag', 'Browse');
  const title    = sh?.title    || t('popular.title', 'Most popular destinations');
  const subtitle = sh?.subtitle || t('popular.subtitle', 'Browse our most searched and booked travel categories.');

  const groups = cms?.popularDestinationGroups?.length > 0
    ? cms.popularDestinationGroups
    : FALLBACK_CARDS.map((c) => ({
        ...c,
        title: t(`popular.groups.${c.key}.title`, c.title),
        count: t(`popular.groups.${c.key}.count`, c.count),
      }));
  const landingFor = useLandingPaths(groups.flatMap((g) => (Array.isArray(g.links) ? g.links : []))
    .filter((l) => l && typeof l === 'object' && l.dest).map((l) => l.dest));
  const cards = groups.map((g, i) => resolveCard(g, i, t, types, landingFor));

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <SectionHead eyebrow={tag} title={title} subtitle={subtitle} />

        <div className={styles.grid}>
          {cards.map((c, i) => (
            <article key={i} className={styles.card}>
              <div className={styles.cardHead}>
                <span
                  className={`${styles.tile} ${styles[`tone_${c.tone}`]}`}
                  style={c.colour ? { background: `color-mix(in srgb, ${c.colour} 14%, #fff)`, color: c.colour } : undefined}
                >
                  <TravelGlyph name={c.glyph} className={styles.tileGlyph} />
                </span>
                <div className={styles.cardHeadText}>
                  <h3 className={styles.cardTitle}>{c.title}</h3>
                  {c.count && <p className={styles.cardCount}>{c.count}</p>}
                </div>
              </div>

              <ul className={styles.links}>
                {c.links.map((l, li) => {
                  const row = (
                    <>
                      <span className={styles.linkBody}>
                        <span className={styles.linkLabel}>{l.label}</span>
                        <span className={styles.chevron}><ChevronIcon /></span>
                      </span>
                    </>
                  );
                  return (
                    <li key={`${l.label}-${li}`}>
                      {l.href ? (
                        <Link to={l.href} className={styles.link} title={t('popular.search', { label: l.label, defaultValue: 'Search {{label}}' })}>
                          {row}
                        </Link>
                      ) : (
                        // Not linked in the dashboard yet: same row, nothing to click.
                        <span className={`${styles.link} ${styles.linkStatic}`}>{row}</span>
                      )}
                    </li>
                  );
                })}
              </ul>

              {c.viewAll && (
                <Link to={c.viewAll.href} className={styles.viewAll}>
                  {c.viewAll.label}
                  <ArrowIcon />
                </Link>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
