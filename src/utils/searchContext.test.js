import { describe, it, expect, beforeEach } from 'vitest';
import { activeSearchContext, withSearchContext } from './searchContext';
import { writeSearchState } from '../pages/Results/searchState';

const TODAY = '2026-12-31';
const at = (url) => window.history.replaceState(null, '', url);
const results = (over = {}, filters = {}) => writeSearchState({
  fetchParams: { checkIn: '2027-05-01', checkOut: '2027-05-08', adults: '2', children: '1', rooms: '1', childAges: '6', ...over },
  filters: { transport: 'package', origins: ['BRU', 'CGN'], ...filters }, undated: over.undated,
});
const HREF = '/hotel/7?checkIn=2027-01-30&checkOut=2027-02-06&nights=7&destination=AYT&auto=1';
const params = (href) => Object.fromEntries(new URLSearchParams(href.split('?')[1]));
beforeEach(() => at('/'));

describe('what a hotel opened by name keeps of the search on screen (HD-05)', () => {
  it('no search on screen: the link stays as it is', () => {
    expect(activeSearchContext(TODAY)).toBeNull();
    expect(withSearchContext(HREF, null)).toBe(HREF);
  });

  it('a dated search: its dates, airports, transport and travellers, nothing looked up instead', () => {
    at('/results'); results();
    expect(params(withSearchContext(HREF, activeSearchContext(TODAY)))).toMatchObject({
      checkIn: '2027-05-01', checkOut: '2027-05-08', nights: '7', auto: 'day', dated: '1',
      transport: 'package', origins: 'BRU,CGN', adults: '2', children: '1', childAges: '6',
    });
  });

  it('an undated search: the default dates are no choice, a chosen duration is', () => {
    at('/results?duration=6-10+days'); results({ undated: true });
    expect(params(withSearchContext(HREF, activeSearchContext(TODAY)))).toMatchObject({ checkIn: '2027-01-30', auto: '1', duration: '6-10 days' });
  });

  it('Hotel Only never carries airports', () => {
    at('/results'); results({ undated: true }, { transport: 'hotel_only' });
    const p = params(withSearchContext(HREF, activeSearchContext(TODAY)));
    expect(p.transport).toBe('hotel_only');
    expect(p.origins).toBeUndefined();
  });

  it('from another hotel page: its dates only when the search had dates, never ones in the past', () => {
    const q = 'checkIn=2027-05-01&checkOut=2027-05-08&transport=package&origins=BRU&adults=3';
    at(`/hotel/9?${q}`);
    expect(params(withSearchContext(HREF, activeSearchContext(TODAY)))).toMatchObject({ auto: '1', origins: 'BRU', adults: '3' });
    at(`/hotel/9?${q}&dated=1`);
    expect(activeSearchContext(TODAY).checkIn).toBe('2027-05-01');
    expect(activeSearchContext('2027-06-01').checkIn).toBeUndefined();
  });
});
