import { useEffect, useState } from 'react';

/** The site's phone breakpoint: the burger appears here, and so does the mobile layout. */
export const PHONE_QUERY = '(max-width: 900px)';

/**
 * True while the window is phone-sized.
 *
 * For the handful of places where a phone needs different BEHAVIOUR, not just different
 * styling: a link that opens a second tab on a desktop and navigates in place on a phone,
 * for instance. Anything that is only a matter of looks belongs in a media query instead.
 *
 * Reads synchronously on the first render, so the first paint is already right, and keeps
 * listening: rotating a phone or resizing a window changes the answer.
 */
export default function useIsPhone(query = PHONE_QUERY) {
  const [is, setIs] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
  );

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(query);
    const on = () => setIs(mq.matches);
    on();
    mq.addEventListener('change', on);
    // Belt and braces, and the same pair ShareSheet listens to: some browsers (and Chrome's
    // device emulation, where this gets tested) resize the window without firing the media
    // query's own change event, which would leave the phone answer stale.
    window.addEventListener('resize', on);
    return () => { mq.removeEventListener('change', on); window.removeEventListener('resize', on); };
  }, [query]);

  return is;
}
