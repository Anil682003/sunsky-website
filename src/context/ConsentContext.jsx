import { createContext, useContext, useState, useCallback, useMemo, useEffect } from 'react';
import {
  parseConsent,
  buildRecord,
  consentCookie,
  allCategories,
  emptyCategories,
  OPTIONAL_PURPOSES,
} from '../utils/consentStore';
import { enforceFunctionalConsent } from '../utils/deviceStorage';
import { purgeCookies } from '../utils/cookiePurge';

const ConsentContext = createContext(null);

/** Only send `Secure` where the browser will accept it, so localhost still works. */
const isSecure = () =>
  typeof window !== 'undefined' && window.location?.protocol === 'https:';

const readNow = () =>
  (typeof document === 'undefined' ? null : parseConsent(document.cookie));

/**
 * The optional purposes a record does NOT grant — everything whose storage has to go.
 *
 * Derived from what the record permits rather than from what changed, so it covers a
 * withdrawal, a refusal, and a cookie that outlived the consent that allowed it (a stale one
 * from before a POLICY_VERSION bump, or one set in another tab).
 */
const deniedIn = (record) =>
  OPTIONAL_PURPOSES.filter((p) => record?.cat?.[p.key] !== true).map((p) => p.key);

/**
 * Who has agreed to what, for the whole app.
 *
 * READ SYNCHRONOUSLY, ON THE FIRST RENDER. `document.cookie` is synchronous, so the stored
 * decision is resolved inside the `useState` initialiser rather than in an effect. If it were
 * read in an effect there would be one render where consent looks absent — long enough to
 * flash the banner at somebody who decided months ago, and long enough for a gated component
 * to mount, unmount and mount again.
 */
export function ConsentProvider({ children }) {
  const [record, setRecord] = useState(readNow);
  // Shown when nothing valid is stored, or when the traveller reopens it from the footer.
  const [reopened, setReopened] = useState(false);

  const commit = useCallback((source, categories) => {
    const next = buildRecord(source, categories);
    if (typeof document !== 'undefined') {
      document.cookie = consentCookie(next, { secure: isSecure() });
      // The functional choice applies to what is already on the device straight away: kept
      // between visits once accepted, removed once refused or withdrawn.
      enforceFunctionalConsent();
    }

    // WITHDRAWAL TAKES THE STORAGE BACK, not just the traffic. Before the reload below, and
    // in the same tick as the decision, every cookie belonging to a purpose that is now off
    // is expired across its possible domains — `_ga` lives on the registrable domain, so
    // deleting it needs more than its name (see cookiePurge.js). Anything on a third party's
    // OWN domain, such as whatever Trustpilot's iframe stores on trustpilot.com, stays out of
    // reach; dropping the frame is all the reload can do about that.
    purgeCookies(deniedIn(next));

    // Anything that was ON and is now OFF has to actually stop, and a third party already
    // running in this tab cannot be called back — its script and its iframe are beyond our
    // reach. A reload is the only honest way to make withdrawal mean what it says. Consent
    // that is merely "not renewed" is not withdrawn.
    const revoked = OPTIONAL_PURPOSES.some(
      (p) => record?.cat?.[p.key] === true && next.cat[p.key] !== true,
    );

    setRecord(next);
    setReopened(false);

    if (revoked && typeof window !== 'undefined') window.location.reload();
  }, [record]);

  /**
   * The same sweep again on every page this provider mounts in, for whatever is not granted.
   *
   * The purge in `commit` is the one that answers the visitor, but it cannot be the only one.
   * gtag.js writes `_ga` asynchronously, so a tag already running in the tab can set it again
   * between that purge and the reload; and a cookie set in another tab, or left by a decision
   * that has since expired, was never in reach of any `commit` at all. Re-running it on load
   * costs a handful of ignored string assignments when there is nothing to remove, which is
   * the normal case.
   */
  useEffect(() => {
    purgeCookies(deniedIn(record));
  }, [record]);

  const acceptAll = useCallback(() => commit('accept_all', allCategories()), [commit]);
  const rejectAll = useCallback(() => commit('reject_all', emptyCategories()), [commit]);
  const setCategories = useCallback((cats) => commit('granular', cats), [commit]);
  const withdraw = useCallback(() => commit('withdrawn', emptyCategories()), [commit]);
  const reopen = useCallback(() => setReopened(true), []);
  const close = useCallback(() => setReopened(false), []);

  const value = useMemo(() => ({
    // Kept in the API although it is always true today, so that moving this to a
    // server-rendered decision later does not change every call site.
    ready: true,
    decided: record !== null,
    record,
    // `necessary` is not a choice and is not stored; it is simply always on.
    has: (key) => (key === 'necessary' ? true : record?.cat?.[key] === true),
    open: record === null || reopened,
    reopened,
    acceptAll,
    rejectAll,
    setCategories,
    withdraw,
    reopen,
    close,
  }), [record, reopened, acceptAll, rejectAll, setCategories, withdraw, reopen, close]);

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent() {
  const ctx = useContext(ConsentContext);
  if (!ctx) {
    throw new Error('useConsent must be used within ConsentProvider');
  }
  return ctx;
}
