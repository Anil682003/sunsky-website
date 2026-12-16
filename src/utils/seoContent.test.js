import { describe, it, expect } from 'vitest';
import { contentBlocks, inlineParts, safeHref } from './seoContent';

describe('bullet lists and links (Levent, 16 Dec 2026)', () => {
  it('turns consecutive "- " or "* " lines into one list, ending the paragraph before it', () => {
    const text = 'Wat je vindt:\n- Grote waterglijbanen.\n* Splashparken.\nEn meer.\n\n- Los punt';
    expect(contentBlocks(text)).toEqual([
      { type: 'p', text: 'Wat je vindt:' },
      { type: 'ul', items: ['Grote waterglijbanen.', 'Splashparken.'] },
      { type: 'p', text: 'En meer.' },
      { type: 'ul', items: ['Los punt'] },
    ]);
  });

  it('keeps a dash inside a sentence, and "-" without a space, as text', () => {
    expect(contentBlocks('Prijzen - vanaf 499 euro\n-geen lijst')).toEqual([
      { type: 'p', text: 'Prijzen - vanaf 499 euro\n-geen lijst' },
    ]);
  });

  it('splits a line into text and links', () => {
    expect(inlineParts('Zie [Antalya](/zonvakanties/turkije/antalya) of [Google](https://www.google.com).')).toEqual([
      { text: 'Zie ' },
      { text: 'Antalya', href: '/zonvakanties/turkije/antalya', external: false },
      { text: ' of ' },
      { text: 'Google', href: 'https://www.google.com', external: true },
      { text: '.' },
    ]);
    expect(inlineParts('Geen link')).toEqual([{ text: 'Geen link' }]);
  });

  it('never links an unsafe target: it stays as typed', () => {
    for (const bad of ['javascript:alert(1)', '//evil.com', 'data:text/html,x', 'mailto:a@b.c', 'turkije', '/\\evil.com']) {
      expect(safeHref(bad)).toBeNull();
      const s = `[klik](${bad})`;
      expect(inlineParts(s)).toEqual([{ text: s }]);
    }
  });

  it('links inside headings and list items too', () => {
    const blocks = contentBlocks('## Naar [Bodrum](/all-inclusive/turkije/bodrum)\n- [Side](/zonvakanties/turkije/side)');
    expect(blocks).toEqual([
      { type: 'h2', text: 'Naar [Bodrum](/all-inclusive/turkije/bodrum)' },
      { type: 'ul', items: ['[Side](/zonvakanties/turkije/side)'] },
    ]);
    expect(inlineParts(blocks[1].items[0])[0]).toEqual({ text: 'Side', href: '/zonvakanties/turkije/side', external: false });
  });
});

describe('contentBlocks (SEO page main content)', () => {
  it('turns "## " lines into headings and the rest into paragraphs', () => {
    const text = 'Intro zin.\n\n## Populaire bestemmingen\n\nTurkije biedt stranden.\n\n### Turkije\nAll inclusive resorts.';
    expect(contentBlocks(text)).toEqual([
      { type: 'p', text: 'Intro zin.' },
      { type: 'h2', text: 'Populaire bestemmingen' },
      { type: 'p', text: 'Turkije biedt stranden.' },
      { type: 'h3', text: 'Turkije' },
      { type: 'p', text: 'All inclusive resorts.' },
    ]);
  });

  it('handles Windows line breaks and empty input', () => {
    expect(contentBlocks('## Kop\r\n\r\nTekst')).toEqual([
      { type: 'h2', text: 'Kop' },
      { type: 'p', text: 'Tekst' },
    ]);
    expect(contentBlocks('')).toEqual([]);
    expect(contentBlocks(null)).toEqual([]);
  });

  it('leaves text without markers as paragraphs (a "#" inside a sentence is just text)', () => {
    expect(contentBlocks('Kop zonder marker\n\nNummer #1 in Turkije')).toEqual([
      { type: 'p', text: 'Kop zonder marker' },
      { type: 'p', text: 'Nummer #1 in Turkije' },
    ]);
  });
});
