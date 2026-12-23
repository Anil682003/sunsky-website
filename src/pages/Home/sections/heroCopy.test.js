import { describe, it, expect } from 'vitest';
import { heroCopy } from './heroCopy';

// Hero copy is the dashboard's or nothing: there is no built-in line (23 Dec 2026).
describe('hero copy from the dashboard', () => {
  it('shows the dashboard text when it has some', () => {
    expect(heroCopy('Vind jouw perfecte vakantie.')).toBe('Vind jouw perfecte vakantie.');
  });

  it.each([[undefined], [null], [''], ['   '], ['\n']])('shows nothing for an unset or cleared field (%j)', (v) => {
    expect(heroCopy(v)).toBeNull();
  });
});
