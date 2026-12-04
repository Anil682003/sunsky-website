// A hotel's check-in / check-out times, as Hotelbeds states them, for "Hotel at a glance".
//
// Remarks Filter V1.2 §9 (Levent, 4 Dec 2026): actual times only, from the Hotelbeds standard
// segments, in the general hotel information; never a SUNSKY default, never an invented value.
// The admin sends them as stored: { checkIn: {from, to}, checkOut: {from, to} } in HH:MM
// (hotel record `checkTimes`, null when Hotelbeds gives none).
//
// The display rule. Hotelbeds writes "00:00" where a bound is open (check-in "14:00-00:00",
// check-out "00:00-10:00"), so 00:00 counts as "not stated":
//   check-in   F–T (F ≠ T)  → "14:00 – 16:00"   (V1.2: "14:00-20:00 = interval")
//              F only, F=T  → "from 15:00"       (V1.2: "13:00-. = from 13:00")
//              T only       → "16:00"
//   check-out  F–T (F ≠ T)  → "07:00 – 12:00"
//              one time     → "12:00"           (the check-out time itself)
// Nothing left (both 00:00 or missing) → no tile.

const time = (v) => {
  const s = String(v ?? '').trim();
  return /^\d{2}:\d{2}$/.test(s) && s !== '00:00' ? s : null;
};

/**
 * PURE. One side → { kind: 'range'|'from'|'at', from?, to?, at? } or null.
 * @param {'checkIn'|'checkOut'} side
 */
export function checkTimeOf(checkTimes, side) {
  const v = checkTimes?.[side];
  const from = time(v?.from);
  const to = time(v?.to);
  if (from && to && from !== to) return { kind: 'range', from, to };
  if (side === 'checkIn') {
    if (from) return { kind: 'from', from };
    if (to) return { kind: 'at', at: to };
    return null;
  }
  const at = to || from;
  return at ? { kind: 'at', at } : null;
}

/** PURE. The tile text, with `t` from i18next. */
export function checkTimeText(value, t) {
  if (!value) return null;
  if (value.kind === 'range') return `${value.from} – ${value.to}`;
  if (value.kind === 'from') return t('info.glance.timeFrom', { time: value.from, defaultValue: `from ${value.from}` });
  return value.at;
}

export default { checkTimeOf, checkTimeText };
