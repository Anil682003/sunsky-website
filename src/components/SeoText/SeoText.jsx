import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SeoContent from '../SeoContent/SeoContent';
import styles from './SeoText.module.css';

/**
 * The SEO text of a landing page on the results page (Levent, 10–11 Dec 2026), kept compact so
 * the hotels show at once: the intro, always shown, with Read more right below it; the whole
 * main content closed until Read more is clicked (no preview).
 *
 * Closed, the main content stays in the page, only hidden, and the server sends all of it in
 * the HTML, so Google reads it without a click and opening it needs no request. Nothing at all
 * when no text was written; no button when there is no main content.
 */
export default function SeoText({ intro, content }) {
  const { t } = useTranslation('common');
  const id = useId();
  const [open, setOpen] = useState(false);

  const hasIntro = !!String(intro ?? '').trim();
  const hasContent = !!String(content ?? '').trim();
  if (!hasIntro && !hasContent) return null;

  return (
    <section className={styles.seo}>
      {hasIntro && <p className={styles.intro}>{intro}</p>}
      {hasContent && (
        <>
          <button
            type="button"
            className={styles.toggle}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? t('seoText.readLess', 'Read less') : t('seoText.readMore', 'Read more')}
          </button>
          <div id={id} className={styles.body} hidden={!open}>
            <SeoContent text={content} className={styles.article} />
          </div>
        </>
      )}
    </section>
  );
}
