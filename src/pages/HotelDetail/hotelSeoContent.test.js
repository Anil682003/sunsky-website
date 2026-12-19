import { describe, it, expect } from 'vitest';
import { splitSeoContent, hotelSeoBlock } from './hotelSeoContent';

describe('splitSeoContent', () => {
  it('lifts a leading "## " heading out of the body', () => {
    const { heading, body } = splitSeoContent('## Op vakantie naar Senza\n\nOntdek de Turkse Rivièra.');
    expect(heading).toBe('Op vakantie naar Senza');
    expect(body).toBe('Ontdek de Turkse Rivièra.');
  });

  it('keeps a heading that is not the first line in the body', () => {
    const { heading, body } = splitSeoContent('Ontdek het hotel.\n\n## Ligging');
    expect(heading).toBe(null);
    expect(body).toBe('Ontdek het hotel.\n\n## Ligging');
  });

  it('does not take a "### " sub-heading as the title', () => {
    const { heading, body } = splitSeoContent('### Ligging\n\nAan zee.');
    expect(heading).toBe(null);
    expect(body).toBe('### Ligging\n\nAan zee.');
  });

  it('skips blank lines before the heading and handles CRLF', () => {
    const { heading, body } = splitSeoContent('\r\n\r\n## Titel\r\n\r\nTekst.');
    expect(heading).toBe('Titel');
    expect(body).toBe('Tekst.');
  });

  it('is empty for nothing at all', () => {
    expect(splitSeoContent(null)).toEqual({ heading: null, body: '' });
    expect(splitSeoContent('   \n  ')).toEqual({ heading: null, body: '' });
  });

  it('returns a heading with no body when that is all there is', () => {
    expect(splitSeoContent('## Alleen een titel')).toEqual({ heading: 'Alleen een titel', body: '' });
  });
});

describe('hotelSeoBlock', () => {
  it('is null when both fields are empty', () => {
    expect(hotelSeoBlock(null)).toBe(null);
    expect(hotelSeoBlock({ intro: '', content: null })).toBe(null);
    expect(hotelSeoBlock({ intro: '  ', content: '  ' })).toBe(null);
  });

  it('shows the intro alone', () => {
    expect(hotelSeoBlock({ intro: 'Korte intro.', content: null }))
      .toEqual({ heading: null, intro: 'Korte intro.', body: '' });
  });

  it('shows the main content alone', () => {
    expect(hotelSeoBlock({ intro: null, content: '## Titel\n\nTekst.' }))
      .toEqual({ heading: 'Titel', intro: '', body: 'Tekst.' });
  });

  it('splits both fields as the mock-up shows them', () => {
    expect(hotelSeoBlock({
      intro: 'Ontdek Senza aan de Turkse Rivièra.',
      content: '## Op vakantie naar Senza\n\nVergelijk de beschikbare vakanties.',
    })).toEqual({
      heading: 'Op vakantie naar Senza',
      intro: 'Ontdek Senza aan de Turkse Rivièra.',
      body: 'Vergelijk de beschikbare vakanties.',
    });
  });
});
