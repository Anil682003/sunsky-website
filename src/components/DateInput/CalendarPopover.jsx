import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import DateCalendar from '../DateCalendar/DateCalendar';
import { useDialogFocus } from '../../hooks/useDialogFocus';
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

/**
 * The given edge of a bar pinned at the point (x, y) (fixed or sticky, at most a third of the
 * screen high, not the calendar and not a pop-up holding the field itself); else null. What hangs
 * out of the bar counts as the bar: on a phone the search row stands under the header's own box.
 */
const fixedEdge = (x, y, pop, anchor, edge) => {
  const el = document.elementFromPoint?.(x, y); // not in every browser-like test setup
  if (!el || pop.contains(el)) return null;
  const edges = [];
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const p = getComputedStyle(n).position;
    const r = n.getBoundingClientRect();
    edges.push(r[edge]);
    if (p === 'fixed' || p === 'sticky') {
      if (n.contains(anchor) || r.height > window.innerHeight / 3) return null;
      return edge === 'bottom' ? Math.max(...edges) : Math.min(...edges);
    }
  }
  return null;
};

export default function CalendarPopover({ anchorRef, open, onClose, value, onPick, min, max, openAt }) {
  const popRef = useRef(null);
  const [pos, setPos] = useState(null);

  useLayoutEffect(() => {
    if (!open) { setPos(null); return undefined; }
    let first = true;
    const place = () => {
      const anchor = anchorRef.current;
      const pop = popRef.current;
      if (!anchor || !pop) return;
      let a = anchor.getBoundingClientRect();
      const w = pop.offsetWidth;
      const h = pop.offsetHeight;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      // The room between the fixed bars at the top and bottom of the screen (the site header, a
      // phone's "Totaal / Doorgaan" bar), which would otherwise cover the first or last week.
      // Bars can stack (the promo strip, then the header under it): step past each in turn.
      let lo = 0;
      for (let i = 0, e; i < 3 && (e = fixedEdge(vw / 2, lo + 2, pop, anchor, 'bottom')) != null && e > lo; i += 1) lo = e;
      let hi = vh;
      for (let i = 0, e; i < 3 && (e = fixedEdge(vw / 2, hi - 2, pop, anchor, 'top')) != null && e < hi; i += 1) hi = e;
      let top = a.bottom + GAP;
      let fitsBelow = top + h <= hi - EDGE;
      const fitsAbove = a.top - GAP - h >= lo + EDGE;
      // Fitting neither way on first opening: scroll the page up just enough for the calendar
      // to show whole under the field, keeping the field itself on screen.
      if (first && !fitsBelow && !fitsAbove) {
        first = false;
        const need = Math.min(top + h + EDGE - hi, a.top - lo - EDGE);
        // At once, then placed from where the field now is. Waiting for the scroll event left the
        // calendar invisible whenever the page could not scroll (or not by a whole pixel).
        if (need > 0) {
          window.scrollBy({ top: need, behavior: 'instant' });
          a = anchor.getBoundingClientRect();
          top = a.bottom + GAP;
          fitsBelow = top + h <= hi - EDGE;
        }
      }
      first = false;
      // Above the field when it does not fit below but does fit above.
      if (!fitsBelow && fitsAbove) top = a.top - GAP - h;
      top = Math.max(lo + EDGE, Math.min(top, hi - h - EDGE));
      const left = Math.max(EDGE, Math.min(a.left, vw - w - EDGE));
      // First pass, then correct for a transformed ancestor (see above).
      pop.style.top = `${top}px`;
      pop.style.left = `${left}px`;
      const r = pop.getBoundingClientRect();
      const next = { top: top - (r.top - top), left: left - (r.left - left) };
      // Written to the element too: on a scroll or resize the corrected value is often the one
      // React already rendered, so React leaves the element alone and the first-pass value
      // above stayed on it (the calendar sat 30px too far right, past a phone's edge).
      pop.style.top = `${next.top}px`;
      pop.style.left = `${next.left}px`;
      setPos(next);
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

  // Focus goes into the calendar and back to its button; Escape is handled above.
  useDialogFocus(popRef, open, { modal: false });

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
