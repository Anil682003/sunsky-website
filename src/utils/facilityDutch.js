// The spelling of the supplier's facility names (04C-D.14, Levent, 23 Dec 2026: labels needlessly
// split or written inconsistently). Hotelbeds' catalogue writes compounds apart ("Diner buffet"),
// has typing errors ("aanmkomst") and starts some names in lower case ("hotel"). Only the text
// shown changes; everything matches on the English name as before.
const DUTCH = {
  'diner buffet': 'Dinerbuffet',
  'lunch buffet': 'Lunchbuffet',
  'transfer service': 'Transferservice',
  'spa wellness centrum': 'Spa- en wellnesscentrum',
  '(snack)bar bij het zwembad': 'Snackbar bij het zwembad',
  'identiteitskaart bij aanmkomst': 'Identiteitskaart bij aankomst',
  'handdoeken en beddengoed tegen': 'Handdoeken en beddengoed',
  'niet roken zone': 'Rookvrije accommodatie',
  'niet-rokengedeelte': 'Rookvrije ruimte',
  'rokersgedeelte': 'Rookruimte',
  'overdekt zwembad niet verwarmd': 'Overdekt zwembad (niet verwarmd)',
  'openluchtzwembad niet verwarmd': 'Openluchtzwembad (niet verwarmd)',
  'openluchtzwembad verwarmd': 'Openluchtzwembad (verwarmd)',
  'halal meal': 'Halalmaaltijden',
  'valet parking': 'Valet parking',
  'online check-out': 'Online check-out',
  'junior suites': 'Junior suites',
  'dart': 'Darts',
};
const ENGLISH = {
  'waterslides': 'Water slides',
};

/** One facility name as shown: the known spelling, else the name with its first letter a capital. */
export function facilitySpelling(name, lang) {
  const text = String(name || '').replace(/\s+/g, ' ').trim();
  const known = (String(lang || '').toLowerCase().startsWith('nl') ? DUTCH : ENGLISH)[text.toLowerCase()];
  return known || text.charAt(0).toLocaleUpperCase('nl-NL') + text.slice(1);
}
