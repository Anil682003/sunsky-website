/**
 * PURE. What a hotel card's from-price actually paid for, read from the package the price came
 * from rather than assumed, so the label over it can never promise a flight the price did not
 * include (Levent, 13 Dec 2026).
 *
 * The homepage prices a hotel through the package engine, so today every priced card is a
 * flight + hotel trip. This keeps the label honest if that ever stops being true.
 *
 * @param {{components?:{flight?:number}, flight?:object}|null} pkg
 * @returns {'flightHotel'|'hotelOnly'|null} null when the package says neither way
 */
export function priceCovers(pkg) {
  if (!pkg) return null;
  const flight = Number(pkg.components?.flight);
  if (flight > 0 || pkg.flight) return 'flightHotel';
  if (pkg.components && flight === 0) return 'hotelOnly';
  return null;
}
