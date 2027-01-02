import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './SelectMenu.module.css';

/**
 * A dropdown in the SUNSKY style instead of the browser's own (Levent, 6 Dec 2026: same
 * styling, width, font, spacing, borders and hover/selection on every dropdown).
 *
 * The list is drawn like the phone-code list on the same forms: white panel, 14px radius,
 * soft shadow, light-blue hover, the chosen row in blue with a tick. It is as wide as the
 * field it opens from. Long lists (more than 12 options) get a search box on top.
 *
 * Keyboard: Enter / Space / ArrowDown open it; arrows move; Enter picks; Escape closes;
 * typing a letter jumps to the next option starting with it (search box aside).
 *
 * The trigger is a button carrying `triggerClassName`, so it takes the form's own input
 * styling; the panel is positioned against the nearest positioned ancestor (the form's
 * bordered control box).
 */
const SEARCH_FROM = 12;
/** Space kept between an open list and the edge of the screen, in px. */
const EDGE = 8;

export default function SelectMenu({
  id,
  value = '',
  onChange,
  onBlur,
  options = [],
  placeholder = '',
  triggerClassName = '',
  invalid = false,
  ariaLabelledBy,
  /** The field's name for a screen reader, where no element carries it (the checkout's labels). */
  ariaLabel,
  /** The search box's prompt on a long list ("Zoek nationaliteit…"); the generic one otherwise. */
  searchPlaceholder,
  /** Draw the chevron inside the trigger (sort menus; the forms draw theirs with CSS). */
  chevron = false,
  /** 'end': the list lines up with the trigger's right edge (a menu at the end of a toolbar). */
  align = 'start',
}) {
  const { t } = useTranslation('common');
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const btnRef = useRef(null);
  const listRef = useRef(null);
  const panelRef = useRef(null);

  const opts = useMemo(
    () => options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)),
    [options],
  );
  const searchable = opts.length > SEARCH_FROM;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? opts.filter((o) => String(o.label).toLowerCase().includes(q)) : opts;
  }, [opts, query]);
  const current = opts.find((o) => o.value === value);

  const close = (focusButton = true) => {
    setOpen(false);
    setQuery('');
    if (focusButton) btnRef.current?.focus();
  };
  const openMenu = () => {
    setOpen(true);
    setQuery('');
    setActive(Math.max(0, opts.findIndex((o) => o.value === value)));
  };
  const choose = (o) => {
    onChange?.(o.value);
    close();
  };

  // Outside click closes, and counts as leaving the field (validation on blur).
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (panelRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
      setQuery('');
      onBlur?.();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, onBlur]);

  // The list is as wide as its CSS says; where that would pass the edge of the screen it moves back in.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.style.translate = '';
      const r = panel.getBoundingClientRect();
      const over = r.left < EDGE ? EDGE - r.left : Math.min(0, document.documentElement.clientWidth - EDGE - r.right);
      if (r.width && over) panel.style.translate = `${over}px 0`;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  // Keep the highlighted row in view.
  useEffect(() => {
    if (!open || active < 0) return;
    const el = listRef.current?.children[active];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  const onKey = (e) => {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); openMenu(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { close(false); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(shown.length - 1, a + 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
    if (e.key === 'Home') { e.preventDefault(); setActive(0); return; }
    if (e.key === 'End') { e.preventDefault(); setActive(shown.length - 1); return; }
    if (e.key === 'Enter') { e.preventDefault(); if (shown[active]) choose(shown[active]); return; }
    // Type-ahead on the short lists (the long ones have the search box).
    if (!searchable && e.key.length === 1 && /\S/.test(e.key)) {
      const k = e.key.toLowerCase();
      const n = shown.length;
      for (let s = 1; s <= n; s++) {
        const i = (active + s) % n;
        if (String(shown[i].label).toLowerCase().startsWith(k)) { setActive(i); break; }
      }
    }
  };

  const listId = `${id || 'select'}-list`;
  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        className={`${triggerClassName} ${styles.trigger} ${current ? '' : styles.placeholder}`}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKey}
        onBlur={() => { if (!open) onBlur?.(); }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        data-value={value}
      >
        <span className={styles.triggerText}>{current ? current.label : placeholder}</span>
        {chevron && (
          <svg className={styles.chev} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        )}
      </button>

      {open && (
        <div ref={panelRef} className={`${styles.panel} ${align === 'end' ? styles.panelEnd : ''}`}>
          {searchable && (
            <div className={styles.searchWrap}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
              </svg>
              <input
                className={styles.search}
                value={query}
                placeholder={searchPlaceholder || t('select.search', 'Search…')}
                aria-label={searchPlaceholder || t('select.search', 'Search…')}
                onChange={(e) => { setQuery(e.target.value); setActive(0); }}
                onKeyDown={onKey}
                autoFocus
                aria-controls={listId}
              />
            </div>
          )}
          <ul ref={listRef} id={listId} className={styles.list} role="listbox" aria-labelledby={ariaLabelledBy} aria-label={ariaLabel}>
            {shown.map((o, i) => {
              const sel = o.value === value;
              return (
                <li
                  key={o.value}
                  role="option"
                  aria-selected={sel}
                  data-value={o.value}
                  className={`${styles.option} ${sel ? styles.optionSelected : ''} ${i === active ? styles.optionActive : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(o)}
                >
                  <span className={styles.optionLabel}>{o.label}</span>
                  {sel && (
                    <svg className={styles.tick} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>
                  )}
                </li>
              );
            })}
            {shown.length === 0 && <li className={styles.empty}>{t('select.noResults', 'No results')}</li>}
          </ul>
        </div>
      )}
    </>
  );
}
