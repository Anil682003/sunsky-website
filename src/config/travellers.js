// Party rules more than one file needs. The maximum number of ROOMS is not here on purpose: the
// stay bar (5), the homepage (8) and the stored party (10) each have their own.

/** Age of a child until the traveller picks one. Hotelbeds rejects a child with no age at all. */
export const DEFAULT_CHILD_AGE = 8;

/** Ceiling on the travellers a browser stores. It only stops nonsense, never a real party. */
export const MAX_STORED_TRAVELLERS = 40;
