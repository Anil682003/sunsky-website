import { describe, it, expect } from 'vitest';
import { sortByPopularOrder, popularOrderOf } from './popularCountryOrder';

const rows = [
  { name: 'Cyprus', order: null },
  { name: 'Egypte', order: 5 },
  { name: 'Tunesië', order: null },
  { name: 'Turkije', order: 1 },
  { name: 'Italië', order: 5 },
  { name: 'Bulgarije', order: null },
  { name: 'Spanje', order: 2 },
];

describe('sortByPopularOrder', () => {
  it('puts Popular order first (ties A–Z), then the rest A–Z', () => {
    const out = sortByPopularOrder(rows, (r) => r.order, (r) => r.name, 'nl');
    expect(out.map((r) => r.name)).toEqual([
      'Turkije', 'Spanje', 'Egypte', 'Italië', 'Bulgarije', 'Cyprus', 'Tunesië',
    ]);
  });

  it('does not change the input and copes with an empty list', () => {
    const copy = [...rows];
    sortByPopularOrder(rows, (r) => r.order, (r) => r.name);
    expect(rows).toEqual(copy);
    expect(sortByPopularOrder(undefined, () => null, () => '')).toEqual([]);
  });
});

describe('popularOrderOf', () => {
  it('reads the order of a popular country only', () => {
    expect(popularOrderOf({ popular: true, popularOrder: 3 })).toBe(3);
    expect(popularOrderOf({ popular: true, popularOrder: '4' })).toBe(4);
    expect(popularOrderOf({ popular: false, popularOrder: 3 })).toBeNull();
    expect(popularOrderOf({ popular: true, popularOrder: null })).toBeNull();
    expect(popularOrderOf(undefined)).toBeNull();
  });
});
