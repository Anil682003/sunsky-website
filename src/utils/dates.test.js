import { describe, it, expect } from 'vitest';
import { isoAddDays, addDaysISO, nightsBetween } from './dates';

describe('calendar dates', () => {
  it('adds and subtracts days over month, year, leap day and clock changes', () => {
    for (const add of [isoAddDays, addDaysISO]) {
      expect(add('2026-12-30', 3)).toBe('2027-01-02');
      expect(add('2028-03-01', -1)).toBe('2028-02-29');
      expect(add('2027-03-27', 2)).toBe('2027-03-29');
      expect(add('2027-10-30', 2)).toBe('2027-11-01');
      expect(add('2027-05-01', 0)).toBe('2027-05-01');
    }
  });
  it('a bad date stops isoAddDays and passes through addDaysISO', () => {
    for (const bad of ['', undefined, null, 'soon']) {
      expect(() => isoAddDays(bad, 1)).toThrow();
      expect(addDaysISO(bad, 1)).toBe(bad);
    }
  });
  it('counts nights, and answers null when there is no stay', () => {
    expect(nightsBetween('2027-03-26', '2027-04-02')).toBe(7);
    expect(nightsBetween('2027-10-30', '2027-11-01')).toBe(2);
    for (const [a, b] of [['', '2027-01-02'], ['2027-01-02', null], ['x', '2027-01-02'], ['2027-01-02', '2027-01-02'], ['2027-01-03', '2027-01-02']]) {
      expect(nightsBetween(a, b)).toBeNull();
    }
  });
});
