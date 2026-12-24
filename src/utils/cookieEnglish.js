// The cookie settings in English (Levent, 24 Dec 2026: every functional element follows the
// chosen language). consentStore.js keeps the Dutch text, which is what visitors are asked by
// default and what the Cookiebeleid shows; this only says the same in English on the screen.
// cookieEnglish.test.js fails when a category or cookie is added there and not here.
export const PURPOSE_EN = {
  necessary: {
    label: 'Necessary cookies',
    description: 'Signing in, booking and paying, the language you choose yourself and storing your cookie choice. Without these the website or the function you asked for does not work.',
  },
  functional: {
    label: 'Functional cookies',
    description: 'Remember your last search, travel party and preferences for your next visit, and make the website load faster. Without your consent we only remember this during your visit.',
  },
  analytics: {
    label: 'Analytics cookies',
    description: 'Google Analytics: visitor statistics and how the website is used, so that we can improve it.',
  },
  marketing: {
    label: 'Marketing cookies',
    description: 'Google Ads and the Meta pixel: measure which advertisements bring visitors to our website and lead to a booking, and tailor SUNSKY advertisements to your visit. The Meta pixel passes your visit on to Meta for advertisements on Facebook and Instagram.',
  },
  external_media: {
    label: 'External media',
    description: 'External videos, maps, social plugins or other embeds that send data to another party. On our website this is the Trustpilot review widget.',
  },
};

/** What each stored item is for, by its name in COOKIE_INVENTORY. */
export const COOKIE_PURPOSE_EN = {
  sunsky_consent: 'Stores your cookie choice, so that we do not keep asking.',
  'accessToken, refreshToken, user': 'Keeps you signed in and retrieves your bookings in My booking. Only when you sign in.',
  sunsky_booking_access: 'Gives only you access to your online booking and its payment, also when your bank returns you in another tab.',
  'sunsky.checkoutDraft.v1, sunsky.checkoutSession.v1': 'Keeps what you have already filled in and accepted while booking, so that you lose nothing when you sign in or create an account.',
  'sunsky.lang': 'Remembers the language you choose yourself (Dutch or English). Only when you change the language.',
  'sunsky.resultRandomSeed, sunsky.reloadedForBuild': 'Keeps the order of the search results the same during your visit, and reloads the website once after an update.',
  '__stripe_mid, __stripe_sid': 'Processes your payment securely and prevents fraud. Only on the payment page.',
  'sunsky.lastSearch': 'Remembers your last search (destination, dates, departure airport), so that you do not have to type it again.',
  'sunsky.pax, sunsky.travellers': 'Remembers your travel party (number of travellers, room allocation and children’s dates of birth) and the names and dates of birth you confirmed when booking, so that you do not have to fill them in again.',
  'sunsky.recentSearches, sunsky:favDestCodes': 'Shows the destinations and hotels you searched for last, and opens a favourite hotel with the right destination and prices.',
  'sunsky.siteSwitch, sunsky.announcementDismissed': 'Remembers that you have already answered the question about sunsky.be or sunsky.nl, or closed a notice at the top.',
  'sunsky.headerConfig.v1, sunsky.siteTheme, sunsky.shared.v1:*': 'Keeps a copy of the menus, colours and fixed website content, so that the website loads faster on your next visit.',
  _ga: 'Tells visitors apart by a random number, so that Google Analytics can count visits and returning visitors.',
  _ga_X4N72FR2YL: 'Keeps track of your visit (session): which pages you view and for how long, for the Google Analytics statistics.',
  'sunsky_purchase_sent, sunsky_pending_purchase': 'Makes sure a booking is measured as a purchase only once, also when you return after a bank payment or open the confirmation again.',
  '_gcl_aw, _gcl_gb, _gcl_ag': 'Remembers which Google advertisement brought you to our website, so that a booking can be linked to that advertisement. Only when you arrive through an advertisement.',
  _gcl_ls: 'Keeps the same advertisement click as a backup of the cookies above.',
  '_fbp, _fbc': 'Recognises your browser for advertisements on Facebook and Instagram and measures whether an advertisement led to a booking.',
  'TrustboxSplitTest_*': 'Shows the Trustpilot review widget and measures which version of the widget you see.',
};

const DURATION_WORDS = [
  [/zonder toestemming/g, 'without consent'],
  [/niet bewaard/g, 'not kept'],
  [/tot je het tabblad sluit/gi, 'until you close the tab'],
  [/tot je je browseropslag wist/gi, 'until you clear your browser storage'],
  [/tot je uitlogt/gi, 'until you sign out'],
  [/Bepaald door/g, 'Set by'],
  [/\bof\b/g, 'or'],
  [/\bdagen\b/g, 'days'],
  [/\bminuten\b/g, 'minutes'],
  [/\b1 jaar\b/g, '1 year'],
  [/\bjaar\b/g, 'years'],
];

export const durationEn = (text) => {
  const out = DURATION_WORDS.reduce((s, [re, en]) => s.replace(re, en), String(text || ''));
  return out.charAt(0).toUpperCase() + out.slice(1);
};

/** A category as the settings screen shows it, in the chosen language. */
export const purposeIn = (p, lang) => (lang === 'en' ? { ...p, ...PURPOSE_EN[p.key] } : p);

/** An inventory row as the settings screen shows it, in the chosen language. */
export const cookieIn = (c, lang) => (lang === 'en'
  ? { ...c, purpose: COOKIE_PURPOSE_EN[c.name] || c.purpose, duration: durationEn(c.duration) }
  : c);
