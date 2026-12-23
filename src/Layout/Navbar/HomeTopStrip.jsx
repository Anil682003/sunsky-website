import { useEffect, useLayoutEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import styles from './HomeTopStrip.module.css';
import { pick, headerLink, newTabProps, announcementKey } from '../../utils/siteHeader';
import TrustpilotRating from '../../components/Trustpilot/TrustpilotRating';
import TrustpilotBadge from '../../components/Trustpilot/TrustpilotBadge';
import LanguageSwitch from '../../components/LanguageSwitch/LanguageSwitch';
import { stripColourStyle } from './stripColour';
import { readDismissed, writeDismissed } from './dismissedAnnouncement';

// The top strip of every page (the client's header design, Oct 2026): the Trustpilot rating on
// the left, the CMS announcement in the middle, the language switch on the right, on brand blue.
//
// It keeps AnnouncementBar's contract: its height is published as --announce-h on <html>, and
// --nav-h (which every page clears) is the bar plus that. Unlike the announcement strip it shows
// whenever it has anything to carry, not only while an announcement is live, because the rating
// and the language switch live here now. When the CMS lets the announcement be dismissed it has
// a close button; closing hides the announcement only (remembered per announcement), the rating
// and the language switch stay. On a phone it shrinks back to the plain announcement line (the
// rating has no room, the language switch is in the menu), so there closing removes the strip.
const PHONE_QUERY = '(max-width: 900px)';
const STRIP_H = 54;
// Two lines of announcement on a phone (HomeTopStrip.module.css clamps it there), so the band
// is taller than the single line it used to hold. Still a constant: the height never depends on
// how long the editor's sentence is, which is what --announce-h promises every page.
const PHONE_H = 52;

const isPhone = () => (typeof window.matchMedia === 'function' ? window.matchMedia(PHONE_QUERY).matches : false);

// `loading`: the header CMS has not answered. The band keeps its place on a wide screen, so the bar
// does not jump, and carries only the language switch.
export default function HomeTopStrip({ announcement, trustpilot, language, loading = false }) {
  const { t, i18n } = useTranslation('common');
  const lang = i18n.resolvedLanguage || i18n.language;
  const [phone, setPhone] = useState(isPhone);
  const [dismissedKey, setDismissedKey] = useState(readDismissed);
  const key = announcementKey(announcement);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const shows = (showOn) => (phone ? showOn !== 'desktop' : showOn !== 'mobile');
  const announceHere = Boolean(announcement?.live) && shows(announcement.showOn) && dismissedKey !== key;
  const trustHere = !phone && trustpilot?.enabled && shows(trustpilot.showOn);
  const langHere = !phone && language?.enabled && shows(language.showOn);
  const height = phone ? (announceHere ? PHONE_H : 0) : (announceHere || trustHere || langHere || loading ? STRIP_H : 0);

  // Layout, not effect: the bar must move in the same frame the strip appears.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--announce-h', `${height}px`);
    return () => root.style.removeProperty('--announce-h');
  }, [height]);

  if (!height) return null;

  const message = announceHere ? pick(announcement.text, lang) : '';
  const linkLabel = announceHere ? pick(announcement.linkLabel, lang) : '';
  const link = announceHere ? headerLink(announcement.link, announcement.newTab) : null;
  const go = (content, className) => {
    if (!link) return content;
    return link.router
      ? <Link to={link.href} className={className}>{content}</Link>
      : <a href={link.href} className={className} {...newTabProps(link.newTab)}>{content}</a>;
  };
  const dismiss = () => {
    setDismissedKey(key);
    writeDismissed(key);
  };

  return (
    <div
      className={`${styles.strip} ${styles[announcement?.tone] || styles.blue}`}
      role="region"
      aria-label={announceHere ? t('nav.announcement', 'Announcement') : t('nav.topStrip', 'Reviews and language')}
      data-tone={announcement?.tone || 'blue'}
      style={stripColourStyle(announcement)}
    >
      <div className={styles.inner}>
        {trustHere && (
          <div className={styles.left}>
            {trustpilot.score
              ? <TrustpilotRating score={trustpilot.score} tone="onDark" />
              : <TrustpilotBadge />}
            <span className={styles.divider} aria-hidden="true" />
          </div>
        )}

        <p className={styles.center} title={message || undefined}>
          {announceHere && (linkLabel && link ? (
            <>
              <span className={styles.text}>{message}</span>
              {go(
                <>
                  {linkLabel}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6" /></svg>
                </>,
                styles.pill,
              )}
            </>
          ) : go(<span className={styles.text}>{message}</span>, styles.textLink))}
          {announceHere && announcement.dismissible && (
            <button
              type="button"
              className={styles.close}
              onClick={dismiss}
              aria-label={t('nav.dismissAnnouncement', 'Close announcement')}
              title={t('nav.dismissAnnouncement', 'Close announcement')}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12" /></svg>
            </button>
          )}
        </p>

        {langHere && (
          <div className={styles.right}>
            <LanguageSwitch tone="onDark" />
          </div>
        )}
      </div>
    </div>
  );
}
