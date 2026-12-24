import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

vi.mock('../services/axiosInstance', () => ({ default: { get: vi.fn() } }));
import axiosInstance from '../services/axiosInstance';
import { permanentHotelHref, fetchHotelPaths, hotelPathFor, useHotelPaths, __resetHotelPaths, HOTEL_PATHS_BATCH } from './hotelPaths';

/** The admin's answer: a permanent path for every code under 900, none above. */
function answerFor(url) {
  const codes = new URL(url, 'http://x').searchParams.get('codes').split(',');
  const data = {};
  for (const c of codes) if (Number(c) < 900) data[c] = `/hotel/turkije/antalya/hotel-${c}`;
  return { data: { data } };
}

beforeEach(() => {
  __resetHotelPaths();
  axiosInstance.get.mockReset();
  axiosInstance.get.mockImplementation(async (url) => answerFor(url));
});

describe('permanentHotelHref (08.21 §2: every hotel link is the permanent URL)', () => {
  const paths = { 157274: '/hotel/turkije/antalya/delphin-imperial' };

  it('keeps the whole travel selection and fragment', () => {
    const q = '?checkIn=2027-05-01&checkOut=2027-05-08&adults=2&children=1&rooms=1&nights=7&origins=BRU,CRL&transport=package&outFlight=X1';
    expect(permanentHotelHref(`/hotel/157274${q}#kamers`, paths)).toBe(`/hotel/turkije/antalya/delphin-imperial${q}#kamers`);
    expect(permanentHotelHref('/hotel/157274', new Map(Object.entries(paths)))).toBe('/hotel/turkije/antalya/delphin-imperial');
  });

  it('leaves a link alone when there is no permanent URL, or it is not a hotel code link', () => {
    expect(permanentHotelHref('/hotel/1?a=1', paths)).toBe('/hotel/1?a=1');
    expect(permanentHotelHref('/hotel/157274?a=1', null)).toBe('/hotel/157274?a=1');
    expect(permanentHotelHref('/results?destinations=AYT', paths)).toBe('/results?destinations=AYT');
    expect(permanentHotelHref('/hotel/turkije/antalya/x?a=1', paths)).toBe('/hotel/turkije/antalya/x?a=1');
    expect(permanentHotelHref(null, paths)).toBeNull();
  });

  it('never trusts a path that is not a hotel page on this site', () => {
    expect(permanentHotelHref('/hotel/5?a=1', { 5: 'https://evil.test/hotel/x' })).toBe('/hotel/5?a=1');
    expect(permanentHotelHref('/hotel/5?a=1', { 5: '//evil.test/hotel/x' })).toBe('/hotel/5?a=1');
  });
});

describe('the shared lookup', () => {
  it('asks in batches of 24, each code once, and remembers hotels with no permanent URL', async () => {
    const codes = Array.from({ length: 30 }, (_, i) => String(100 + i)).concat(['950', '100', 'abc', '']);
    const found = await fetchHotelPaths(codes);
    expect(axiosInstance.get).toHaveBeenCalledTimes(2);
    expect(axiosInstance.get.mock.calls[0][0].split('codes=')[1].split(',')).toHaveLength(HOTEL_PATHS_BATCH);
    expect(found.get('129')).toBe('/hotel/turkije/antalya/hotel-129');
    expect(found.get('950')).toBeNull();

    await fetchHotelPaths(['100', '950']);
    expect(axiosInstance.get).toHaveBeenCalledTimes(2);
  });

  it('two lists asking at once share one request', async () => {
    await Promise.all([fetchHotelPaths(['1', '2']), fetchHotelPaths(['2', '1'])]);
    expect(axiosInstance.get).toHaveBeenCalledTimes(1);
  });

  it('a failed request is not remembered, so the next page asks again', async () => {
    axiosInstance.get.mockRejectedValueOnce(new Error('down'));
    expect((await fetchHotelPaths(['7'])).size).toBe(0);
    expect((await fetchHotelPaths(['7'])).get('7')).toBe('/hotel/turkije/antalya/hotel-7');
  });

  it('hotelPathFor gives up after its wait, so a click is never held up', async () => {
    axiosInstance.get.mockImplementationOnce(() => new Promise(() => {}));
    expect(await hotelPathFor('8', 20)).toBeNull();
  });

  it('useHotelPaths fills in the paths of the hotels on screen', async () => {
    const { result } = renderHook(({ codes }) => useHotelPaths(codes), { initialProps: { codes: [3, '4', 950] } });
    await waitFor(() => expect(result.current.get('4')).toBe('/hotel/turkije/antalya/hotel-4'));
    expect(result.current.get('950')).toBeNull();
  });
});
