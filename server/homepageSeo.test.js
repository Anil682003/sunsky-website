import { describe, it, expect } from 'vitest';
import { homepageSeoOf, withHomepageSeo } from './homepageSeo.js';

const SHELL = `<head>
    <title>Sunsky — Waar ga jij de zon achterna?</title>
    <meta name="description" content="Zonvakanties met vlucht." />
    <meta property="og:title" content="Sunsky" />
  </head>`;

describe('homepage SEO from the dashboard', () => {
  it('reads sectionHeaders.homepageSeo, trimmed', () => {
    expect(homepageSeoOf({ sectionHeaders: { homepageSeo: { title: '  Zon  & zee ', description: 'Boek nu' } } }))
      .toEqual({ title: 'Zon & zee', description: 'Boek nu' });
    expect(homepageSeoOf({})).toEqual({ title: '', description: '' });
    expect(homepageSeoOf(null)).toEqual({ title: '', description: '' });
  });

  it('writes the title and description, escaped, and leaves Open Graph alone', () => {
    const out = withHomepageSeo(SHELL, { title: 'Zon & "zee"', description: 'Vlucht <en> hotel' });
    expect(out).toContain('<title>Zon &amp; &quot;zee&quot;</title>');
    expect(out).toContain('<meta name="description" content="Vlucht &lt;en&gt; hotel" />');
    expect(out).toContain('<meta property="og:title" content="Sunsky" />');
  });

  it('keeps the shell text for a field left empty', () => {
    const out = withHomepageSeo(SHELL, { title: '', description: 'Nieuw' });
    expect(out).toContain('<title>Sunsky — Waar ga jij de zon achterna?</title>');
    expect(out).toContain('content="Nieuw"');
    expect(withHomepageSeo(SHELL, { title: '', description: '' })).toBe(SHELL);
  });
});
