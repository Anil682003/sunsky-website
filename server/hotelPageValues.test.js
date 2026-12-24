import { describe, it, expect } from 'vitest';
import { withHotelPageValues } from './seo.js';

const auto = {
  title: 'Delphin Imperial — Lara | Sunsky',
  description: '5-sterren in Lara Beach & Kundu, Turkse Riviera. In het verwenklimaat…',
  image: 'https://photos.hotelbeds.com/giata/bigger/15/157274/157274a_hb_a_001.jpg',
  imageSize: { w: 800, h: 533 },
};

describe('withHotelPageValues (08.21 §6, §7: automatic, with the CMS on top)', () => {
  it('without a CMS page the automatic description, title and photo stand', () => {
    expect(withHotelPageValues(auto, null)).toEqual(auto);
    expect(withHotelPageValues(auto, { title: '', metaDescription: '   ', heroImageUrl: null })).toEqual(auto);
  });

  it('the author\'s title, description and hero image win', () => {
    const out = withHotelPageValues(auto, {
      title: 'Delphin Imperial in Lara | SUNSKY',
      metaDescription: ' Bekijk hoe de Lagoon-kamers het zwembad delen. ',
      heroImageUrl: 'https://cdn.sunsky.be/hero/delphin.jpg',
    });
    expect(out).toEqual({
      title: 'Delphin Imperial in Lara | SUNSKY',
      description: 'Bekijk hoe de Lagoon-kamers het zwembad delen.',
      image: 'https://cdn.sunsky.be/hero/delphin.jpg',
      imageSize: null,
    });
  });

  it('only an https hero image replaces the photo', () => {
    expect(withHotelPageValues(auto, { heroImageUrl: 'http://insecure.test/x.jpg' }).image).toBe(auto.image);
    expect(withHotelPageValues(auto, { heroImageUrl: 'javascript:alert(1)' }).image).toBe(auto.image);
  });

  it('does not change the preview it was given', () => {
    const copy = { ...auto };
    withHotelPageValues(auto, { title: 'X' });
    expect(auto).toEqual(copy);
  });
});
