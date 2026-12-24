import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { faviconAddress, withFavicon } from './favicon.js';

const API = 'https://admin.holidaybooking.be/api';
// The real built head's icon tags (index.html), so a change there that breaks the swap shows here.
const PAGE = readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');

describe('the favicon from CMS → Header → Logo (03H.10B)', () => {
  it('an uploaded path lives on the admin host', () => {
    expect(faviconAddress({ favicon: { url: '/uploads/header/logo-17.png' } }, API))
      .toBe('https://admin.holidaybooking.be/uploads/header/logo-17.png');
    expect(faviconAddress({ favicon: { url: 'https://cdn.test/f.ico' } }, API)).toBe('https://cdn.test/f.ico');
  });

  it('nothing, another file type or an unsafe address keeps the default icon', () => {
    expect(faviconAddress(undefined, API)).toBe('');
    expect(faviconAddress({ favicon: { url: '' } }, API)).toBe('');
    expect(faviconAddress({ favicon: { url: '/uploads/header/logo.svg' } }, API)).toBe('');
    expect(faviconAddress({ favicon: { url: 'javascript:x//a.png' } }, API)).toBe('');
    expect(faviconAddress({ favicon: { url: '//evil.test/a.png' } }, API)).toBe('');
    expect(withFavicon(PAGE, '')).toBe(PAGE);
  });

  it('a PNG replaces the tab icon and the home-screen icon', () => {
    const url = 'https://admin.holidaybooking.be/uploads/header/logo-17.png';
    const out = withFavicon(PAGE, url);
    expect(out).toContain(`<link rel="icon" type="image/png" href="${url}" />`);
    expect(out).toContain(`<link rel="apple-touch-icon" href="${url}" />`);
    expect(out).not.toMatch(/rel="(icon|apple-touch-icon)"[^>]*sunsky-favicon\.png/);
  });

  it('an ICO replaces the tab icon only (iPhones need a PNG for the home screen)', () => {
    const out = withFavicon(PAGE, 'https://admin.holidaybooking.be/uploads/header/logo-18.ico');
    expect(out).toContain('<link rel="icon" type="image/x-icon" href="https://admin.holidaybooking.be/uploads/header/logo-18.ico" />');
    expect(out).toContain('<link rel="apple-touch-icon" href="/sunsky-favicon.png" />');
  });
});
