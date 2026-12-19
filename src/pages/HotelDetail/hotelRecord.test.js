import { describe, it, expect, vi, afterEach } from 'vitest';
import { prefetchHotelRecord, prefetchHotelRecordFromHead, takeHotelRecord } from './hotelRecord';

const answer = (rec) => Promise.resolve({ ok: true, json: () => Promise.resolve({ data: [rec] }) });

afterEach(() => { vi.restoreAllMocks(); document.head.innerHTML = ''; });

describe('hotelRecord: the hotel record asked for once, as early as possible', () => {
  it('the page picks up the request started at boot instead of making a second one', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer({ code: 196912 }));
    document.head.innerHTML = '<meta name="sunsky-hotel-code" content="196912">';
    prefetchHotelRecordFromHead();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await expect(takeHotelRecord('196912')).resolves.toEqual({ code: 196912 });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // used once: a later visit asks again
    await takeHotelRecord('196912');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('a failed early request is retried when the page asks', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockImplementationOnce(() => Promise.reject(new Error('offline')))
      .mockImplementation(() => answer({ code: 1672 }));
    prefetchHotelRecord('1672');
    await expect(takeHotelRecord('1672')).resolves.toEqual({ code: 1672 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('no code in the head, or not a code: nothing is requested', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => answer({}));
    prefetchHotelRecordFromHead();
    prefetchHotelRecord('abc');
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
