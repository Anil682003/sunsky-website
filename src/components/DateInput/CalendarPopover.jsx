import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import DateCalendar from '../DateCalendar/DateCalendar';
import styles from './DateInput.module.css';

/**
 * The SUNSKY calendar, opened under a field (Levent, 6 Dec 2026: one calendar on every form).
 *
 * WHY POSITION FIXED, NOT A PORTAL. These fields sit inside pop-ups that close on a click
 * outside themselves (the travellers panel, the checkout dialogs). A portal moves the calendar
 * to <body>, so every click on a day would count as "outside" and shut the pop-up underneath.
 * Kept in place, the calendar is still inside them; `position: fixed` lets it escape their
 * scroll boxes. An ancestor with a transform makes "fixed" relative to that ancestor instead,
 * so after placing it the real position is measured and the difference taken out.
 *
 * Closes on Escape and on a click outside both the field and the calendar.
 */
const GAP = 6;
const EDGE = 8;

export default function CalendarPopover({ anchorRef, open, onClose, value, onPick, min, max, openAt }) {
  const popRef = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return undefined; }
    const place = () => {
      const anchor = anchorRef.current;
      const pop = popRef.current;
      if (!anchor || !pop) return;
      const a = anchor.getBoundingClientRect();
      const w = pop.offsetWidth;
      const h = pop.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let top = a.bottom + GAP;
      // Above the field when it does not fit below but does fit above.
      if (top + h > vh - EDGE && a.top - GAP - h >= EDGE) top = a.top - GAP - h;
      top = Math.max(EDGE, Math.min(top, vh - h - EDGE));
      const left = Math.max(EDGE, Math.min(a.left, vw - w - EDGE));
      // First pass, then correct for a transformed ancestor (see above).
      pop.style.top = `${top}px`;
      pop.style.left = `${left}px`;
      const r = pop.getBoundingClientRect();
      setPos({ top: top - (r.top - top), left: left - (r.left - left) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (popRef.current?.contains(e.target) || anchorRef.current?.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;
  return (
    <div
      ref={popRef}
      className={styles.pop}
      role="dialog"
      style={pos ? { top: pos.top, left: pos.left } : { visibility: 'hidden' }}
    >
      <DateCalendar
        value={value}
        onChange={onPick}
        onDone={onClose}
        min={min}
        max={max}
        openAt={openAt}
        months={1}
        pickYear
      />
    </div>
  );
}
