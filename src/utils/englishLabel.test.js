import { describe, it, expect } from 'vitest';
import { englishLabel, localLabel, footerLine } from './englishLabel';
import { readableLocation } from './hotelLocation';

describe('the dashboard\'s short labels in English (04C-D.07)', () => {
  it.each([
    ['Alle vakanties', 'All holidays'], ['Zonvakanties', 'Sun holidays'], ['Zomervakantie', 'Summer holidays'],
    ['Vroegboekvakanties', 'Early booking holidays'], ['Spanje', 'Spain'], ['Turkse Riviera', 'Turkish Riviera'],
    ['Familievakantie Turkije', 'Family holidays in Turkey'], ['Last minute Spanje', 'Last minute Spain'],
    ['All inclusive Egypte', 'All inclusive Egypt'], ['Stedentrip Londen', 'City trip to London'],
    ['Bekijk alle stedentrips', 'View all city trips'], ['Goedkope vakanties Turkije', 'Cheap holidays in Turkey'],
    ['Luxury Collection', 'Luxury Collection'], ['Honeymoon', 'Honeymoon'], ['Mallorca', 'Mallorca'],
  ])('%s → %s', (nl, en) => expect(englishLabel(nl)).toBe(en));

  it('leaves Dutch pages and missing labels alone', () => {
    expect(localLabel('Zonvakanties', 'nl')).toBe('Zonvakanties');
    expect(localLabel(undefined, 'nl')).toBeUndefined();
    expect(localLabel('', 'en')).toBe('');
    expect(footerLine('© SUNSKY · Alle rechten voorbehouden', 'nl')).toBe('© SUNSKY · Alle rechten voorbehouden');
    expect(footerLine('© SUNSKY · Alle rechten voorbehouden', 'en')).toBe('© SUNSKY · All rights reserved');
  });

  it('names a hotel card\'s country in the page\'s language', () => {
    expect(readableLocation('🇪🇬 HURGHADA, Egypte', 'en', 'EG')).toBe('Hurghada, Egypt');
    expect(readableLocation('🇪🇬 HURGHADA, Egypte', 'nl', 'EG')).toBe('Hurghada, Egypte');
  });
});

describe('places from Geo Data and the departure airports', () => {
  it('reads English on the English site and as written on the Dutch one', () => {
    expect(localLabel('Brussel', 'en')).toBe('Brussels');
    expect(localLabel('Malediven', 'en')).toBe('Maldives');
    expect(localLabel('Alicante & omgeving', 'en')).toBe('Alicante & surroundings');
    expect(localLabel('Noord - Sardinië', 'en')).toBe('Northern Sardinia');
    expect(localLabel('Vakanties vanaf Brussel', 'en')).toBe('Holidays from Brussels');
    expect(localLabel('Alicante & omgeving', 'nl')).toBe('Alicante & omgeving');
    expect(localLabel('Koh Samui', 'en')).toBe('Koh Samui');
    expect(localLabel('All Inclusive', 'en')).toBe('All Inclusive');
    expect(localLabel('Bekijk alle all inclusive vakanties', 'en')).toBe('View all inclusive holidays');
    expect(localLabel('Bekijk alle stedentrips', 'en')).toBe('View all city trips');
  });
});
