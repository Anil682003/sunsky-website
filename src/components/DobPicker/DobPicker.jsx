import { useTranslation } from 'react-i18next';
import styles from './DobPicker.module.css';
import ChildDobInput from './ChildDobInput';
import { validateChildDob } from '../../utils/childDob';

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
  const check = validateChildDob(value, { travelDate });

  return (
    <div className={styles.wrap}>
      <label className={styles.label} id={`${id}-label`} htmlFor={id}>{label}</label>

      {/* The field with its own error underneath: with two children in two rooms, one "check
          your dates" at the top of the sidebar tells nobody which control to look at. */}
      <ChildDobInput id={id} inputClassName={styles.field} value={value} onChange={onChange}
        travelDate={travelDate} showError={showError} />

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
