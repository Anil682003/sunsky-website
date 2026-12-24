// The English of the short Dutch labels the dashboard stores (04C-D.07, Levent, 23 Dec 2026:
// English pages showed Dutch filter labels and footer links): footer links, holiday types and
// themes, popular links, countries. An English text typed in the dashboard always wins; for the
// labels in use today the English is known here. A label neither knows stays as it was written.
// Written texts (campaign pages, introductions) are not labels: they show as SUNSKY wrote them.
import i18n from '../i18n';

const EXACT = {
  'bedrijf': 'Company',
  'over sunsky': 'About SUNSKY',
  'wettelijke vermeldingen': 'Legal notice',
  'bankgegevens': 'Bank details',
  'reisvoorwaarden & rechten': 'Travel conditions & rights',
  'bijzondere reisvoorwaarden': 'Special travel conditions',
  'algemene reisvoorwaarden pakketreizen': 'General conditions for package travel',
  'algemene reisvoorwaarden gekoppelde reisarrangementen': 'General conditions for linked travel arrangements',
  'algemene reisvoorwaarden verkoop van reisdiensten': 'General conditions for the sale of travel services',
  'standaardinformatie pakketreizen': 'Standard information on package travel',
  'standaardinformatie gekoppelde reisarrangementen': 'Standard information on linked travel arrangements',
  'herroepingsrecht': 'Right of withdrawal',
  'bescherming & verzekeringen': 'Protection & insurance',
  'bescherming tegen insolventie': 'Insolvency protection',
  'annuleringsverzekering': 'Cancellation insurance',
  'bijstandsverzekering': 'Travel assistance insurance',
  'privacy & juridisch': 'Privacy & legal',
  'privacyverklaring': 'Privacy statement',
  'cookiebeleid': 'Cookie policy',
  'cookie instellingen': 'Cookie settings',
  'cookie-instellingen': 'Cookie settings',
  'klantenservice': 'Customer service',
  'veelgestelde vragen': 'Frequently asked questions',
  'klachten & geschillen': 'Complaints & disputes',
  'populaire bestemmingen': 'Popular destinations',
  'voordelige vakanties': 'Affordable holidays',
  'goedkope vakanties': 'Cheap holidays',
  'alle vakanties': 'All holidays',
  'zonvakanties': 'Sun holidays',
  'zomervakantie': 'Summer holidays',
  'zomervakanties': 'Summer holidays',
  'winterzon': 'Winter sun',
  'stedentrips': 'City trips',
  'verre reizen': 'Long-haul holidays',
  'golfvakanties': 'Golf holidays',
  'familievakanties': 'Family holidays',
  'vroegboekvakanties': 'Early booking holidays',
  'alleen hotelverblijf': 'Hotel only',
  'adults only vakanties': 'Adults only holidays',
  'all inclusive vakanties': 'All inclusive holidays',
  'last minute all inclusive': 'Last minute all inclusive',
  'last minutes all inclusive': 'Last minute all inclusive',
  'hotels met aquapark': 'Hotels with a water park',
  'swim-up kamers': 'Swim-up rooms',
  'welness & spa': 'Wellness & Spa',
};

const PLACES = {
  'brussel': 'Brussels', 'antwerpen': 'Antwerp', 'oostende': 'Ostend', 'luik': 'Liège', 'keulen': 'Cologne',
  'belgië': 'Belgium', 'nederland': 'the Netherlands', 'duitsland': 'Germany', 'turkije': 'Turkey', 'spanje': 'Spain',
  'griekenland': 'Greece', 'egypte': 'Egypt', 'italië': 'Italy', 'tunesië': 'Tunisia', 'kroatië': 'Croatia',
  'bulgarije': 'Bulgaria', 'marokko': 'Morocco', 'frankrijk': 'France', 'albanië': 'Albania', 'kaapverdië': 'Cape Verde',
  'montenegro': 'Montenegro', 'slovenië': 'Slovenia', 'noord-cyprus': 'Northern Cyprus',
  'parijs': 'Paris', 'londen': 'London', 'lissabon': 'Lisbon', 'praag': 'Prague', 'athene': 'Athens', 'milaan': 'Milan',
  'boedapest': 'Budapest', 'kreta': 'Crete', 'rhodos': 'Rhodes', 'turkse riviera': 'Turkish Riviera',
  // The places of Geo Data that are written in Dutch there (cities and regions, Dec 2026).
  'wenen': 'Vienna', 'geneve': 'Geneva', 'genève': 'Geneva', 'zurich': 'Zurich', 'berlijn': 'Berlin', 'kopenhagen': 'Copenhagen',
  'krakau': 'Krakow', 'warschau': 'Warsaw', 'napels': 'Naples', 'venetië': 'Venice', 'sicilië': 'Sicily', 'calabrië': 'Calabria',
  'ligurië': 'Liguria', 'amalfikust': 'Amalfi Coast', 'gardameer': 'Lake Garda', 'noord - sardinië': 'Northern Sardinia',
  'zuid - sardinië': 'Southern Sardinia', 'sardinië': 'Sardinia', 'istrië': 'Istria', 'kvarnerbaai': 'Kvarner Bay', 'azoren': 'Azores',
  'sevilla': 'Seville', 'malediven': 'Maldives', 'seychellen': 'Seychelles', 'noord - cyprus': 'Northern Cyprus',
  'costa brava & barcelona-kust': 'Costa Brava & Barcelona coast', 'dominicaanse republiek': 'Dominican Republic',
  'indonesië': 'Indonesia', 'oostenrijk': 'Austria', 'zwitserland': 'Switzerland', 'verenigd koninkrijk': 'United Kingdom',
  'verenigde arabische emiraten': 'United Arab Emirates', 'denemarken': 'Denmark', 'zweden': 'Sweden', 'noorwegen': 'Norway',
  'polen': 'Poland', 'hongarije': 'Hungary', 'ierland': 'Ireland', 'tsjechië': 'Czechia', 'estland': 'Estonia',
  'rijsel': 'Lille', 'münchen': 'Munich', 'eindhoven': 'Eindhoven', 'parijs beauvais': 'Paris Beauvais',
};
const place = (name) => {
  const around = /^(.+) & omgeving$/i.exec(name);
  if (around) return `${place(around[1])} & surroundings`;
  return PLACES[name.toLowerCase()] || name;
};

// "Vakanties vanaf Brussel", "Vakantie Turkije": built from their place, so a new airport or
// country in the dashboard reads English too.
const PATTERNS = [
  [/^alle vakanties vanaf (.+)$/i, 'All holidays from '],
  [/^vakanties vanaf (.+)$/i, 'Holidays from '],
  [/^vliegen vanaf (.+)$/i, 'Flying from '],
  [/^goedkope vakanties (?:naar |in )?(.+)$/i, 'Cheap holidays in '],
  [/^vakanties? (?:naar |in )?(.+)$/i, 'Holidays in '],
  [/^familievakanties? (?:naar |in )?(.+)$/i, 'Family holidays in '],
  [/^zonvakanties? (?:naar |in )?(.+)$/i, 'Sun holidays in '],
  [/^stedentrips? (?:naar )?(.+)$/i, 'City trip to '],
  [/^all inclusive (.+)$/i, 'All inclusive '],
  [/^last minutes? (.+)$/i, 'Last minute '],
];

/** The English of one CMS label: the CMS's own, else what is known here, else the label. */
export function englishLabel(label, own) {
  if (String(own ?? '').trim()) return String(own).trim();
  const text = String(label ?? '').trim();
  const known = EXACT[text.toLowerCase()];
  if (known) return known;
  const all = /^bekijk alle (.+)$/i.exec(text);
  if (all) {
    const what = englishLabel(all[1]).toLowerCase();
    return `View ${what.startsWith('all ') ? '' : 'all '}${what}`;   // not "View all all inclusive…"
  }
  if (place(text) !== text) return place(text);
  for (const [pattern, lead] of PATTERNS) {
    const m = pattern.exec(text);
    if (m) return `${lead}${place(m[1].trim())}`;
  }
  return text;
}

const isEnglish = (lang) => String(lang || '').toLowerCase().startsWith('en');

/** A dashboard label in the language being read: as written in Dutch, else its English. */
export const localLabel = (label, lang = i18n.language) => (isEnglish(lang) ? englishLabel(label) : label);

const LINES = [
  [/Alle rechten voorbehouden/gi, 'All rights reserved'],
  [/Veilig & vertrouwd betalen/gi, 'Safe & trusted payment'],
  [/Je betaling wordt veilig verwerkt via Stripe\./gi, 'Your payment is processed securely by Stripe.'],
];
/** The footer's own sentences (brand text, copyright line), where their English is known. */
export const footerLine = (text, lang) => (isEnglish(lang)
  ? LINES.reduce((s, [nl, en]) => s.replace(nl, en), String(text ?? ''))
  : String(text ?? ''));
