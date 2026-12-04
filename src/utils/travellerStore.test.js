import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  loadTravellers, saveTravellers, purgeTravellers, travellersForParty, prefillTravellers, TRAVELLERS_TTL_MS,
} from './travellerStore';
import { savePax, loadPax, PAX_TTL_MS, validOccupancy, roomsFromOccupancy } from './paxStore';
import { grantFunctional, clearConsent } from '../test/consent';

const FAMILY = [
  { firstName: 'Levent', lastName: 'Test', dateOfBirth: '1974-06-26', child: false },
  { firstName: 'Alona', lastName: 'Test', dateOfBirth: '1990-09-08', child: false },
  { firstName: 'Eliz', lastName: 'Test', dateOfBirth: '2016-08-09', child: true },
  { firstName: 'Dilara', lastName: 'Test', dateOfBirth: '2020-01-01', child: true },
];

// A visitor who accepted Functionele cookies: party and names are kept between visits.
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); grantFunctional(); });
afterEach(() => { clearConsent(); vi.useRealTimers(); });

describe('8 days (Levent, 2 Dec 2026)', () => {
  it('the party and the names are both kept for 8 days, then deleted', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
    expect(PAX_TTL_MS).toBe(8 * 24 * 3600 * 1000);
    expect(TRAVELLERS_TTL_MS).toBe(PAX_TTL_MS);
    savePax({ adults: '2', children: '2', rooms: '1', childDobs: '2016-08-09,2020-01-01' });
    saveTravellers(FAMILY);
    vi.setSystemTime(new Date('2026-12-09T09:00:00Z'));   // 7 days later
    expect(loadPax()).not.toBeNull();
    expect(loadTravellers()).toHaveLength(4);
    vi.setSystemTime(new Date('2026-12-10T10:00:01Z'));   // 8 days later
    expect(loadPax()).toBeNull();
    expect(loadTravellers()).toEqual([]);
    expect(localStorage.getItem('sunsky.travellers')).toBeNull();
  });

  it('a record without a timestamp is deleted', () => {
    localStorage.setItem('sunsky.travellers', JSON.stringify({ list: FAMILY }));
    expect(purgeTravellers()).toBe(true);
  });
});

describe('room allocation', () => {
  it('is kept only while it adds up to the party', () => {
    expect(validOccupancy('3-0,1-2', 4, 2, 2)).toBe('3-0,1-2');
    expect(validOccupancy('3-0,1-2', 4, 2, 3)).toBe('');     // wrong room count
    expect(validOccupancy('2-0,2-1', 4, 2, 2)).toBe('');     // wrong children total
    expect(validOccupancy('4-0,0-2', 4, 2, 2)).toBe('');     // a room without an adult
    expect(validOccupancy('x', 2, 0, 1)).toBe('');
  });

  it('is stored with the party and gives the rooms back with their children', () => {
    savePax({ adults: '4', children: '2', rooms: '2', occupancy: '3-0,1-2', childDobs: '2016-08-09,2020-01-01' });
    const pax = loadPax();
    expect(pax.occupancy).toBe('3-0,1-2');
    expect(roomsFromOccupancy(pax.occupancy, pax.childDobs)).toEqual([
      { adults: 3, children: 0, dobs: [] },
      { adults: 1, children: 2, dobs: ['2016-08-09', '2020-01-01'] },
    ]);
  });

  it('a party saved without one (or with a wrong one) has none', () => {
    savePax({ adults: '4', children: '0', rooms: '2', occupancy: '1-0,1-0' });
    expect(loadPax().occupancy).toBeUndefined();
  });
});

describe('names follow the party', () => {
  it('only names are stored, empty rows are left out', () => {
    saveTravellers([...FAMILY, { firstName: '', lastName: '', dateOfBirth: '2000-01-01' }, { firstName: 'X', cardNumber: '4242' }]);
    const list = loadTravellers();
    expect(list).toHaveLength(5);
    expect(list[4]).toEqual({ firstName: 'X', lastName: '', dateOfBirth: '', child: false });
  });

  it('a child removed from the party is deleted, the others stay', () => {
    saveTravellers(FAMILY);
    savePax({ adults: '2', children: '1', rooms: '1', childDobs: '2020-01-01' });
    expect(loadTravellers().map((t) => t.firstName)).toEqual(['Levent', 'Alona', 'Dilara']);
  });

  it('an adult removed: the first N adults stay', () => {
    saveTravellers(FAMILY);
    savePax({ adults: '1', children: '2', rooms: '1', childDobs: '2016-08-09,2020-01-01' });
    expect(loadTravellers().map((t) => t.firstName)).toEqual(['Levent', 'Eliz', 'Dilara']);
  });

  it("a child's changed date keeps the name with the new date", () => {
    saveTravellers(FAMILY);
    savePax({ adults: '2', children: '2', rooms: '1', childDobs: '2016-08-10,2020-01-01' });
    const eliz = loadTravellers().find((t) => t.firstName === 'Eliz');
    expect(eliz.dateOfBirth).toBe('2016-08-10');
  });

  it('a new child without a date takes nobody', () => {
    expect(travellersForParty(FAMILY, { adults: 2, children: 3, childDobs: '2016-08-09,2020-01-01,' })
      .map((t) => t.firstName)).toEqual(['Levent', 'Alona', 'Eliz', 'Dilara']);
    expect(travellersForParty(FAMILY, { adults: 2, children: 1, childDobs: '' })
      .map((t) => t.firstName)).toEqual(['Levent', 'Alona']);
  });

  it('nothing is rewritten when the party did not change', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
    saveTravellers(FAMILY);
    const before = localStorage.getItem('sunsky.travellers');
    vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
    savePax({ adults: '2', children: '2', rooms: '1', childDobs: '2016-08-09,2020-01-01' });
    expect(localStorage.getItem('sunsky.travellers')).toBe(before);
  });
});

describe('prefill at checkout', () => {
  const row = (extra = {}) => ({ firstName: '', lastName: '', dateOfBirth: '', dobLocked: false, isSearchChild: false, ...extra });

  it('fills adults in order and children by date of birth', () => {
    const rows = [row(), row(), row({ isSearchChild: true, dateOfBirth: '2020-01-01', searchDob: '2020-01-01', dobLocked: true }),
      row({ isSearchChild: true, dateOfBirth: '2016-08-09', searchDob: '2016-08-09', dobLocked: true })];
    const out = prefillTravellers(rows, FAMILY);
    expect(out.map((r) => `${r.firstName} ${r.lastName} ${r.dateOfBirth}`)).toEqual([
      'Levent TEST 1974-06-26', 'Alona TEST 1990-09-08', 'Dilara TEST 2020-01-01', 'Eliz TEST 2016-08-09',
    ]);
  });

  it('never overwrites what is there; the account holder keeps row 1 and gets their own date', () => {
    const rows = [row({ firstName: 'Alona', lastName: 'TEST' }), row()];
    const out = prefillTravellers(rows, FAMILY);
    expect(out[0]).toMatchObject({ firstName: 'Alona', lastName: 'TEST', dateOfBirth: '1990-09-08' });
    expect(out[1]).toMatchObject({ firstName: 'Levent', dateOfBirth: '1974-06-26' });
  });

  it('a child with a different date gets no name', () => {
    const rows = [row(), row({ isSearchChild: true, dateOfBirth: '2018-05-05', dobLocked: true })];
    expect(prefillTravellers(rows, FAMILY)[1].firstName).toBe('');
  });

  it('nothing stored: the rows are unchanged', () => {
    const rows = [row()];
    expect(prefillTravellers(rows, [])).toBe(rows);
  });
});

describe('cookie consent (Functionele cookies)', () => {
  it('without it the names are kept for this tab only, never in localStorage', () => {
    clearConsent();
    saveTravellers(FAMILY);
    expect(localStorage.getItem('sunsky.travellers')).toBeNull();
    expect(sessionStorage.getItem('sunsky.travellers')).not.toBeNull();
    expect(loadTravellers()).toHaveLength(4);
  });
});
