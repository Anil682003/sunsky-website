import { useTranslation } from 'react-i18next';
import styles from './DobPicker.module.css';
import DateInput, { textToIso } from '../DateInput/DateInput';
import { validateChildDob, oldestChildDob, DOB_ERROR, DOB_INVALID } from '../../utils/childDob';

/**
 * A child's date of birth, wherever the site asks for one (homepage, results page, hotel page):
 * one field, one rule, one wording. A child is 0 to 17 years old on the travel date; 18 or older
 * is an adult and is refused here with that reason (Levent, 23 Dec 2026, point 22).
 *
 * Publishes every real date typed, also one that is no child's (in the future, 18 or older), so the
 * parent can tell "not given yet" ('') from "given and wrong", which it may never search on
 * (`hasChildDobProblem`). A date that does not exist (31 February) is DOB_INVALID.
 */
export default function ChildDobInput({
  value = '', onChange, travelDate, showError = false, id, className, inputClassName = '', ariaLabel,
}) {
  const { t } = useTranslation('common');

  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
  const oldest = oldestChildDob(travelDate);

  const check = validateChildDob(value, { travelDate });
  const code = check.ok ? null : check.code;
  // An unfinished date is not yet wrong; it only reads as an error once something asked for it.
  const invalid = !!code && (showError || code !== DOB_ERROR.INCOMPLETE);

  const errorText = {
    [DOB_ERROR.FUTURE]: t('dob.errorFuture', 'That date is in the future.'),
    [DOB_ERROR.TOO_OLD]: t('dob.errorTooOld', 'This traveller is 18 or older on the travel date. Add them as an adult.'),
    [DOB_ERROR.IMPOSSIBLE]: t('dob.errorImpossible', 'Please enter a valid date of birth.'),
    [DOB_ERROR.INCOMPLETE]: t('dob.errorIncomplete', 'Please enter a valid date of birth.'),
  }[code];
  const errId = invalid && id ? `${id}-error` : undefined;

  return (
    <>
      <DateInput
        id={id}
        className={className}
        inputClassName={`${inputClassName} ${invalid ? styles.fieldError : ''}`}
        value={value === DOB_INVALID ? '' : value}
        onChange={(iso) => { if (iso) onChange?.(iso); }}
        onText={(text) => {
          // Outside min/max DateInput publishes nothing, so those dates are passed on from here.
          const iso = textToIso(text);
          if (text.length < 10) onChange?.('');
          else if (!iso) onChange?.(DOB_INVALID);
          else if (!validateChildDob(iso, { travelDate }).ok) onChange?.(iso);
        }}
        min={oldest}
        max={today}
        openAt={`${now.getFullYear() - 8}-01-01`}
        invalid={invalid}
        ariaLabel={ariaLabel}
        ariaDescribedBy={errId}
      />
      {invalid && <p className={styles.error} id={errId} role="alert">{errorText}</p>}
    </>
  );
}
