// Calendar arithmetic on "YYYY-MM-DD" dates, in UTC from start to end. Mixing a local midnight
// with toISOString() hands back the previous day for everyone east of Greenwich.
// Also imported by plain Node (the "Show all" warmer): no browser, no import.meta.env.

/** `iso` plus `n` days. Throws on a date that is not one, so a loop over days cannot run on. */
export const isoAddDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The same for a page that must keep rendering: what cannot be computed comes back as it was. */
export const addDaysISO = (iso, n) => {
  try { return isoAddDays(iso, n); } catch { return iso; }
};

/** Nights from check-in to check-out, or null when a date is missing, invalid or not later. */
export const nightsBetween = (checkIn, checkOut) => {
  if (!checkIn || !checkOut) return null;
  const n = Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(n) && n > 0 ? n : null;
};
