import { useEffect } from 'react';
import { SITE_DESCRIPTION, hotelDescription, hotelTitle } from '../../utils/hotelHead';
import { resetDocumentHead, setDocumentHead } from '../../utils/documentHead';
import { SITE_DOMAINS, siteForHost } from '../../utils/siteDomain';

/** The domain's own origin (www.sunsky.be / www.sunsky.nl), as the server writes it. */
const siteOrigin = () => siteForHost(
  typeof window !== 'undefined' ? window.location.hostname : '',
  import.meta.env?.VITE_SITE_ORIGIN || SITE_DOMAINS.BE,
).origin;

/**
 * The hotel's own head: what the tab is called, its description, canonical and robots.
 *
 * 08.21 §3: opening Delphin Imperial after Senza The Inn Resort & Spa left "Senza…" in the tab.
 * The server writes the title for the hotel a visitor first loads, and the page never wrote one
 * itself, so every hotel opened after it, from a card, the header search or Back, kept the
 * first hotel's name. The page now writes its own head whenever the hotel changes, on either
 * URL form, with the same rule the server uses:
 *
 *   - title: the permanent page's title (the CMS one, or the resolver's automatic one), and
 *     before that is known, "<hotel> — <place> | Sunsky" (utils/hotelHead.js);
 *   - description: the CMS one where written, else the one built from the hotel's own facts;
 *   - canonical: the permanent URL, else this code URL;
 *   - robots: the permanent page's, when it is not the default.
 *
 * Leaving the hotel page puts the site-wide title and description back.
 *
 * @param {{ hotelCode: string|number|null, name: string, place: string, stars: number,
 *   blurb: string, seoPage: object|null }} hotel
 */
export default function useHotelHead({ hotelCode, name, place, stars, blurb, seoPage }) {
  const code = hotelCode ? String(hotelCode) : '';
  const title = seoPage?.title || (name ? hotelTitle(name, place) : '');
  const description = seoPage?.metaDescription
    || (name ? hotelDescription({ name, stars, place, blurb }) : '');
  const canonicalPath = seoPage?.canonicalPath || (code ? `/hotel/${code}` : '');
  const robots = seoPage?.robots || null;

  useEffect(() => {
    // Nothing named yet (the record is still loading): the site-wide title, never the last
    // hotel's.
    setDocumentHead({
      title,
      description: description || SITE_DESCRIPTION,
      canonical: canonicalPath ? `${siteOrigin()}${canonicalPath}` : null,
      robots,
    });
  }, [title, description, canonicalPath, robots]);

  useEffect(() => () => resetDocumentHead(), []);
}
