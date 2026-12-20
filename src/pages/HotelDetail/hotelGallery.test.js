import { describe, it, expect } from 'vitest';
import { hotelGallery, GALLERY_MAX, photoCategory, roomPhotoIndex, ROOM_PHOTOS_MAX } from './hotelGallery';

let n = 0;
const photo = (type, extra = {}) => { n += 1; return { url: `https://img/${n}.jpg`, visualOrder: n, imageTypeCode: type, roomCode: null, ...extra }; };
const many = (type, count, extra) => Array.from({ length: count }, () => photo(type, extra));

describe('hotelGallery: 40 photos spread over the hotel (Levent, 20 Dec 2026)', () => {
  it('never more than 40, main image first', () => {
    const main = photo('GEN');
    const { photos, total } = hotelGallery([...many('RES', 200), main].reverse());
    expect(GALLERY_MAX).toBe(40);
    expect(total).toBe(201);
    expect(photos).toHaveLength(40);
    expect(photos[0]).toBe(main);
  });

  it('categories take turns, so no category fills the gallery', () => {
    const images = [photo('GEN'), ...many('RES', 107), ...many('PIS', 23), ...many('PLA', 14), ...many('BAR', 2), ...many('TER', 2)];
    const { photos } = hotelGallery(images);
    const count = (c) => photos.filter((im) => photoCategory(im) === c).length;
    expect(photos).toHaveLength(40);
    // the small categories give everything they have; the slots they cannot fill go to the rest
    expect(count('BAR')).toBe(2);
    expect(count('TER')).toBe(2);
    expect(count('PLY')).toBe(12);
    expect(count('PIS')).toBe(12);
    expect(count('RES')).toBe(11);
    // the first round shows every category before any repeats
    expect(photos.slice(1, 6).map(photoCategory)).toEqual(['PIS', 'PLY', 'RES', 'BAR', 'TER']);
  });

  it('at most one photo per room type, and rooms take one turn per round', () => {
    const main = photo('GEN');
    const rooms = Array.from({ length: 15 }, (_, i) => many('HAB', 9, { roomCode: `R${i}` })).flat();
    const images = [main, ...many('GEN', 30), ...many('PIS', 30), ...rooms];
    const { photos } = hotelGallery(images);
    const roomPhotos = photos.filter((im) => im.roomCode);
    expect(new Set(roomPhotos.map((im) => im.roomCode)).size).toBe(roomPhotos.length);
    expect(roomPhotos.length).toBe(13); // 39 slots over 3 categories
    expect(photos).toHaveLength(40);
  });

  it('drops the same photo listed twice', () => {
    const a = photo('GEN', { path: 'x/1.jpg?v1' });
    const b = photo('GEN', { path: 'x/1.jpg?v2' });
    expect(hotelGallery([a, b, photo('PIS')]).photos).toHaveLength(2);
  });

  it('a small hotel keeps every photo; no photos gives an empty gallery', () => {
    expect(hotelGallery([photo('GEN'), photo('PIS'), photo('HAB', { roomCode: 'DBL' })]).photos).toHaveLength(3);
    expect(hotelGallery(null)).toEqual({ photos: [], total: 0 });
  });
});

describe('room card photos (Levent, 20 Dec 2026)', () => {
  const ph = (roomCode, n, order = n) => ({ url: `https://x/${roomCode}-${n}.jpg`, roomCode, imageTypeCode: 'HAB', order });
  const images = [
    ph('DBL.KG-1', 2), ph('DBL.KG-1', 1), ph('DBL.KG-1', 3),
    ph('TWN.ST', 1), ...Array.from({ length: 9 }, (_, i) => ph('SUI.VM', i + 1)),
    { url: 'https://x/pool.jpg', imageTypeCode: 'PIS', order: 0 },
  ];
  const photosOf = roomPhotoIndex(images);

  it('the room type\'s own photos, in supplier order', () => {
    expect(photosOf('TWN.ST')).toEqual(['https://x/TWN.ST-1.jpg']);
    expect(photosOf('DBL.KG-1')).toEqual(['https://x/DBL.KG-1-1.jpg', 'https://x/DBL.KG-1-2.jpg', 'https://x/DBL.KG-1-3.jpg']);
  });

  it('an occupancy variant (-1, -2) finds the photos of its room type', () => {
    expect(photosOf('TWN.ST-1')).toEqual(['https://x/TWN.ST-1.jpg']);
    expect(photosOf('DBL.KG')).toHaveLength(3);
  });

  it('at most one photo plus five more', () => {
    expect(photosOf('SUI.VM')).toHaveLength(ROOM_PHOTOS_MAX);
    expect(ROOM_PHOTOS_MAX).toBe(6);
  });

  it('no photo rather than another room\'s', () => {
    expect(photosOf('DBL.KG-VM')).toEqual([]);
    expect(photosOf('SUI.ST')).toEqual([]);
    expect(photosOf(null)).toEqual([]);
    expect(roomPhotoIndex(undefined)('DBL.KG')).toEqual([]);
  });
});
