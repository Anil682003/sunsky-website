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

// Retest 22 Dec 2026: after switching hotels the hreflang and share card still named Senza.
describe('useHotelHead: hreflang, share card and address follow the hotel', () => {
  const alternates = () => [...document.head.querySelectorAll('link[rel="alternate"][hreflang]')]
    .map((el) => `${el.getAttribute('hreflang')}=${el.getAttribute('href')}`);
  const meta = (key) => document.head.querySelector(`meta[property="${key}"], meta[name="${key}"]`)?.getAttribute('content') ?? null;
  const DELPHIN_PAGE = { status: 'OK', title: 'Delphin Imperial in Lara | SUNSKY', metaDescription: 'Bekijk de Lagoon-kamers.', canonicalPath: '/hotel/turkije/antalya/delphin-imperial', robots: 'index,follow' };
  const SENZA_PHOTO = 'https://photos.hotelbeds.com/giata/bigger/19/196912/196912a_hb_a_010.jpg';
  const DELPHIN_PHOTO = 'https://photos.hotelbeds.com/giata/bigger/15/157274/157274a_hb_a_014.jpg';

  beforeEach(() => {
    // As the server leaves Senza's permanent URL on a first load: its hreflang, a sized photo.
    document.head.innerHTML = [
      '<link rel="alternate" hreflang="nl-BE" href="https://www.sunsky.be/hotel/turkije/antalya/senza-the-inn-resort-spa">',
      '<link rel="alternate" hreflang="nl-NL" href="https://www.sunsky.nl/hotel/turkije/antalya/senza-the-inn-resort-spa">',
      '<link rel="alternate" hreflang="x-default" href="https://www.sunsky.be/hotel/turkije/antalya/senza-the-inn-resort-spa">',
      '<meta property="og:title" content="Senza"><meta property="og:url" content="https://www.sunsky.be/hotel/turkije/antalya/senza-the-inn-resort-spa">',
      '<meta property="og:image" content="' + SENZA_PHOTO + '"><meta property="og:image:width" content="1024"><meta property="og:image:height" content="768">',
      '<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="Senza">',
    ].join('');
    window.history.replaceState(null, '', '/hotel/turkije/antalya/senza-the-inn-resort-spa');
  });
  afterEach(() => { document.head.innerHTML = ''; window.history.replaceState(null, '', '/'); });

  it('rewrites hreflang and the share card for the next hotel, each tag once', () => {
    const { rerender } = renderHook((props) => useHotelHead(props), { initialProps: { ...SENZA, image: SENZA_PHOTO } });
    window.history.replaceState(null, '', '/hotel/turkije/antalya/delphin-imperial?checkIn=2027-05-01&adults=2');
    rerender({ ...DELPHIN, image: DELPHIN_PHOTO, seoPage: DELPHIN_PAGE });
    expect(alternates()).toEqual([
      'nl-BE=https://www.sunsky.be/hotel/turkije/antalya/delphin-imperial',
      'nl-NL=https://www.sunsky.nl/hotel/turkije/antalya/delphin-imperial',
      'x-default=https://www.sunsky.be/hotel/turkije/antalya/delphin-imperial',
    ]);
    expect(meta('og:title')).toBe('Delphin Imperial in Lara | SUNSKY');
    expect(meta('og:description')).toBe('Bekijk de Lagoon-kamers.');
    expect(meta('og:url')).toBe('https://www.sunsky.be/hotel/turkije/antalya/delphin-imperial?checkIn=2027-05-01&adults=2');
    expect(meta('og:image')).toBe(DELPHIN_PHOTO);
    expect(meta('og:image:width')).toBeNull();
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(meta('twitter:title')).toBe('Delphin Imperial in Lara | SUNSKY');
    expect(meta('twitter:image')).toBe(DELPHIN_PHOTO);
    expect(document.head.querySelectorAll('meta[property="og:title"]')).toHaveLength(1);
  });

  it('uses the CMS hero image over the photo, and writes no hreflang for a NOINDEX page', () => {
    renderHook(() => useHotelHead({ ...DELPHIN, image: DELPHIN_PHOTO, seoPage: { ...DELPHIN_PAGE, robots: 'noindex,follow', heroImageUrl: 'https://cdn.example.com/hero.jpg' } }));
    expect(meta('og:image')).toBe('https://cdn.example.com/hero.jpg');
    expect(alternates()).toEqual([]);
  });

  it('a hotel without a photo shares the site icon as a small card', () => {
    renderHook(() => useHotelHead({ ...DELPHIN, image: null, seoPage: DELPHIN_PAGE }));
    expect(meta('og:image')).toBe('https://www.sunsky.be/sunsky-favicon.png');
    expect(meta('twitter:card')).toBe('summary');
  });

  it('leaving the hotel removes hreflang and puts the site share card back', () => {
    const { unmount } = renderHook(() => useHotelHead({ ...SENZA, image: SENZA_PHOTO }));
    unmount();
    expect(alternates()).toEqual([]);
    expect(meta('og:title')).toBe(SITE_TITLE);
    expect(meta('og:url')).toBe('https://www.sunsky.be');
    expect(meta('og:image')).toBe('https://www.sunsky.be/sunsky-favicon.png');
    expect(meta('twitter:card')).toBe('summary');
  });

  it('moves a code URL to the permanent URL once known, keeping the trip', () => {
    window.history.replaceState({ idx: 3 }, '', '/hotel/157274?checkIn=2027-05-01&adults=2&auto=1');
    const { rerender } = renderHook((props) => useHotelHead(props), { initialProps: DELPHIN });
    expect(window.location.pathname).toBe('/hotel/157274');
    rerender({ ...DELPHIN, seoPage: DELPHIN_PAGE });
    expect(window.location.pathname + window.location.search).toBe('/hotel/turkije/antalya/delphin-imperial?checkIn=2027-05-01&adults=2&auto=1');
    expect(window.history.state).toEqual({ idx: 3 });
  });

  it('leaves the address alone on any other URL', () => {
    window.history.replaceState(null, '', '/hotel/turkije/antalya/delphin-imperial-157274?adults=2');
    renderHook(() => useHotelHead({ ...DELPHIN, seoPage: DELPHIN_PAGE }));
    expect(window.location.pathname).toBe('/hotel/turkije/antalya/delphin-imperial-157274');
  });
});
