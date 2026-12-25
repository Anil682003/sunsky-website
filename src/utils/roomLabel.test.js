import { describe, it, expect } from 'vitest';
import { roomNamesOf, shownRoomName, shownRoomNames, bookedRoomName, bookedRoomNames } from './roomLabel';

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

describe('the room name per language (client, 25 Dec 2026)', () => {
  const room = { name: 'DOUBLE LAND VIEW', nameNl: 'Tweepersoonskamer met landzicht' };
  it('Dutch shows the Dutch name, English the supplier\'s', () => {
    expect(shownRoomName(room, 'nl')).toBe('Tweepersoonskamer met landzicht');
    expect(shownRoomName(room, 'nl-BE')).toBe('Tweepersoonskamer met landzicht');
    expect(shownRoomName(room, 'en')).toBe('DOUBLE LAND VIEW');
  });
  it('a room without a Dutch name keeps the supplier\'s', () => {
    for (const nameNl of [undefined, null, '', '  ']) expect(shownRoomName({ name: 'Lagoon Pavilion', nameNl }, 'nl')).toBe('Lagoon Pavilion');
    expect(shownRoomName(null, 'nl')).toBe('');
  });
  it('several rooms: the Dutch list only when it names every room', () => {
    const two = { roomNames: ['A', 'B'], roomNamesNl: ['a', 'b'] };
    expect(shownRoomNames(two, 'nl')).toEqual(['a', 'b']);
    expect(shownRoomNames(two, 'en')).toEqual(['A', 'B']);
    expect(shownRoomNames({ ...two, roomNamesNl: ['a'] }, 'nl')).toEqual(['A', 'B']);
    expect(shownRoomNames({ name: 'A' }, 'nl')).toBeNull();
  });
  it('the same for a booking at the checkout, also one saved before the Dutch names existed', () => {
    const booking = { room: 'Double', roomNl: 'Tweepersoonskamer', roomNames: ['A', 'B'], roomNamesNl: ['a', 'b'] };
    expect(bookedRoomName(booking, 'nl')).toBe('Tweepersoonskamer');
    expect(bookedRoomNames(booking, 'nl')).toEqual(['a', 'b']);
    expect(bookedRoomName({ room: 'Double' }, 'nl')).toBe('Double');
  });
});
