import { describe, it, expect } from 'vitest';
import { roomNamesOf } from './roomLabel';

describe('roomNamesOf (Levent, 5 Dec 2026)', () => {
  it('one name per room for a multi-room offer, identical rooms included', () => {
    expect(roomNamesOf(['Villa Deluxe 2 rooms + Transfer', 'Villa Deluxe', 'Villa Deluxe']))
      .toEqual(['Villa Deluxe 2 rooms + Transfer', 'Villa Deluxe', 'Villa Deluxe']);
  });
  it('one room or none: null, the room keeps its own name', () => {
    expect(roomNamesOf(['Double'])).toBeNull();
    expect(roomNamesOf(null)).toBeNull();
    expect(roomNamesOf([' A ', '', 'B'])).toEqual(['A', 'B']);
  });
});
