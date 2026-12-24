// An airport transfer sold with a flight + hotel package is inside the one package margin, and the
// cancellation insurance is 7% with a minimum of € 30 per insured person (Levent, 23 Dec 2026).
// The same numbers as the admin's tests (marginApply.test.js, checkoutInsurance.test.js): the two
// sides must agree to the cent.
import { describe, it, expect } from 'vitest';
import { packageMarginOf, packageTransferPrice } from './margins';
import { DEFAULT_PRICING, priceInsurance } from './checkoutPricing';

const LIVE = { apply: true, dynamicPackage: { enabled: true, baseMargin: 50, variablePercent: 10, minMargin: 50 } };
const HIGH_MIN = { apply: true, dynamicPackage: { enabled: true, baseMargin: 50, variablePercent: 6, minMargin: 100 } };

describe('a transfer inside the package margin', () => {
  it('brings its part of the margin once, so the lines add up to one margin on the whole package', () => {
    const t = packageTransferPrice(LIVE, { flightNet: 600, hotelNet: 1000, transferNet: 80 });
    expect(t).toEqual({ selling: 88, margin: 8 });
    expect(packageMarginOf(LIVE, { flightNet: 600, hotelNet: 1000 }) + t.margin)
      .toBe(packageMarginOf(LIVE, { flightNet: 600, hotelNet: 1000, transferNet: 80 }));
  });
  it('a package still under its minimum margin: nothing extra', () => {
    expect(packageTransferPrice(HIGH_MIN, { flightNet: 200, hotelNet: 300, transferNet: 80 })).toEqual({ selling: 80, margin: 0 });
  });
  it('margins not applied, or not read: the supplier price', () => {
    for (const cfg of [{ apply: false }, undefined]) {
      expect(packageTransferPrice(cfg, { flightNet: 600, hotelNet: 1000, transferNet: 80 })).toEqual({ selling: 80, margin: 0 });
    }
  });
});

describe('cancellation insurance: 7%, at least € 30 per insured person', () => {
  const cancel = DEFAULT_PRICING.insurance.cancellation;
  it.each([[1650, 2, 116], [500, 2, 60], [1650, 4, 120], [100, 1, 30]])('trip %d for %d: € %d', (baseSubtotal, pax, price) => {
    expect(priceInsurance(cancel, { pax, baseSubtotal })).toBe(price);
  });
  it('a rate without a minimum, and all-in, stay a plain percentage', () => {
    expect(priceInsurance({ ...cancel, minPerPerson: undefined }, { pax: 2, baseSubtotal: 500 })).toBe(35);
    expect(priceInsurance(DEFAULT_PRICING.insurance.allin, { pax: 2, baseSubtotal: 500 })).toBe(43);
  });
});
