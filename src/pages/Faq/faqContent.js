/**
 * The four stages the help page is arranged by. The questions themselves live in the CMS only
 * (sunsky-admin → CMS → FAQ); none ship with the site.
 */

/**
 * The four stages of the journey, in order.
 *
 * The page is organised around WHERE THE READER IS, not around our internal
 * departments: someone whose flight was just cancelled should not have to read
 * past eight questions about baggage allowances to find us.
 *
 * `match` maps a CMS category onto a stage by title, so the dashboard can call
 * the stage "Voor je boekt" or "Before booking" and it still lands on the right
 * card. A CMS category that matches nothing becomes a card of its own, which is
 * what lets SUNSKY add a fifth topic without a code change.
 */
export const STAGES = [
  {
    key: 'before-booking',
    title: 'Voor je boekt',
    match: [/before\s*(you\s*)?book/i, /voor\s*(je|u)?\s*boek/i, /booking\s*info/i],
  },
  {
    key: 'before-departure',
    title: 'Na je boeking',
    match: [/after\s*booking/i, /before\s*departure/i, /na\s*(je|de)?\s*boeking/i, /vertrek/i],
  },
  {
    key: 'during-trip',
    title: 'Tijdens je reis',
    match: [/during\s*(your|the)?\s*(trip|travel|holiday)/i, /tijdens/i, /on\s*holiday/i],
  },
  {
    key: 'after-trip',
    title: 'Na je reis',
    match: [/after\s*(your|the)?\s*(trip|travel|holiday)/i, /na\s*(je|de)?\s*reis/i, /post[-\s]*travel/i],
  },
];

export const STAGE_KEYS = STAGES.map((s) => s.key);

/**
 * The stage a CMS category title belongs to, or null when it names something new.
 *
 * Tested in journey order, so "After booking and before departure" lands on
 * stage 2 rather than on stage 4, which is how a reader would file it too.
 */
export const stageForTitle = (title) => {
  const t = String(title ?? '').trim();
  if (!t) return null;
  for (const s of STAGES) {
    if (s.match.some((re) => re.test(t))) return s.key;
  }
  return null;
};
