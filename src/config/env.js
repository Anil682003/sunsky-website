// Settings that come from the build (.env). Browser code only: plain Node scripts (the "Show all"
// warmer) have no import.meta.env, so nothing they import may import this file.

/** The price cache. */
export const CONTRACTS_API = import.meta.env.VITE_CACHE_API_URL || 'https://cache.holidaybooking.be';

/** Stripe's public key; a placeholder containing "REPLACE" means card payment is not set up. */
export const STRIPE_PK = import.meta.env.VITE_STRIPE_PUBLIC_KEY;
