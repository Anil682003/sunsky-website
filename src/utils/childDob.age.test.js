import { describe, it, expect } from 'vitest';
import { validateChildDob, oldestChildDob, hasChildDobProblem, cleanChildDobs, cleanChildAges, allDobsValid, DOB_ERROR, DOB_INVALID } from './childDob';

// Levent, 23 Dec 2026, point 22: 01/01/2000 and a future date were accepted as a child's.
describe('a child is 0 to 17 on the travel date', () => {
  const travelDate = '2027-04-10';
  it('refuses 18 and older, a future date and an impossible one, each with its own reason', () => {
    expect(validateChildDob('2000-01-01', { travelDate }).code).toBe(DOB_ERROR.TOO_OLD);
    expect(validateChildDob('2099-01-01', { travelDate }).code).toBe(DOB_ERROR.FUTURE);
    expect(validateChildDob(DOB_INVALID, { travelDate }).code).toBe(DOB_ERROR.IMPOSSIBLE);
    expect(validateChildDob('', { travelDate }).code).toBe(DOB_ERROR.INCOMPLETE);
  });
  it('turns on the birthday: 17 the day before, 18 on the day', () => {
    expect(validateChildDob('2009-04-11', { travelDate })).toEqual({ ok: true, age: 17 });
    expect(validateChildDob('2009-04-10', { travelDate }).code).toBe(DOB_ERROR.TOO_OLD);
    expect(oldestChildDob(travelDate)).toBe('2009-04-11');
  });
  it('a missing date is no problem yet, a wrong one is', () => {
    expect(hasChildDobProblem(['', '2015-01-01'], travelDate)).toBe(false);
    expect(hasChildDobProblem(['2000-01-01'], travelDate)).toBe(true);
    expect(allDobsValid([{ children: 1, dobs: ['2000-01-01'] }], travelDate)).toBe(false);
  });
  it('cleans links and earlier visits without moving a child to another place', () => {
    expect(cleanChildDobs('2000-01-01,2015-06-01', travelDate)).toBe(',2015-06-01');
    expect(cleanChildDobs('2000-01-01', travelDate)).toBe('');
    expect(cleanChildAges('27,5', 8)).toBe('8,5');
    expect(cleanChildAges('', 8)).toBe('');
  });
});
