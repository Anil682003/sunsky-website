import { useTranslation } from 'react-i18next';
import styles from './NoCoolingOff.module.css';

/**
 * "Goed om te weten — Geen wettelijke bedenktijd van toepassing" (Levent, 31 Dec 2026, BE-018
 * Revision 1.2). About the travel contract, never about the refund class of the rate, and no
 * replacement for the cancellation conditions. On the hotel page, the checkout overview and the
 * confirmation of a holiday or a hotel stay.
 */
export default function NoCoolingOff({ className = '' }) {
  const { t } = useTranslation('common');
  return (
    <div className={`${styles.box}${className ? ` ${className}` : ''}`} role="note">
      <b>{t('coolingOff.title', 'Good to know')}</b>
      <span>{t('coolingOff.text', 'No statutory cooling-off period applies')}</span>
    </div>
  );
}
