import styles from './Marquee.module.css';

const Check = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export default function Marquee({ cms }) {
  // Only the lines the CMS publishes; none means no belt.
  const items = (cms?.marqueeItems ?? []).filter((v) => String(v ?? '').trim());
  if (items.length === 0) return null;
  // The track holds the list twice so the loop is seamless; the copy is for the eye only.
  const doubled = [...items, ...items];

  return (
    <div className={styles.wrap}>
      <div className={styles.viewport}>
        <ul className={styles.track}>
          {doubled.map((item, i) => (
            <li key={i} className={styles.item} aria-hidden={i >= items.length || undefined}>
              <span className={styles.check}><Check /></span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
