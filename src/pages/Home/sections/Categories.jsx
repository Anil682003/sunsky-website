import { useState } from 'react';
import { Link } from 'react-router-dom';
import styles from './Categories.module.css';
import SectionHead from './SectionHead';
import { SkeletonCards } from './HomeSkeleton';
import { useHolidayTypes } from '../../../api';
import { resolveCmsImageUrl } from '../../../utils/cmsImage';
import { destUrl } from '../../../utils/cmsDestinations';
import { useFreshDests } from '../../../utils/freshDests';
import { categoryCards, categoriesShowAllUrl } from '../../../utils/showAllSearches';
import ShowAllLink from '../../../components/ShowAllLink/ShowAllLink';
import { localLabel } from '../../../utils/englishLabel';
import { useTranslation } from 'react-i18next';

const slugify = (s) =>
  String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const ArrowIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6"/>
  </svg>
);

const ChevronIcon = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9l6 6 6-6"/>
  </svg>
);

const PinIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/>
  </svg>
);

const GlobeIcon = () => (
  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/>
  </svg>
);

export default function Categories({ cms }) {
  const { t, i18n } = useTranslation('home');
  const sh = cms?.sectionHeaders?.categories;
  const tag      = sh?.tag || '';
  const title    = sh?.title || '';
  const subtitle = sh?.subtitle || '';

  // null until the holiday types answer: the cards wait in neutral, never as built-in ones.
  const { data: typesData } = useHolidayTypes();
  const types = typesData ?? [];

  // Which cards have their destination slip pulled out. Several can be open at
  // once — closing a neighbour the visitor did not touch reads as a glitch.
  const [openKeys, setOpenKeys] = useState(() => new Set());
  const toggleCard = (key) =>
    setOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });

  // Which cards, and the places each links, come from utils/showAllSearches — shared with the
  // "Show all" warmer, so the warmed search is the one behind this button. This adds the artwork
  // and the wording.
  const cards = (typesData ? categoryCards(cms, types) : []).filter((c) => c.type).map((c) => ({
    key:  c.type.id ?? c.type.name,
    typeId: c.type.id ?? null,
    name: localLabel(c.type.name, i18n.language),
    slug: c.type.slug || slugify(c.type.name),
    // Dashboard uploads are stored as "/uploads/…", which only resolves against the ADMIN origin.
    img:  resolveCmsImageUrl(c.featured?.imageUrl) || null,
    destinations: c.destinations,
  }));

  // The stored places with their current GeoData names (utils/freshDests): the chips and their
  // links say "Mallorca", not the "Majorca" copied when the card was set up.
  const fresh = useFreshDests(cards.flatMap((c) => c.destinations || []));

  // "Show all" searches every place the cards feature, in one search. Places only: see
  // sectionSearchUrl for why the holiday types do not travel as a filter.
  const showAllHref = categoriesShowAllUrl(cms, types);

  if (typesData && cards.length === 0) return null;

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <SectionHead
          eyebrow={tag}
          title={title}
          subtitle={subtitle}
          action={showAllHref ? (
            <ShowAllLink to={showAllHref}>{t('sections.showAll', 'Show all')}</ShowAllLink>
          ) : null}
        />

        <div className={styles.grid}>
          {!typesData && <SkeletonCards />}
          {cards.map((c) => {
            const dests = c.destinations;
            const open = openKeys.has(c.key);
            const panelId = `cat-dests-${slugify(String(c.key))}`;
            return (
              <div key={c.key} className={styles.card}>
                <div className={styles.top}>
                  <Link to={`/${c.slug}`} className={styles.cardLink}>
                    <span className={styles.media}>
                      {c.img && <img src={c.img} alt={c.name} loading="lazy" />}
                    </span>
                    <span className={styles.body}>
                      <span className={styles.cardTitle}>{c.name}</span>
                      <span className={styles.explore}>{t('categories.explore', 'Explore')} <ArrowIcon /></span>
                    </span>
                  </Link>

                  {/* The holiday type's destinations, one tap away — only when the CMS gave
                      this holiday type destinations to reveal. It rides on the "Explore" line
                      rather than adding a row, so a card without destinations is no shorter
                      than its neighbours. */}
                  {dests.length > 0 && (
                    <button
                      type="button"
                      className={`${styles.destToggle} ${open ? styles.destToggleOpen : ''}`}
                      aria-expanded={open}
                      aria-controls={panelId}
                      onClick={() => toggleCard(c.key)}
                    >
                      {/* The count stays put when open; the flipped chevron and aria-expanded
                          say the list is showing. */}
                      <span className={styles.destToggleLabel}>
                        {t('categories.destinationCount', {
                          count: dests.length,
                          defaultValue_one: '{{count}} destination',
                          defaultValue_other: '{{count}} destinations',
                        })}
                      </span>
                      <span className={styles.destToggleChevron}><ChevronIcon /></span>
                    </button>
                  )}
                </div>

                {dests.length > 0 && (
                  <div className={`${styles.destWrap} ${open ? styles.destWrapOpen : ''}`}>
                    <div className={styles.destInner}>
                      <div className={styles.destPanel} id={panelId}>
                        {dests.map(fresh).map((d) => (
                          <Link
                            key={`${d.type}:${d.code}`}
                            to={destUrl(d, c.typeId, c.slug)}
                            className={styles.destChip}
                            tabIndex={open ? 0 : -1}
                          >
                            <span className={styles.destChipIcon}>
                              {d.type === 'country' ? <GlobeIcon /> : <PinIcon />}
                            </span>
                            <span className={styles.destChipName}>{localLabel(d.name, i18n.language)}</span>
                            <span className={styles.destChipCode}>{d.code}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
