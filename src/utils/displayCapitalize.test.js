import { describe, it, expect } from 'vitest';
import { capitalizeForDisplay } from './displayCapitalize';

describe('capitalizeForDisplay', () => {
  it('capitalises allowlisted free text at any depth; leaves codes, enums and emails', () => {
    const body = {
      user: { firstName: 'ann', lastName: 'peeters', email: 'ann@x.be', language: 'nl' },
      bookings: [{ hotelName: 'hotel arts', bookingReference: 'ord-1', status: 'confirmed', city: 'palma' }],
    };
    capitalizeForDisplay(body);
    expect(body.user).toEqual({ firstName: 'Ann', lastName: 'Peeters', email: 'ann@x.be', language: 'nl' });
    expect(body.bookings[0]).toEqual({ hotelName: 'Hotel arts', bookingReference: 'ord-1', status: 'confirmed', city: 'Palma' });
  });

  it('is idempotent and ignores anything that is not plain JSON', () => {
    const once = capitalizeForDisplay({ title: 'about us' });
    expect(capitalizeForDisplay(once)).toEqual({ title: 'About us' });
    expect(capitalizeForDisplay('text')).toBe('text');
    expect(capitalizeForDisplay(null)).toBe(null);
  });
});
