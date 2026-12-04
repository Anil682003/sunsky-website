import { useConsent } from '../../context/ConsentContext';
import { VISIBLE_PURPOSES, inventoryFor } from '../../utils/consentStore';
import styles from './CookieOverview.module.css';

/**
 * The cookie overview inside the Cookiebeleid: every cookie and storage key per category, with
 * its name, provider, purpose and retention.
 *
 * Rendered from the SAME list the cookie settings screen shows (utils/consentStore
 * COOKIE_INVENTORY), so the policy and the banner can never disagree. The policy's own text
 * stays in the CMS; StaticPage places this table where that text says "[cookie-overzicht]", or
 * at the end of the Cookiebeleid section when the marker is absent.
 *
 * Dutch, like the inventory and the policy text it sits in.
 */
export default function CookieOverview() {
  const { reopen } = useConsent();
  return (
    <div className={styles.wrap}>
      {VISIBLE_PURPOSES.map((p) => {
        const rows = inventoryFor(p.key);
        if (rows.length === 0) return null;
        return (
          <div key={p.key} className={styles.group}>
            <h3 className={styles.groupTitle}>
              {p.label}
              <span className={styles.groupState}>
                {p.optional ? 'Alleen met je toestemming' : 'Altijd actief'}
              </span>
            </h3>
            <p className={styles.groupDesc}>{p.description}</p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Naam</th>
                  <th scope="col">Aanbieder</th>
                  <th scope="col">Doel</th>
                  <th scope="col">Bewaartermijn</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.name}>
                    <td data-label="Naam">
                      {c.name.split(', ').map((n) => (
                        <span key={n} className={styles.name}>{n}</span>
                      ))}
                      <span className={styles.type}>{c.type}</span>
                    </td>
                    <td data-label="Aanbieder">
                      {c.party}
                      {c.recipient && <span className={styles.type}>{c.recipient}</span>}
                    </td>
                    <td data-label="Doel">{c.purpose}</td>
                    <td data-label="Bewaartermijn">{c.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
      <button type="button" className={styles.settings} onClick={reopen}>
        Cookie-instellingen wijzigen
      </button>
    </div>
  );
}
