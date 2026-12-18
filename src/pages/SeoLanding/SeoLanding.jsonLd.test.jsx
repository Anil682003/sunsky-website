// Structured data from CMS text cannot break out of its <script> tag (security review, 29 Oct 2026).
import { describe, it, expect } from 'vitest';
import { jsonLd } from './SeoLanding.jsx';

describe('jsonLd', () => {
  it('writes every "<" as \\u003c, so "</script>" in a CMS text cannot close the tag', () => {
    const out = jsonLd({ name: 'Antalya</script><script>alert(1)</script>' });
    expect(out).not.toMatch(/</);
    expect(out).not.toMatch(/<\/script/i);
    expect(out).toContain('\\u003c/script>');
  });

  it('is still the same JSON to a reader (Google parses it back unchanged)', () => {
    const data = { '@type': 'BreadcrumbList', itemListElement: [{ name: 'Turkije < Antalya', position: 1 }] };
    expect(JSON.parse(jsonLd(data))).toEqual(data);
  });
});

describe('BreadcrumbList: every level but the last has a URL (Levent, 18 Dec 2026)', () => {
  it('a level without a page is left out; the last level is the page at its canonical URL', async () => {
    const { breadcrumbJsonLd } = await import('./breadcrumbJsonLd');
    const data = breadcrumbJsonLd({
      canonicalPath: '/hotel/turkije/antalya/hotel-a',
      breadcrumbs: [{ label: 'Home', path: '/' }, { label: 'Turkije', path: null }, { label: 'Antalya', path: null }, { label: 'Hotel A', path: null }],
    }, 'https://www.sunsky.nl');
    expect(data.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.sunsky.nl/' },
      { '@type': 'ListItem', position: 2, name: 'Hotel A', item: 'https://www.sunsky.nl/hotel/turkije/antalya/hotel-a' },
    ]);
  });

  it('a Last Minute page: Home > Last Minutes > Aruba > Aruba, all linked', async () => {
    const { breadcrumbJsonLd } = await import('./breadcrumbJsonLd');
    const data = breadcrumbJsonLd({
      canonicalPath: '/last-minute/aruba/aruba',
      breadcrumbs: [{ label: 'Home', path: '/' }, { label: 'Last Minutes', path: '/last-minute' }, { label: 'Aruba', path: '/last-minute/aruba' }, { label: 'Aruba', path: '/last-minute/aruba/aruba' }],
    }, 'https://www.sunsky.nl');
    expect(data.itemListElement.map((i) => [i.position, i.item])).toEqual([
      [1, 'https://www.sunsky.nl/'], [2, 'https://www.sunsky.nl/last-minute'],
      [3, 'https://www.sunsky.nl/last-minute/aruba'], [4, 'https://www.sunsky.nl/last-minute/aruba/aruba'],
    ]);
  });
});
