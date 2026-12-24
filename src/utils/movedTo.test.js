import { describe, it, expect } from 'vitest';
import { movedTo } from './movedTo';

describe('movedTo (08.21 §2: a redirect keeps the travel selection)', () => {
  it('carries the query string and fragment to the new URL unchanged', () => {
    expect(movedTo('/hotel/turkije/antalya/delphin-imperial', '?checkIn=2027-05-01&nights=7&adults=2&airports=BRU,CRL', '#kamers'))
      .toBe('/hotel/turkije/antalya/delphin-imperial?checkIn=2027-05-01&nights=7&adults=2&airports=BRU,CRL#kamers');
    expect(movedTo('/hotel/turkije/antalya/delphin-imperial', 'adults=2')).toBe('/hotel/turkije/antalya/delphin-imperial?adults=2');
  });

  it('is the bare path when there is nothing to carry', () => {
    expect(movedTo('/zonvakanties/turkije', '', '')).toBe('/zonvakanties/turkije');
    expect(movedTo('/zonvakanties/turkije', '?', '#')).toBe('/zonvakanties/turkije');
  });

  it('keeps a query the target already has, then the visitor\'s', () => {
    expect(movedTo('/x?a=1', '?b=2')).toBe('/x?a=1&b=2');
  });

  it('never points at another site', () => {
    for (const bad of ['https://evil.test/', '//evil.test/x', '/\\evil.test', 'hotel/x', '', null, undefined]) {
      expect(movedTo(bad, '?a=1')).toBeNull();
    }
  });
});
