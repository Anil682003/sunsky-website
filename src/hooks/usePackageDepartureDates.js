// Which departure dates a Flight + Hotel search can actually fly (UI-01, UI-02 / Ch1 §7, §9A).
//
// The calendar greys a day only when we KNOW no valid round trip leaves on it. Everything else
// stays selectable: a loading answer, a failed request, a destination the cache cannot judge, or
// a question too wide to ask. That asymmetry is the whole point — "unknown is not impossible", and
// a greyed day the traveller could in fact have flown is a lost sale we never find out about.
//
// Asked with `destinations=` (hotel destination codes), which is what the search already has.
//
// It used to go the long way round. The endpoint had two branches and only `arrivals=` (destination
// AIRPORT codes, at most ten) carried `departureDates`, so this hook waited for usePackageAirports
// to turn destinations into airports and then asked again. The cache team added departureDates to
// the destinations branch on 16 Oct 2026, so one question answers it.
//
// That is not only tidier: the old cap was ten ARRIVAL AIRPORTS, and a search across a few
// countries passes ten long before it runs out of destinations, at which point the calendar greyed
// nothing at all. The limit is now sixty destinations, matching the server's
// MAX_FEASIBILITY_DESTINATIONS, so the greying actually works on the wide searches that need it
// most.
import { useEffect, useState } from 'react';
import axiosInstance from '../services/axiosInstance';
// One definition of ISO date arithmetic. packageResults.js is a pure module (no JSX, no React)
// and already carries this, tested; a second copy here is how the two drift apart.
import { isoAddDays } from '../pages/Results/packageResults';

/**
 * The endpoint refuses more than this many destinations in one question.
 * Mirrors MAX_FEASIBILITY_DESTINATIONS in packageFeasibility.controller.js.
 */
export const MAX_DESTINATIONS = 60;

/** The endpoint refuses a window longer than this, so a range is asked in chunks. */
export const WINDOW_DAYS = 31;

/** Windows asked at once. A quarter (the first batch) is answered before the next is asked. */
export const BATCH_WINDOWS = 3;

/**
 * PURE. Split a date range into windows the endpoint will accept.
 * Inclusive of both ends; an empty or reversed range asks nothing.
 */
export function dateWindows(from, to, size = WINDOW_DAYS) {
  if (!from || !to || to < from) return [];
  const out = [];
  let start = from;
  while (start <= to) {
    const end = isoAddDays(start, size - 1);
    out.push({ from: start, to: end > to ? to : end });
    start = isoAddDays(end, 1);
  }
  return out;
}

/**
 * PURE. Fold the answers into the set of dates we can prove are flyable, or null for "we cannot say".
 *
 * null is returned whenever the answer cannot carry that proof:
 *  - `truncated`, which the contract defines as an incomplete answer;
 *  - any arrival airport reported UNKNOWN (NO_RETURN_FARES and friends). Its flyable dates are
 *    simply missing from `departureDates`, so treating absence as impossible would grey days that
 *    do work. The contract says so in as many words: "UNKNOWN is not impossible."
 *
 * Note this is all-or-nothing across the batch rather than per airport: the dates are a union over
 * airports, so one unjudgeable airport poisons the union. Greying "no flight from any of these"
 * when we only know about some of them is exactly the wrong answer.
 */
export function mergeDepartureDates(answers) {
  const dates = new Set();
  for (const a of answers) {
    if (!a || a.truncated) return null;
    const arrivals = a.arrivals || {};
    for (const st of Object.values(arrivals)) {
      if (st?.status === 'UNKNOWN') return null;
    }
    for (const d of a.departureDates || []) {
      if (d?.date) dates.add(d.date);
    }
  }
  return dates;
}

/**
 * PURE. The predicate DateCalendar asks, built from what we know.
 *
 * @param dates  Set of flyable ISO dates, or null when unknown
 * @param flex   ± days the traveller accepts. A day counts as flyable when ANY day inside its
 *               window is, because that is exactly what the search will do with it. Greying a
 *               Tuesday that has no flight while ±2 is on would contradict the search that follows.
 * @param range  { from, to } the window actually asked about. We only ask a few months ahead, so
 *               a day outside it was never judged and must stay selectable: paging the calendar
 *               to next summer would otherwise grey every day of it on the strength of an answer
 *               about November. Omitting the range judges everywhere, which only suits tests.
 * @returns (iso) => boolean, or null when nothing should be greyed at all
 */
export function makeIsUnavailable(dates, flex = 0, range = null) {
  if (!dates) return null;
  // An empty set with a successful answer is a real answer: nothing flies in this window.
  const span = Math.max(0, Number(flex) || 0);
  return (iso) => {
    if (range && (iso < range.from || iso > range.to)) return false;
    for (let d = -span; d <= span; d += 1) {
      if (dates.has(d === 0 ? iso : isoAddDays(iso, d))) return false;
    }
    return true;
  };
}

/**
 * PURE. Which trip lengths a complete package exists for (UI-07 / Ch1 §9A, Ch3 §6).
 *
 * Same refusal rules as the dates: a truncated answer, or any arrival reported UNKNOWN, means we
 * cannot say, and a length absent from an answer we do not trust must not be called sold out.
 *
 * `travelDays` counts the outbound and return days, so 8 days is usually 7 nights. The endpoint
 * also reports the `nights` each length gives; this keeps only the length, because that is what
 * the duration buttons are labelled with.
 */
export function mergeDurations(answers) {
  const lengths = new Set();
  for (const a of answers) {
    if (!a || a.truncated) return null;
    for (const st of Object.values(a.arrivals || {})) {
      if (st?.status === 'UNKNOWN') return null;
    }
    for (const d of a.durations || []) {
      const n = Number(d?.travelDays);
      if (Number.isFinite(n) && n > 0) lengths.add(n);
    }
  }
  return lengths;
}

/** PURE. Which trip lengths leave on each day, from answers already folded into `dates`. */
export function lengthsPerDate(answers) {
  const out = new Map();
  for (const a of answers) {
    for (const d of a?.departureDates || []) {
      if (d?.date && d.travelDays?.length) out.set(d.date, [...new Set([...(out.get(d.date) || []), ...d.travelDays])]);
    }
  }
  return out;
}

/**
 * PURE. The predicate a duration button asks.
 *
 * @param durations Set of flyable trip lengths in days, or null when unknown
 * @returns (travelDays) => boolean, or null when no button should be disabled at all
 */
export function makeDurationUnavailable(durations) {
  if (!durations) return null;
  return (travelDays) => {
    const n = Number(travelDays);
    // A length we cannot read is not a length we can refuse.
    if (!Number.isFinite(n) || n <= 0) return false;
    return !durations.has(n);
  };
}

/**
 * PURE. What the calendar can say out loud about the answer (UI-02 / Ch1 §9A).
 *
 * `makeIsUnavailable` answers "is this day greyed", one day at a time, which is all the greying
 * needs and no use for "which month should open". This reduces the same answer to the two facts
 * the calendar states: the first day that flies, and how many do.
 *
 * The count is of days that genuinely fly, not of days the calendar leaves selectable. With ±2
 * on, more days stay clickable than fly, and saying "9 possible departure dates found" when
 * three of them are only reachable by shifting would be a larger claim than the cache made.
 *
 * @param dates Set of flyable ISO dates, or null when we cannot say
 * @returns {{ earliest: string, count: number }|null} — null when unknown OR when nothing flies,
 *          because "the earliest departure is nothing" is not a sentence worth printing.
 */
export function departureSummary(dates) {
  if (!dates || dates.size === 0) return null;
  let earliest = null;
  for (const iso of dates) if (earliest === null || iso < earliest) earliest = iso;
  return { earliest, count: dates.size };
}

/**
 * @param {object} q  enabled, destinations[] (hotel destination codes), hotelCode?, origins[]?,
 *                    from, to, travelDays? (one length or a list), adults, children, childAges?, routing?
 * @returns {{ dates: Set<string>|null, lengths: Map<string, number[]>|null, state: 'idle'|'loading'|'ok'|'error'|'too-wide' }}
 */
export function usePackageDepartureDates(q) {
  const destinations = [...new Set((q.destinations || []).filter(Boolean))].sort();
  const origins = [...new Set((q.origins || []).filter(Boolean))].sort();

  // More destinations than the endpoint will take. We could ask about sixty of them, but the
  // answer would be "no flight to these sixty", and greying on it would hide days that fly to
  // the sixty-first. A search that wide simply greys nothing.
  const tooWide = destinations.length > MAX_DESTINATIONS;

  const windows = q.enabled && destinations.length && !tooWide ? dateWindows(q.from, q.to) : [];
  const key = windows.length
    ? [destinations.join(','), q.hotelCode || '', origins.join(','), q.from, q.to, q.travelDays || '', q.adults, q.children, q.childAges || '', q.routing || ''].join('|')
    : '';

  const [answer, setAnswer] = useState({ key: '', dates: null, state: 'idle' });

  useEffect(() => {
    if (!key) return undefined;
    const ctrl = new AbortController();
    const base = {
      destinations: destinations.join(','),
      adults: q.adults,
      children: q.children,
    };
    // One hotel's own question: the server narrows to the arrival airports whose GeoData scope
    // covers it, so the dates match the hotel the page is about rather than its whole destination.
    if (q.hotelCode) base.hotelCode = String(q.hotelCode);
    if (origins.length) base.origins = origins.join(',');
    if (q.travelDays) base.travelDays = String(q.travelDays);
    if (q.childAges) base.childAges = q.childAges;
    if (q.routing) base.routing = q.routing;

    const ask = (w) => axiosInstance
      .get('/flight-availability/feasibility', { params: { ...base, from: w.from, to: w.to }, signal: ctrl.signal })
      .then(({ data }) => {
        if (!data?.success) throw new Error('feasibility refused');
        return data;
      });

    // Asked BATCH_WINDOWS months at a time, nearest first (Levent, 1 Dec 2026: the homepage judges
    // the whole 12-month horizon). The first batch is the quarter the calendar always judged, and
    // it is published the moment it lands; each later batch widens the judged range (`to`) as it
    // arrives. Never more than one batch in flight, so a year is not twelve cold requests at once
    // on the server, and a changed question stops asking after the batch already sent.
    //
    // Inside a batch, one failed window still fails the batch: a partial union would grey the days
    // of the month we never managed to ask about. A later batch that fails or cannot be judged
    // stops the widening there and keeps what the earlier batches proved; days past it stay
    // selectable. Durations are only stated for a complete answer: a length missing from the first
    // months may well fly in the summer.
    (async () => {
      const answers = [];
      for (let i = 0; i < windows.length; i += BATCH_WINDOWS) {
        const batch = windows.slice(i, i + BATCH_WINDOWS);
        let got;
        try {
          got = await Promise.all(batch.map(ask));
        } catch {
          if (ctrl.signal.aborted) return;
          if (!answers.length) setAnswer({ key, dates: null, durations: null, to: null, state: 'error' });
          else setAnswer((a) => ({ ...a, state: 'ok' }));
          return;
        }
        if (ctrl.signal.aborted) return;
        const dates = mergeDepartureDates([...answers, ...got]);
        if (!dates) {
          // Truncated or UNKNOWN: nothing in this batch can be judged.
          if (!answers.length) setAnswer({ key, dates: null, durations: null, to: null, state: 'ok' });
          else setAnswer((a) => ({ ...a, state: 'ok' }));
          return;
        }
        answers.push(...got);
        const done = i + BATCH_WINDOWS >= windows.length;
        setAnswer({ key, dates, lengths: lengthsPerDate(answers), durations: done ? mergeDurations(answers) : null, to: batch[batch.length - 1].to, state: done ? 'ok' : 'loading' });
      }
    })();

    return () => ctrl.abort();
    // `key` names every input that changes the question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const current = !!key && answer.key === key;
  return {
    dates: current ? answer.dates : null,
    lengths: current && answer.dates ? answer.lengths : null,
    // The stretch the answer covers so far. Days outside it were never judged; see makeIsUnavailable.
    range: current && answer.dates ? { from: q.from, to: answer.to } : null,
    // Which trip lengths have a package (UI-07). Withheld entirely when the caller fixed
    // `travelDays`, because the endpoint then answers about that length ALONE: taking it as the
    // full list would mark every other duration button sold out on the strength of a question
    // that never asked about them.
    durations: current && !q.travelDays ? (answer.durations ?? null) : null,
    state: tooWide ? 'too-wide' : !key ? 'idle' : current ? answer.state : 'loading',
  };
}

export default usePackageDepartureDates;
