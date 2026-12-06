import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import CalendarPopover from './CalendarPopover';
import styles from './DateInput.module.css';

/**
 * A date field: typed as dd/mm/jjjj, or picked on the SUNSKY calendar from the icon on the
 * right. Replaces every <input type="date"> on the site, whose picker looked like Chrome on
 * Chrome and like Safari on Safari (Levent, 6 Dec 2026: one calendar on every form).
 *
 * The value in and out is ISO (YYYY-MM-DD), exactly what the date inputs it replaces gave, so
 * the forms around it do not change. While the typed text is not yet a whole, valid date in
 * range, the value published is '' — a half-typed date is not a date — and the text stays on
 * screen. A complete date that cannot be (31/02) or is out of range is marked invalid.
 *
 * @param openAt  ISO date the calendar opens on while the field is empty (birth dates open
 *                years back rather than on this month)
 */
const pad2 = (n) => String(n).padStart(2, '0');

export const isoToText = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

/** Digits typed → "dd/mm/yyyy" as far as they go. */
export const formatTyped = (raw) => {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

/** "15/06/1985" → "1985-06-15" when it is a real calendar date; otherwise ''. */
export const textToIso = (text) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(text || ''));
  if (!m) return '';
  const day = +m[1];
  const month = +m[2];
  const year = +m[3];
  if (year < 1900 || month < 1 || month > 12 || day < 1) return '';
  if (day > new Date(year, month, 0).getDate()) return '';
  return `${year}-${pad2(month)}-${pad2(day)}`;
};

export default function DateInput({
  value = '',
  onChange,
  onBlur,
  min,
  max,
  openAt,
  id,
  className = '',
  inputClassName = '',
  invalid = false,
  autoFocus,
  autoComplete,
  placeholder,
  ariaLabel,
  ariaDescribedBy,
  /** Optional: the raw typed text on every change, for a parent that words its own errors. */
  onText,
}) {
  const { t } = useTranslation('common');
  const wrapRef = useRef(null);
  const ownId = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => isoToText(value));
  const [lastValue, setLastValue] = useState(value);
  // A value set from outside (a prefill, another field sharing it) replaces the text; our own
  // published value coming back does not, or a half-typed date would wipe itself.
  if (value !== lastValue) {
    setLastValue(value);
    if (value !== textToIso(text)) setText(isoToText(value));
  }

  const inRange = (iso) => (!min || iso >= min) && (!max || iso <= max);
  const publish = (iso) => {
    setLastValue(iso);
    onChange?.(iso);
  };

  const onType = (e) => {
    const next = formatTyped(e.target.value);
    setText(next);
    onText?.(next);
    const iso = textToIso(next);
    publish(iso && inRange(iso) ? iso : '');
  };

  const pick = (iso) => {
    setText(isoToText(iso));
    onText?.(isoToText(iso));
    publish(iso);
  };

  const complete = text.length === 10;
  const badText = complete && !(textToIso(text) && inRange(textToIso(text)));
  const showInvalid = invalid || badText;

  return (
    <span ref={wrapRef} className={`${styles.wrap} ${className}`}>
      <input
        id={id || ownId}
        className={`${inputClassName} ${styles.input}`}
        type="text"
        inputMode="numeric"
        autoComplete={autoComplete || 'off'}
        autoFocus={autoFocus}
        placeholder={placeholder || t('dateInput.placeholder', 'dd/mm/yyyy')}
        value={text}
        onChange={onType}
        onBlur={onBlur}
        aria-label={ariaLabel}
        aria-describedby={ariaDescribedBy}
        aria-invalid={showInvalid || undefined}
        data-date-input=""
        data-iso={value || ''}
      />
      <button
        type="button"
        className={styles.calBtn}
        onClick={() => setOpen((o) => !o)}
        aria-label={t('calendar.open', 'Open calendar')}
        aria-expanded={open}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" />
        </svg>
      </button>
      <CalendarPopover
        anchorRef={wrapRef}
        open={open}
        onClose={() => setOpen(false)}
        value={value}
        onPick={pick}
        min={min}
        max={max}
        openAt={openAt}
      />
    </span>
  );
}
