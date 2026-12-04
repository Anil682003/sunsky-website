// The hotel page's selection kept for the way back from the checkout (Levent, 3 Dec 2026).
import { describe, it, expect, beforeEach } from 'vitest';
import { readRestore, makeRestore, saveRestore, consumeRestore, LIVE_MAX_AGE_MS } from './selectionRestore';

const NOW = 1_800_000_000_000;
const rec = (over = {}) => makeRestore('492081', {
  ovr: { nights: 6, travelDays: 9, origin: 'CGN' }, selectedISO: '2027-04-06', selectedDep: '2027-04-05',
  live: { rooms: { rooms: [{ rateKey: 'r1' }] }, flights: { flights: [] } }, ...over,
}, NOW);

describe('readRestore', () => {
  it('this hotel, written just now: the selection and its live answers', () => {
    const r = readRestore({ other: 1, hdRestore: rec() }, '492081', NOW + 60_000);
    expect(r.selectedISO).toBe('2027-04-06');
    expect(r.ovr).toEqual({ nights: 6, travelDays: 9, origin: 'CGN' });
    expect(r.live.rooms.rooms[0].rateKey).toBe('r1');
  });
  it('another hotel, no record, or another version: nothing', () => {
    expect(readRestore({ hdRestore: rec() }, '111', NOW)).toBe(null);
    expect(readRestore(null, '492081', NOW)).toBe(null);
    expect(readRestore({}, '492081', NOW)).toBe(null);
    expect(readRestore({ hdRestore: { ...rec(), v: 99 } }, '492081', NOW)).toBe(null);
    expect(readRestore({ hdRestore: rec() }, undefined, NOW)).toBe(null);
  });
  it('too old (or from the future): the question stays, the live answers go', () => {
    const old = readRestore({ hdRestore: rec() }, '492081', NOW + LIVE_MAX_AGE_MS + 1);
    expect(old.selectedISO).toBe('2027-04-06');
    expect(old.live).toBe(null);
    expect(readRestore({ hdRestore: rec() }, '492081', NOW - 1).live).toBe(null);
  });
});

describe('saveRestore / consumeRestore: the current history entry, router fields kept', () => {
  beforeEach(() => { window.history.replaceState({ usr: { checkIn: '2027-04-06' }, key: 'abc', idx: 3 }, ''); });

  it('writes the record next to the router state, then takes only it out again', () => {
    const href = window.location.href;
    expect(saveRestore(rec())).toBe(true);
    expect(window.history.state.key).toBe('abc');
    expect(window.history.state.idx).toBe(3);
    expect(window.history.state.usr.checkIn).toBe('2027-04-06');
    expect(readRestore(window.history.state.usr, '492081', NOW).selectedDep).toBe('2027-04-05');
    consumeRestore();
    expect(window.history.state).toEqual({ usr: { checkIn: '2027-04-06' }, key: 'abc', idx: 3 });
    expect(window.location.href).toBe(href);
  });
  it('no router entry to write into: refused, nothing thrown', () => {
    window.history.replaceState(null, '');
    expect(saveRestore(rec())).toBe(false);
    expect(() => consumeRestore()).not.toThrow();
  });
});
