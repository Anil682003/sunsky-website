import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  sitemapIndexXml, sitemapFiles, hotelSitemapNumber, hotelSitemapChunk, pagesSitemapPaths,
  seoHotelSitemapPaths, __resetSeoCache, HOTELS_PER_SITEMAP, PAGES_SITEMAP, STATIC_SITEMAP_PATHS,
} from './seo.js';

const ORIGIN = 'https://www.sunsky.nl';

describe('the sitemap index (08.21 §1)', () => {
  it('names the pages sitemap and one file per 10,000 hotels, on this domain', () => {
    expect(sitemapFiles(0)).toEqual([PAGES_SITEMAP]);
    expect(sitemapFiles(1)).toEqual([PAGES_SITEMAP, '/sitemap-hotels-1.xml']);
    expect(sitemapFiles(HOTELS_PER_SITEMAP * 5 + 1)).toHaveLength(7);
    const xml = sitemapIndexXml(ORIGIN, sitemapFiles(15000));
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<sitemap><loc>https://www.sunsky.nl/sitemap-pages.xml</loc></sitemap>');
    expect(xml).toContain('<sitemap><loc>https://www.sunsky.nl/sitemap-hotels-2.xml</loc></sitemap>');
    expect(xml).not.toContain('sitemap-hotels-3.xml');
  });

  it('splits the hotels into files, each URL once, and answers nothing for a file that does not exist', () => {
    const paths = Array.from({ length: HOTELS_PER_SITEMAP + 3 }, (_, i) => `/hotel/turkije/antalya/h-${i}`);
    expect(hotelSitemapChunk(paths, 1)).toHaveLength(HOTELS_PER_SITEMAP);
    expect(hotelSitemapChunk(paths, 2)).toEqual(paths.slice(HOTELS_PER_SITEMAP));
    expect(hotelSitemapChunk(paths, 3)).toBeNull();
    expect(hotelSitemapChunk(paths, 0)).toBeNull();
    expect(hotelSitemapChunk([], 1)).toBeNull();
  });

  it('reads the file number only from a real hotel sitemap path', () => {
    expect(hotelSitemapNumber('/sitemap-hotels-1.xml')).toBe(1);
    expect(hotelSitemapNumber('/sitemap-hotels-12.xml')).toBe(12);
    for (const p of ['/sitemap-hotels-0.xml', '/sitemap-hotels-01.xml', '/sitemap-hotels-.xml', '/sitemap-hotels-1.xml/x', '/sitemap.xml']) {
      expect(hotelSitemapNumber(p)).toBeNull();
    }
  });

  it('the pages sitemap keeps every page it listed before, less the hotels listed in the hotel files', () => {
    const seo = ['/zonvakanties', '/hotel/turkije/antalya/delphin-imperial', '/hotel/spanje/mallorca/only-in-cms'];
    const out = pagesSitemapPaths(seo, ['/hotel/turkije/antalya/delphin-imperial']);
    expect(out).toEqual([...STATIC_SITEMAP_PATHS, '/zonvakanties', '/hotel/spanje/mallorca/only-in-cms']);
    // No hotel list (an admin without the endpoint): exactly the old sitemap.
    expect(pagesSitemapPaths(seo, [])).toEqual([...STATIC_SITEMAP_PATHS, ...seo]);
  });
});

describe('seoHotelSitemapPaths', () => {
  afterEach(() => { vi.unstubAllGlobals(); __resetSeoCache(); });

  it('keeps only hotel paths, and asks once for callers arriving together', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ data: ['/hotel/a/b/c', '//evil.test/hotel/x', '/zonvakanties', 7] }) }));
    vi.stubGlobal('fetch', fetchMock);
    const [a, b] = await Promise.all([seoHotelSitemapPaths('https://api.test'), seoHotelSitemapPaths('https://api.test')]);
    expect(a).toEqual(['/hotel/a/b/c']);
    expect(b).toEqual(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.test/website/seo/hotel-urls');
  });

  it('an admin without the endpoint gives an empty list, not an error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    expect(await seoHotelSitemapPaths('https://api.test')).toEqual([]);
  });
});
