import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The width of the header search's dropdown (Levent, 25 Dec 2026): as wide as the longest name it
 * lists, so a hotel name is read in full. Never narrower than the search box, never wider than
 * 700px, centred below the box. A longer name wraps onto a second line. On a phone or tablet (the
 * search sits in the menu drawer, Navbar.module.css) it takes the screen's width with a margin.
 */
export const MAX_WIDTH = 700;
export const SIDE_MARGIN = 16;
const MOBILE = '(max-width: 900px)';

/**
 * PURE. Where the dropdown goes.
 * @param {object} p
 * @param {number} p.need      the width the longest name asks for
 * @param {number} [p.previous] the width it has while open: it grows, and does not shrink back
 *   with every letter typed
 * @param {{left:number,width:number}} p.input the search box on the screen
 * @param {number} p.viewport  the page's width
 * @param {boolean} [p.mobile]
 * @returns {{width:number,left:number}} `left` counts from the search box's own left edge
 */
export function dropdownBox({ need, previous = 0, input, viewport, mobile = false }) {
  const room = Math.max(0, viewport - 2 * SIDE_MARGIN);
  const wanted = Math.min(Math.max(need, previous), MAX_WIDTH);
  const width = mobile ? room : Math.min(Math.max(input.width, wanted), room);
  const centred = input.left + (input.width - width) / 2;
  const left = Math.max(SIDE_MARGIN, Math.min(centred, viewport - SIDE_MARGIN - width));
  return { width, left: left - input.left };
}

/** The width at which every name in the panel fits on one line. Leaves the panel as it was. */
function widthOfNames(panel) {
  const { width, transition } = panel.style;
  const { scrollTop } = panel;
  // Room for the scrollbar of a long list; the borders are part of both numbers.
  const scrollbar = panel.scrollHeight > panel.clientHeight
    ? panel.offsetWidth - panel.clientWidth - 2 * panel.clientLeft : 0;
  panel.style.transition = 'none';
  panel.style.width = 'max-content';
  panel.dataset.measuring = 'true';   // names on one line, and nothing but names (the CSS)
  const names = panel.offsetWidth;
  delete panel.dataset.measuring;
  panel.style.width = width;
  panel.scrollTop = scrollTop;
  void panel.offsetWidth;             // settle on the old width, so the change is animated from it
  panel.style.transition = transition;
  return Math.ceil(names + Math.max(0, scrollbar)) + 1;
}

/**
 * @param {object} boxRef  the search box
 * @param {boolean} open   the dropdown is on screen
 * @param {any} content    changes when the listed names change
 * @returns {{ panelRef: object, box: {width:number,left:number,grows:boolean}|null }} null until
 *   it is measured: the CSS then keeps the dropdown at the search box's width
 */
export default function useDropdownWidth(boxRef, open, content) {
  const panelRef = useRef(null);
  const current = useRef(null);
  const [box, setBox] = useState(null);

  const place = useCallback((keep) => {
    const field = boxRef.current;
    const panel = panelRef.current;
    const rect = field?.getBoundingClientRect();
    if (!panel || !rect?.width) return;
    const before = keep ? current.current : null;
    const next = dropdownBox({
      need: widthOfNames(panel),
      previous: before?.width,
      input: rect,
      viewport: document.documentElement.clientWidth,
      mobile: !!window.matchMedia?.(MOBILE)?.matches,
    });
    // An absolute `left` counts from inside the search box's border.
    next.left -= field.clientLeft;
    if (before && before.width === next.width && before.left === next.left) return;
    current.current = { ...next, grows: !!before };
    setBox(current.current);
  }, [boxRef]);

  // Before the browser paints, so the dropdown never shows at one width and jumps to another.
  useLayoutEffect(() => {
    if (open) place(true);
    else current.current = null;   // the next opening starts from its own names
  }, [open, content, place]);

  useEffect(() => {
    if (!open) return undefined;
    const follow = () => place(false);
    window.addEventListener('resize', follow);
    // The box also changes size on its own: the header settles after a resize, or a logo loads.
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(follow);
    if (boxRef.current) observer?.observe(boxRef.current);
    return () => { window.removeEventListener('resize', follow); observer?.disconnect(); };
  }, [open, place, boxRef]);

  return { panelRef, box: open ? box : null };
}
