import { describe, it, expect } from 'vitest';
import { contentBlocks } from './seoContent';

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
