import { describe, it, expect } from 'vitest';
import { isCookiePolicySection, splitAtCookieOverview } from './cookieSection';

describe('the cookie table inside the Cookiebeleid', () => {
  it('belongs to the cookie policy section only', () => {
    expect(isCookiePolicySection({ heading: 'Cookiebeleid' })).toBe(true);
    expect(isCookiePolicySection({ heading: 'Privacyverklaring' })).toBe(false);
    expect(isCookiePolicySection({})).toBe(false);
  });

  it('replaces a "[cookie-overzicht]" line', () => {
    const { before, after } = splitAtCookieOverview('5. Overzicht\n\nTekst.\n\n[cookie-overzicht]\n\n6. Beheren');
    expect(before).toBe('5. Overzicht\n\nTekst.');
    expect(after).toBe('6. Beheren');
  });

  // The live text (25 Nov 2026) has no marker yet, but its section 5 names the overview.
  it('without the marker, follows the paragraph that mentions the cookieoverzicht', () => {
    const body = '4. Toestemming\n\n5. Overzicht\n\nHet actuele cookieoverzicht vermeldt de cookies.\n\nDienstverleners kunnen ...\n\n6. Beheren';
    const { before, after } = splitAtCookieOverview(body);
    expect(before.endsWith('Het actuele cookieoverzicht vermeldt de cookies.')).toBe(true);
    expect(after.startsWith('Dienstverleners kunnen')).toBe(true);
  });

  it('with neither, closes the section', () => {
    expect(splitAtCookieOverview('Alleen tekst.')).toEqual({ before: 'Alleen tekst.', after: '' });
  });
});
