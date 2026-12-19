import { useEffect, useState, useMemo } from 'react';
import { breadcrumbJsonLd as buildBreadcrumbJsonLd } from './breadcrumbJsonLd';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axiosInstance from '../../services/axiosInstance';
import { ENDPOINTS } from '../../api/endpoints';
import styles from './SeoLanding.module.css';
import { SeoHotelCodeContext, SeoHotelPageContext } from './seoHotelCode';
import HotelDetail from '../HotelDetail/HotelDetail';
import SeoOffers from './SeoOffers';
import HolidayType from '../HolidayType/HolidayType';
import SeoContent from '../../components/SeoContent/SeoContent';
import SeoResultsPage from './SeoResultsPage';
import CampaignPage from './CampaignPage';
import { RESULTS_PAGE_TYPES } from '../../utils/landingQuery';
import { SITE_DOMAINS, siteForHost } from '../../utils/siteDomain';

/**
 * A permanent SEO page: /zonvakanties/turkije/antalya and the rest of the §5 architecture.
 *
 * THIS COMPONENT OWNS NO SEO RULES. It asks the backend what this path is and renders the
 * answer. The title, description, canonical URL, breadcrumbs and robots value all arrive
 * from `/website/seo/resolve`, which is the same endpoint `server/index.js` calls to write
 * those tags into the HTML before it leaves the server. One resolver, so a crawler and a
 * visitor are never shown different things.
 *
 * SEO Master §3: "SEO is a discovery and presentation layer only. It must never calculate
 * whether an offer is commercially valid." Nothing here prices or searches anything; the
 * call to action hands the entity to the existing Results page and that engine does the
 * work (§38: "These components must reuse the existing commercial engine").
 */
/**
 * The site's canonical origin: the domain's own (www.sunsky.be / www.sunsky.nl, siteDomain.js),
 * the same rule the server renders with (24 Nov 2026), so the two never disagree.
 *
 * NEVER `window.location.origin` as such, which is whatever hostname the visitor happened to use.
 * www.holidaybooking.be currently serves the same site as the apex, and building the
 * canonical from the current origin made every www page declare ITSELF canonical: the exact
 * duplicate-content split a canonical exists to resolve, and it silently overwrote the
 * correct apex canonical the server had already rendered into the HTML.
 *
 * Mirrors SITE_ORIGIN in server/index.js. Both are this site's own configuration and belong
 * in the same .env, so they move together.
 */
const SITE_ORIGIN = siteForHost(
  typeof window !== 'undefined' ? window.location.hostname : '',
  import.meta.env?.VITE_SITE_ORIGIN || SITE_DOMAINS.BE,
).origin;

export default function SeoLanding() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { t } = useTranslation('common');

  /**
   * The resolved path travels WITH the result, and "loading" is derived from it rather than
   * set at the top of the effect.
   *
   * Resetting state synchronously inside the effect costs an extra render and, worse, leaves
   * a tick where the previous page's content is on screen under the new URL. Comparing the
   * two is both cheaper and more honest: anything not resolved for the current path is, by
   * definition, still loading.
   */
  const [state, setState] = useState({ status: 'loading', page: null, path: null });
  const resolved = state.path === pathname;

  useEffect(() => {
    let live = true;

    axiosInstance.get(ENDPOINTS.seoResolve(pathname))
      .then(({ data }) => {
        if (!live) return;
        const page = data?.data;

        // §8 and §12: an old slug 301s to the current URL rather than serving a second one.
        // `replace` so Back does not bounce the visitor straight into the redirect again.
        if (page?.status === 'MOVED' && page.redirectTo) {
          navigate(page.redirectTo, { replace: true });
          return;
        }
        setState({ status: 'ok', page, path: pathname });
      })
      .catch((err) => {
        if (!live) return;
        // A 404 from the resolver means this is genuinely not an SEO page. Anything else is
        // an outage, and an outage must not be dressed up as a missing page.
        setState({
          status: err?.response?.status === 404 ? 'notfound' : 'error',
          page: null,
          path: pathname,
        });
      });

    return () => { live = false; };
  }, [pathname, navigate]);

  const page = resolved ? state.page : null;

  /**
   * Keep the document head right after an in-app navigation.
   *
   * The server already wrote these tags for the first load, which is what §12 requires and
   * what a crawler reads. But React Router moves between pages without a request, so without
   * this the tab title and the canonical would still describe the previous page.
   */
  useEffect(() => {
    if (!page || page.status !== 'OK') return;
    const prevTitle = document.title;
    if (page.title) document.title = page.title;

    const tags = [];
    const upsert = (selector, make) => {
      let el = document.head.querySelector(selector);
      if (!el) { el = make(); document.head.appendChild(el); tags.push(el); }
      return el;
    };

    if (page.metaDescription) {
      const m = upsert('meta[name="description"]', () => {
        const e = document.createElement('meta'); e.setAttribute('name', 'description'); return e;
      });
      m.setAttribute('content', page.metaDescription);
    }
    if (page.canonicalPath) {
      const l = upsert('link[rel="canonical"]', () => {
        const e = document.createElement('link'); e.setAttribute('rel', 'canonical'); return e;
      });
      l.setAttribute('href', `${SITE_ORIGIN}${page.canonicalPath}`);
    }
    if (page.robots && page.robots !== 'index,follow') {
      const r = upsert('meta[name="robots"]', () => {
        const e = document.createElement('meta'); e.setAttribute('name', 'robots'); return e;
      });
      r.setAttribute('content', page.robots);
    }

    return () => {
      document.title = prevTitle;
      // Only the tags this page added are removed. One it merely updated was put there by
      // the server for this same URL, so tearing it out would leave the page worse than it
      // was found.
      for (const el of tags) el.remove();
    };
  }, [page]);

  /**
   * Where the call to action goes.
   *
   * Navigation Addendum §6: an explicit commercial action creates or updates SearchContext
   * and opens Search Results. The most specific entity wins, because that is what the
   * visitor clicked on. Zone searches fall back to their destination: the results page
   * scopes by destination code, and a zone narrows within one.
   */
  const searchHref = useMemo(() => {
    const s = page?.search;
    if (!s) return '/results';
    const qs = new URLSearchParams();
    if (s.destinationCode) qs.set('destinations', s.destinationCode);
    else if (s.countryCode) qs.set('countries', s.countryCode);
    if (page?.h1) qs.set('destinationLabel', lastCrumbLabel(page) || page.h1);
    if (s.themeCode) qs.set('boards', s.themeCode);
    return `/results?${qs.toString()}`;
  }, [page]);

  if (!resolved || state.status === 'loading') {
    return (
      <div className={styles.page}>
        <div className={styles.skelCrumb} />
        <div className={styles.skelTitle} />
        <div className={styles.skelText} />
        <div className={styles.skelText} style={{ width: '72%' }} />
      </div>
    );
  }

  if (resolved && state.status === 'notfound') {
    return (
      <div className={styles.page}>
        <div className={styles.notFound}>
          <h1>{t('seo.notFoundTitle', 'Deze pagina bestaat niet')}</h1>
          <p>{t('seo.notFoundBody', 'De pagina die je zoekt is verplaatst of bestaat niet meer.')}</p>
          <Link to="/" className={styles.cta}>{t('seo.backHome', 'Terug naar de homepage')}</Link>
        </div>
      </div>
    );
  }

  /**
   * A hotel URL renders the REAL hotel page, not a summary of it.
   *
   * §8 allows exactly one canonical page per Hotelbeds code. Showing a thin landing page
   * here while the rich, bookable page lived at /hotel/:hotelCode would be two URLs for one
   * hotel, which is the duplicate that rule exists to prevent. So the readable URL is simply
   * a nicer address for the same page; the code comes down through context because the URL
   * carries a name slug, not a code.
   *
   * The head tags for it were already written server-side, so a crawler has the right title
   * whether or not this component ever runs.
   */
  if (page?.status === 'OK' && page.pageType === 'HOTEL' && page.search?.hotelCode) {
    return (
      <SeoHotelCodeContext.Provider value={page.search.hotelCode}>
        {/* The authored Intro and Main Content travel down with the code: this component
            has already resolved them, and the hotel page shows them in a block of their own
            (08.21.09 V1.0). Handing them over costs no second request. */}
        <SeoHotelPageContext.Provider value={page}>
          <HotelDetail />
        </SeoHotelPageContext.Provider>
      </SeoHotelCodeContext.Provider>
    );
  }

  /* The resolver did not answer (outage, not a 404). A one-segment path may be a holiday
     type's landing page, which worked without the SEO layer before 9 Dec 2026 and must keep
     doing so: show the destination cards without the SEO text rather than an error. Its own
     data call answers "no such type" with its normal empty state. */
  const segments = pathname.split('/').filter(Boolean);
  if (state.status === 'error' && segments.length === 1) {
    return <HolidayType slug={segments[0].toLowerCase()} />;
  }

  if (state.status === 'error' || !page) {
    // An outage is not a missing page. Say so, and offer the search, which does not depend
    // on this endpoint.
    return (
      <div className={styles.page}>
        <div className={styles.notFound}>
          <h1>{t('seo.errorTitle', 'Deze pagina is tijdelijk niet beschikbaar')}</h1>
          <p>{t('seo.errorBody', 'Probeer het zo opnieuw, of zoek direct naar een vakantie.')}</p>
          <Link to="/results" className={styles.cta}>{t('seo.searchCta', 'Bekijk vakanties')}</Link>
        </div>
      </div>
    );
  }

  /* A campaign page (/vliegtickets, 03H.6): its own search under its own heading. */
  if (page.pageType === 'CUSTOM_LANDING_PAGE') {
    return <CampaignPage page={page} />;
  }

  /* A holiday type's own page (/zonvakanties) IS its commercial landing page: the existing
     destination-card page, with this SEO page's H1, intro and main content in it (Levent,
     9 Dec 2026). The title, description and canonical above still come from this resolve. */
  if (page.pageType === 'HOLIDAY_TYPE') {
    return (
      <>
        <HolidayType slug={pathname.split('/').filter(Boolean)[0]?.toLowerCase()} seo={page} />
        {page.breadcrumbs?.length > 1 && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbJsonLd(page)) }}
          />
        )}
      </>
    );
  }

  /* A place's commercial page (/zonvakanties/turkije, /last-minute/turkije/antalya…) IS the
     existing results page: the search the holiday type's card opens, with this SEO page's H1,
     intro and main content in it (Levent, 10 Dec 2026). The head tags above still come from
     this resolve, and so does the trail. */
  if (RESULTS_PAGE_TYPES.has(page.pageType)) {
    return (
      <>
        <SeoResultsPage key={pathname} page={page} />
        {page.breadcrumbs?.length > 1 && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbJsonLd(page)) }}
          />
        )}
      </>
    );
  }

  const isGuide = page.pageType === 'TRAVEL_GUIDE';

  return (
    <div className={styles.page}>
      {/* §13: visible breadcrumbs matching the page hierarchy. */}
      {page.breadcrumbs?.length > 1 && (
        <nav className={styles.crumbs} aria-label="Kruimelpad">
          <ol>
            {page.breadcrumbs.map((c, i) => (
              <li key={`${c.label}-${i}`}>
                {c.path && i < page.breadcrumbs.length - 1
                  ? <Link to={c.path}>{c.label}</Link>
                  : <span aria-current={i === page.breadcrumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}
              </li>
            ))}
          </ol>
        </nav>
      )}

      <header className={styles.head}>
        {isGuide && page.guideCategory && (
          <span className={styles.kicker}>{page.guideCategory}</span>
        )}
        <h1 className={styles.h1}>{page.h1}</h1>
        {page.intro && <p className={styles.intro}>{page.intro}</p>}
        {/* No "book now" button at the top of an ARTICLE. A reader who has just arrived to
            find out the best time to visit has not decided anything yet, and §14's rule is
            that articles link to commercial pages, not that they open with an advert. The
            link sits at the end instead, where it has been earned. */}
        {!isGuide && (
          <Link to={searchHref} className={styles.cta}>
            {t('seo.viewHolidays', 'Bekijk vakanties')}
          </Link>
        )}
      </header>

      {page.heroImageUrl && (
        <img
          className={styles.hero}
          src={page.heroImageUrl}
          alt={page.heroImageAlt || ''}
          loading="lazy"
        />
      )}

      {/* Plain text: "## " lines become headings, the rest paragraphs (SeoContent). The CMS
          field carries no markup and there is no sanitiser in this project, so nothing is
          set as HTML. An article reads straight on; a commercial page shows it below the
          hotel cards (Levent, 9 Dec 2026). */}
      {isGuide && page.content && <SeoContent text={page.content} className={styles.body} />}

      {/* §38: the commercial block. Not on an article: §14 keeps a guide editorial and gives
          it one commercial link at the end, and a grid of priced hotel cards halfway through
          "when is the best time to visit" is an advert interrupting the thing the reader
          came for. */}
      {!isGuide && (
        <SeoOffers
          scope={page.search}
          heading={t('seo.offersHeadingPlace', 'Populaire hotels in {{place}}', {
            place: lastCrumbLabel(page) || page.h1,
          })}
        />
      )}

      {!isGuide && page.content && <SeoContent text={page.content} className={`${styles.body} ${styles.bodyAfter}`} />}

      {/* §14: "Articles should link to relevant commercial pages." At the END of an article,
          where a reader who has finished reading is actually ready to go and book. */}
      {isGuide && page.commercialTarget?.path && (
        <aside className={styles.targetCard}>
          <div>
            <span className={styles.targetKicker}>{t('seo.readyToBook', 'Klaar om te boeken?')}</span>
            <strong>{page.commercialTarget.label}</strong>
          </div>
          <Link to={page.commercialTarget.path} className={styles.cta}>
            {t('seo.viewHolidays', 'Bekijk vakanties')}
          </Link>
        </aside>
      )}

      {/* §14: "Commercial pages may show related Travel Guide articles." */}
      {page.relatedGuides?.length > 0 && (
        <section className={styles.related}>
          <h2>{t('seo.relatedReading', 'Lees ook')}</h2>
          <ul>
            {page.relatedGuides.map((g) => (
              <li key={g.path}>
                <Link to={g.path}>
                  <span className={styles.relatedTitle}>{g.title}</span>
                  {g.category && <span className={styles.relatedCat}>{g.category}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* §13 and §15: structured data for the breadcrumb trail. JSON.stringify does not escape
          `<`, so a CMS text containing "</script>" would end this tag and run as script: every
          `<` is written as its unicode escape (jsonLd below), as the server's own JSON-LD does (seo.js). */}
      {page.breadcrumbs?.length > 1 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbJsonLd(page)) }}
        />
      )}

      {/* §15: "Article for Travel Guide articles where appropriate." Only for articles, and
          only when there is real body text: marking an empty page as an Article claims
          content that is not there. Product/Offer/aggregateRating stay out of scope per §15. */}
      {isGuide && page.content && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(articleJsonLd(page)) }}
        />
      )}
    </div>
  );
}

/** JSON for a <script type="application/ld+json">: `<` escaped, so no value can close the tag. */
export const jsonLd = (data) => JSON.stringify(data).replace(/</g, '\\u003c');

const lastCrumbLabel = (page) => page?.breadcrumbs?.[page.breadcrumbs.length - 1]?.label || null;

/**
 * Article, for a Travel Guide (§15).
 *
 * `author` and `publisher` are the Organization, not a person: these are agency articles and
 * inventing a byline would be structured data that contradicts the page. Dates come from the
 * CMS row's own timestamps, so they move when the ARTICLE is edited and not when a price
 * changes, which is the distinction §12 draws for sitemap lastmod.
 */
function articleJsonLd(page) {
  const origin = SITE_ORIGIN;
  const org = { '@type': 'Organization', name: 'SUNSKY' };
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: page.h1,
    ...(page.metaDescription ? { description: page.metaDescription } : {}),
    ...(page.heroImageUrl ? { image: page.heroImageUrl } : {}),
    ...(page.publishedAt ? { datePublished: page.publishedAt } : {}),
    ...(page.updatedAt ? { dateModified: page.updatedAt } : {}),
    author: org,
    publisher: org,
    ...(page.canonicalPath
      ? { mainEntityOfPage: { '@type': 'WebPage', '@id': `${origin}${page.canonicalPath}` } }
      : {}),
  };
}

/** BreadcrumbList (§15): ./breadcrumbJsonLd.js, at this site's own domain. */
const breadcrumbJsonLd = (page) => buildBreadcrumbJsonLd(page, SITE_ORIGIN);
