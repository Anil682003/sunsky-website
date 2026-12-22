import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';
import { SITE_DESCRIPTION, SITE_TITLE, hotelDescription, hotelPlace, hotelTitle } from './hotelHead';

describe('hotel head text (08.21 §3)', () => {
  it('keeps the site-wide title and description equal to index.html', () => {
    const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain(`<title>${SITE_TITLE}</title>`);
    expect(html).toContain(`<meta name="description" content="${SITE_DESCRIPTION}" />`);
  });

  it('names the district before the city, and drops a district that repeats it', () => {
    expect(hotelPlace({ zoneName: 'Lara Beach & Kundu', city: 'Turkse Riviera' })).toBe('Lara Beach & Kundu, Turkse Riviera');
    expect(hotelPlace({ zoneName: 'alanya', city: 'Alanya' })).toBe('Alanya');
    expect(hotelPlace({ city: 'Alanya' })).toBe('Alanya');
    expect(hotelPlace({})).toBe('');
  });

  it('titles a hotel by name and place, and falls back to the site title with no name', () => {
    expect(hotelTitle('Delphin Imperial', 'Lara Beach & Kundu, Turkse Riviera'))
      .toBe('Delphin Imperial — Lara Beach & Kundu, Turkse Riviera | Sunsky');
    expect(hotelTitle('Delphin Imperial')).toBe('Delphin Imperial | Sunsky');
    expect(hotelTitle('  ')).toBe(SITE_TITLE);
  });

  it('describes a hotel from its stars, place, stay and own words, within 200 characters', () => {
    expect(hotelDescription({ name: 'X', stars: 5, place: 'Alanya', stay: '7 nachten', blurb: 'Aan  zee.' }))
      .toBe('5-sterren in Alanya. 7 nachten. Aan zee.');
    const long = hotelDescription({ name: 'X', stars: 4, place: 'Side', blurb: 'a'.repeat(400) });
    expect(long).toHaveLength(198);
    expect(long.endsWith('…')).toBe(true);
    expect(hotelDescription({ name: 'Senza' })).toBe('Boek Senza bij Sunsky. Veilig betalen, geen boekingskosten, directe bevestiging.');
    expect(hotelDescription({})).toBe(SITE_DESCRIPTION);
  });
});
