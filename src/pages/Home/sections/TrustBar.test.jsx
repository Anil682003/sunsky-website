import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TrustBar from './TrustBar';

// The guarantee bar. It shows the marks and links to the page that explains them — and it
// deliberately says nothing about them itself, because what the cover is worth is a claim
// only the agency and its insurer get to make.

let footerConfig = null;
let homepageConfig = null;
vi.mock('../../../api', () => ({
  useFooterConfig: () => ({ data: footerConfig, loading: false, error: null }),
  useHomepageConfig: () => ({ data: homepageConfig, loading: false, error: null }),
}));

// The marks are the CMS trust rows after the four promises, each with its uploaded picture.
const MSIG = { imageUrl: 'https://cdn.example/msig.svg', title: 'Beschermd bij insolventie' };
const VVR = { imageUrl: 'https://cdn.example/vvr.png', title: 'Lid van de VVR' };
const trustRows = (...marks) => ({
  trustItems: [{}, {}, {}, {}, ...marks],
});

const renderBar = () => render(<MemoryRouter><TrustBar /></MemoryRouter>);

beforeEach(() => { footerConfig = null; homepageConfig = trustRows(MSIG, VVR); });

describe('the guarantee bar', () => {
  it('shows both marks', () => {
    footerConfig = null;
    renderBar();
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('names each mark for a reader who cannot see it', () => {
    footerConfig = null;
    renderBar();
    const alts = screen.getAllByRole('img').map((i) => i.getAttribute('alt'));
    expect(alts[0]).toBe('Beschermd bij insolventie');
    // Read as "WR" at a glance; it is VVR, the Flemish travel agents' association. Getting a
    // trade body's name wrong on a trust badge is the sort of error nobody catches later.
    expect(alts[1]).toMatch(/VVR/);
  });

  it('makes no claim of its own about what the cover pays', () => {
    footerConfig = null;
    const { container } = renderBar();
    expect(container.textContent).not.toMatch(/guaranteed|refund|compensat|100%|fully covered/i);
  });

  it('follows the dashboard to whichever page explains the cover', () => {
    footerConfig = {
      navigationSections: [
        // The agency's real label. Note it contains no "insurance" — keying on that word
        // would land on their travel-insurance page, which is a different thing entirely.
        { title: 'Protection & Insurance', links: [
          { label: 'Financial Protection and VVR Membership', url: '/p/somewhere#cover', active: true },
          { label: 'Travel and Cancellation Insurance', url: '/p/wrong-page', active: true },
        ] },
      ],
    };
    renderBar();
    expect(screen.getByRole('link', { name: /hoe je gedekt bent/i }))
      .toHaveAttribute('href', '/p/somewhere#cover');
  });

  // Nothing built in (23 Dec 2026): no published mark, no bar.
  it.each([[null], [{}], [{ trustItems: [{}, {}, {}, {}, { title: 'Zonder beeld' }] }]])('draws nothing without an uploaded mark (%j)', (cms) => {
    homepageConfig = cms;
    const { container } = renderBar();
    expect(container).toBeEmptyDOMElement();
  });

  it('still points somewhere sensible when the footer config is unreachable', () => {
    footerConfig = null;
    renderBar();
    expect(screen.getByRole('link', { name: /hoe je gedekt bent/i }))
      .toHaveAttribute('href', '/p/protection-insurance');
  });
});

describe('the marks as links to the bodies they stand for', () => {
  // Set on the dashboard's trust rows, so the guarantee bar and the Trust section down the
  // page cannot disagree about where a seal goes.
  it('sends each mark to its own site, in a new tab', () => {
    homepageConfig = trustRows(
      { ...MSIG, url: 'https://www.msig.example' },
      { ...VVR, url: 'https://www.vvr.be' },
    );
    renderBar();
    const marks = screen.getAllByRole('link').filter((a) => a.querySelector('img'));
    expect(marks).toHaveLength(2);
    expect(marks[1]).toHaveAttribute('href', 'https://www.vvr.be/');
    expect(marks[1]).toHaveAttribute('target', '_blank');
    expect(marks[1].getAttribute('rel')).toMatch(/noopener/);
  });

  // The agency has a site for VVR and may never get one for the insurer. A half-filled list
  // is the normal case, not an edge case.
  it('links only the marks that were given a URL', () => {
    homepageConfig = trustRows(MSIG, { ...VVR, url: 'https://www.vvr.be' });
    renderBar();
    const marks = screen.getAllByRole('link').filter((a) => a.querySelector('img'));
    expect(marks).toHaveLength(1);
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('leaves marks without a URL unlinked', () => {
    renderBar();
    expect(screen.getAllByRole('link').filter((a) => a.querySelector('img'))).toHaveLength(0);
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  it('refuses a javascript: URL rather than putting it on a logo', () => {
    homepageConfig = trustRows(MSIG, { ...VVR, url: 'javascript:alert(1)' });
    renderBar();
    expect(screen.getAllByRole('link').filter((a) => a.querySelector('img'))).toHaveLength(0);
  });

  // A trust row pointing at one of the agency's own pages should stay inside the app.
  it('keeps an internal path on the router instead of reloading the site', () => {
    homepageConfig = trustRows(MSIG, { ...VVR, url: '/p/protection-insurance' });
    renderBar();
    const mark = screen.getAllByRole('link').find((a) => a.querySelector('img'));
    expect(mark).toHaveAttribute('href', '/p/protection-insurance');
    expect(mark).not.toHaveAttribute('target');
  });
});

describe('the description of a mark', () => {
  it('is its own text, then the row title', () => {
    homepageConfig = trustRows({ ...MSIG, imageAlt: 'Verzekerd 2027' }, VVR);
    renderBar();
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['Verzekerd 2027', 'Lid van de VVR']);
  });

  it('shows only the marks that have a picture', () => {
    homepageConfig = trustRows({ title: 'Nog geen beeld' }, VVR);
    renderBar();
    expect(screen.getAllByRole('img')).toHaveLength(1);
  });
});
