import { describe, it, expect } from 'vitest';
import { sectionGroup, sectionFlag, footerGroups, commercialRows } from './footerGroups';

const link = (label, url, active = true) => ({ label, url, active });

describe('sectionGroup', () => {
  it('takes the CMS field when it is set', () => {
    expect(sectionGroup({ group: 'commercial', links: [link('Privacy', '/p/privacy')] })).toBe('commercial');
    expect(sectionGroup({ group: 'legal', links: [link('Turkije', '/alle-vakanties/turkije')] })).toBe('legal');
    expect(sectionGroup({ group: ' COMMERCIAL ', links: [] })).toBe('commercial');
  });

  it('reads an ungrouped section from its links', () => {
    // The five live commercial groups: ordinary search paths, nothing else.
    expect(sectionGroup({
      links: [link('Vakanties vanaf Brussel', '/vakanties-vanaf-brussel'), link('Alle vakanties', '/vakanties-vanaf-belgie')],
    })).toBe('commercial');

    // A static page anywhere in the group makes it a company or legal one.
    expect(sectionGroup({
      links: [link('Contact', '/faq'), link('Over SUNSKY', '/p/about-sunsky#over-sunsky')],
    })).toBe('legal');

    // So does a PDF on storage, and so does the cookie-settings token.
    expect(sectionGroup({ links: [link('Voorwaarden', 'https://storage/terms.pdf')] })).toBe('legal');
    expect(sectionGroup({ links: [link('Cookie instellingen', '#cookie-instellingen')] })).toBe('legal');
  });

  it('keeps an empty group out of the commercial block', () => {
    expect(sectionGroup({ links: [] })).toBe('legal');
    expect(sectionGroup({ links: [link('Hidden', '/x', false)] })).toBe('legal');
  });
});

describe('sectionFlag', () => {
  it('accepts a two-letter code in any case and nothing else', () => {
    expect(sectionFlag({ flag: 'be' })).toBe('BE');
    expect(sectionFlag({ flag: ' NL ' })).toBe('NL');
    expect(sectionFlag({ flag: 'BEL' })).toBeNull();
    expect(sectionFlag({})).toBeNull();
  });
});

describe('footerGroups', () => {
  const sections = [
    { key: 'bedrijf', title: 'BEDRIJF', links: [link('Over SUNSKY', '/p/about-sunsky')] },
    { key: 'be', title: 'Vliegen vanaf België', flag: 'BE', links: [link('Brussel', '/vakanties-vanaf-brussel')] },
    { key: 'leeg', title: 'Leeg', links: [] },
    { key: 'naamloos', title: '', links: [link('Iets', '/iets')] },
  ];

  it('splits the two areas and drops what cannot be drawn', () => {
    const { commercial, legal } = footerGroups(sections);
    expect(commercial.map((s) => s.title)).toEqual(['Vliegen vanaf België']);
    expect(legal.map((s) => s.title)).toEqual(['BEDRIJF']);
  });

  it('survives a missing or broken configuration', () => {
    expect(footerGroups(undefined)).toEqual({ commercial: [], legal: [] });
    expect(footerGroups(null)).toEqual({ commercial: [], legal: [] });
  });

  it('keeps only the active links of a section', () => {
    const [group] = footerGroups([
      { title: 'Populair', links: [link('Turkije', '/a'), link('Oud', '/b', false)] },
    ]).commercial;
    expect(group.links.map((l) => l.label)).toEqual(['Turkije']);
  });
});

describe('commercialRows', () => {
  const g = (title, flag) => ({ title, flag: flag || null, links: [link('x', '/x')] });

  it('puts the flagged groups in the country row', () => {
    const rows = commercialRows([
      g('België', 'BE'), g('Nederland', 'NL'), g('Duitsland', 'DE'),
      g('Populaire bestemmingen'), g('Voordelige vakanties'),
    ]);
    expect(rows.countries.map((s) => s.title)).toEqual(['België', 'Nederland', 'Duitsland']);
    expect(rows.wide.map((s) => s.title)).toEqual(['Populaire bestemmingen', 'Voordelige vakanties']);
  });

  it('falls back to the dashboard order when no flags are set', () => {
    const rows = commercialRows([g('a'), g('b'), g('c'), g('d'), g('e')]);
    expect(rows.countries.map((s) => s.title)).toEqual(['a', 'b', 'c']);
    expect(rows.wide.map((s) => s.title)).toEqual(['d', 'e']);
  });

  it('handles fewer groups than the design has slots', () => {
    const rows = commercialRows([g('a')]);
    expect(rows.countries).toHaveLength(1);
    expect(rows.wide).toHaveLength(0);
    expect(commercialRows([])).toEqual({ countries: [], wide: [] });
  });
});

describe('the footer in English (04C-D.07)', () => {
  const live = [
    { key: 'be', title: 'Vliegen vanaf België', links: [link('Vakanties vanaf Brussel', '/a'), link('Alle vakanties vanaf België', '/b')] },
    { key: 'top', title: 'Populaire bestemmingen', links: [link('Vakantie Turkije', '/c'), link('Goedkope vakanties Tunesië', '/d')] },
    { key: 'ks', title: 'Klantenservice', links: [link('Veelgestelde vragen', '/faq'), { ...link('Klachten & geschillen', '/p/x'), labelEn: 'Complaints' }, link('Iets nieuws', '/p/y')] },
  ];
  it('shows the English of the dashboard, else the known English, else the label', () => {
    const { commercial, legal } = footerGroups(live, 'en');
    expect(commercial.map((s) => [s.title, ...s.links.map((l) => l.label)])).toEqual([
      ['Flying from Belgium', 'Holidays from Brussels', 'All holidays from Belgium'],
      ['Popular destinations', 'Holidays in Turkey', 'Cheap holidays in Tunisia'],
    ]);
    expect(legal[0].links.map((l) => l.label)).toEqual(['Frequently asked questions', 'Complaints', 'Iets nieuws']);
  });
  it('is untouched in Dutch', () => {
    expect(footerGroups(live).commercial[0].title).toBe('Vliegen vanaf België');
    expect(footerGroups(live, 'nl').legal[0].links[1].label).toBe('Klachten & geschillen');
  });
});
