import { useEffect } from 'react';
import { SITE_DESCRIPTION, SITE_TITLE, hotelDescription, hotelTitle } from '../../utils/hotelHead';
import { resetDocumentHead, setDocumentHead, siteOrigin } from '../../utils/documentHead';

/** Only an https photo makes a share card (server/index.js refuses the rest the same way). */
const httpsUrl = (u) => (typeof u === 'string' && /^https:\/\//i.test(u.trim()) ? u.trim() : null);

/**
 * The hotel's own head: what the tab is called, its description, canonical, robots, hreflang
 * and share card.
 *
 * 08.21 §3: opening Delphin Imperial after Senza The Inn Resort & Spa left "Senza…" in the tab.
 * The server writes the head for the hotel a visitor first loads, and the page never wrote one
 * itself, so every hotel opened after it, from a card, the header search or Back, kept the
 * first hotel's tags. The page now writes its own head whenever the hotel changes, on either
 * URL form, with the same rule the server uses:
 *
 *   - title: the permanent page's title (the CMS one, or the resolver's automatic one), and
 *     before that is known, "<hotel> — <place> | Sunsky" (utils/hotelHead.js);
 *   - description: the CMS one where written, else the one built from the hotel's own facts;
 *   - canonical: the permanent URL, else this code URL;
 *   - robots: the permanent page's, when it is not the default;
 *   - hreflang: the permanent path on both domains, for an indexable page;
 *   - share card: the title and description above, the permanent URL with this trip's dates,
 *     and the CMS hero image, else the hotel's first photo.
 *
 * Leaving the hotel page puts the site-wide title, description and share card back.
 *
 * The address bar too (retest 22 Dec 2026): a hotel opened at its code URL, because the header
 * search could not learn the permanent one in time, moves to the permanent URL as soon as the
 * page knows it. It is the same page, so only the address changes (replaceState, as the page
 * already does for edited dates); a refresh or a copied link then opens the permanent URL.
 *
 * @param {{ hotelCode: string|number|null, name: string, place: string, stars: number,
 *   blurb: string, image?: string|null, seoPage: object|null }} hotel
 */
export default function useHotelHead({ hotelCode, name, place, stars, blurb, image, seoPage }) {
  const code = hotelCode ? String(hotelCode) : '';
  const title = seoPage?.title || (name ? hotelTitle(name, place) : '');
  const description = seoPage?.metaDescription
    || (name ? hotelDescription({ name, stars, place, blurb }) : '');
  const permanent = typeof seoPage?.canonicalPath === 'string' && seoPage.canonicalPath.startsWith('/')
    ? seoPage.canonicalPath : '';
  const canonicalPath = permanent || (code ? `/hotel/${code}` : '');
  const robots = seoPage?.robots || null;
  const indexable = !/noindex/i.test(robots || '');
  const photo = httpsUrl(seoPage?.heroImageUrl) || httpsUrl(image);

  useEffect(() => {
    const origin = siteOrigin();
    const search = typeof window !== 'undefined' ? window.location.search : '';
    // Nothing named yet (the record is still loading): the site-wide title, never the last
    // hotel's.
    setDocumentHead({
      title,
      description: description || SITE_DESCRIPTION,
      canonical: canonicalPath ? `${origin}${canonicalPath}` : null,
      robots,
      alternates: permanent && indexable ? permanent : null,
      share: {
        title: title || SITE_TITLE,
        description: description || SITE_DESCRIPTION,
        url: canonicalPath ? `${origin}${canonicalPath}${search}` : origin,
        image: photo,
      },
    });
  }, [title, description, canonicalPath, permanent, robots, indexable, photo]);

  useEffect(() => {
    if (typeof window === 'undefined' || !code || !permanent.startsWith('/hotel/')) return;
    const here = window.location.pathname.replace(/\/+$/, '');
    if (here !== `/hotel/${code}`) return;
    window.history.replaceState(window.history.state, '', `${permanent}${window.location.search}${window.location.hash}`);
  }, [code, permanent]);

  useEffect(() => () => resetDocumentHead(), []);
}
