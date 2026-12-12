import Hero from '../Home/sections/Hero';
import SeoContent from '../../components/SeoContent/SeoContent';
import styles from './SeoLanding.module.css';

/**
 * A campaign page (SEO type CUSTOM_LANDING_PAGE, CMS "Campaign page") at its own slug.
 *
 * 03H.6 /vliegtickets: search form "Flights only" = the homepage hero on its Flights Only search,
 * under the page's H1 and intro, then the page's main text. No prices until the visitor searches;
 * the search opens the existing /flights page. /autovakanties (03H.11) adds its own form here.
 * Without a form the page is its text alone.
 */
const CAMPAIGN_FLIGHTS = 'FLIGHTS';

const campaignForm = (page) => String(page?.search?.themeCode || '').trim().toUpperCase();

export default function CampaignPage({ page }) {
  const content = page.content
    ? <div className={styles.page}><SeoContent text={page.content} className={styles.body} /></div>
    : null;

  if (campaignForm(page) === CAMPAIGN_FLIGHTS) {
    return (
      <>
        <Hero flightsOnly heading={page.h1} intro={page.intro} />
        {content}
      </>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.h1}>{page.h1}</h1>
        {page.intro && <p className={styles.intro}>{page.intro}</p>}
      </header>
      {page.content && <SeoContent text={page.content} className={styles.body} />}
    </div>
  );
}
