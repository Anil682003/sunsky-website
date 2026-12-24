import { describe, it, expect } from 'vitest';
import { priceCovers } from './priceCovers';

describe('what a card’s from-price covers', () => {
  const pkg = (extra) => ({ pricePerPerson: 551, ...extra });

  it('is flight + hotel when the package paid for a flight', () => {
    expect(priceCovers(pkg({ components: { flight: 484.68, hotel: 298 } }))).toBe('flightHotel');
    // A package summarised without its component split still carries its flight.
    expect(priceCovers(pkg({ flight: { outbound: {}, inbound: {} } }))).toBe('flightHotel');
  });

  it('is hotel only when the package shows no flight to pay for', () => {
    expect(priceCovers(pkg({ components: { flight: 0, hotel: 298 } }))).toBe('hotelOnly');
  });

  it('says nothing rather than guessing', () => {
    expect(priceCovers(null)).toBe(null);
    expect(priceCovers(pkg())).toBe(null);
    expect(priceCovers(pkg({ components: { hotel: 298 } }))).toBe(null);
  });
});
