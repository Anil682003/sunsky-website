import { Link } from 'react-router-dom';
import styles from './TrustBar.module.css';
import { useFooterConfig, useHomepageConfig } from '../../../api';
import { findLegalLink } from '../../../utils/legalLinks';
import { resolveCmsImageUrl } from '../../../utils/cmsImage';
import CmsLink from '../../../components/CmsLink/CmsLink';
import { useTranslation } from 'react-i18next';

// The CMS trust list holds four promises, then the two guarantee marks (insolvency cover, VVR).
const TRUST_MARK_OFFSET = 4;
const TRUST_MARK_COUNT = 2;

/**
 * The guarantee bar — the "trust balk" the agency asked for, sitting high on the page where a
 * traveller is still deciding whether this is a company to hand money to.
 *
 * It shows the marks and NOTHING ELSE about them. Everything a seal asserts is already printed
 * on the seal; anything this bar added on top would be the website making a financial-protection
 * claim of its own, which is not the website's to make. The one link goes to the agency's own
 * insurance page, resolved out of the footer CMS the same way the checkout resolves its legal
 * links, so renaming that page in the dashboard never leaves a dead end here.
 *
 * Each mark can also carry its own link to the body it represents, set in the dashboard on the
 * same trust row the homepage grid reads. Deliberately the SAME row rather than a second list:
 * the two surfaces show the same seal, and a mark that goes to VVR in one place and nowhere in
 * the other is the kind of difference nobody notices until a traveller reports it.
 */
export default function TrustBar() {
  const { t } = useTranslation('home');
  const { data: footer } = useFooterConfig();
  // Keyed on "protection", not "insurance": the agency's page is called "Financial Protection
  // and VVR Membership", while "insurance" matches their SEPARATE travel-and-cancellation
  // insurance page — a product the traveller buys, not the guarantee these marks stand for.
  const insuranceUrl = findLegalLink(footer, ['protection'], '/p/protection-insurance');

  // The marks are the CMS trust rows from TRUST_MARK_OFFSET on, shown with the picture uploaded there.
  // Nothing built in: until the CMS answers, or when no picture is uploaded, there is no bar.
  const { data: cmsConfig } = useHomepageConfig();
  const marks = (cmsConfig?.trustItems ?? [])
    .slice(TRUST_MARK_OFFSET, TRUST_MARK_OFFSET + TRUST_MARK_COUNT)
    .map((row, i) => ({
      key: i,
      src: resolveCmsImageUrl(row?.imageUrl),
      alt: row?.imageAlt || row?.title || '',
      url: row?.url || row?.link || '',
    }))
    .filter((m) => m.src);
  if (marks.length === 0) return null;

  return (
    <section className={styles.wrap} aria-labelledby="trustbar-title">
      <div className={styles.inner}>
        <div className={styles.lead}>
          <span className={styles.eyebrow} aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" />
            </svg>
            {t('trustBar.eyebrow', 'Guarantees')}
          </span>
          <h2 id="trustbar-title" className={styles.title}>
            {t('trustBar.titleLead', 'Your holiday is')}{' '}
            {t('trustBar.titleAccent', 'protected')}
          </h2>
        </div>

        <span className={styles.divider} aria-hidden="true" />

        <ul className={styles.marks}>
          {marks.map(({ key, src, alt, url }) => {
            return (
              <li key={key} className={styles.markItem}>
                <CmsLink
                  url={url}
                  className={styles.markLink}
                  title={
                    url && alt
                      ? t('trustBar.opensWebsite', {
                          name: alt,
                          defaultValue: '{{name}} (opens their website)',
                        })
                      : undefined
                  }
                >
                  <img className={styles.mark} src={src} alt={alt} loading="lazy" />
                </CmsLink>
              </li>
            );
          })}
        </ul>

        <Link className={styles.more} to={insuranceUrl}>
          {t('trustBar.howCovered', 'How you are covered')}
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </section>
  );
}
