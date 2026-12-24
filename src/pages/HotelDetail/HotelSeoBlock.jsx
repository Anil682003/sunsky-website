import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SeoContent from '../../components/SeoContent/SeoContent';

/**
 * The authored SEO text on the hotel page: one card under the Hotelbeds description and
 * photos, above "Hotel in het kort" (08.21.09 "Hotel SEO Content Display" V1.0).
 *
 * Intro Content is on screen, Main Content opens with "Meer lezen". BOTH ARE ALWAYS IN THE
 * DOM: the body is hidden with `hidden`, never built on the click, because §1 requires the
 * complete content in the page HTML with no interaction and no fetch of its own. A crawler
 * that never clicks reads every word and follows every link in it.
 *
 * Nothing here is written by the site. The heading, the paragraphs, the lists and the links
 * are the author's, rendered by the same Markdown renderer the SEO landing pages use
 * (SeoContent), so a hotel page and a destination page present the same text the same way.
 */
export default function HotelSeoBlock({ block, hotelName, icon }) {
  const { t } = useTranslation('hotelDetail');
  const [open, setOpen] = useState(false);
  const bodyId = useId();

  if (!block) return null;
  const { heading, intro, body } = block;

  /**
   * With no Intro there is nothing to preview, so a lone "Meer lezen" button would be a
   * control over blank space. The body is shown instead: §1 asks for one filled field to be
   * shown "without empty placeholders", and that is what showing it means here.
   */
  const collapsible = Boolean(intro && body);
  const bodyVisible = collapsible ? open : Boolean(body);

  return (
    <section className="hi-card hi-seo">
      <div className="hi-card-head">
        {/* The page's own info icon, passed in so this card's head is the About card's
            head and the two cannot drift apart. */}
        <div className="hi-card-icon">{icon}</div>
        <h3 className="hi-card-title">
          {heading || t('info.seoBlockTitle', { hotelName, defaultValue: `On holiday to ${hotelName}` })}
        </h3>
      </div>

      {intro && <p className="hi-seo-intro">{intro}</p>}

      {body && (
        <div className="hi-seo-body" id={bodyId} hidden={collapsible && !bodyVisible}>
          <SeoContent text={body} className="hi-seo-article" />
        </div>
      )}

      {collapsible && (
        <button
          type="button"
          className="hi-link"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={bodyId}
        >
          {open
            ? t('actions.readLess', 'Read less')
            : t('actions.readMore', 'Read more')}
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={open ? 'hi-seo-chev hi-seo-chev-open' : 'hi-seo-chev'}>
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>
      )}
    </section>
  );
}
