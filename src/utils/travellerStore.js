/**
 * The travellers' names, remembered between visits (Levent, 2 Dec 2026).
 *
 * The party itself (counts, rooms, children's dates of birth) lives in utils/paxStore. This keeps
 * what only the checkout asks for: each traveller's first and last name WITH their date of birth,
 * so the next checkout opens with the names already filled in.
 *
 * RULES:
 *
 * 1. EIGHT DAYS, the same window as paxStore, sliding on each save. Past it the record is deleted
 *    from the browser (`purgeTravellers()` runs on import), not merely ignored.
 *
 * 2. THE LAST CONFIRMED GROUP, NOT A HISTORY. The checkout saves the whole list when the traveller
 *    confirms their names, replacing what was there: somebody no longer in the group is gone.
 *
 * 3. IT FOLLOWS THE PARTY. Whenever the party is saved anywhere on the site (paxStore.savePax),
 *    `reconcileTravellers` keeps the travellers who are still in it and deletes the rest:
 *    the first N adults for N adults, and each child by their date of birth (a child whose date was
 *    changed in the same place keeps their name with the new date).
 *
 * 4. AN ALLOW-LIST. Only first name, last name, date of birth and whether the row was a child are
 *    stored, whatever the caller passes.
 *
 * Storage is best-effort: blocked or full storage means the names are typed again, as before.
 */

import { preferenceStorage } from './deviceStorage';
import { MAX_STORED_TRAVELLERS } from '../config/travellers';

// A preference: kept between visits only with the Functionele cookies consent, else for this tab
// only (utils/deviceStorage), like the party it belongs to.
const KEY = 'sunsky.travellers';

/** How long the names survive without being saved again: 8 days, like the party (paxStore). */
export const TRAVELLERS_TTL_MS = 8 * 24 * 60 * 60 * 1000;

const MAX_TEXT = 100;

const isIsoDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? ''));
const text = (v) => (typeof v === 'string' ? Array.from(v.trim()).slice(0, MAX_TEXT).join('') : '');

/** One stored traveller, or null when there is no name to remember. */
const cleanOne = (t) => {
  if (!t || typeof t !== 'object') return null;
  const firstName = text(t.firstName);
  const lastName = text(t.lastName);
  if (!firstName && !lastName) return null;
  return {
    firstName,
    lastName,
    dateOfBirth: isIsoDate(t.dateOfBirth) ? t.dateOfBirth : '',
    child: t.child === true,
  };
};

const cleanList = (list) => (Array.isArray(list) ? list : [])
  .map(cleanOne).filter(Boolean).slice(0, MAX_STORED_TRAVELLERS);

const readRaw = () => {
  try {
    const raw = JSON.parse(preferenceStorage()?.getItem(KEY) ?? null);
    return raw && typeof raw === 'object' ? raw : null;
  } catch { return null; }
};

const write = (list) => {
  try {
    if (!list.length) preferenceStorage()?.removeItem(KEY);
    else preferenceStorage()?.setItem(KEY, JSON.stringify({ list, at: Date.now() }));
  } catch { /* full or blocked storage: nothing kept */ }
};

/** Delete an expired record (or one without a timestamp). True if something was removed. */
export const purgeTravellers = () => {
  const raw = readRaw();
  if (!raw) return false;
  const at = Number(raw.at);
  if (Number.isFinite(at) && Date.now() - at < TRAVELLERS_TTL_MS) return false;
  try { preferenceStorage()?.removeItem(KEY); } catch { /* nothing to remove from */ }
  return true;
};

/** The remembered travellers, [] when none, expired or unreadable. */
export const loadTravellers = () => {
  if (purgeTravellers()) return [];
  return cleanList(readRaw()?.list);
};

/**
 * Remember this group, replacing the previous one (rule 2), and restart the 8 days.
 * Rows without any name are left out.
 */
export const saveTravellers = (list) => {
  const clean = cleanList(list);
  write(clean);
  return clean;
};

/** Forget the names outright. */
export const clearTravellers = () => {
  try { preferenceStorage()?.removeItem(KEY); } catch { /* nothing to remove from */ }
};

/**
 * PURE. Which stored travellers are still in this party (rule 3).
 *
 * Adults: the first `adults` stored adults, in their order. Children: for each child slot, the
 * stored child with that date of birth; failing that, the stored child in the same position when
 * the slot has a DIFFERENT date (the date was changed), which keeps the name and takes the new
 * date. A slot with no date takes nobody. Stored travellers left over are dropped.
 *
 * @param {object[]} stored  from loadTravellers()
 * @param {{adults:string|number, children:string|number, childDobs?:string}} pax
 */
export function travellersForParty(stored, pax) {
  const list = cleanList(stored);
  const nAdults = Math.max(0, parseInt(pax?.adults, 10) || 0);
  const nChildren = Math.max(0, parseInt(pax?.children, 10) || 0);
  const dobs = String(pax?.childDobs ?? '').split(',').map((s) => s.trim());

  const adults = list.filter((t) => !t.child).slice(0, nAdults);
  const kids = list.filter((t) => t.child);
  const used = new Set();
  const keptKids = [];
  for (let i = 0; i < nChildren; i++) {
    const dob = isIsoDate(dobs[i]) ? dobs[i] : '';
    if (!dob) continue;
    let k = kids.findIndex((t, j) => !used.has(j) && t.dateOfBirth === dob);
    if (k === -1 && kids[i] && !used.has(i) && kids[i].dateOfBirth && kids[i].dateOfBirth !== dob
      && !dobs.includes(kids[i].dateOfBirth)) k = i;
    if (k === -1) continue;
    used.add(k);
    keptKids.push({ ...kids[k], dateOfBirth: dob });
  }
  return [...adults, ...keptKids];
}

/**
 * The party was just saved somewhere on the site: keep the travellers still in it, delete the
 * rest. Nothing is written when nothing changed, so the 8 days are not restarted by browsing.
 */
export const reconcileTravellers = (pax) => {
  const stored = loadTravellers();
  if (!stored.length) return stored;
  const kept = travellersForParty(stored, pax);
  if (JSON.stringify(kept) !== JSON.stringify(stored)) write(kept);
  return kept;
};

const sameName = (a, b) => !!a && !!b
  && text(a.firstName).toLowerCase() === text(b.firstName).toLowerCase()
  && text(a.lastName).toLowerCase() === text(b.lastName).toLowerCase();

/**
 * PURE. The checkout's traveller rows with the remembered names filled in.
 *
 * Only EMPTY fields are filled; nothing typed or taken from the account is overwritten.
 *   - A child row is matched by its date of birth (the one the search priced).
 *   - An adult row that already has a name (traveller 1 from the account) takes the stored adult
 *     with that name, for the date of birth.
 *   - The other adult rows take the remaining stored adults in order: name and date of birth.
 *
 * @param {object[]} rows   seeded checkout rows (Checkout.jsx seedTravellers)
 * @param {object[]} stored from loadTravellers()
 */
export function prefillTravellers(rows, stored) {
  const list = cleanList(stored);
  if (!list.length || !Array.isArray(rows)) return rows;
  const adults = list.filter((t) => !t.child);
  const kids = list.filter((t) => t.child);
  const usedA = new Set();
  const usedK = new Set();
  const fill = (row, t) => ({
    ...row,
    firstName: row.firstName || t.firstName,
    lastName: row.lastName || (t.lastName || '').toUpperCase(),
    // A date already there (typed, or locked from the search) stays.
    dateOfBirth: (row.dateOfBirth || row.dobLocked) ? row.dateOfBirth : (t.dateOfBirth || ''),
  });

  const out = rows.map((row) => {
    if (row.isSearchChild) {
      const dob = row.dateOfBirth || row.searchDob;
      if (!dob) return row;
      const k = kids.findIndex((t, j) => !usedK.has(j) && t.dateOfBirth === dob);
      if (k === -1) return row;
      usedK.add(k);
      return fill(row, kids[k]);
    }
    if (row.firstName || row.lastName) {
      const a = adults.findIndex((t, j) => !usedA.has(j) && sameName(t, row));
      if (a === -1) return row;
      usedA.add(a);
      return fill(row, adults[a]);
    }
    return row;
  });
  // Empty adult rows, in order, from the adults nobody has claimed yet.
  return out.map((row) => {
    if (row.isSearchChild || row.firstName || row.lastName) return row;
    const a = adults.findIndex((_, j) => !usedA.has(j));
    if (a === -1) return row;
    usedA.add(a);
    return fill(row, adults[a]);
  });
}

// Enforce the window at load, whatever page the visitor lands on.
purgeTravellers();
