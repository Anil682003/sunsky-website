import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './StaticPage.module.css';
import { useStaticPages } from '../../api';
import { parseBlocks } from '../../utils/richText';
import { navHeightPx } from '../../utils/navHeight';
import { slugifyHeading, resolveStaticPage, resolveAnchor } from './staticPageRouting';
import RichText from '../../components/RichText/RichText';
import DocumentCard from '../../components/DocumentCard/DocumentCard';
import { sectionDocuments } from './sectionDocuments';
import { isCookiePolicySection, splitAtCookieOverview } from './cookieSection';
import CookieOverview from '../../components/CookieOverview/CookieOverview';

// The CMS stores body/intro/bullets as PLAIN TEXT — blank lines separate
// paragraphs, and a few markers add bullets, bold and highlight. RichText turns
// that into a fixed set of React elements; nothing here ever becomes HTML.

const bySortOrder = (a, b) =>
  (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0) ||
  String(a?.title ?? '').localeCompare(String(b?.title ?? ''));

/**
 * One FAQ row. The panel animates on max-height measured from the content,
 * rather than the grid-template-rows 0fr→1fr trick: that resolves to 0px here
 * whenever a transition is attached, collapsing the answer. The answer stays
 * in the DOM while closed so in-page search still finds it.
 */
function FaqItem({ item, isOpen, onToggle, idBase }) {
  const innerRef = useRef(null);
  const [maxHeight, setMaxHeight] = useState(0);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return undefined;
    const measure = () => setMaxHeight(el.scrollHeight);
    measure();
    // Re-measure if the answer reflows (font load, resize).
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [item]);

  const panelId = `${idBase}-a`;
  const btnId = `${idBase}-q`;

  return (
    <div className={`${styles.faqItem} ${isOpen ? styles.faqItemOpen : ''}`}>
      <h3 className={styles.faqHeading}>
        <button
          type="button"
          id={btnId}
          className={styles.faqQ}
          aria-expanded={isOpen}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className={styles.faqQText}>{item.q}</span>
          <span className={styles.faqIcon} aria-hidden="true">
            <span className={styles.faqIconBar} />
            <span className={`${styles.faqIconBar} ${styles.faqIconBarV}`} />
          </span>
        </button>
      </h3>
      <div
        id={panelId}
        role="region"
        aria-labelledby={btnId}
        className={styles.faqPanel}
        style={{ maxHeight: isOpen ? maxHeight : 0 }}
      >
        <div ref={innerRef} className={styles.faqPanelInner}>
          <div className={styles.faqA}>
            <RichText text={item.a} />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * FAQ accordion. One question open at a time — with a dozen questions, letting
 * them all stack open just recreates the wall of text this replaces.
 */
function Faq({ items, sectionId }) {
  const [openIdx, setOpenIdx] = useState(null);

  return (
    <div className={styles.faq}>
      {items.map((item, i) => (
        <FaqItem
          key={i}
          item={item}
          idBase={`${sectionId}-${i}`}
          isOpen={openIdx === i}
          onToggle={() => setOpenIdx(openIdx === i ? null : i)}
        />
      ))}
    </div>
  );
}

export default function StaticPage() {
  // 'common' rather than a namespace of its own: these are ten strings, and most of them
  // (Home, the breadcrumb label) are the same words the rest of the site already uses.
  const { t } = useTranslation('common');
  const { slug } = useParams();
  const { data, loading, error } = useStaticPages();

  const pages  = useMemo(() => data?.pages  ?? [], [data]);
  const groups = useMemo(() => data?.groups ?? [], [data]);

  // A page answers on its current slug and on every slug it used to have.
  //
  // The slug IS the public URL, so renaming a page in the CMS broke every link
  // written before the rename: the footer links are separate hand written
  // strings, so /p/about-sunsky kept pointing at an address that no longer
  // existed and the visitor got "we couldn't find that page". Search results
  // and any link in a sent email broke the same way. The CMS now remembers the
  // old slugs, so those links resolve here instead of dying.
  // resolveStaticPage also forgives a slug that was guessed from a link label
  // rather than copied from the page, which is how these addresses get written.
  const resolved = useMemo(() => resolveStaticPage(pages, slug), [pages, slug]);
  const page = resolved?.page ?? null;
  const group = useMemo(
    () => (page ? groups.find((g) => g?.groupKey === page.groupKey) ?? null : null),
    [groups, page]
  );

  // Arrived on an old slug: show the page, then quietly correct the address so
  // what the visitor copies, bookmarks or shares is the URL that will keep
  // working. Replace rather than push, so Back still leaves the page instead of
  // bouncing between the two spellings.
  const navigate = useNavigate();
  const location = useLocation();
  useEffect(() => {
    if (!page) return;
    // An address that named a SECTION carries the anchor with it, so the visitor
    // lands on the paragraph they asked for rather than at the page top.
    const want = resolved?.anchor ? `#${resolved.anchor}` : location.hash || '';
    if (page.slug === slug && want === (location.hash || '')) return;
    navigate(`/p/${page.slug}${want}`, { replace: true });
  }, [page, resolved, slug, navigate, location.hash]);

  // Sibling pages — kept for the "More information" links under the index.
  const siblings = useMemo(
    () => (page ? pages.filter((p) => p?.groupKey === page.groupKey).sort(bySortOrder) : []),
    [pages, page]
  );

  // The sidebar is a table of contents for THIS page: one entry per section,
  // anchored to it. Headings come from the CMS, so ids are derived from them
  // and de-duplicated in case two sections share a heading.
  const sectionIndex = useMemo(() => {
    const seen = new Map();
    return (Array.isArray(page?.sections) ? page.sections : [])
      .filter((s) => s?.heading)
      .map((s) => {
        const base = slugifyHeading(s.heading);
        const n = (seen.get(base) ?? 0) + 1;
        seen.set(base, n);
        return { id: n > 1 ? `${base}-${n}` : base, heading: s.heading };
      });
  }, [page]);

  // Which section the reader is in, so the index can mark it. Plain scroll maths
  // rather than IntersectionObserver: "the last heading that has passed the
  // navbar" is exactly the rule we want, and a rootMargin band leaves no entry
  // marked whenever a long section spans the whole viewport.
  const [activeId, setActiveId] = useState(null);
  useEffect(() => {
    if (!sectionIndex.length) return undefined;

    // The bar's own height plus 60px of lead-in, so a section counts as "current" a little
    // before its heading reaches the bar. Read from the stylesheet rather than retyped:
    // --nav-h is the one place the navbar's height is stated. It is a calc of the bar and the
    // announcement strip now, which parseFloat cannot read, so navHeightPx adds the two parts.
    const navH = navHeightPx(78);
    const NAV_OFFSET = navH + 60;
    const pick = () => {
      let current = sectionIndex[0]?.id ?? null;
      for (const { id } of sectionIndex) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= NAV_OFFSET) current = id;
        else break;
      }
      // At the very bottom the last section may never reach the offset.
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom) current = sectionIndex[sectionIndex.length - 1].id;
      setActiveId(current);
    };

    pick();
    window.addEventListener('scroll', pick, { passive: true });
    window.addEventListener('resize', pick);
    return () => {
      window.removeEventListener('scroll', pick);
      window.removeEventListener('resize', pick);
    };
  }, [sectionIndex]);

  // Deep link from the footer (/p/about-sunsky#secure-online-payments).
  // The content only exists once the fetch resolves, and the layout keeps
  // settling after that as images and fonts land — so re-assert the scroll a
  // few times rather than firing once and hoping it stuck.
  const { hash } = location;
  useEffect(() => {
    // Matched against the page's own sections rather than handed straight to
    // getElementById: the anchor is hand-typed in the CMS and differs from the
    // heading's id by a capital letter often enough that three of the live
    // footer's links were silently landing at the top of the page.
    const id = resolveAnchor(hash, sectionIndex);
    if (!id) return undefined;

    let cancelled = false;
    const timers = [];
    // index.css sets `html { scroll-behavior: smooth }`, and scrollIntoView's
    // 'auto' defers to that — so the jump animates, and the animation is
    // aborted as the page reflows. Force it off for the jump, as ScrollToTop
    // does for the same reason.
    const jump = () => {
      if (cancelled) return;
      const el = document.getElementById(id);
      if (!el) return;
      const html = document.documentElement;
      const previous = html.style.scrollBehavior;
      html.style.scrollBehavior = 'auto';
      el.scrollIntoView({ block: 'start' });
      html.style.scrollBehavior = previous;
    };

    // Land immediately, then correct for any reflow that follows.
    jump();
    [60, 220, 600].forEach((ms) => timers.push(setTimeout(jump, ms)));

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [hash, sectionIndex]);

  // Tab title / meta description come from the CMS when filled in. Restored on
  // unmount so the next route does not inherit this page's SEO copy.
  useEffect(() => {
    if (!page) return undefined;
    const previousTitle = document.title;
    document.title = page.seoTitle || page.title || 'Sunsky Holidays';

    const meta = document.querySelector('meta[name="description"]');
    const previousDesc = meta?.getAttribute('content') ?? null;
    if (meta && page.seoDescription) meta.setAttribute('content', page.seoDescription);

    return () => {
      document.title = previousTitle;
      if (meta && previousDesc !== null) meta.setAttribute('content', previousDesc);
    };
  }, [page]);

  const sections = Array.isArray(page?.sections) ? page.sections : [];
  const intro    = parseBlocks(page?.intro);

  // Document chrome: a reference code and a reading estimate, in keeping with
  // the boarding-pass language the rest of the site uses.
  const docCode = useMemo(() => {
    const initials = String(page?.title ?? '')
      .split(/\s+/)
      .map((w) => w[0])
      .filter((c) => /[A-Za-z]/.test(c ?? ''))
      .join('')
      .slice(0, 3)
      .toUpperCase();
    return `SSK · ${initials || 'DOC'} · ${String(page?.sortOrder ?? 0).padStart(2, '0')}`;
  }, [page]);

  const readingMinutes = useMemo(() => {
    const words = [page?.intro, ...sections.flatMap((s) => [s?.heading, s?.body, ...(s?.bullets ?? [])])]
      .join(' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.max(1, Math.round(words / 200));
  }, [page, sections]);

  // How far through the article the reader is (0–1), for the top progress bar.
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!page) return undefined;
    const update = () => {
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [page]);

  // ── Loading ─────────────────────────────────────────────────────────────
  if (loading && !data) {
    return (
      <div className={styles.page}>
        <header className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={`${styles.sk} ${styles.skCrumbs}`} />
            <div className={`${styles.sk} ${styles.skTitle}`} />
            <div className={`${styles.sk} ${styles.skLede}`} />
          </div>
        </header>

        <div className={styles.body}>
          <div className={`${styles.sk} ${styles.skSidebar}`} />
          <div className={styles.skContent}>
            {[92, 78, 88, 40, 84, 70, 90, 62].map((w, i) => (
              <div key={i} className={`${styles.sk} ${styles.skLine}`} style={{ width: `${w}%` }} />
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ── Unknown slug (or the list failed to load) ───────────────────────────
  if (!page) {
    return (
      <div className={styles.page}>
        <header className={styles.hero}>
          <div className={styles.heroInner}>
            <nav className={styles.crumbs} aria-label={t('staticPage.breadcrumb', 'Breadcrumb')}>
              <Link to="/" className={styles.crumbLink}>{t('nav.home', 'Home')}</Link>
              <span className={styles.crumbSep} aria-hidden="true">/</span>
              <span className={styles.crumbCurrent}>{t('staticPage.notFound', 'Page not found')}</span>
            </nav>
            <h1 className={styles.title}>{t('staticPage.notFoundTitle', 'We couldn’t find that page')}</h1>
            <p className={styles.lede}>
              {error
                ? t('staticPage.loadFailed', 'Our information pages didn’t load just now. Please try again in a moment.')
                : t('staticPage.notFoundBody', 'The page you were looking for has moved or no longer exists.')}
            </p>
          </div>
        </header>

        <div className={styles.missing}>
          <Link to="/" className={styles.cta}>
            {t('actions.backToHome', 'Back to home')}
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
          </Link>
        </div>
      </div>
    );
  }

  // ── The page ────────────────────────────────────────────────────────────
  return (
    <div className={styles.page}>
      {/* Reading progress — these pages are long, and it doubles as the only
          moving element on an otherwise deliberately still page. */}
      <div className={styles.progressTrack} aria-hidden="true">
        <span className={styles.progressBar} style={{ transform: `scaleX(${progress})` }} />
      </div>

      <header className={styles.hero}>
        <span className={styles.heroGlow} aria-hidden="true" />
        <span className={styles.heroGrid} aria-hidden="true" />
        <svg className={styles.heroRoute} viewBox="0 0 720 150" fill="none" aria-hidden="true" focusable="false">
          <path d="M8 128 C 180 118, 300 40, 520 52 C 610 57, 668 40, 712 22"
                stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 8" strokeLinecap="round" />
          <circle cx="8" cy="128" r="3.2" fill="currentColor" />
          <circle cx="520" cy="52" r="3.2" fill="currentColor" />
          <g transform="translate(700 14) rotate(-16)">
            <path d="M2.5 12.4 21 4l-6.6 17-2.7-7.1-9.2-1.5z" fill="currentColor" />
          </g>
        </svg>

        <div className={styles.heroInner}>
          <nav className={styles.crumbs} aria-label={t('staticPage.breadcrumb', 'Breadcrumb')}>
            <Link to="/" className={styles.crumbLink}>{t('nav.home', 'Home')}</Link>
            {group?.title && (
              <>
                <span className={styles.crumbSep} aria-hidden="true">/</span>
                <span className={styles.crumbGroup}>{group.title}</span>
              </>
            )}
            <span className={styles.crumbSep} aria-hidden="true">/</span>
            <span className={styles.crumbCurrent}>{page.title}</span>
          </nav>

          <div className={styles.heroTag}>
            <span className={styles.heroTagDot} aria-hidden="true" />
            {group?.title || t('staticPage.information', 'Information')}
          </div>

          <h1 className={styles.title}>{page.title}</h1>
          {page.subtitle && <p className={styles.lede}>{page.subtitle}</p>}

          <div className={styles.heroMeta} aria-hidden="true">
            <span className={styles.metaItem}>
              {sectionIndex.length} {sectionIndex.length === 1 ? 'section' : 'sections'}
            </span>
            <span className={styles.metaDot} />
            <span className={styles.metaItem}>{readingMinutes} min read</span>
            <span className={styles.metaSpacer} />
            <span className={styles.metaCode}>{docCode}</span>
          </div>
        </div>
      </header>

      <div className={styles.body}>
        {sectionIndex.length > 1 && (
          <nav className={styles.sidebar} aria-label={t('staticPage.onThisPageAria', { title: page.title, defaultValue: 'On this page: {{title}}' })}>
            <div className={styles.sidebarCard}>
              <p className={styles.sidebarLabel}>
                <span className={styles.sidebarLabelRule} aria-hidden="true" />
                {t('staticPage.onThisPage', 'On this page')}
              </p>
              <ul className={styles.sidebarList}>
                {sectionIndex.map(({ id, heading }, i) => {
                  const isActive = activeId === id;
                  return (
                    <li key={id}>
                      <a
                        href={`#${id}`}
                        className={`${styles.sidebarLink} ${isActive ? styles.sidebarLinkActive : ''}`}
                        aria-current={isActive ? 'true' : undefined}
                        data-num={String(i + 1).padStart(2, '0')}
                        onClick={(e) => {
                          // Scroll smoothly and put the anchor in the URL so the
                          // section stays shareable, without a full navigation.
                          e.preventDefault();
                          const el = document.getElementById(id);
                          if (!el) return;
                          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                          window.history.replaceState(null, '', `#${id}`);
                        }}
                      >
                        {heading}
                      </a>
                    </li>
                  );
                })}
              </ul>

              {siblings.length > 1 && (
                <div className={styles.sidebarMore}>
                  <p className={styles.sidebarLabel}>{t('staticPage.moreInformation', 'More information')}</p>
                  <ul className={styles.sidebarList}>
                    {siblings
                      .filter((s) => s.slug !== page.slug)
                      .map((s) => (
                        <li key={s.id ?? s.slug}>
                          <Link to={`/p/${s.slug}`} className={styles.sidebarLink}>
                            {s.title}
                          </Link>
                        </li>
                      ))}
                  </ul>
                </div>
              )}
            </div>
          </nav>
        )}

        <article className={`${styles.content} ${sectionIndex.length > 1 ? '' : styles.contentWide}`}>
          {intro.length > 0 && (
            <div className={styles.intro}>
              <RichText text={page?.intro} />
            </div>
          )}

          {sections.map((section, i) => {
            const bullets = Array.isArray(section?.bullets)
              ? section.bullets.filter((b) => String(b ?? '').trim())
              : [];

            // Same id the index and the footer anchors use.
            const nth = sections.slice(0, i).filter((s) => s?.heading).length;
            const headingId = section?.heading ? sectionIndex[nth]?.id : undefined;

            // The Cookiebeleid carries the cookie table from code, inside its own text.
            const cookieParts = isCookiePolicySection(section) ? splitAtCookieOverview(section?.body) : null;

            const faqItems =
              section?.type === 'faq' && Array.isArray(section.items)
                ? section.items.filter((it) => it?.q)
                : [];

            return (
              <section key={i} className={styles.section}>
                {section?.heading && (
                  <div className={styles.headingRow}>
                    <span className={styles.headingNum} aria-hidden="true">
                      {String(nth + 1).padStart(2, '0')}
                    </span>
                    <h2 id={headingId} className={styles.heading}>{section.heading}</h2>
                  </div>
                )}
                {cookieParts ? (
                  <>
                    <RichText text={cookieParts.before} paraClass={styles.para} listClass={styles.inlineList} />
                    <CookieOverview />
                    {cookieParts.after && (
                      <RichText text={cookieParts.after} paraClass={styles.para} listClass={styles.inlineList} />
                    )}
                  </>
                ) : (
                  <RichText text={section?.body} paraClass={styles.para} listClass={styles.inlineList} />
                )}
                {bullets.length > 0 && (
                  <ul className={styles.bullets}>
                    {bullets.map((b, j) => <li key={j}>{b}</li>)}
                  </ul>
                )}
                {sectionDocuments(section).map((doc, j) => (
                  <DocumentCard key={j} url={doc.url} name={doc.name} size={doc.size} label={doc.label} />
                ))}
                {faqItems.length > 0 && (
                  <Faq items={faqItems} sectionId={headingId ?? `faq-${i}`} />
                )}
              </section>
            );
          })}

          {/* Ticket-stub sign-off, matching the boarding-pass motif used
              elsewhere on the site. */}
          <div className={styles.docFoot} aria-hidden="true">
            <span className={styles.docFootCode}>{docCode}</span>
            <span className={styles.docFootRule} />
            <span className={styles.docFootBarcode} />
          </div>

          {intro.length === 0 && sections.length === 0 && (
            <p className={styles.para}>{t('staticPage.empty', 'This page is being written. Please check back soon.')}</p>
          )}
        </article>
      </div>
    </div>
  );
}
