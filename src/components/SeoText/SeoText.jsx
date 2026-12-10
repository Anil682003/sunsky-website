import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SeoContent from '../SeoContent/SeoContent';
import styles from './SeoText.module.css';

/**
 * The SEO text of a landing page on the results page (Levent, 10 Dec 2026): the intro, always
 * shown, and the main content folded to a few lines with Read more / Read less.
 *
 * Folded with CSS only: the whole text is in the page (and in the HTML the server sends), so
 * Google reads all of it without a click, and opening it needs no request. The button shows
 * only when the text is longer than the fold. Nothing at all when no text was written.
 */
export default function SeoText({ intro, content }) {
  const { t } = useTranslation('common');
  const id = useId();
  const bodyRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(true);

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || open) return;
    setLong(el.scrollHeight > el.clientHeight + 2);
  }, [content, open]);

  const hasIntro = !!String(intro ?? '').trim();
  const hasContent = !!String(content ?? '').trim();
  if (!hasIntro && !hasContent) return null;

  return (
    <section className={styles.seo}>
      {hasIntro && <p className={styles.intro}>{intro}</p>}
      {hasContent && (
        <>
          <div
            id={id}
            ref={bodyRef}
            className={`${styles.body} ${!open && long ? styles.folded : ''}`}
          >
            <SeoContent text={content} className={styles.article} />
          </div>
          {long && (
            <button
              type="button"
              className={styles.toggle}
              aria-expanded={open}
              aria-controls={id}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? t('seoText.readLess', 'Read less') : t('seoText.readMore', 'Read more')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
