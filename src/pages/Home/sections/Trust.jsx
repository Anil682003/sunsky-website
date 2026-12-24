import styles from './Trust.module.css';
import { resolveCmsImageUrl } from '../../../utils/cmsImage';
import { cmsText } from '../../../utils/cmsText';
import CmsLink from '../../../components/CmsLink/CmsLink';
import { useTranslation } from 'react-i18next';

// The mark on a promise that has no picture of its own, by position.
const ICONS = [
  <svg key="tag" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z"/><circle cx="7" cy="7" r="1.5" fill="currentColor"/></svg>,
  <svg key="wallet" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M19 7.5V6a2 2 0 00-2-2H5.5A2.5 2.5 0 003 6.5v11A2.5 2.5 0 005.5 20H19a2 2 0 002-2v-1.5"/><path d="M3 6.5A2.5 2.5 0 005.5 9H20a1 1 0 011 1v2.5h-4.2a2 2 0 100 4H21"/></svg>,
  <svg key="card" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4.5" width="20" height="15" rx="3"/><path d="M2 9.5h20"/><path d="M6 15h4"/></svg>,
  <svg key="people" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>,
];

/**
 * One colour per card, in the order the cards are laid out.
 *
 * `tint` is the icon tile, `wash` the arrow's disc and `ink` the mark drawn on both. They go
 * down as custom properties rather than as six pairs of classes, so a card's whole colour
 * story is one row of this table and the stylesheet stays one card wide.
 */
const ACCENTS = [
  { tint:'#DBEAFE', wash:'#EDF4FE', ink:'#2563EB' },
  { tint:'#E2F7E7', wash:'#EDF8F1', ink:'#0E9F6E' },
  { tint:'#FEF3E4', wash:'#FDF5EA', ink:'#E0870F' },
  { tint:'#E7E0FE', wash:'#F1EDFE', ink:'#7C3AED' },
  { tint:'#FED8E2', wash:'#FDEAEF', ink:'#E11D48' },
  { tint:'#DBEAFE', wash:'#EDF4FE', ink:'#2563EB' },
];

const ARROW = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h13M13 6l6 6-6 6" />
  </svg>
);

/**
 * The picture uploaded on this trust row in the CMS, or null. There is no built-in seal: a guarantee
 * mark carries a year and an insurer's name, so only the one SUNSKY published may show.
 */
const markFor = (item) => {
  const uploaded = resolveCmsImageUrl(item?.imageUrl);
  return uploaded ? { img: uploaded, alt: item?.imageAlt || item?.title || '' } : null;
};

export default function Trust({ cms }) {
  const { t } = useTranslation('home');
  const sh = cms?.sectionHeaders?.trust;
  const tag      = sh?.tag || '';
  const title    = sh?.title || '';
  const subtitle = sh?.subtitle || '';

  // The heading is written out here instead of coming from SectionHead: this section runs at
  // its own scale over the photograph, and its last word is picked out in brand blue rather
  // than in the handwritten accent the other sections use.
  const words = String(title ?? '').trim().split(/\s+/).filter(Boolean);
  const lastWord = words.pop();
  const leadWords = words.join(' ');

  // A card is a PROMISE (icon + words) or a SEAL (the picture uploaded on the row), all from the CMS.
  // A row with neither words nor a picture is an empty slot, not a card.
  const items = (cms?.trustItems ?? []).map((row, i) => {
    const mark = markFor(row);
    return {
      title: row?.title || '',
      desc: row?.description || row?.desc || '',
      // Where the dashboard wants this card to go, off the same row the words come from.
      url: row?.url || row?.link || '',
      mark,
      icon: mark ? null : ICONS[i % ICONS.length],
    };
  }).filter((it) => it.mark || it.title || it.desc);
  if (items.length === 0) return null;

  return (
    <section className={styles.section}>
      <div className={styles.inner}>
        <header className={styles.head}>
          {tag && <p className={styles.eyebrow}>{tag}</p>}
          <h2 className={styles.title}>
            {leadWords}
            {lastWord && (
              <>
                {leadWords && ' '}
                <span className={styles.titleAccent}>{lastWord}</span>
              </>
            )}
          </h2>
          {subtitle && <p className={styles.sub}>{cmsText(subtitle)}</p>}
        </header>

        {/* Every card has the same shape: a mark (icon, or the seal itself), a title and a
            line of text, so a promise and a guarantee read at the same weight. */}
        <div className={styles.grid}>
          {items.map((item, i) => {
            const accent = ACCENTS[i % ACCENTS.length];
            return (
              <div
                key={i}
                className={styles.item}
                style={{ '--tint': accent.tint, '--wash': accent.wash, '--ink': accent.ink }}
              >
                <div className={styles.top}>
                  {item.mark ? (
                    <div className={styles.markWrap}>
                      <CmsLink
                        url={item.url}
                        className={styles.markLink}
                        title={
                          item.url
                            ? t('trust.opensWebsite', {
                                name: item.mark.alt,
                                defaultValue: '{{name}} (opens their website)',
                              })
                            : undefined
                        }
                      >
                        <img className={styles.mark} src={item.mark.img} alt={item.mark.alt} loading="lazy" />
                      </CmsLink>
                    </div>
                  ) : (
                    item.icon && <div className={styles.icon}>{item.icon}</div>
                  )}

                  {/* An arrow only where there is somewhere to go. The design draws one on every
                      card, but a promise written in the dashboard has no destination, and an
                      arrow that invites a click and does nothing is worse than no arrow. A seal
                      card is already linked through the seal itself, so a second link to the
                      same place would only read the destination out twice. */}
                  {item.url && !item.mark && (
                    <CmsLink url={item.url} className={styles.arrow} aria-label={item.title || undefined}>
                      {ARROW}
                    </CmsLink>
                  )}
                </div>

                {item.title && <div className={styles.itemTitle}>{item.title}</div>}
                {item.desc && <div className={styles.itemDesc}>{item.desc}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
