import { describe, it, expect } from 'vitest';
import { fullCountryInLocation } from './hotelLocation';

describe('fullCountryInLocation', () => {
  it('writes out a trailing country code in the page language', () => {
    expect(fullCountryInLocation('🇹🇷 ANTALYA, TR', 'nl')).toBe('🇹🇷 ANTALYA, Turkije');
    expect(fullCountryInLocation('PLAYA DE MURO, es', 'nl')).toBe('PLAYA DE MURO, Spanje');
    expect(fullCountryInLocation('LIMASSOL, NY', 'nl')).toBe('LIMASSOL, Cyprus');
    expect(fullCountryInLocation('HURGHADA, EG', 'en')).toBe('HURGHADA, Egypt');
  });

  it('leaves a full name, a text without a country, or an unknown code as saved', () => {
    expect(fullCountryInLocation('🇹🇷 ANTALYA, Turkije', 'nl')).toBe('🇹🇷 ANTALYA, Turkije');
    expect(fullCountryInLocation('ANTALYA', 'nl')).toBe('ANTALYA');
    expect(fullCountryInLocation('SOMEWHERE, ZZ', 'nl')).toBe('SOMEWHERE, ZZ');
    expect(fullCountryInLocation(undefined, 'nl')).toBe('');
  });
});
