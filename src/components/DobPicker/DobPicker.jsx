import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import styles from './DobPicker.module.css';
import DateInput, { textToIso } from '../DateInput/DateInput';
import { validateDob, DOB_ERROR } from '../../utils/childDob';

/**
 * A child's date of birth on the results page.
 *
 * It was three browser dropdowns (day / month / year). Since 6 Dec 2026 it is the site's one
 * date field (Levent: the same calendar on every form): typed as dd/mm/jjjj, or picked on the
 * SUNSKY calendar, whose month name jumps straight to a year — so a 2018 birthday is three
 * clicks, not ninety months of paging, which is why the travel calendar alone was never used.
 *
 * The label sits ABOVE the field. On one line with it, the control was squeezed into whatever
 * space the label left and became unusable on a phone.
 */

/** Nobody booking a children's fare was born before this many years ago. */
const OLDEST_YEARS = 30;

const pad2 = (n) => String(n).padStart(2, '0');

export default function DobPicker({
  label,
  value = '',
  onChange,
  travelDate,
  /** Show the error even when the field is untouched — set by a failed Save. */
  showError = false,
  id,
}) {
  const { t } = useTranslation('common');
  // What is typed, so a complete but impossible date ("31/02/2018") is called out at once,
  // while the value the parent holds for it is still '' (it is not a date).
  const [typed, setTyped] = useState('');

  const now = new Date();
  const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const oldest = `${now.getFullYear() - OLDEST_YEARS}-01-01`;
  const openAt = `${now.getFullYear() - 8}-01-01`;

  const check = validateDob(value, { travelDate });
  const typedComplete = typed.length === 10 && !value;
  const typedIso = textToIso(typed);
  const typedCode = typedComplete
    ? (typedIso && typedIso > today ? DOB_ERROR.FUTURE : DOB_ERROR.IMPOSSIBLE)
    : null;
  // An incomplete date is not yet wrong, it is unfinished — so it only reads as an error once
  // something has actually asked for it (a Save attempt). A date that is complete and
  // impossible is wrong straight away, because nothing more is going to fix it.
  const code = typedCode || (!check.ok ? check.code : null);
  const invalid = !!code && (showError || code !== DOB_ERROR.INCOMPLETE);

  const errorText = () => {
    switch (code) {
      case DOB_ERROR.FUTURE: return t('dob.errorFuture', 'That date is in the future.');
      case DOB_ERROR.IMPOSSIBLE: return t('dob.errorImpossible', 'Please enter a valid date of birth.');
      default: return t('dob.errorIncomplete', 'Please enter a valid date of birth.');
    }
  };

  const errId = invalid ? `${id}-error` : undefined;

  return (
    <div className={styles.wrap}>
      <label className={styles.label} id={`${id}-label`} htmlFor={id}>{label}</label>

      <DateInput
        id={id}
        inputClassName={`${styles.field} ${invalid ? styles.fieldError : ''}`}
        value={value}
        onChange={(iso) => onChange?.(iso)}
        onText={setTyped}
        min={oldest}
        max={today}
        openAt={openAt}
        invalid={invalid}
        ariaDescribedBy={errId}
      />

      {/* Underneath this child's own field, never collected into one notice at the top of the
          sidebar: with two children in two rooms, a single "check your dates" tells nobody
          which control to look at. */}
      {invalid && (
        <p className={styles.error} id={errId} role="alert">{errorText()}</p>
      )}

      {/* The age is the reason the date is being asked for, so it is shown as soon as it can
          be worked out. It also makes a mistyped year obvious at a glance. */}
      {check.ok && (
        <p className={styles.age}>
          {t('dob.ageAtTravel', { count: check.age, defaultValue_one: '{{count}} year old when you travel', defaultValue_other: '{{count}} years old when you travel' })}
        </p>
      )}
    </div>
  );
}
