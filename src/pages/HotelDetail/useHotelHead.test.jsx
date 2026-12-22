import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import useHotelHead from './useHotelHead';
import { SITE_DESCRIPTION, SITE_TITLE } from '../../utils/hotelHead';

const head = () => ({
  title: document.title,
  description: document.head.querySelector('meta[name="description"]')?.getAttribute('content') ?? null,
  canonical: document.head.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
  robots: document.head.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null,
});

const SENZA = {
  hotelCode: '196912',
  name: 'Senza The Inn Resort & Spa',
  place: 'Alanya',
  stars: 5,
  blurb: 'Aan zee.',
  seoPage: {
    status: 'OK',
    pageType: 'HOTEL',
    title: 'Senza The Inn Resort & Spa bij Alanya | SUNSKY',
    metaDescription: 'Ontdek het piratenschip en het aquapark.',
    canonicalPath: '/hotel/turkije/antalya/senza-the-inn-resort-spa',
    robots: 'index,follow',
  },
};
const DELPHIN = {
  hotelCode: '157274',
  name: 'Delphin Imperial',
  place: 'Lara Beach & Kundu, Turkse Riviera',
  stars: 5,
  blurb: '',
  seoPage: null,
};

describe('useHotelHead (08.21 §3: the tab names the hotel on screen)', () => {
  beforeEach(() => {
    // As the server leaves it on a first load of Senza's permanent URL.
    document.head.innerHTML = '<meta name="description" content="server text"><link rel="canonical" href="https://www.sunsky.be/hotel/turkije/antalya/senza-the-inn-resort-spa">';
    document.title = 'Senza The Inn Resort & Spa bij Alanya | SUNSKY';
  });
  afterEach(() => { document.head.innerHTML = ''; });

  it('writes the permanent page title, description and canonical', () => {
    renderHook(() => useHotelHead(SENZA));
    expect(head()).toEqual({
      title: 'Senza The Inn Resort & Spa bij Alanya | SUNSKY',
      description: 'Ontdek het piratenschip en het aquapark.',
      canonical: 'https://www.sunsky.be/hotel/turkije/antalya/senza-the-inn-resort-spa',
      robots: null,
    });
  });

  it('renames the tab when the visitor opens another hotel, before its permanent page is known', () => {
    const { rerender } = renderHook((props) => useHotelHead(props), { initialProps: SENZA });
    rerender(DELPHIN);
    expect(head()).toEqual({
      title: 'Delphin Imperial — Lara Beach & Kundu, Turkse Riviera | Sunsky',
      description: '5-sterren in Lara Beach & Kundu, Turkse Riviera.',
      canonical: 'https://www.sunsky.be/hotel/157274',
      robots: null,
    });
    // Then the resolver answers, and the tab takes the permanent page's own title.
    rerender({ ...DELPHIN, seoPage: { status: 'OK', title: 'Delphin Imperial in Lara | SUNSKY', canonicalPath: '/hotel/turkije/antalya/delphin-imperial', robots: 'noindex,follow' } });
    expect(head()).toMatchObject({
      title: 'Delphin Imperial in Lara | SUNSKY',
      canonical: 'https://www.sunsky.be/hotel/turkije/antalya/delphin-imperial',
      robots: 'noindex,follow',
    });
  });

  it('never shows the previous hotel while the next one has no name yet', () => {
    const { rerender } = renderHook((props) => useHotelHead(props), { initialProps: SENZA });
    rerender({ hotelCode: '157274', name: '', place: '', stars: 0, blurb: '', seoPage: null });
    expect(head()).toMatchObject({ title: SITE_TITLE, description: SITE_DESCRIPTION, canonical: 'https://www.sunsky.be/hotel/157274' });
  });

  it('puts the site-wide title and description back when the hotel page closes', () => {
    const { unmount } = renderHook(() => useHotelHead(SENZA));
    unmount();
    expect(head()).toEqual({ title: SITE_TITLE, description: SITE_DESCRIPTION, canonical: null, robots: null });
  });
});
