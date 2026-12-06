import { describe, it, expect } from 'vitest';
import { splitSentences } from './sentences';
import { withoutCheckTimeSentences } from './checkTimes';

describe('splitSentences (batch 4: one sentence per line)', () => {
  it('breaks at a sentence end and keeps every word', () => {
    const t = 'The rate does not include transfers. Adult: US$ 185 per person. Child: US$ 92.5 per person.';
    expect(splitSentences(t)).toEqual([
      'The rate does not include transfers.',
      'Adult: US$ 185 per person.',
      'Child: US$ 92.5 per person.',
    ]);
  });
  it('never breaks a decimal, a time, an e-mail or an abbreviation', () => {
    expect(splitSentences('Fee 5.50 EUR at 10:00 a.m. Call info@sunsky.be e.g. Monday. Next one.'))
      .toEqual(['Fee 5.50 EUR at 10:00 a.m. Call info@sunsky.be e.g. Monday.', 'Next one.']);
    expect(splitSentences('Paid in U.S. Dollars. Room No. 5 is closed.')).toEqual(['Paid in U.S. Dollars.', 'Room No. 5 is closed.']);
  });
  it('still breaks after an all-caps NO. when a word follows', () => {
    expect(splitSentences('Car park NO. Check-out hour 12:00.')).toEqual(['Car park NO.', 'Check-out hour 12:00.']);
  });
  it('breaks the way Hotelbeds joins its comments, with no space after the dot', () => {
    expect(splitSentences('Check-in hour 14:00-.Car park NO.Check-out hour -11:00.'))
      .toEqual(['Check-in hour 14:00-.', 'Car park NO.', 'Check-out hour -11:00.']);
    expect(splitSentences('Paid in U.S.Dollars at St.Moritz.')).toEqual(['Paid in U.S.Dollars at St.Moritz.']);
  });
  it('leaves a text without a sentence end as one line', () => {
    expect(splitSentences('Key Collection - Check-in hour 13:00')).toEqual(['Key Collection - Check-in hour 13:00']);
  });
});

describe('withoutCheckTimeSentences (batch 4: times only in "Hotel at a glance")', () => {
  it('drops the check-in / check-out sentence and keeps the rest word for word', () => {
    const d = 'Inchecken is om 14:00 uur en uitchecken om 12:00 uur. Ervaar pure luxe op blote voeten in Velassaru.';
    expect(withoutCheckTimeSentences(d)).toBe('Ervaar pure luxe op blote voeten in Velassaru.');
    expect(withoutCheckTimeSentences('Rooms are bright. Check-in is from 3 PM. Pets are welcome.'))
      .toBe('Rooms are bright. Pets are welcome.');
  });
  it('keeps a check-in sentence without a time, and a time without check-in', () => {
    const d = 'Early check-in is possible on request. The bar opens at 18:00.';
    expect(withoutCheckTimeSentences(d)).toBe(d);
  });
  it('keeps paragraph breaks', () => {
    expect(withoutCheckTimeSentences('First.\n\nCheck-out until 11:00. Second.')).toBe('First.\n\nSecond.');
  });
});
