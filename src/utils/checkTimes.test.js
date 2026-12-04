import { describe, it, expect } from 'vitest';
import { checkTimeOf, checkTimeText } from './checkTimes';

const t = (key, opts) => (key === 'info.glance.timeFrom' ? `vanaf ${opts.time}` : opts?.defaultValue);
const ct = (inFrom, inTo, outFrom, outTo) => ({ checkIn: { from: inFrom, to: inTo }, checkOut: { from: outFrom, to: outTo } });

describe('check-in / check-out times from Hotelbeds (Remarks Filter V1.2 §9)', () => {
  it('Jasmine Palace: check-in from 15:00, check-out 09:00 (timeFrom only)', () => {
    const c = ct('15:00', null, '09:00', null);
    expect(checkTimeText(checkTimeOf(c, 'checkIn'), t)).toBe('vanaf 15:00');
    expect(checkTimeText(checkTimeOf(c, 'checkOut'), t)).toBe('09:00');
  });

  it('00:00 is an open bound: 14:00-00:00 is "from 14:00", 00:00-10:00 is "10:00"', () => {
    const c = ct('14:00', '00:00', '00:00', '10:00');
    expect(checkTimeText(checkTimeOf(c, 'checkIn'), t)).toBe('vanaf 14:00');
    expect(checkTimeText(checkTimeOf(c, 'checkOut'), t)).toBe('10:00');
  });

  it('the same time twice is one time: check-out 10:00-10:00 is "10:00", check-in 14:00-14:00 "from 14:00"', () => {
    const c = ct('14:00', '14:00', '10:00', '10:00');
    expect(checkTimeText(checkTimeOf(c, 'checkIn'), t)).toBe('vanaf 14:00');
    expect(checkTimeText(checkTimeOf(c, 'checkOut'), t)).toBe('10:00');
  });

  it('two different times are an interval (V1.2: 14:00-20:00 = interval)', () => {
    const c = ct('14:00', '16:00', '07:00', '12:00');
    expect(checkTimeText(checkTimeOf(c, 'checkIn'), t)).toBe('14:00 – 16:00');
    expect(checkTimeText(checkTimeOf(c, 'checkOut'), t)).toBe('07:00 – 12:00');
  });

  it('only timeTo: check-out "12:00"; check-in "16:00"', () => {
    const c = ct(null, '16:00', null, '12:00');
    expect(checkTimeText(checkTimeOf(c, 'checkIn'), t)).toBe('16:00');
    expect(checkTimeText(checkTimeOf(c, 'checkOut'), t)).toBe('12:00');
  });

  it('nothing reliable → no tile: missing record, missing side, 00:00 only, malformed', () => {
    expect(checkTimeOf(null, 'checkIn')).toBeNull();
    expect(checkTimeOf({ checkIn: null, checkOut: null }, 'checkOut')).toBeNull();
    expect(checkTimeOf(ct('00:00', '00:00', '00:00', null), 'checkIn')).toBeNull();
    expect(checkTimeOf(ct('00:00', '00:00', '00:00', null), 'checkOut')).toBeNull();
    expect(checkTimeOf(ct('3pm', null, null, null), 'checkIn')).toBeNull();
    expect(checkTimeText(null, t)).toBeNull();
  });
});
