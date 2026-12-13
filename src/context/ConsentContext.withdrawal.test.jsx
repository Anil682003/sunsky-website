import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConsentProvider, useConsent } from './ConsentContext';
import {
  CONSENT_COOKIE,
  parseConsent,
  buildRecord,
  serializeConsent,
  allCategories,
  emptyCategories,
} from '../utils/consentStore';

/**
 * WITHDRAWAL HAS TO TAKE THE STORAGE BACK, not only stop the next request.
 *
 * SUNSKY's consent testing (Dec 2026) confirmed GA4 stops sending before consent, after a
 * refusal and after a withdrawal — but found `_ga` and `_ga_X4N72FR2YL` still stored in the
 * browser afterwards. These tests are the regression guard for that, through the real
 * provider rather than the pure helpers: the domain walk is covered in
 * `utils/cookiePurge.test.js`, and what matters here is that a decision actually triggers it.
 *
 * jsdom scopes the cookies written below to the test document's own host, so the host-only
 * deletion is the one that lands here. The parent-domain write that matters on sunsky.be is
 * asserted as an exact string in the unit tests.
 */

const clearCookies = () => {
  for (const c of document.cookie.split(';')) {
    document.cookie = `${c.split('=')[0].trim()}=; Path=/; Max-Age=0`;
  }
};

/** A returning visitor who said yes to everything, and the cookies that produced. */
const arriveWithConsentAndCookies = () => {
  const rec = buildRecord('accept_all', allCategories());
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(rec)}; Path=/`;
  document.cookie = '_ga=GA1.1.1234567890.1234567890; Path=/';
  document.cookie = '_ga_X4N72FR2YL=GS1.1.1234567890.1.1.1234567890.0.0.0; Path=/';
  document.cookie = '_gcl_au=1.1.123456789.1234567890; Path=/';
  // The Meta-pixel's own two, written on our domain by the tag in the GTM container.
  document.cookie = '_fbp=fb.1.1234567890123.1234567890; Path=/';
  document.cookie = '_fbc=fb.1.1234567890123.IwAR0exampleclickid; Path=/';
  document.cookie = '__stripe_mid=a-payment-cookie; Path=/';
};

const names = () => document.cookie.split(';').map((c) => c.split('=')[0].trim()).filter(Boolean);

/** Buttons for the three ways a purpose gets switched off. */
function Harness() {
  const { withdraw, rejectAll, setCategories } = useConsent();
  return (
    <div>
      <button type="button" onClick={withdraw}>withdraw</button>
      <button type="button" onClick={rejectAll}>reject</button>
      <button
        type="button"
        onClick={() => setCategories({ ...emptyCategories(), marketing: true })}
      >
        marketing only
      </button>
    </div>
  );
}

const renderHarness = () => render(<ConsentProvider><Harness /></ConsentProvider>);

let reload;
let realLocation;

beforeEach(() => {
  clearCookies();
  // The provider reloads the page when a purpose is revoked. jsdom cannot navigate, so stand
  // in for it — and give the purge a real hostname to walk while we are here.
  realLocation = window.location;
  reload = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: { ...realLocation, hostname: 'www.sunsky.be', pathname: '/', reload },
  });
});

afterEach(() => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    writable: true,
    value: realLocation,
  });
  clearCookies();
});

describe('withdrawing consent', () => {
  it('removes the analytics cookies GA4 left behind', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'withdraw' }));

    expect(names()).not.toContain('_ga');
    expect(names()).not.toContain('_ga_X4N72FR2YL');
  });

  it('removes the marketing cookies in the same breath', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'withdraw' }));

    expect(names()).not.toContain('_gcl_au');
    // Meta's browser id and click id go with them. Leaving `_fbp` behind would mean a later
    // grant picks the same identified visitor back up instead of starting over.
    expect(names()).not.toContain('_fbp');
    expect(names()).not.toContain('_fbc');
  });

  it('keeps the consent record itself, so the visitor is not asked all over again', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'withdraw' }));

    const rec = parseConsent(document.cookie);
    expect(rec).not.toBeNull();
    expect(rec.src).toBe('withdrawn');
    expect(rec.cat.analytics).toBe(false);
    expect(rec.cat.marketing).toBe(false);
  });

  it('keeps the strictly necessary payment cookie', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'withdraw' }));

    expect(names()).toContain('__stripe_mid');
  });

  it('still reloads, so a tag already running in the tab is gone too', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'withdraw' }));

    expect(reload).toHaveBeenCalled();
  });
});

describe('switching off one category and not another', () => {
  it('removes only the cookies of the category that was switched off', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'marketing only' }));

    expect(names()).not.toContain('_ga');
    expect(names()).not.toContain('_ga_X4N72FR2YL');
    // Still granted, so its storage stays: withdrawal is per purpose, not all or nothing.
    expect(names()).toContain('_gcl_au');
  });
});

describe('refusing outright', () => {
  it('clears anything a previous decision had left in place', async () => {
    arriveWithConsentAndCookies();
    renderHarness();

    await userEvent.click(screen.getByRole('button', { name: 'reject' }));

    expect(names()).not.toContain('_ga');
    expect(names()).not.toContain('_ga_X4N72FR2YL');
    expect(names()).not.toContain('_gcl_au');
    expect(names()).toContain('__stripe_mid');
  });
});

describe('a page that merely loads without consent', () => {
  /**
   * The second sweep. gtag.js writes `_ga` asynchronously, so a tag can set it again between
   * the purge and the reload; and a cookie set in another tab was never in reach of a decision
   * in this one. Either way the next page must not find it still there.
   */
  it('sweeps up an analytics cookie that outlived the consent for it', async () => {
    const rec = buildRecord('withdrawn', emptyCategories());
    document.cookie = `${CONSENT_COOKIE}=${serializeConsent(rec)}; Path=/`;
    document.cookie = '_ga=GA1.1.1234567890.1234567890; Path=/';

    await act(async () => { renderHarness(); });

    expect(names()).not.toContain('_ga');
    expect(parseConsent(document.cookie)).not.toBeNull();
  });

  it('leaves a granted category alone', async () => {
    const rec = buildRecord('granular', { ...emptyCategories(), analytics: true });
    document.cookie = `${CONSENT_COOKIE}=${serializeConsent(rec)}; Path=/`;
    document.cookie = '_ga=GA1.1.1234567890.1234567890; Path=/';

    await act(async () => { renderHarness(); });

    expect(names()).toContain('_ga');
  });
});
