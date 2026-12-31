import { describe, it, expect } from 'vitest';
import { splitFareTypes, perPersonHeads } from './fareTypes';

describe('splitFareTypes', () => {
  it('under 2 infant, 2–11 child, 12+ adult', () => {
    expect(splitFareTypes(2, [0, 1, 2, 11, 12, 16])).toEqual({ adults: 4, children: 2, infants: 2, childAges: [0, 1, 2, 11] });
  });
  it('adults only', () => {
    expect(splitFareTypes(2, [])).toEqual({ adults: 2, children: 0, infants: 0, childAges: [] });
  });
  it('one parent with twin babies: one on the lap, one in a seat at the child fare', () => {
    expect(splitFareTypes(1, [0, 1])).toEqual({ adults: 1, children: 1, infants: 1, childAges: [0, 1] });
  });
  it('two adults, two babies: both on a lap', () => {
    expect(splitFareTypes(2, [0, 1])).toMatchObject({ adults: 2, children: 0, infants: 2 });
  });
  it('ages as strings from the URL', () => {
    expect(splitFareTypes(2, ['5', '1'])).toEqual({ adults: 2, children: 1, infants: 1, childAges: [5, 1] });
  });
});

describe('perPersonHeads: who a price per person is divided by', () => {
  it('adults and children, never a baby of 0 or 1 (Levent, 31 Dec 2026)', () => {
    expect(perPersonHeads({ adults: 2, children: 1, childAges: '1' })).toBe(2);
    expect(perPersonHeads({ adults: '2', children: '2', childAges: '0,2' })).toBe(3);
    expect(perPersonHeads({ adults: 1, children: 2, childAges: [0, 1] })).toBe(1);
    expect(perPersonHeads({ adults: 2 })).toBe(2);
  });
  it('a child without a known age counts', () => {
    expect(perPersonHeads({ adults: 2, children: 1, childAges: '' })).toBe(3);
    expect(perPersonHeads({ adults: 0, children: 3, childAges: [null, undefined, 1] })).toBe(2);
  });
});
