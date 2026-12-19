import { describe, it, expect } from 'vitest';
import { hotelGallery, GALLERY_MAX } from './hotelGallery';

const photo = (n, extra = {}) => ({ url: `https://img/${n}.jpg`, visualOrder: n, imageTypeCode: 'RES', ...extra });

describe('hotelGallery: at most 40 general photos, room photos kept', () => {
  it('caps the general gallery at 40, main image first, order kept', () => {
    const images = Array.from({ length: 200 }, (_, i) => photo(200 - i)); // supplier order reversed in the array
    const { general, rooms, total } = hotelGallery(images);
    expect(GALLERY_MAX).toBe(40);
    expect(total).toBe(200);
    expect(general).toHaveLength(40);
    expect(general.map((im) => im.visualOrder)).toEqual(Array.from({ length: 40 }, (_, i) => i + 1));
    expect(rooms).toHaveLength(0);
  });

  it('keeps every room-specific photo outside the cap', () => {
    const images = [
      ...Array.from({ length: 60 }, (_, i) => photo(i + 1)),
      ...Array.from({ length: 30 }, (_, i) => photo(100 + i, { imageTypeCode: 'HAB', roomCode: `DBL.ST${i}` })),
    ];
    const { general, rooms } = hotelGallery(images);
    expect(general).toHaveLength(40);
    expect(rooms).toHaveLength(30);
    expect(general.some((im) => im.roomCode)).toBe(false);
  });

  it('the main image stays first even when it is a room photo', () => {
    const images = [photo(1, { roomCode: 'DBL.ST' }), photo(2), photo(3, { roomCode: 'TWN.ST' })];
    const { general, rooms } = hotelGallery(images);
    expect(general.map((im) => im.visualOrder)).toEqual([1, 2]);
    expect(rooms.map((im) => im.visualOrder)).toEqual([3]);
  });

  it('a small hotel is unchanged, and no record means nothing', () => {
    const images = [photo(1), photo(2), photo(3)];
    expect(hotelGallery(images).general).toHaveLength(3);
    expect(hotelGallery(null)).toEqual({ general: [], rooms: [], total: 0 });
    expect(hotelGallery([{ visualOrder: 1 }]).general).toHaveLength(0);
  });
});
