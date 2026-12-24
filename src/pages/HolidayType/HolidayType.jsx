import { useEffect, useId, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './HolidayType.module.css';
import { useCountries, fetchCityImages } from '../../api';
import { destsForHolidayType, destUrl, destLabel, sectionSearchUrl, holidayScopeSearchUrl } from '../../utils/cmsDestinations';
import useHolidayTypeSearch from './useHolidayTypeSearch';
import { useLandingPaths } from '../../utils/seoPlacePaths';
import { countryName, geoCountryName } from '../../utils/countryName';
import { localLabel } from '../../utils/englishLabel';
import { sortByPopularOrder, popularOrderOf } from '../../utils/popularCountryOrder';
import ShowAllLink from '../../components/ShowAllLink/ShowAllLink';
import SeoContent from '../../components/SeoContent/SeoContent';

const titleFor = (t, name) => t('holidayType:titleFor', { name: String(name || t('holidayType:fallbackName', 'holidays')).toLowerCase(), defaultValue: 'Our best {{name}}' });
// `name`/`title`/`paragraph1` below all come from the dashboard's own holiday-type CMS
// content, same as `results:board.*`'s hotel-supplier data — they stay in whatever
// language the dashboard entered them in; only this page's own chrome is translated here.

// 'last-minute' → 'Last Minute'. Lets the banner read correctly from the URL
// alone, so a slow or failing API never leaves the header blank.
const nameFromSlug = (slug) =>
  String(slug || '')
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

/**
 * A holiday type's landing page. It lives at /<slug> (/zonvakanties), rendered by SeoLanding
 * with the resolved SEO page as `seo`; /holidays/<slug> redirects there (Levent, 9 Dec 2026:
 * one canonical commercial page). When a PUBLISHED SEO page is behind it (`seo.authored`), its
 * H1 and intro lead the banner and its main content follows the destination cards.
 */
/** Cards shown before "Show all destinations" (Levent, 11 Dec 2026). */
// Destination cards (Levent, 12 Dec 2026): 6 first, 12 after "Toon meer"; every other place is a
// compact text link under them. All of them are in the page from the start (the hidden ones only
// hidden), so search engines find every link without clicking.
const CARDS_SHOWN = 6;
const CARDS_MAX = 12;

export default function HolidayType({ slug: slugProp, seo = null } = {}) {
  const { t, i18n } = useTranslation('holidayType');
  const params = useParams();
  const slug = slugProp ?? params.slug;
  const authored = seo?.authored ? seo : null;

  // The type, its places and how a card links (shared with the SEO landing page, useHolidayTypeSearch).
  const {
    execute, loading, error, scope, cms, holidayType, countries,
    cardRange, door, ruleOnly, typeFilterId, typeLink,
  } = useHolidayTypeSearch(slug);

  // The dashboard's names and headings are Dutch: an English visitor reads the type's English name
  // and the site's own heading (04C-D.07). The written introduction shows as SUNSKY wrote it.
  const english  = String(i18n.language || '').startsWith('en');
  const typeName = localLabel(holidayType?.name || nameFromSlug(slug), i18n.language);
  const heading  = (!english && (authored?.h1 || holidayType?.title)) || titleFor(t, typeName);

  // What the dashboard picked for this holiday type. When set, it REPLACES the
  // linked-country grid — that list is the editorial one, so it wins.
  const cmsDests = destsForHolidayType(cms, { id: holidayType?.id, slug });

  // Every country, purely to borrow flags/artwork for the CMS entries (a picked
  // country need not be linked to this holiday type, so `countries` may not hold it).
  const { data: allCountries, error: allCountriesError } = useCountries();
  const countryLookup = useMemo(() => {
    const byCode = new Map();
    const byName = new Map();
    (allCountries ?? []).forEach((c) => {
      if (c?.code) byCode.set(String(c.code).toUpperCase(), c);
      if (c?.isoCode) byCode.set(String(c.isoCode).toUpperCase(), c);
      if (c?.name) byName.set(String(c.name).toLowerCase(), c);
    });
    return { byCode, byName };
  }, [allCountries]);

  // The photos set for the picked cities in Geo Data (Cities), by code. Keyed on the codes as
  // one string so the fetch runs once per set of cities, not on every render.
  const cityCodeKey = cmsDests
    .filter((d) => d.type === 'city')
    .map((d) => String(d.code).trim().toUpperCase())
    .join(',');
  const [cityImages, setCityImages] = useState(() => new Map());
  // "Toon meer" / "Toon minder" (CARDS_SHOWN, CARDS_MAX above).
  const [allCards, setAllCards] = useState(false);
  const gridId = useId();
  useEffect(() => {
    if (!cityCodeKey) return undefined;
    let live = true;
    fetchCityImages(cityCodeKey.split(',')).then((rows) => {
      if (!live) return;
      setCityImages(new Map(
        rows.filter((r) => r?.code && r.imageUrl).map((r) => [String(r.code).toUpperCase(), r.imageUrl])
      ));
    });
    return () => { live = false; };
  }, [cityCodeKey]);

  // One shape for both sources so the grid below renders them identically.
  const items = useMemo(() => {
    if (cmsDests.length) {
      return cmsDests.map((d) => {
        const parent =
          d.type === 'country'
            ? countryLookup.byCode.get(String(d.code).toUpperCase())
            : countryLookup.byName.get(String(d.countryName || '').toLowerCase());
        return {
          key: `${d.type}:${d.code}`,
          name: localLabel(d.name || d.code, i18n.language),
          desc: d.type === 'city'
            // The country as Geo Data names it when the city's country is a Geo Data row;
            // the CMS copy of the name is only the fallback.
            ? (parent
                ? geoCountryName(parent.isoCode, i18n.language, parent.name)
                : d.countryName ? countryName(undefined, i18n.language, d.countryName) : t('holidayType:city', 'City'))
            : parent?.description || null,
          // A city never wears its country's flag (client request): it is a city, and its own
          // photo, or a plain drawn card, says so better than Spain's flag on Barcelona.
          flagUrl: d.type === 'country' ? parent?.flagUrl || null : null,
          // A country shows its Geo Data photo, a city its own (never its country's, which
          // would mislead).
          imageUrl: d.type === 'country'
            ? parent?.imageUrl || null
            : cityImages.get(String(d.code).trim().toUpperCase()) || null,
          href: typeLink(destUrl(d, typeFilterId, slug, cardRange)),
          title: destLabel(d),
          dest: d,
        };
      });
    }
    // No CMS selection — fall back to the countries linked in the dashboard, or, for a door
    // that has none by design, to every active country.
    const grid = countries.length ? countries : ((door || ruleOnly) ? (allCountries ?? []) : []);
    // Geo Data's Popular order first, then the rest A–Z by the shown name (Levent, 11 Dec 2026).
    // The linked-countries list carries no Popular order, so it is read from the Geo Data row.
    const geoOf = (c) =>
      countryLookup.byCode.get(String(c.code || '').toUpperCase())
      || countryLookup.byCode.get(String(c.isoCode || '').toUpperCase())
      || c;
    const ordered = sortByPopularOrder(
      grid,
      (c) => popularOrderOf(geoOf(c)),
      (c) => geoCountryName(c.isoCode, i18n.language, c.name),
      i18n.language
    );
    return ordered.map((c) => {
      const cName = geoCountryName(c.isoCode, i18n.language, c.name);
      // The results page matches Country.code (the Hotelbeds code), NOT the ISO
      // code — they diverge (Cyprus is NY, the UK is UK).
      const dest = { type: 'country', code: c.code || c.isoCode || '', name: cName };
      return {
        key: `country:${c.id}`,
        name: cName,
        desc: c.description || null,
        flagUrl: c.flagUrl || null,
        imageUrl: c.imageUrl || null,
        // Built by the same rule as every other card on the site, rather than a second copy of
        // it here: that is what carries the type as a filter where the catalogue can answer one
        // and as a door where it cannot, and opens Flight + Hotel like the homepage.
        href: typeLink(destUrl(dest, typeFilterId, slug, cardRange)),
        title: cName,
        dest,
      };
    });
    // `cardRange` belongs here: the homepage config is a second request, so without it the
    // links would be built before the card's window is known and never rebuilt once it lands.
  }, [cmsDests, countries, door, allCountries, countryLookup, cityImages, t, i18n.language, typeFilterId, ruleOnly, slug, cardRange, typeLink]);

  /* A card that is this type + one place opens that place's SEO landing page
     (/zonvakanties/turkije: the same results page, Levent 10 Dec 2026). Until its path is known,
     or for a place without one, the card keeps its /results link. */
  const landingFor = useLandingPaths(items.map((it) => it.dest));
  const cards = useMemo(
    () => items.map((it) => ({ ...it, href: landingFor(slug, it.dest) || it.href })),
    [items, landingFor, slug]
  );

  /* A door's grid is the active countries, which is a second request. Until it lands the page is
     still loading: without this the empty state shows first and then swaps to a full grid. */
  const gridPending = !countries.length && (door != null || ruleOnly) && !Array.isArray(allCountries);
  // A linked grid takes its order from Geo Data's Popular order, the same second request: wait for
  // it (unless it failed) so the cards do not jump from A–Z into that order.
  const orderPending = countries.length > 0 && !cmsDests.length
    && !Array.isArray(allCountries) && !allCountriesError;
  const busy = loading || gridPending || orderPending;

  // "Show all": every stay of this category in one search (UI-19, Ch1 §12B.1, §12B.4).
  //
  // Driven by the type's SCOPE rather than by the cards on this page. The cards are countries,
  // and a country is listed when any destination inside it carries the type, so searching them
  // returned Spain entire for a category that is three Spanish city breaks. The scope is the
  // destinations and zones the type actually resolves to.
  //
  // The countries link stays as the fallback. If the scope call is still in flight, fails, or
  // the type resolves to nowhere, the button keeps working exactly as it did rather than
  // disappearing or searching everything.
  const scopeUrl = holidayScopeSearchUrl({
    destinations: scope?.destinations,
    zones: scope?.zones,
    label: typeName,
    range: cardRange,
    slug,
    // A door (Last Minute, All Inclusive) has no places of its own and searches everywhere.
    resolvedEmpty: !door && !!scope && !(scope.destinations?.length || scope.zones?.length || scope.hotelCodes?.length),
  });
  // A rule-only theme searches everywhere by its rule (no place, no `holidayType=` scope).
  const showAllHref = ruleOnly
    ? typeLink(`/results?${new URLSearchParams({ destinationLabel: typeName, transport: 'package' })}`)
    : typeLink(scopeUrl || sectionSearchUrl({ dests: items.map((it) => it.dest), entry: slug }));

  return (
    <div className={styles.page}>
      {/* Dark banner — carries the hero's glass/gold language onto this page */}
      <div className={styles.banner}>
        <div className={styles.bannerBlob1} />
        <div className={styles.bannerBlob2} />
        <div className={styles.bannerInner}>
          <nav className={styles.crumbs}>
            <Link to="/" className={styles.crumbLink}>{t('common:nav.home', 'Home')}</Link>
            <span className={styles.crumbSep}>/</span>
            <span className={styles.crumbActive}>{typeName || t('holidayType:fallbackName', 'Holidays')}</span>
          </nav>

          <div className={styles.bannerRow}>
            <div className={styles.bannerText}>
              <h1 className={styles.title}>{heading}</h1>

              {authored?.intro || holidayType?.paragraph1 ? (
                <p className={styles.lede}>{authored?.intro || holidayType.paragraph1}</p>
              ) : (
                <p className={styles.lede}>
                  {t('holidayType:lede', 'Pick a country and we’ll show you every stay we have there.')}
                </p>
              )}
            </div>

            {!busy && !error && items.length > 0 && (
              <ShowAllLink
                to={showAllHref}
                className={styles.showAll}
                title={t('holidayType:showAllTitle', 'Every destination on this page in one search')}
              >
                {t('holidayType:showAll', 'Search all destinations')}
              </ShowAllLink>
            )}
          </div>
        </div>
      </div>

      <div className={styles.inner}>
        {busy && (
          <div className={styles.grid}>
            {Array.from({ length: CARDS_SHOWN }).map((_, i) => (
              <div key={i} className={`${styles.card} ${styles.skeleton}`} />
            ))}
          </div>
        )}

        {!busy && error && (
          <div className={styles.state}>
            <span className={styles.stateIcon}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M12 9v4M12 17h.01"/><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/></svg>
            </span>
            <h3>{t('holidayType:error.title', 'We couldn’t load these destinations')}</h3>
            <p>{t('holidayType:error.body', 'The connection to our travel data failed. Give it another try.')}</p>
            <button className={styles.cta} onClick={() => execute(slug)}>{t('holidayType:error.tryAgain', 'Try again')}</button>
          </div>
        )}

        {!busy && !error && items.length === 0 && (
          <div className={styles.state}>
            <span className={styles.stateIcon}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
            </span>
            <h3>{t('holidayType:empty.title', 'No destinations yet')}</h3>
            <p>{t('holidayType:empty.body', { name: typeName.toLowerCase(), defaultValue: 'We haven’t linked any countries to {{name}} yet. Check back soon.' })}</p>
            <Link to="/" className={styles.cta}>{t('holidayType:empty.exploreOther', 'Explore other holidays')}</Link>
          </div>
        )}

        {!busy && !error && items.length > 0 && (
          <div className={styles.grid} id={gridId}>
            {cards.slice(0, CARDS_MAX).map((c, i) => {
              const hasPhoto = Boolean(c.imageUrl);
              return (
                // A real link, so the landing pages are crawlable internal links (SEO §13).
                <Link
                  key={c.key}
                  to={c.href}
                  title={c.title}
                  hidden={!allCards && i >= CARDS_SHOWN}
                  className={`${styles.card} ${hasPhoto ? styles.cardPhoto : styles.cardFlag}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 55}ms`, '--theme': i % 6 }}
                >
                  {hasPhoto ? (
                    <img className={styles.cardImg} src={c.imageUrl} alt={c.name} loading="lazy" />
                  ) : (
                    // No mainImage: a designed flag card — themed gradient, a subtle
                    // globe motif, and the crisp flag shown as a floating badge.
                    <div className={styles.flagArt} aria-hidden="true">
                      <span className={styles.flagOrbit} />
                      <span className={styles.flagOrbit2} />
                      <svg className={styles.flagGlobe} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="0.6">
                        <circle cx="12" cy="12" r="10" />
                        <path d="M2 12h20M12 2a15 15 0 010 20M12 2a15 15 0 000 20" />
                      </svg>
                      {c.flagUrl && (
                        <img className={styles.flagBadge} src={c.flagUrl} alt="" loading="lazy" />
                      )}
                    </div>
                  )}

                  <div className={styles.cardShade} />

                  <div className={styles.cardBody}>
                    <div className={styles.cardTop}>
                      {c.flagUrl && (
                        <img className={styles.cardChip} src={c.flagUrl} alt="" loading="lazy" width="26" height="19" />
                      )}
                    </div>

                    <div className={styles.cardFoot}>
                      <h3 className={styles.cardName}>{c.name}</h3>
                      {c.desc && <p className={styles.cardDesc}>{c.desc}</p>}
                      <span className={styles.cardCta}>
                        {t('holidayType:exploreStays', 'Explore stays')}
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
                      </span>
                    </div>
                  </div>

                  <span className={styles.cardGo} aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M7 17L17 7M17 7H7M17 7v10"/></svg>
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {!busy && !error && cards.length > CARDS_MAX && (
          // The places after the 12th: compact links to the same pages as the cards.
          <ul className={styles.textLinks} hidden={!allCards} aria-label={t('holidayType:moreDestinations', 'More destinations')}>
            {cards.slice(CARDS_MAX).map((c) => (
              <li key={c.key}>
                <Link to={c.href} title={c.title} className={styles.textLink}>{c.name}</Link>
              </li>
            ))}
          </ul>
        )}

        {!busy && !error && cards.length > CARDS_SHOWN && (
          <div className={styles.moreRow}>
            <button
              type="button"
              className={styles.moreBtn}
              aria-expanded={allCards}
              aria-controls={gridId}
              onClick={() => setAllCards((v) => !v)}
            >
              {allCards
                ? t('holidayType:fewerCards', 'Show less')
                : t('holidayType:moreCards', 'Show more')}
            </button>
          </div>
        )}

        {authored?.content && <SeoContent text={authored.content} className={styles.seoContent} />}
      </div>
    </div>
  );
}
