// Departure dates the calendar is allowed to grey (UI-01 / Ch1 §7, §9A).
//
// Every test here is really the same test: greying a day is a claim we must be able to prove.
// The interesting cases are all the ways the answer fails to prove it.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import {
  usePackageDepartureDates,
  dateWindows,
  mergeDepartureDates,
  makeIsUnavailable,
  mergeDurations,
  makeDurationUnavailable,
  departureSummary,
  MAX_DESTINATIONS,
  WINDOW_DAYS,
  BATCH_WINDOWS,
} from './usePackageDepartureDates';

const get = vi.fn();
vi.mock('../services/axiosInstance', () => ({ default: { get: (...a) => get(...a) } }));

const ok = (dates, extra = {}) => ({
  data: {
    success: true,
    arrivals: { AYT: { status: 'FEASIBLE', trips: 3 } },
    departureDates: dates.map((date) => ({ date, fromPrice: 380, currency: 'EUR' })),
    ...extra,
  },
});

describe('splitting the question into windows the endpoint accepts', () => {
  it('asks one window when the range fits', () => {
    expect(dateWindows('2026-11-01', '2026-11-30')).toEqual([{ from: '2026-11-01', to: '2026-11-30' }]);
  });

  it('splits a longer range and leaves no gap or overlap between windows', () => {
    const w = dateWindows('2026-11-01', '2027-01-15');
    expect(w.length).toBeGreaterThan(1);
    expect(w[0].from).toBe('2026-11-01');
    expect(w[w.length - 1].to).toBe('2027-01-15');
    for (let i = 1; i < w.length; i += 1) {
      const prevEnd = new Date(`${w[i - 1].to}T00:00:00Z`);
      const thisStart = new Date(`${w[i].from}T00:00:00Z`);
      expect((thisStart - prevEnd) / 86400000).toBe(1);
    }
  });

  it('never asks for more days than the endpoint allows', () => {
    for (const w of dateWindows('2026-11-01', '2027-06-30')) {
      const days = (new Date(`${w.to}T00:00:00Z`) - new Date(`${w.from}T00:00:00Z`)) / 86400000 + 1;
      expect(days).toBeLessThanOrEqual(WINDOW_DAYS);
    }
  });

  it('asks nothing for an empty or reversed range', () => {
    expect(dateWindows('2026-11-10', '2026-11-01')).toEqual([]);
    expect(dateWindows(null, '2026-11-01')).toEqual([]);
  });
});

describe('what counts as proof that a day cannot fly', () => {
  it('unions the flyable dates across windows', () => {
    const d = mergeDepartureDates([
      { departureDates: [{ date: '2026-11-03' }], arrivals: {} },
      { departureDates: [{ date: '2026-12-02' }], arrivals: {} },
    ]);
    expect([...d].sort()).toEqual(['2026-11-03', '2026-12-02']);
  });

  it('a successful answer with no dates is a real answer: nothing flies', () => {
    expect(mergeDepartureDates([{ departureDates: [], arrivals: {} }])).toEqual(new Set());
  });

  it('refuses to judge when any arrival airport is UNKNOWN', () => {
    // NO_RETURN_FARES means the cache cannot see return fares at all, so the flyable days are
    // missing from the answer rather than absent from reality. Greying on it is a false claim.
    expect(mergeDepartureDates([{
      departureDates: [{ date: '2026-11-03' }],
      arrivals: { AYT: { status: 'FEASIBLE' }, ADB: { status: 'UNKNOWN', reason: 'NO_RETURN_FARES' } },
    }])).toBeNull();
  });

  it('refuses to judge a truncated answer', () => {
    expect(mergeDepartureDates([{ truncated: true, departureDates: [{ date: '2026-11-03' }], arrivals: {} }])).toBeNull();
  });

  it('one unusable window poisons the whole union', () => {
    // Otherwise the month we could not read would be greyed wholesale.
    expect(mergeDepartureDates([
      { departureDates: [{ date: '2026-11-03' }], arrivals: {} },
      { truncated: true, departureDates: [], arrivals: {} },
    ])).toBeNull();
  });
});

describe('the predicate the calendar asks', () => {
  it('greys a day with no flight and leaves a flyable one alone', () => {
    const isUnavailable = makeIsUnavailable(new Set(['2026-11-03']), 0);
    expect(isUnavailable('2026-11-03')).toBe(false);
    expect(isUnavailable('2026-11-04')).toBe(true);
  });

  it('with flexible dates, a day counts as flyable when any day in its window is', () => {
    // ±2 and a flight on the 5th: the 3rd through the 7th all lead to a real search result,
    // so greying them would contradict the search the traveller is about to run.
    const isUnavailable = makeIsUnavailable(new Set(['2026-11-05']), 2);
    expect(isUnavailable('2026-11-03')).toBe(false);
    expect(isUnavailable('2026-11-07')).toBe(false);
    expect(isUnavailable('2026-11-02')).toBe(true);
    expect(isUnavailable('2026-11-08')).toBe(true);
  });

  it('greys nothing at all when the dates are unknown', () => {
    expect(makeIsUnavailable(null, 0)).toBeNull();
    expect(makeIsUnavailable(null, 3)).toBeNull();
  });

  it('never greys a day outside the window we actually asked about', () => {
    // We ask a few months ahead, not the whole year. Paging the calendar to next summer must
    // not grey it on the strength of an answer about November.
    const isUnavailable = makeIsUnavailable(new Set(['2026-11-05']), 0, { from: '2026-11-01', to: '2026-11-30' });
    expect(isUnavailable('2026-11-06')).toBe(true);
    expect(isUnavailable('2027-07-14')).toBe(false);
    expect(isUnavailable('2026-10-31')).toBe(false);
  });
});

describe('asking the endpoint', () => {
  beforeEach(() => get.mockReset());

  it('asks with hotel destination codes, which is what the search already has', async () => {
    // This used to assert the opposite. The destinations branch carried no dates until the cache
    // team added departureDates to it (16 Oct 2026), so the hook had to turn destinations into
    // arrival airports first and ask that way. One question does it now.
    get.mockResolvedValue(ok(['2026-11-03']));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT', 'GZP'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    const [, opts] = get.mock.calls[0];
    expect(opts.params.destinations).toBe('AYT,GZP');
    expect(opts.params.arrivals).toBeUndefined();
    expect([...result.current.dates]).toEqual(['2026-11-03']);
  });

  it('one hotel asks about itself, so the dates match that hotel and not its whole destination', async () => {
    // hotelCode makes the server narrow to the arrival airports whose GeoData scope covers this
    // hotel. Without it a hotel served by only one of its destination's airports would be judged
    // on flights it cannot actually use.
    get.mockResolvedValue(ok(['2026-11-03']));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], hotelCode: '165406',
      from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    const [, opts] = get.mock.calls[0];
    expect(opts.params.hotelCode).toBe('165406');
  });

  it('asks one request per window and merges them', async () => {
    get.mockResolvedValue(ok(['2026-11-03']));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2027-01-15', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(get.mock.calls.length).toBe(dateWindows('2026-11-01', '2027-01-15').length);
  });

  it('a refused answer greys nothing', async () => {
    // The server answered but would not judge. Same catch branch as a dropped connection, and
    // it exercises it without handing the runner a bare rejected promise to complain about.
    get.mockResolvedValue({ data: { success: false, message: 'index unavailable' } });
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('error'));
    expect(result.current.dates).toBeNull();
    expect(makeIsUnavailable(result.current.dates, 0)).toBeNull();
  });

  it('a dropped connection greys nothing', async () => {
    get.mockImplementation((url) => (String(url).includes('/feasibility')
      ? Promise.reject(new Error('down'))
      : Promise.resolve({ data: {} })));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(get).toHaveBeenCalled());
    await new Promise((r) => { setTimeout(r, 100); });
    expect(result.current.dates).toBeNull();
    expect(result.current.state).toBe('error');
  });

  it('asks nothing, and greys nothing, for a search too wide to judge', async () => {
    // Sixty-one destinations cannot be asked in one question, and an answer about sixty of them
    // would hide days that fly to the sixty-first. The ceiling used to be ten ARRIVAL AIRPORTS,
    // which a few countries passed easily, so wide searches greyed nothing at all.
    const many = Array.from({ length: MAX_DESTINATIONS + 1 }, (_, i) => `A${i}`);
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: many, from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    expect(result.current.state).toBe('too-wide');
    expect(result.current.dates).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('asks nothing when the product is not Flight + Hotel', async () => {
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: false, arrivals: ['AYT'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    expect(result.current.state).toBe('idle');
    expect(get).not.toHaveBeenCalled();
  });

  it('an UNKNOWN arrival leaves the calendar untouched even though dates came back', async () => {
    get.mockResolvedValue(ok(['2026-11-03'], {
      arrivals: { AYT: { status: 'FEASIBLE' }, ADB: { status: 'UNKNOWN', reason: 'NO_RETURN_FARES' } },
    }));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT', 'ADB'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(result.current.dates).toBeNull();
  });

  it('carries the party and trip length into the question', async () => {
    get.mockResolvedValue(ok([]));
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2026-11-30',
      adults: 3, children: 1, childAges: '8', travelDays: 8, origins: ['BRU'],
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    const [, opts] = get.mock.calls[0];
    expect(opts.params).toMatchObject({ adults: 3, children: 1, childAges: '8', travelDays: '8', origins: 'BRU' });
  });
});

describe('the whole 12-month horizon, a quarter at a time (Levent, 1 Dec 2026)', () => {
  beforeEach(() => get.mockReset());
  const YEAR = { enabled: true, destinations: ['MKS'], from: '2026-12-02', to: '2027-11-30', adults: 2, children: 0 };
  const FIRST_BATCH_TO = () => dateWindows(YEAR.from, YEAR.to)[BATCH_WINDOWS - 1].to;
  // Mykonos, as the live cache answered on 1 Dec 2026: nothing until mid-May, summer flies.
  const mykonos = (params) => ok(
    ['2027-05-14', '2027-07-07', '2027-10-08'].filter((d) => d >= params.from && d <= params.to),
    { arrivals: { JMK: { status: 'FEASIBLE', trips: 1 } } },
  );
  // Answers the feasibility calls with `answer(params)`; anything else gets an empty body.
  const serve = (answer) => (url, opts) => (opts?.params?.from ? Promise.resolve(answer(opts.params)) : Promise.resolve({ data: {} }));
  const inFirstBatch = (params) => params.from <= FIRST_BATCH_TO();

  it('asks every window of the year, never more than one batch at once', async () => {
    let inFlight = 0; let peak = 0;
    get.mockImplementation(async (url, opts) => {
      if (!opts?.params?.from) return { data: {} };
      inFlight += 1; peak = Math.max(peak, inFlight);
      await new Promise((r) => { setTimeout(r, 5); });
      inFlight -= 1;
      return mykonos(opts.params);
    });
    const { result } = renderHook(() => usePackageDepartureDates(YEAR));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(get.mock.calls.filter(([, o]) => o?.params?.from).length).toBe(dateWindows(YEAR.from, YEAR.to).length);
    expect(peak).toBeLessThanOrEqual(BATCH_WINDOWS);
  });

  it('Mykonos: winter and 5 March greyed, the summer days selectable', async () => {
    get.mockImplementation(serve(mykonos));
    const { result } = renderHook(() => usePackageDepartureDates(YEAR));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(result.current.range).toEqual({ from: YEAR.from, to: YEAR.to });
    const grey = makeIsUnavailable(result.current.dates, 0, result.current.range);
    for (const d of ['2026-12-15', '2027-01-20', '2027-03-05', '2027-04-30']) expect(grey(d), d).toBe(true);
    for (const d of ['2027-05-14', '2027-07-07', '2027-10-08']) expect(grey(d), d).toBe(false);
    expect(departureSummary(result.current.dates).earliest).toBe('2027-05-14');
  });

  it('publishes the first quarter before the rest arrives; unanswered months stay selectable', async () => {
    let release;
    const later = new Promise((r) => { release = r; });
    get.mockImplementation(serve((p) => (inFirstBatch(p) ? mykonos(p) : later.then(() => mykonos(p)))));
    const { result } = renderHook(() => usePackageDepartureDates(YEAR));
    await waitFor(() => expect(result.current.dates).not.toBeNull());
    expect(result.current.state).toBe('loading');
    expect(result.current.range).toEqual({ from: YEAR.from, to: FIRST_BATCH_TO() });
    const grey = makeIsUnavailable(result.current.dates, 0, result.current.range);
    expect(grey('2027-01-20')).toBe(true);   // answered: no flight
    expect(grey('2027-07-07')).toBe(false);  // not answered yet: never greyed on no evidence
    release();
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(result.current.range.to).toBe(YEAR.to);
  });

  it('a later batch that fails keeps what the earlier ones proved and greys nothing past it', async () => {
    get.mockImplementation(serve((p) => (inFirstBatch(p) ? mykonos(p) : { data: { success: false } })));
    const { result } = renderHook(() => usePackageDepartureDates(YEAR));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(result.current.range).toEqual({ from: YEAR.from, to: FIRST_BATCH_TO() });
    const grey = makeIsUnavailable(result.current.dates, 0, result.current.range);
    expect(grey('2027-01-20')).toBe(true);
    expect(grey('2027-06-01')).toBe(false);
    // Lengths are only stated for a complete answer.
    expect(result.current.durations).toBeNull();
  });

  it('a later batch with an UNKNOWN airport stops there too', async () => {
    get.mockImplementation(serve((p) => (inFirstBatch(p)
      ? mykonos(p)
      : ok(['2027-06-01'], { arrivals: { JMK: { status: 'UNKNOWN', reason: 'NO_RETURN_FARES' } } }))));
    const { result } = renderHook(() => usePackageDepartureDates(YEAR));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    const grey = makeIsUnavailable(result.current.dates, 0, result.current.range);
    expect(grey('2027-06-01')).toBe(false);
  });
});

describe('departureSummary', () => {
  it('names the first day that flies and how many do', () => {
    const s = departureSummary(new Set(['2026-12-02', '2026-11-03', '2026-11-20']));
    expect(s).toEqual({ earliest: '2026-11-03', count: 3 });
  });

  it('one flyable day in six months is still an answer', () => {
    // The case the spec names: NRN with a single flight. The calendar opens on that month and
    // says "1 possible departure date found".
    expect(departureSummary(new Set(['2027-03-14']))).toEqual({ earliest: '2027-03-14', count: 1 });
  });

  it('says nothing when there is nothing to say', () => {
    // Unknown and "nothing flies" both return null: there is no earliest departure to print in
    // either case, and a calendar that announces an earliest date it does not have is worse
    // than one that stays quiet.
    expect(departureSummary(null)).toBeNull();
    expect(departureSummary(new Set())).toBeNull();
  });

  it('does not care what order the dates arrived in', () => {
    const a = departureSummary(new Set(['2026-11-03', '2026-12-02']));
    const b = departureSummary(new Set(['2026-12-02', '2026-11-03']));
    expect(a).toEqual(b);
  });
});

/**
 * Which trip lengths have a package (UI-07 / Ch1 §9A, Ch3 §6).
 *
 * Same shape of problem as the dates: refusing a length is a claim, and the answer has to
 * support it. "An unknown length is not clickable but is not called sold out."
 */
describe('trip lengths that have a package', () => {
  const durations = (...days) => days.map((travelDays) => ({ travelDays, nights: [travelDays - 1], fromPrice: 300, currency: 'EUR' }));

  it('collects the lengths across answers', () => {
    const d = mergeDurations([
      { durations: durations(5, 8), arrivals: {} },
      { durations: durations(8, 15), arrivals: {} },
    ]);
    expect([...d].sort((a, b) => a - b)).toEqual([5, 8, 15]);
  });

  it('refuses to judge when an arrival is UNKNOWN or the answer is truncated', () => {
    expect(mergeDurations([{ durations: durations(8), arrivals: { ADB: { status: 'UNKNOWN' } } }])).toBeNull();
    expect(mergeDurations([{ truncated: true, durations: durations(8), arrivals: {} }])).toBeNull();
  });

  it('a successful answer with no lengths is a real answer', () => {
    expect(mergeDurations([{ durations: [], arrivals: {} }])).toEqual(new Set());
  });

  it('disables a length with no package and leaves the others alone', () => {
    const unavailable = makeDurationUnavailable(new Set([5, 8]));
    expect(unavailable(8)).toBe(false);
    expect(unavailable(9)).toBe(true);
  });

  it('disables nothing at all when the lengths are unknown', () => {
    expect(makeDurationUnavailable(null)).toBeNull();
  });

  it('never refuses a length it cannot read', () => {
    const unavailable = makeDurationUnavailable(new Set([8]));
    expect(unavailable(undefined)).toBe(false);
    expect(unavailable('not a number')).toBe(false);
    expect(unavailable(0)).toBe(false);
  });

  it('withholds the lengths entirely when the question fixed one', async () => {
    // Asked with travelDays=8 the endpoint answers about 8 days ALONE. Taking that as the full
    // list would mark every other duration button sold out on a question nobody asked.
    get.mockResolvedValue({
      data: { success: true, arrivals: { AYT: { status: 'FEASIBLE' } }, departureDates: [], durations: durations(8) },
    });
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2026-11-30', travelDays: 8, adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect(result.current.durations).toBeNull();
  });

  it('returns the lengths when the question left the length open', async () => {
    get.mockResolvedValue({
      data: { success: true, arrivals: { AYT: { status: 'FEASIBLE' } }, departureDates: [], durations: durations(5, 8, 15) },
    });
    const { result } = renderHook(() => usePackageDepartureDates({
      enabled: true, destinations: ['AYT'], from: '2026-11-01', to: '2026-11-30', adults: 2, children: 0,
    }));
    await waitFor(() => expect(result.current.state).toBe('ok'));
    expect([...result.current.durations].sort((a, b) => a - b)).toEqual([5, 8, 15]);
  });
});
