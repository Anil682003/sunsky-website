/** PURE. /holidays/zonvakanties → /zonvakanties, or null when the slug is not a plain slug. */
export function holidayLandingPath(slug) {
  const s = String(slug || '').trim().toLowerCase();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) ? `/${s}` : null;
}
