// A Hotelbeds offer for rooms of different shapes (3 adults in 2 rooms = a double + a single) is
// one rate per room shape: `rateKeys` lists them, `parts` says which room and party each is for
// (admin completeCombinations). `rateKey` alone is only the first room's. These helpers keep
// every room of such an offer together when it is checked, compared or handed to the booking.

/** Every rateKey of a multi-entry offer, or null for an offer with one rate. */
export const offerRateKeys = (rate) =>
  (Array.isArray(rate?.rateKeys) && rate.rateKeys.length > 1 ? rate.rateKeys : null);

/** One key for the whole offer: remarks and charges checked for it belong to all its rooms. */
export const offerKey = (rate) => {
  const keys = offerRateKeys(rate);
  return keys ? keys.join('|') : (rate?.rateKey || null);
};

/** The body for /hotel-availability/checkrate: every room of the offer is checked. */
export const checkrateBody = (rate) => {
  const keys = offerRateKeys(rate);
  return keys ? { rateKey: rate.rateKey, rateKeys: keys } : { rateKey: rate?.rateKey };
};
