import { describe, it, expect } from 'vitest';
import { fullCountryInLocation, readableLocation } from './hotelLocation';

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

describe('readableLocation', () => {
  it('drops the flag and stops the database shouting', () => {
    // The four the client sent. Windows draws the flag as its letter pair, which is why they
    // reach us written as "EG HURGHADA".
    expect(readableLocation('🇪🇬 HURGHADA, Egypte', 'nl', 'EG')).toBe('Hurghada, Egypte');
    expect(readableLocation('🇹🇷 ANTALYA, Turkije', 'nl', 'TR')).toBe('Antalya, Turkije');
    expect(readableLocation('🇪🇸 PLAYA DE MURO, Spanje', 'nl', 'ES')).toBe('Playa de Muro, Spanje');
    expect(readableLocation('🇪🇸 COSTA ADEJE, Spanje', 'nl', 'ES')).toBe('Costa Adeje, Spanje');
  });

  it('still writes out a country saved as a bare code', () => {
    expect(readableLocation('🇹🇷 ANTALYA, TR', 'nl', 'TR')).toBe('Antalya, Turkije');
    expect(readableLocation('LIMASSOL, NY', 'en', 'NY')).toBe('Limassol, Cyprus');
  });

  it('drops a country code someone typed out, but only the hotel’s own', () => {
    expect(readableLocation('EG HURGHADA, Egypte', 'nl', 'EG')).toBe('Hurghada, Egypte');
    expect(readableLocation('ES, PLAYA DE MURO, Spanje', 'nl', 'ES')).toBe('Playa de Muro, Spanje');
    // Not this hotel's country: it is part of the name, so it stays.
    expect(readableLocation('TR ANTALYA, Turkije', 'nl', 'ES')).toBe('Tr Antalya, Turkije');
  });

  it('leaves a location that was written out properly alone', () => {
    expect(readableLocation('Costa Adeje, Spanje', 'nl', 'ES')).toBe('Costa Adeje, Spanje');
    expect(readableLocation('🇹🇷 Antalya, Turkey', 'en', 'TR')).toBe('Antalya, Turkey');
    // Capitals inside a word are the author's, not the database's.
    expect(readableLocation('🇬🇧 McLeod Bay, Verenigd Koninkrijk', 'nl', 'GB')).toBe('McLeod Bay, Verenigd Koninkrijk');
  });

  it('capitalises the first word even when it is a small one', () => {
    expect(readableLocation('🇪🇸 LAS PALMAS, Spanje', 'nl', 'ES')).toBe('Las Palmas, Spanje');
    expect(readableLocation('🇧🇪 DE PANNE, België', 'nl', 'BE')).toBe('De Panne, België');
    expect(readableLocation('🇪🇸 PUERTO DE LA CRUZ, Spanje', 'nl', 'ES')).toBe('Puerto de la Cruz, Spanje');
    expect(readableLocation('🇪🇸 COSTA DEL SOL, Spanje', 'nl', 'ES')).toBe('Costa del Sol, Spanje');
  });

  it('keeps accents, hyphens, apostrophes and numerals intact', () => {
    expect(readableLocation('🇪🇸 MÁLAGA, Spanje', 'nl', 'ES')).toBe('Málaga, Spanje');
    expect(readableLocation('🇳🇱 \'S-HERTOGENBOSCH, Nederland', 'nl', 'NL')).toBe('\'s-Hertogenbosch, Nederland');
    expect(readableLocation('🇪🇸 L\'ESTARTIT, Spanje', 'nl', 'ES')).toBe('L\'Estartit, Spanje');
    expect(readableLocation('🇪🇸 PLAYA-BLANCA, Spanje', 'nl', 'ES')).toBe('Playa-Blanca, Spanje');
    expect(readableLocation('🇻🇦 CITTA II, Vaticaanstad', 'nl', 'VA')).toBe('Citta II, Vaticaanstad');
  });

  it('survives nothing at all', () => {
    expect(readableLocation(undefined, 'nl', 'ES')).toBe('');
    expect(readableLocation('', 'nl', undefined)).toBe('');
  });
});
