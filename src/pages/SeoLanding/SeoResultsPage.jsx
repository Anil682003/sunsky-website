import { lazy, Suspense, useEffect, useState } from 'react';
import useHolidayTypeSearch from '../HolidayType/useHolidayTypeSearch';
import { landingTypeSlug, landingBaseQuery } from '../../utils/landingQuery';
import styles from './SeoLanding.module.css';

const Results = lazy(() => import('../Results/Results'));

const Skeleton = () => (
  <div className={`${styles.page} route-loading`} aria-busy="true">
    <div className={styles.skelCrumb} />
    <div className={styles.skelTitle} />
    <div className={styles.skelText} />
  </div>
);

/**
 * The results page for an SEO landing page. Its search is fixed once the holiday type has
 * answered (or after a few seconds without an answer, so a slow call never holds the page), so
 * the results never search twice. Mounted per page (a `key` on the path in SeoLanding).
 */
export default function SeoResultsPage({ page }) {
  const typeSlug = landingTypeSlug(page);
  const { ready, searchLinkFor } = useHolidayTypeSearch(typeSlug);
  const [waited, setWaited] = useState(false);
  const [base, setBase] = useState(null);

  useEffect(() => {
    const id = setTimeout(() => setWaited(true), 4000);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    if (base != null || !(ready || waited)) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fixed once, see above
    setBase(landingBaseQuery(page, typeSlug ? searchLinkFor : null) ?? '');
  }, [base, ready, waited, page, typeSlug, searchLinkFor]);

  if (base == null) return <Skeleton />;
  return (
    <Suspense fallback={<Skeleton />}>
      <Results baseQuery={base || null} seo={page} />
    </Suspense>
  );
}
