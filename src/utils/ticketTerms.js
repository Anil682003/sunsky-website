import i18n from '../i18n';
import { useHomepageConfig } from '../api';

/**
 * "Flight tickets are 100% non-refundable" (Levent, 23 Dec 2026, point 10; section 8.2 of SUNSKY's
 * Special Travel Conditions), one text for the flight page, the checkout and the confirmation. The
 * hotel page's trip overview does not repeat it (Levent, 25 Dec 2026). SUNSKY edits it in the
 * dashboard (CMS → Homepage → Checkout texts) in Dutch and English; an empty field keeps the text
 * below. It speaks of the ticket only: the hotel has its own cancellation terms.
 */
export function ticketTermsText(cmsConfig, lang) {
  const own = cmsConfig?.sectionHeaders?.checkoutTexts?.ticketTerms?.[String(lang || 'nl').startsWith('en') ? 'en' : 'nl'];
  return (typeof own === 'string' && own.trim())
    || i18n.t('common:ticketTerms.text', 'Flight tickets are 100% non-refundable. If you cancel after the final booking, the full ticket price is due, except for amounts that can be reclaimed by law or contract.');
}

export function useTicketTerms() {
  const { data } = useHomepageConfig() || {};
  return ticketTermsText(data, i18n.language);
}
