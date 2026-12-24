import { describe, it, expect } from 'vitest';
import { COOKIE_INVENTORY, PURPOSES } from './consentStore';
import { COOKIE_PURPOSE_EN, PURPOSE_EN, cookieIn, purposeIn } from './cookieEnglish';

// Levent, 24 Dec 2026: functional elements follow the chosen language.
describe('the cookie settings in English', () => {
  it('every category and every cookie has its English text', () => {
    expect(PURPOSES.filter((p) => !PURPOSE_EN[p.key]).map((p) => p.key)).toEqual([]);
    expect(COOKIE_INVENTORY.filter((c) => !COOKIE_PURPOSE_EN[c.name]).map((c) => c.name)).toEqual([]);
  });

  it('no Dutch is left in a retention period', () => {
    for (const c of COOKIE_INVENTORY) {
      expect(cookieIn(c, 'en').duration).not.toMatch(/\b(dagen|jaar|minuten|tot|je|bepaald|zonder|of)\b/i);
    }
  });

  it('Dutch visitors keep the Dutch text', () => {
    expect(purposeIn(PURPOSES[0], 'nl')).toBe(PURPOSES[0]);
    expect(cookieIn(COOKIE_INVENTORY[0], 'nl')).toBe(COOKIE_INVENTORY[0]);
  });
});
