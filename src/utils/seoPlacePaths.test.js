import { describe, it, expect, vi, beforeEach } from 'vitest';
import axiosInstance from '../services/axiosInstance';
import { loadPlacePaths, landingPathFor, __resetPlacePaths } from './seoPlacePaths';

vi.mock('../services/axiosInstance', () => ({ default: { get: vi.fn() } }));

beforeEach(() => {
  __resetPlacePaths();
  axiosInstance.get.mockReset();
});

describe('place paths for landing-page links', () => {
  it('asks once for the unknown places and builds /<type>/<place>', async () => {
    axiosInstance.get.mockResolvedValue({ data: { data: { countries: { TR: 'turkije' }, destinations: { AYT: 'turkije/antalya' } } } });
    const dests = [{ type: 'country', code: 'TR' }, { type: 'city', code: 'ayt' }, { type: 'country', code: 'XX' }];
    await loadPlacePaths(dests);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
    expect(axiosInstance.get.mock.calls[0][0]).toBe('/website/seo/place-paths?countries=TR%2CXX&destinations=AYT');
    expect(landingPathFor('zonvakanties', { type: 'country', code: 'TR' })).toBe('/zonvakanties/turkije');
    expect(landingPathFor('zonvakanties', { type: 'city', code: 'AYT' })).toBe('/zonvakanties/turkije/antalya');
    expect(landingPathFor('zonvakanties', { type: 'country', code: 'XX' })).toBeNull();   // no page
    await loadPlacePaths(dests);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);   // all known now
  });

  it('never builds a path from an odd type slug, and a failure keeps the old links', async () => {
    axiosInstance.get.mockRejectedValue(new Error('down'));
    await loadPlacePaths([{ type: 'country', code: 'TR' }]);
    expect(landingPathFor('zonvakanties', { type: 'country', code: 'TR' })).toBeNull();
    expect(landingPathFor('../x', { type: 'country', code: 'TR' })).toBeNull();
  });
});
