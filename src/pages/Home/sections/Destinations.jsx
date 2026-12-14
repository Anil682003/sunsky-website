import { useState } from 'react';
import { Link } from 'react-router-dom';
import styles from './Destinations.module.css';
import SectionHead from './SectionHead';
import ShowAllLink from '../../../components/ShowAllLink/ShowAllLink';
import { destUrl, sectionSearchUrl, groupLinkLanding } from '../../../utils/cmsDestinations';
import { destinationTabs, tabShowAllUrl } from '../../../utils/showAllSearches';
import { useFreshDests } from '../../../utils/freshDests';
import { useLandingPaths } from '../../../utils/seoPlacePaths';
import { useHolidayTypes } from '../../../api';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';

/* Shown only until the dashboard's own destination tabs arrive. Place names are
   NOT translated — Mallorca is Mallorca — but the country tab labels and the
   badges are words rather than places, so those carry keys. */
const FALLBACK_TABS = {
  spain:  { key:'spain',  label:'Spain', dest:[{name:'Costa del Sol',n:342,badgeKey:'popular',badge:'Popular',img:'https://images.unsplash.com/photo-1543783207-ec64e4d95325?w=800&q=80'},{name:'Mallorca',n:289,img:'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?w=800&q=80'},{name:'Barcelona',n:198,badgeKey:'trending',badge:'Trending',img:'https://images.unsplash.com/photo-1583422409516-2895a77efded?w=800&q=80'}] },
  turkey: { key:'turkey', label:'Turkey', dest:[{name:'Antalya',n:456,badgeKey:'bestValue',badge:'Best Value',img:'https://images.unsplash.com/photo-1541432901042-2d8bd64b4a9b?w=800&q=80'},{name:'Bodrum',n:234,img:'https://images.unsplash.com/photo-1570077188670-e3a8d69ac5ff?w=800&q=80'},{name:'Istanbul',n:178,img:'https://images.unsplash.com/photo-1524231757912-21f4fe3a7200?w=800&q=80'}] },
  egypt:  { key:'egypt',  label:'Egypt', dest:[{name:'Hurghada',n:312,badgeKey:'topRated',badge:'Top Rated',img:'https://images.unsplash.com/photo-1539768942893-daf53e736b68?w=800&q=80'},{name:'Sharm El Sheikh',n:267,img:'https://images.unsplash.com/photo-1568322445389-f64e1bbea1b4?w=800&q=80'},{name:'Marsa Alam',n:145,img:'https://images.unsplash.com/photo-1553913861-c0fddf2619ee?w=800&q=80'}] },
  greece: { key:'greece', label:'Greece', dest:[{name:'Santorini',n:198,badgeKey:'iconic',badge:'Iconic',img:'https://images.unsplash.com/photo-1533105079780-92b9be482077?w=800&q=80'},{name:'Crete',n:345,img:'https://images.unsplash.com/photo-1580502304784-8985b7eb7260?w=800&q=80'},{name:'Rhodes',n:213,img:'https://images.unsplash.com/photo-1555400038-63f5ba517a47?w=800&q=80'}] },
  canary: { key:'canary', label:'Canary Islands', dest:[{name:'Tenerife',n:423,badgeKey:'yearRoundSun',badge:'Year-Round Sun',img:'https://images.unsplash.com/photo-1500375592092-40eb2168fd21?w=800&q=80'},{name:'Gran Canaria',n:312,img:'https://images.unsplash.com/photo-1519681393784-d120267933ba?w=800&q=80'},{name:'Lanzarote',n:187,img:'https://images.unsplash.com/photo-1501785888041-af3ef285b470?w=800&q=80'}] },
  italy:  { key:'italy',  label:'Italy', dest:[{name:'Amalfi Coast',n:156,badgeKey:'luxury',badge:'Luxury',img:'https://images.unsplash.com/photo-1523906834658-6e24ef2386f9?w=800&q=80'},{name:'Sicily',n:234,img:'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?w=800&q=80'},{name:'Sardinia',n:189,img:'https://images.unsplash.com/photo-1515859005217-8a1f08870f59?w=800&q=80'}] },
};

/* The fallback tabs in the reader's language. Only ever called when the CMS has
   no tabs of its own, in which case its words would win anyway. */
const localiseTabs = (t) =>
  Object.fromEntries(
    Object.entries(FALLBACK_TABS).map(([key, tab]) => [
      key,
      {
        label: t(`destinations.tabs.${tab.key}`, tab.label),
        dest: tab.dest.map((d) => ({
          ...d,
          count: t('destinations.holidayCount', { count: d.n, defaultValue: '{{count}} holidays' }),
          badge: d.badgeKey ? t(`destinations.badges.${d.badgeKey}`, d.badge) : undefined,
        })),
      },
    ])
  );

// The dashboard's tabs, cards and each tab's "Show all", from utils/showAllSearches — shared with
// the "Show all" warmer, so the warmed search is the one behind the button.
// `fresh`: the place's current GeoData names (utils/freshDests) — the stored copy can be stale.
// A card with a holiday type opens that type's SEO landing page for its place, as the Popular
// Destination Groups links do (Levent, 11 Dec 2026); without one, or where the place has no
// such page, the normal search.
function buildTabsFromCms(cms, fresh = (d) => d, types = [], landingFor = () => null) {
  const tabs = destinationTabs(cms);
  if (!tabs) return null;
  const result = {};
  tabs.forEach((tab, i) => {
    result[`tab_${i}`] = {
      label: tab.label,
      // Built again from the freshened places: the GeoData lookup fills in a country code the
      // stored card is missing, so "Show all destinations" covers the whole country either way.
      showAllUrl: tabShowAllUrl(tab.cards.map(({ dest }) => (dest ? fresh(dest) : null)), tab.label) ?? tab.showAllUrl,
      dest: tab.cards.map(({ card: c, dest }) => ({
        name: c.name,
        count: c.holidays,
        badge: c.badge,
        img: c.imageUrl,
        href: dest ? groupLinkLanding({ dest, holidayTypeId: c.holidayTypeId }, types, landingFor) || destUrl(fresh(dest)) : null,
        dest,
      })),
    };
  });
  return result;
}

const ArrowIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);

/**
 * How wide each card sits in the four-column grid, so every row is full and the first card of
 * a row can lead it. A row of three is one wide card and two narrow ones; a row of four is four
 * equal cards; a last row of two splits the width, and a lone card takes all of it.
 */
const cardSpans = (n) => {
  if (n % 4 === 0) return Array(n).fill('one');
  const spans = [];
  for (let left = n; left > 0; left -= 3) {
    if (left >= 3) spans.push('wide', 'one', 'one');
    else if (left === 2) spans.push('wide', 'wide');
    else spans.push('full');
  }
  return spans;
};

export default function Destinations({ cms }) {
  const { t } = useTranslation('home');
  const sh = cms?.sectionHeaders?.destinations;
  const tag      = sh?.tag      || t('destinations.tag', 'Destinations');
  const title    = sh?.title    || t('destinations.title', 'Our best sun destinations');
  const subtitle = sh?.subtitle || t('destinations.subtitle', 'Handpicked destinations with guaranteed sunshine and incredible value.');

  const fresh = useFreshDests((destinationTabs(cms) ?? []).flatMap((tab) => tab.cards.map((c) => c.dest)));
  const { data: types } = useHolidayTypes();
  const typed = (destinationTabs(cms) ?? []).flatMap((tab) => tab.cards.filter((c) => c.dest && c.card.holidayTypeId != null).map((c) => c.dest));
  const landingFor = useLandingPaths(typed);
  const cmsTabs = buildTabsFromCms(cms, fresh, types, landingFor);
  const TABS = cmsTabs || localiseTabs(t);

  const [active, setActive] = useState(Object.keys(TABS)[0]);
  const safeActive = TABS[active] ? active : Object.keys(TABS)[0];
  const panel = TABS[safeActive];

  // "Show all" searches every place in the open tab at once, under the tab's name, so it
  // follows the tab the reader is looking at. Null (and no button) when the tab's cards are
  // not linked to places in the dashboard.
  const showAllHref = panel?.showAllUrl ?? sectionSearchUrl({
    dests: (panel?.dest ?? []).map((d) => d.dest),
    label: panel?.label,
  });
  const spans = cardSpans(panel?.dest?.length ?? 0);
  const SPAN_CLASS = { wide: styles.cardWide, full: styles.cardFull, one: '' };

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <SectionHead
          eyebrow={tag}
          title={title}
          subtitle={subtitle}
          action={showAllHref ? (
            <ShowAllLink
              to={showAllHref}
              title={t('destinations.showAllIn', { place: panel.label, defaultValue: 'All holidays in {{place}}' })}
            >
              {t('sections.showAllDestinations', 'View all destinations')}
            </ShowAllLink>
          ) : null}
        />

        <div className={styles.tabs}>
          {Object.entries(TABS).map(([key, tab]) => (
            <button
              key={key}
              type="button"
              aria-pressed={safeActive === key}
              className={`${styles.tab} ${safeActive === key ? styles.tabActive : ''}`}
              onClick={() => setActive(key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div key={safeActive} className={styles.panel}>
          {panel.dest.map((d, i) => {
            // Linked cards become real anchors so they can be opened in a new tab;
            // unlinked ones stay plain divs and keep the current behaviour.
            const Card = d.href ? Link : 'div';
            const cardProps = d.href ? {
              to: d.href,
              title: t('destinations.searchStaysIn', {
                place: d.name,
                defaultValue: 'Search stays in {{place}}',
              }),
            } : {};
            return (
            <Card
              key={i}
              {...cardProps}
              className={[styles.card, SPAN_CLASS[spans[i]], d.href ? styles.cardLink : ''].filter(Boolean).join(' ')}
            >
              <img src={d.img} alt={d.name} loading="lazy" />
              <div className={styles.overlay}>
                <div className={styles.overlayText}>
                  {/* The country the open tab is showing. It is the tab's own
                      label rather than anything stored per card, so it can
                      never disagree with the tab the reader just pressed. */}
                  <div className={styles.destCountry}>
                    <MapPin size={14} aria-hidden="true" />
                    {panel.label}
                  </div>
                  <div className={styles.destName}>{d.name}</div>
                  {d.count && <div className={styles.destCount}>{d.count}</div>}
                </div>
                {d.href && <span className={styles.go}><ArrowIcon /></span>}
              </div>
              {d.badge && <div className={styles.badge}>{d.badge}</div>}
            </Card>
            );
          })}
        </div>
      </div>
    </section>
  );
}
