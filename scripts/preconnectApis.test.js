import { describe, it, expect } from 'vitest';
import { preconnectTags } from './preconnectApis.js';

const hrefs = (urls) => preconnectTags(urls).map((t) => t.attrs.href);

describe('early connection to our own servers', () => {
  it('uses the origin of each API address, once', () => {
    expect(hrefs(['https://admin.sunsky.be/api', 'https://cache.holidaybooking.be'])).toEqual(['https://admin.sunsky.be', 'https://cache.holidaybooking.be']);
    expect(hrefs(['https://admin.sunsky.be/api', 'https://admin.sunsky.be'])).toEqual(['https://admin.sunsky.be']);
  });
  it('adds nothing for a local, relative or missing address', () => {
    expect(hrefs(['http://localhost:5000/api', '/__admin/api', undefined, ''])).toEqual([]);
  });
});
