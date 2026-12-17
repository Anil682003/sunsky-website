import { lazy, Suspense } from 'react';
import Hero from '../Home/sections/Hero';
import SeoContent from '../../components/SeoContent/SeoContent';
import { campaignHotelQuery, campaignLastMinuteAiQuery, campaignFlightHotelQuery } from '../../utils/landingQuery';
import styles from './SeoLanding.module.css';

const Results = lazy(() => import('../Results/Results'));

/**
 * A campaign page (SEO type CUSTOM_LANDING_PAGE, CMS "Campaign page") at its own slug.
 *
 * 03H.6 /vliegtickets: search form "Flights only" = the homepage hero on its Flights Only search,
 * under the page's H1 and intro, then the page's main text. No prices until the visitor searches;
 * the search opens the existing /flights page. /autovakanties (03H.11) adds its own form here.
 * Without a form the page is its text alone.
 */
const CAMPAIGN_FLIGHTS = 'FLIGHTS';
/**
 * 04B.6 Hotel Only (Levent, 13 Dec 2026): the existing results page on Hotel Only, for the page's
 * destination or country when it names one, with the page's H1, intro and text in it, as on the
 * holiday-type landing pages (/zonvakanties/turkije).
 */
const CAMPAIGN_HOTELS = 'HOTELS';
/**
 * Last Minute All Inclusive (Levent, 16 Dec 2026: /last-minute-all-inclusive): the results page with
 * the Last Minute window as its default (not a restriction: the traveller's own dates win) and the
 * All Inclusive filter ticked, with the page's H1, intro and text in it.
 */
const CAMPAIGN_LAST_MINUTE_AI = 'LAST_MINUTE_AI';
/**
 * Flight + Hotel (06R.07, Levent 17 Dec 2026: /vakanties-vanaf-dusseldorf): the existing Flight +
 * Hotel results with the page's departure airports preselected (the visitor can change them), for
 * the page's destination or country when it names one, with the page's H1, intro and text in it.
 */
const CAMPAIGN_FLIGHT_HOTEL = 'FLIGHT_HOTEL';

const campaignForm = (page) => String(page?.search?.themeCode || '').trim().toUpperCase();

export default function CampaignPage({ page }) {
  const content = page.content
    ? <div className={styles.page}><SeoContent text={page.content} className={styles.body} /></div>
    : null;

  if (campaignForm(page) === CAMPAIGN_HOTELS) {
    return (
      <Suspense fallback={<div className={styles.page} />}>
        <Results baseQuery={campaignHotelQuery(page)} seo={page} />
      </Suspense>
    );
  }

  if (campaignForm(page) === CAMPAIGN_LAST_MINUTE_AI) {
    return (
      <Suspense fallback={<div className={styles.page} />}>
        <Results baseQuery={campaignLastMinuteAiQuery(page)} seo={page} />
      </Suspense>
    );
  }

  if (campaignForm(page) === CAMPAIGN_FLIGHT_HOTEL) {
    return (
      <Suspense fallback={<div className={styles.page} />}>
        <Results baseQuery={campaignFlightHotelQuery(page)} seo={page} />
      </Suspense>
    );
  }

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
