/**
 * PURE. One line of hero copy: the dashboard's, or null when it has none.
 *
 * There is no built-in line (23 Dec 2026): only published CMS text may show, so an unset field, a
 * cleared one ("") and one holding only spaces all draw nothing.
 */
export function heroCopy(cmsValue) {
  return String(cmsValue ?? '').trim() ? cmsValue : null;
}
