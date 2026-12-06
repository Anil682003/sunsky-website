import { describe, it, expect } from 'vitest';
import { offerRateKeys, offerKey, checkrateBody } from './hotelOffer';

describe('a Hotelbeds offer of rooms of different shapes', () => {
  const combo = { rateKey: 'k1', rateKeys: ['k1', 'k2'] };

  it('keeps every room rate together', () => {
    expect(offerRateKeys(combo)).toEqual(['k1', 'k2']);
    expect(offerKey(combo)).toBe('k1|k2');
    expect(checkrateBody(combo)).toEqual({ rateKey: 'k1', rateKeys: ['k1', 'k2'] });
  });

  it('is not confused with another offer that shares its first room', () => {
    expect(offerKey({ rateKey: 'k1', rateKeys: ['k1', 'k3'] })).not.toBe(offerKey(combo));
  });

  it('leaves a one-rate offer exactly as it was', () => {
    for (const r of [{ rateKey: 'k1' }, { rateKey: 'k1', rateKeys: ['k1'] }, { rateKey: 'k1', rateKeys: null }]) {
      expect(offerRateKeys(r)).toBeNull();
      expect(offerKey(r)).toBe('k1');
      expect(checkrateBody(r)).toEqual({ rateKey: 'k1' });
    }
    expect(offerKey(null)).toBeNull();
  });
});
