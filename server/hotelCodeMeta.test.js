import { describe, it, expect } from 'vitest';
import { seoHeadTags } from './seo.js';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

describe('the hotel code in the page head (early hotel record fetch)', () => {
  it('a hotel page names its Hotelbeds code', () => {
    const html = seoHeadTags({ pageType: 'HOTEL', canonicalPath: '/hotel/turkije/antalya/senza', robots: 'index,follow', search: { hotelCode: '196912' } }, 'https://www.sunsky.be', esc);
    expect(html).toContain('<meta name="sunsky-hotel-code" content="196912">');
  });

  it('other pages, and anything that is not a code, add nothing', () => {
    expect(seoHeadTags({ pageType: 'DESTINATION', canonicalPath: '/x', search: { hotelCode: '1' } }, 'https://www.sunsky.be', esc)).not.toContain('sunsky-hotel-code');
    expect(seoHeadTags({ pageType: 'HOTEL', canonicalPath: '/x', search: { hotelCode: '"><script>' } }, 'https://www.sunsky.be', esc)).not.toContain('sunsky-hotel-code');
    expect(seoHeadTags({ pageType: 'HOTEL', canonicalPath: '/x', search: null }, 'https://www.sunsky.be', esc)).not.toContain('sunsky-hotel-code');
  });
});
