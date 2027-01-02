import { useState, useRef, useEffect, useImperativeHandle } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './StayBar.module.css';
import DateCalendar from '../DateCalendar/DateCalendar';
import { earliestCheckInISO, lastDateFor } from '../../utils/leadTime';
import { DURATION_BANDS, bandByLabel, bandForNights, bandForTravelDays, daysInBand, stayDaysToNights } from '../../utils/durations';
import ChildDobInput from '../DobPicker/ChildDobInput';
import { ageAtCheckIn, hasChildDobProblem } from '../../utils/childDob';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { DEFAULT_CHILD_AGE } from '../../config/travellers';

// Where an empty child birth-date calendar opens: a few years back, not on this month.

// The "edit my search" bar on the hotel page: departure date, who's travelling, board,
// departure airport and length of stay.
//
// These were native <select>s, which is wrong for this job — a date is a calendar, occupancy
// is a pair of steppers, and "2 adults + 1 child" as a flat option list means enumerating every
// combination. This is the same field + popover pattern the homepage hero search uses: a labelled
// field showing the current value, one popover open at a time, closed by clicking away or Escape.
//
// It owns no search state. Every change is reported through `onChange` (a patch for the page's
// filter override) so the page stays the single source of truth.

const MIN_ADULTS = 1, MAX_ADULTS = 6;      // per room
const MIN_CHILDREN = 0, MAX_CHILDREN = 4;  // per room
const MAX_ROOMS = 5;

const Chevron = () => (
  <svg className={styles.chev} width="14" height="14" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

const Tick = () => (
  <svg className={styles.tick} width="15" height="15" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 6L9 17l-5-5" />
  </svg>
);

// one field: the closed control plus, when open, its popover
function Field({ id, icon, label, value, open, onToggle, children, area = '', popRight = false, popClass = '' }) {
  const popRef = useRef(null);
  useDialogFocus(popRef, open, { modal: false, enter: false, onClose: () => onToggle(id) });
  // The whole panel in sight, its Save button too: when it opens, and when a child or room makes it taller.
  useEffect(() => {
    const pop = popRef.current;
    if (!open || !pop || typeof ResizeObserver === 'undefined') return undefined;
    let height = 0;
    const seen = new ResizeObserver(() => {
      if (pop.offsetHeight > height) pop.scrollIntoView({ block: 'nearest' });
      height = pop.offsetHeight;
    });
    seen.observe(pop);
    return () => seen.disconnect();
  }, [open]);
  return (
    <div className={`${styles.field} ${area}${popRight ? ` ${styles.popRight}` : ''}${open ? ` ${styles.fieldOpen}` : ''}`}>
      <button type="button" className={styles.trigger} data-stay-field={id} onClick={() => onToggle(id)}
        aria-expanded={open} aria-haspopup="dialog">
        <span className={styles.ico}>{icon}</span>
        <span className={styles.body}>
          <span className={styles.label}>{label}</span>
          <span className={styles.value}>{value}</span>
        </span>
        <Chevron />
      </button>
      {open && (
        <div ref={popRef} className={`${styles.pop}${popClass ? ` ${popClass}` : ''}`} role="dialog" aria-label={label}>
          {children}
        </div>
      )}
    </div>
  );
}

function Stepper({ label, sub, value, min, max, onChange, decreaseLabel, increaseLabel }) {
  return (
    <div className={styles.stepRow}>
      <span className={styles.stepText}>
        <span className={styles.stepLabel}>{label}</span>
        {sub && <span className={styles.stepSub}>{sub}</span>}
      </span>
      <span className={styles.stepper}>
        <button type="button" className={styles.stepBtn} onClick={() => onChange(value - 1)}
          disabled={value <= min} aria-label={decreaseLabel}>−</button>
        <span className={styles.stepCount}>{value}</span>
        <button type="button" className={styles.stepBtn} onClick={() => onChange(value + 1)}
          disabled={value >= max} aria-label={increaseLabel}>+</button>
      </span>
    </div>
  );
}

// a plain list of choices with a tick on the current one — used for board, airport and nights
function OptionList({ options, current, onPick, scroll }) {
  return (
    <div className={`${styles.list}${scroll ? ` ${styles.listScroll}` : ''}`}>
      {options.map((o) => (
        <button type="button" key={o.id} className={`${styles.opt}${o.id === current ? ` ${styles.optOn}` : ''}`}
          onClick={() => onPick(o.id)} aria-pressed={o.id === current}>
          <span className={styles.optMain}>{o.label}</span>
          {o.note && <span className={styles.optNote}>{o.note}</span>}
          {o.id === current && <Tick />}
        </button>
      ))}
    </div>
  );
}

/**
 * The departure airports as a set of ticks (HD-01), by the home page's rules: nothing ticked is "no
 * preference" (every airport competes), and ticking one from there starts a new set. Nothing reaches
 * the page before "Apply"; closing the field any other way keeps what was applied.
 */
function AirportSet({ groups, applied, onApply, onCancel }) {
  const { t } = useTranslation(['hotelDetail', 'home']);
  const [ticked, setTicked] = useState(applied);
  const toggle = (code) => setTicked((p) => (p.includes(code) ? p.filter((c) => c !== code) : [...p, code]));
  const row = (id, label, note, on, onClick) => (
    <button type="button" key={id || 'any'} role="checkbox" aria-checked={on}
      className={`${styles.opt}${on ? ` ${styles.optTicked}` : ''}`} onClick={onClick}>
      <span className={`${styles.box}${on ? ` ${styles.boxOn}` : ''}`} aria-hidden="true">{on && <Tick />}</span>
      <span className={styles.optMain}>{label}</span>
      {note && <span className={styles.optNote}>{note}</span>}
    </button>
  );
  return (
    <>
      <div className={`${styles.list} ${styles.listScroll}`}>
        {row('', t('home:hero.transport.noPreference', 'No preference'), null, !ticked.length, () => setTicked([]))}
        {groups.filter((g) => g.options.length).map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <div className={styles.popTitle}>{g.title}</div>
            {g.options.map((o) => row(o.id, o.label, o.note, ticked.includes(o.id), () => toggle(o.id)))}
          </div>
        ))}
      </div>
      <div className={styles.popFoot}>
        <span className={styles.popSummary} role="status">
          {ticked.length
            ? t('stayBar.airportsChosen', { codes: ticked.join(', '), defaultValue: 'Chosen: {{codes}}' })
            : t('home:hero.allDepartureAirports', 'All departure airports')}
        </span>
      </div>
      <div className={styles.setActions}>
        <button type="button" className={styles.cancelBtn} onClick={onCancel}>{t('stayBar.cancel', 'Cancel')}</button>
        <button type="button" className={styles.doneBtn} onClick={() => onApply(ticked)}>{t('stayBar.apply', 'Apply')}</button>
      </div>
    </>
  );
}

// The rooms for the popover. When the page knows how the traveller arranged them (`occupancy`,
// "2-1,1-0", already checked against the totals) they come back exactly so; otherwise the flat
// totals are spread across N rooms, biggest rooms first.
// Each room carries a `dobs` array (one empty string per child) for the DOB pickers.
function splitRooms(totalAdults, totalChildren, roomCount, knownDobs = [], occupancy = '') {
  if (occupancy) {
    let ci = 0;
    return occupancy.split(',').map((x) => {
      const [a, c] = x.split('-').map(Number);
      return { adults: a, children: c, dobs: Array.from({ length: c }, () => knownDobs[ci++] || '') };
    });
  }
  const n = Math.max(1, roomCount);
  // The dates already entered are handed back in, in the order they were collected, so
  // re-opening the popover shows the birthdays the traveller typed rather than blank
  // pickers they have to fill in again to change one adult.
  const queue = [...knownDobs];
  return Array.from({ length: n }, (_, i) => {
    const ch = Math.floor(totalChildren / n) + (i < totalChildren % n ? 1 : 0);
    return {
      adults: Math.floor(totalAdults / n) + (i < totalAdults % n ? 1 : 0),
      children: ch,
      dobs: Array.from({ length: ch }, () => queue.shift() || ''),
    };
  });
}

export default function StayBar({
  checkIn, formatDate,
  adults, children: childCount, childAges = '', childDobs = '', rooms: roomCount = 1, occupancy = '',
  board = '', boardOptions = [], boardHint = '',
  origin, originAny = false, originOptions = [], originLabel = (c) => c, destination = '', originNotes = {}, searchedOrigins = [],
  // The airports that compete (HD-01); [] = no preference. `origin` is only the offer's own.
  airportsTicked = originAny ? [] : [origin],
  transport = 'package',
  nights,
  // The TRIP length in days the page is showing (Flight + Hotel: the package's own). An overnight
  // flight makes a 7-day trip of 5 nights, so nights + 1 would light the 6-day chip under 7-day
  // prices (Levent, 17 Nov 2026). Absent (Hotel only): nights + 1, as before.
  travelDays = null,
  // (iso) => boolean for a departure day this search cannot fly, or null to grey nothing.
  // Built by the page from the feasibility answer; the bar itself knows nothing about flights.
  isUnavailable = null,
  // (travelDays) => boolean for a trip length with no complete package, or null to refuse none.
  durationUnavailable = null,
  // The first flyable day and how many there are, for the calendar to state (UI-02). Same
  // arrangement as isUnavailable: the page works it out, the bar only passes it on.
  earliestAvailable = null,
  availableCount = null,
  touched = false, onChange, onBoardChange, onChildAges, onChildDobs, onReset,
  // The calendar is being opened: the page then finds out which days fly over the whole horizon.
  onDateOpen,
  // { open(field) }: the overview's "Change" links land on one of these fields (HD-09.3).
  ref,
}) {
  const { t } = useTranslation('hotelDetail');
  const [openField, setOpenField] = useState(null);
  const barRef = useRef(null);
  const toggle = (f) => {
    if (f === 'date') onDateOpen?.();
    setOpenField((p) => (p === f ? null : f));
  };
  const close = () => setOpenField(null);
  useImperativeHandle(ref, () => ({
    // Scrolls to the field, puts the focus on it and opens it. Nothing is changed until the
    // traveller picks something, so closing it again keeps every choice.
    open(field) {
      const el = barRef.current?.querySelector(`[data-stay-field="${field}"]`);
      if (!el) return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
      if (field === 'date') onDateOpen?.();
      setOpenField(field);
    },
  }), [onDateOpen]);
  const airportOption = (o) => ({
    // A note on an airport (one that no longer makes a package) wins.
    id: o, label: `${originLabel(o)} (${o})`, note: originNotes[o] || (destination ? `→ ${destination}` : null),
  });

  // click away closes the open popover, like the hero search (Escape: useDialogFocus in Field)
  useEffect(() => {
    if (!openField) return;
    const onDown = (e) => { if (barRef.current && !barRef.current.contains(e.target)) close(); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [openField]);

  // Occupancy is edited as a DRAFT: a stepper click must not fire a fresh availability search on
  // every tap, so nothing is committed until "Save". Re-seeded from the committed values whenever
  // the popover opens, so dismissing it discards the draft.
  const dobList = childDobs ? childDobs.split(',').map((d) => d.trim()) : [];
  const [draft, setDraft] = useState(() => splitRooms(adults, childCount, roomCount, dobList, occupancy));
  // Re-seed on every OPEN, not when the committed values change — otherwise a draft abandoned by
  // clicking away survives and reappears the next time the popover is opened.
  const paxOpen = openField === 'pax';
  const [wasPaxOpen, setWasPaxOpen] = useState(paxOpen);
  if (paxOpen !== wasPaxOpen) {
    setWasPaxOpen(paxOpen);
    if (paxOpen) setDraft(splitRooms(adults, childCount, roomCount, dobList, occupancy));
  }

  const dAdults = draft.reduce((s, r) => s + r.adults, 0);
  const dChildren = draft.reduce((s, r) => s + r.children, 0);

  const setRoom = (i, key, v) => setDraft((p) => p.map((r, k) => {
    if (k !== i) return r;
    if (key === 'children') {
      const n = Math.max(0, Math.min(MAX_CHILDREN, v));
      const dobs = r.dobs.slice(0, n);
      while (dobs.length < n) dobs.push('');
      return { ...r, children: n, dobs };
    }
    return { ...r, [key]: v };
  }));
  const updateChildDob = (roomIdx, childIdx, val) =>
    setDraft((p) => p.map((r, i) =>
      i === roomIdx ? { ...r, dobs: r.dobs.map((d, j) => (j === childIdx ? val : d)) } : r
    ));
  const addRoom = () => setDraft((p) => (p.length >= MAX_ROOMS ? p : [...p, { adults: 2, children: 0, dobs: [] }]));
  const removeRoom = (i) => setDraft((p) => (p.length <= 1 ? p : p.filter((_, k) => k !== i)));

  const ageFromDob = (dob) => ageAtCheckIn(dob, checkIn);
  // A date of birth that is no child's on the travel date: the field says why, Save waits for it.
  const dobsWrong = hasChildDobProblem(draft.flatMap((r) => r.dobs), checkIn);

  const saveOccupancy = () => {
    if (dobsWrong) return;
    onChange({
      adults: String(dAdults), children: String(dChildren), rooms: String(draft.length),
      occupancy: draft.map((r) => `${r.adults}-${r.children}`).join(','),
    });
    if (dChildren > 0) {
      const dobs = draft.flatMap((r) => r.dobs);
      const ages = dobs.map((dob) => {
        const a = ageFromDob(dob);
        return a != null ? a : DEFAULT_CHILD_AGE;
      });
      onChildAges?.(ages.join(','));
      // The supplier prices on the AGE, but the booking is made on the DATE: an airline
      // ticket and a hotel's child rate are both checked against the passport, not against
      // an age we derived once. Both travel from here so the checkout can pre-fill the date
      // the price was quoted for instead of asking for it a second time.
      onChildDobs?.(dobs.join(','));
    }
    close();
  };

  const draftAgesStr = draft.flatMap((r) => r.dobs).map((dob) => {
    const a = ageFromDob(dob);
    return a != null ? a : DEFAULT_CHILD_AGE;
  }).join(',');
  // Moving a traveller to another room is a change too (the totals stay the same).
  const layoutOf = (rooms) => rooms.map((r) => `${r.adults}-${r.children}`).join(',');
  const committedLayout = layoutOf(splitRooms(adults, childCount, roomCount, [], occupancy));
  const dirty = `${dAdults}|${dChildren}|${draft.length}|${dChildren ? draftAgesStr : ''}|${layoutOf(draft)}`
    !== `${adults}|${childCount}|${roomCount}|${childCount ? childAges : ''}|${committedLayout}`;

  // The departure cannot be sooner than 24 hours from now in Belgian time: a same-day trip cannot
  // be confirmed with the supplier and ticketed in time (utils/leadTime.js).
  const earliest = earliestCheckInISO();
  const paxLabel = t('chips.adults', { count: adults, defaultValue: `${adults} adult${adults === 1 ? '' : 's'}` })
    + (childCount ? t('chips.childrenSuffix', { count: childCount, defaultValue: `, ${childCount} child${childCount === 1 ? '' : 'ren'}` }) : '')
    + (roomCount > 1 ? t('stayBar.roomsSuffix', { count: roomCount, defaultValue: ` · ${roomCount} rooms` }) : '');
  const boardLabel = boardOptions.find((b) => b.id === board)?.label || t('home:hero.transport.noPreference', 'No preference');
  // Duration speaks in the home page's day-bands. The field names the band the current stay
  // falls in, and the row underneath narrows it to one exact length WITHIN that band — so the
  // two controls are coarse-then-fine rather than two competing lists.
  const tripDays = Number(travelDays) > 0 ? Number(travelDays) : null;
  const band = tripDays ? bandForTravelDays(tripDays) : bandForNights(nights);
  const exactDays = daysInBand(band);   // selectable lengths, in DAYS

  return (
    <div className={styles.bar} ref={barRef}>
      <div className={styles.fields}>
        {/* The site's own calendar, in the same popover every other field here uses.
            It was a hidden <input type="date"> fired through showPicker(), which handed the
            traveller the browser's calendar — and a native picker cannot grey the days this
            search has no flight for (UI-01, Ch1 §7 §9A). It can only take a min and a max,
            so an impossible Tuesday looked exactly like a possible one. */}
        <Field id="date" icon={ICONS.cal}
          label={t('stayBar.departureDate', 'Departure date')}
          value={checkIn ? formatDate(checkIn) : t('home:hero.pickDate', 'Pick a date')}
          open={openField === 'date'} onToggle={toggle} area={styles.aDate} popClass={styles.popCal}>
          <DateCalendar
            value={checkIn || ''}
            onChange={(iso) => { onChange({ checkIn: iso }); close(); }}
            min={earliest}
            max={lastDateFor(transport === 'package' ? 'package' : 'hotel')}
            months={1}
            legend
            isUnavailable={isUnavailable}
            earliestAvailable={earliestAvailable}
            availableCount={availableCount}
          />
        </Field>

        {/* HD-02: the duration stands directly under the departure date with the exact length beside
            it, one group. In this order in the page too, so a phone reads it the same way. */}
        {/* Day-bands, worded exactly as the home page words them — a traveller who searched
            "6-10 days" sees "6-10 days" here, not a nights figure they have to re-derive.
            Picking a band jumps to that band's representative length. */}
        <Field id="nights" icon={ICONS.sun} label={t('home:hero.duration', 'Duration')} value={t(`home:hero.durations.${band.key}`, band.label)}
          open={openField === 'nights'} onToggle={toggle} area={styles.aNights}>
          <OptionList current={band.label}
            options={DURATION_BANDS.map((b) => ({ id: b.label, label: t(`home:hero.durations.${b.key}`, b.label) }))}
            onPick={(label) => { onChange({ nights: stayDaysToNights(bandByLabel(label).days) }); close(); }} />
        </Field>

        <div className={`${styles.length} ${styles.aLength}`} role="group" aria-label={t('stayBar.exactLength', 'Exact length')}>
          <span className={styles.footLabel}>{t('stayBar.exactLength', 'Exact length')}</span>
          <div className={styles.chips}>
            {exactDays.map((d) => {
              const n = stayDaysToNights(d);   // "7 days" chip → 6 nights
              const picked = tripDays ? d === tripDays : nights === n;
              // UI-07: a length with no complete package is refused. An unknown answer refuses
              // nothing — `durationUnavailable` is null until we can actually say.
              const gone = typeof durationUnavailable === 'function' && durationUnavailable(d);
              // A length the traveller already picked that the new dates cannot do STAYS, marked.
              // Dropping it, or snapping to the nearest length that works, is how someone books a
              // week they never chose.
              const pickedButGone = picked && gone;
              return (
                <button type="button" key={d}
                  className={[
                    styles.chip,
                    picked ? styles.chipOn : '',
                    pickedButGone ? styles.chipOnGone : '',
                    gone && !picked ? styles.chipGone : '',
                  ].filter(Boolean).join(' ')}
                  disabled={gone}
                  onClick={() => onChange({ nights: n })}
                  aria-pressed={picked}
                  aria-label={`${t('stayBar.daysChip', { count: d, defaultValue: `${d} days` })}${gone ? `, ${t('common:availability.notAvailable', 'not available')}` : ''}`}>
                  {/* A phone shows the number alone beside the duration; the name above stays whole. */}
                  {d}<span className={styles.chipUnit}>{t('stayBar.daysChip', { count: d, defaultValue: `${d} days` }).replace(String(d), '')}</span>
                </button>
              );
            })}
          </div>
          {touched && <button type="button" className={styles.reset} onClick={onReset}>{t('stayBar.resetToSearch', 'Reset to my search')}</button>}
        </div>

        <Field id="pax" icon={ICONS.users} label={t('stayBar.travellingCompany', 'Travelling company')} value={paxLabel}
          open={openField === 'pax'} onToggle={toggle} area={styles.aPax} popClass={styles.popPax}>
          <div className={styles.roomScroll}>
            {draft.map((room, ri) => {
              return (
                <div className={styles.roomCard} key={ri}>
                  <div className={styles.roomHead}>
                    <span className={styles.roomTitle}>
                      <span className={styles.roomBadge}>{ri + 1}</span> {t('home:hero.rooms.room', { number: ri + 1, defaultValue: `Room ${ri + 1}` })}
                    </span>
                    {ri > 0 && (
                      <button type="button" className={styles.roomRemove} onClick={() => removeRoom(ri)}>{t('home:hero.rooms.remove', 'Remove')}</button>
                    )}
                  </div>
                  <Stepper label={t('home:hero.rooms.adults', 'Adults')} sub={t('home:hero.rooms.adultsAge', 'from 18 years')} value={room.adults}
                    min={MIN_ADULTS} max={MAX_ADULTS} onChange={(v) => setRoom(ri, 'adults', v)}
                    decreaseLabel={t('home:hero.rooms.removeAdult', 'One fewer adult')} increaseLabel={t('home:hero.rooms.addAdult', 'One more adult')} />
                  <Stepper label={t('home:hero.rooms.children', 'Children')} sub={t('home:hero.rooms.childrenAge', '0 to 17 years')} value={room.children}
                    min={MIN_CHILDREN} max={MAX_CHILDREN} onChange={(v) => setRoom(ri, 'children', v)}
                    decreaseLabel={t('home:hero.rooms.removeChild', 'One fewer child')} increaseLabel={t('home:hero.rooms.addChild', 'One more child')} />
                  {room.children > 0 && (
                    <div className={styles.dobSection}>
                      <span className={styles.dobTitle}>{t('home:hero.rooms.dobTitle', "Children's date of birth")}</span>
                      {room.dobs.map((dob, ci) => {
                        const age = ageFromDob(dob);
                        return (
                          <div className={styles.dobRow} key={ci}>
                            <span className={styles.dobLabel}>
                              {t('home:hero.rooms.child', { number: ci + 1, defaultValue: `Child ${ci + 1}` })}{age != null ? <em className={styles.dobAge}>{t('home:hero.rooms.years', { count: age, defaultValue: `${age} yr${age === 1 ? '' : 's'}` })}</em> : ''}
                            </span>
                            <span className={styles.dobField}>
                            <ChildDobInput id={`stay-dob-${ri}-${ci}`} className={styles.dobWrap} inputClassName={styles.dobInput}
                              value={dob} travelDate={checkIn}
                              onChange={(iso) => updateChildDob(ri, ci, iso)}
                              ariaLabel={t('stayBar.dobAriaLabel', { child: ci + 1, room: ri + 1, defaultValue: `Date of birth of child ${ci + 1} in room ${ri + 1}` })} />
                            </span>
                          </div>
                        );
                      })}
                      <span className={styles.dobHint}>{t('home:hero.rooms.dobHint', "Children's ages help us price rooms & flights correctly.")}</span>
                    </div>
                  )}
                </div>
              );
            })}
            {draft.length < MAX_ROOMS && (
              <button type="button" className={styles.addRoom} onClick={addRoom}>
                <span className={styles.addRoomIcon}>+</span> {t('home:hero.rooms.addRoom', 'Add extra room')}
              </button>
            )}
          </div>
          <div className={styles.popFoot}>
            <span className={styles.popSummary}>
              {t('chips.adults', { count: dAdults, defaultValue: `${dAdults} adult${dAdults === 1 ? '' : 's'}` })}
              {dChildren ? t('chips.childrenSuffix', { count: dChildren, defaultValue: `, ${dChildren} child${dChildren === 1 ? '' : 'ren'}` }) : ''}
              {' · '}{t('home:hero.roomCount', { count: draft.length, defaultValue: `${draft.length} room${draft.length === 1 ? '' : 's'}` })}
            </span>
            <button type="button" className={styles.saveBtn} onClick={saveOccupancy} disabled={!dirty || dobsWrong}>{t('home:hero.rooms.save', 'Save')}</button>
          </div>
        </Field>

        <Field id="board" icon={ICONS.board} label={t('stayBar.careMeals', 'Care (meals)')} value={boardLabel}
          open={openField === 'board'} onToggle={toggle} area={styles.aBoard} popRight>
          <OptionList current={board} options={boardOptions}
            onPick={(id) => { onBoardChange?.(id); close(); }} />
          {boardHint && <p className={styles.listHint}>{boardHint}</p>}
        </Field>

        {/* The field states the MODE, not just an airport — a hotel-only stay used to
            read "Brussels (BRU) → AYT" here, advertising a flight that was never searched. */}
        <Field id="origin" icon={ICONS.plane} label={t('chips.transport', 'Transport')} open={openField === 'origin'} onToggle={toggle} area={styles.aOrigin} popClass={styles.popOrigin} popRight
          value={transport === 'hotel_only'
            ? t('home:hero.hotelOnly', 'Hotel only')
            : airportsTicked.length > 1
              ? `${t('stayBar.airportsSelected', { count: airportsTicked.length, defaultValue: '{{count}} airports selected' })}${destination ? ` → ${destination}` : ''}`
            : originAny
              ? `${t('home:hero.transport.noPreference', 'No preference')}${destination ? ` → ${destination}` : ''}`
              : `${originLabel(origin)} (${origin})${destination ? ` → ${destination}` : ''}${originNotes[origin] ? ` · ${originNotes[origin]}` : ''}`}>
          <div className={styles.modeRow} role="radiogroup" aria-label={t('home:hero.transport.mode', 'Transport mode')}>
            <button type="button"
              className={`${styles.modeBtn}${transport !== 'hotel_only' ? ` ${styles.modeBtnOn}` : ''}`}
              role="radio" aria-checked={transport !== 'hotel_only'}
              onClick={() => onChange({ transport: 'package' })}>
              {t('home:hero.transport.inclFlight', 'Incl. flight')}
            </button>
            <button type="button"
              className={`${styles.modeBtn}${transport === 'hotel_only' ? ` ${styles.modeBtnOn}` : ''}`}
              role="radio" aria-checked={transport === 'hotel_only'}
              onClick={() => { onChange({ transport: 'hotel_only' }); close(); }}>
              {t('home:hero.hotelOnly', 'Hotel only')}
            </button>
          </div>
          {transport !== 'hotel_only' && (
            <>
              {/* The ticked airports first, under their own name (04C-D.05): Brussels and Düsseldorf
                  stay the two at hand, the others follow. */}
              <AirportSet
                applied={airportsTicked}
                groups={searchedOrigins.length > 1 ? [
                  { title: t('stayBar.yourAirports', 'Your departure airports'), options: searchedOrigins.map(airportOption) },
                  { title: t('stayBar.otherAirports', 'Other departure airports'), options: originOptions.filter((o) => !searchedOrigins.includes(o)).map(airportOption) },
                ] : [{ title: t('home:hero.flyingFrom', 'Flying from'), options: originOptions.map(airportOption) }]}
                onApply={(codes) => { onChange({ origins: codes }); close(); }}
                onCancel={close} />
            </>
          )}
        </Field>
      </div>
    </div>
  );
}

const ICONS = {
  cal: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M8 3v4M16 3v4M3 11h18" /></svg>
  ),
  users: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round"><circle cx="9" cy="8" r="3.4" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M17 11.5a3 3 0 1 0 0-6M18 20a5.5 5.5 0 0 0-2-4.3" /></svg>
  ),
  board: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h12v5a6 6 0 0 1-12 0V8zM16 9h2.5a2.5 2.5 0 0 1 0 5H16M3 21h14" /></svg>
  ),
  plane: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round"><path d="M2 14l20-8-8 20-2.5-8.5L2 14z" /></svg>
  ),
  /* A sun, not a moon. This field measures the trip in DAYS ("6-10 days"), so a crescent was
     illustrating the opposite unit — it dates from when the same field counted nights. */
  sun: (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
      strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.4v2.3M12 19.3v2.3M4.2 12H1.9M22.1 12h-2.3M6.5 6.5 4.9 4.9M19.1 19.1l-1.6-1.6M17.5 6.5l1.6-1.6M4.9 19.1l1.6-1.6" />
    </svg>
  ),
};
