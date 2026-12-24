import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// The open popups, last opened last: Escape and Tab belong to the top one only.
const stack = [];

// Where focus came from last. An `autoFocus` inside a popup moves focus before the effect below
// runs, so by then the opener is no longer the focused element.
let cameFrom = null;
if (typeof document !== 'undefined') {
  document.addEventListener('focusin', (e) => { cameFrom = e.relatedTarget; }, true);
}

/**
 * The keyboard behaviour every popup shares (Levent, 24 Dec 2026): focus moves into it, Escape
 * closes it, a modal keeps Tab inside, and closing gives focus back to what opened it.
 *
 * Listens on the document in the bubble phase on purpose: a calendar, a select or the sign-in
 * dialog open on top handles Escape itself and stops it, so one press closes one thing.
 *
 * @param {object} ref     the popup's element
 * @param {any} open       truthy while it is open; another truthy value is another popup
 * @param {object} options
 *   onClose  called on Escape; leave out when the page has its own Escape handling
 *   modal    true (default): Tab stays inside. false: a dropdown, Tab may leave it
 *   enter    true (default): focus moves to the popup unless something inside already has it
 */
export function useDialogFocus(ref, open, { onClose, modal = true, enter = true } = {}) {
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!open) return undefined;
    const box = ref.current;
    if (!box) return undefined;
    const opener = box.contains(document.activeElement) ? cameFrom : document.activeElement;
    const me = {};
    stack.push(me);

    if (enter && !box.contains(document.activeElement)) {
      if (!box.hasAttribute('tabindex')) box.tabIndex = -1;
      box.style.outline = 'none';
      box.focus({ preventScroll: true });
    }

    const onKey = (e) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape') {
        if (!closeRef.current || e.defaultPrevented) return;
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || !modal) return;
      const active = document.activeElement;
      // Focus is in a dialog of its own on top of this one: that one answers for it.
      const other = active?.closest?.('[role="dialog"]');
      if (other && other !== box && !other.contains(box) && !box.contains(other)) return;
      const items = [...box.querySelectorAll(FOCUSABLE)]
        .filter((el) => el.tabIndex >= 0 && (typeof el.checkVisibility !== 'function' || el.checkVisibility()));
      if (!items.length) { e.preventDefault(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (!box.contains(active)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      else if (e.shiftKey && (active === first || active === box)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      // Only when focus went down with the popup. A click on another field keeps its focus.
      const now = document.activeElement;
      const lost = !now || now === document.body || box.contains(now);
      if (lost && opener && opener !== document.body && opener.isConnected && !box.contains(opener)) {
        opener.focus?.({ preventScroll: true });
      }
    };
  }, [ref, open, modal, enter]);
}

/** Enter and Space on something that is clicked but is not a <button>. */
export const pressable = (onPress) => ({
  role: 'button',
  tabIndex: 0,
  onKeyDown: (e) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    onPress(e);
  },
});

export default useDialogFocus;
