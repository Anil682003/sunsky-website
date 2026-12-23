import styles from './HomeSkeleton.module.css';

/** Neutral cards in the shape of a homepage grid: no words, no pictures, no numbers. */
export function SkeletonCards({ count = 4 }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} className={styles.card} aria-hidden="true">
      <span className={styles.media} />
      <span className={styles.line} />
      <span className={`${styles.line} ${styles.short}`} />
    </div>
  ));
}

/**
 * What the homepage shows below the hero while the CMS content is loading or cannot be reached.
 * Only published CMS content may appear (23 Dec 2026), and which sections are switched on is itself
 * CMS content, so this is plain blocks and never a section with stand-in texts.
 */
export default function HomeSkeleton() {
  return (
    <div className={styles.wrap} data-testid="home-skeleton" aria-busy="true">
      {[0, 1].map((n) => (
        <div key={n} className={styles.block}>
          <span className={styles.heading} aria-hidden="true" />
          <div className={styles.grid}><SkeletonCards /></div>
        </div>
      ))}
    </div>
  );
}
