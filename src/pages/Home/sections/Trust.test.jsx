import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Trust from './Trust';

// "Why book with Sunsky?": the promises and guarantee marks SUNSKY publishes on the CMS trust rows. The
// section has no promise, seal or caption of its own (23 Dec 2026).

const promise = (n) => ({ title: `Promise ${n}`, description: `Because ${n}.` });
const blank = () => ({ title: '', description: '' });
const seal = (over = {}) => ({ title: '', description: '', imageUrl: 'https://cdn.example/seal.png', imageAlt: 'Lid van de VVR', ...over });

const cardsWith = (trustItems) => {
  render(<Trust cms={{ trustItems }} />);
  // The cards are the grid's own children. Matching on the hashed class name would also
  // catch itemTitle and itemDesc inside each one.
  return document.querySelectorAll('[class*="grid"] > div');
};

describe('with nothing published', () => {
  it.each([[null], [{}], [{ trustItems: [] }], [{ trustItems: [blank(), blank()] }]])('draws no section at all (%j)', (cms) => {
    const { container } = render(<Trust cms={cms} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('the guarantee marks', () => {
  it('are the pictures uploaded on their rows, described for a reader who cannot see them', () => {
    cardsWith([promise(1), seal({ imageAlt: '', title: 'Beschermd bij insolventie' }), seal()]);
    const imgs = screen.getAllByRole('img');
    expect(imgs.map((i) => i.getAttribute('alt'))).toEqual(['Beschermd bij insolventie', 'Lid van de VVR']);
    expect(imgs[0]).toHaveAttribute('src', 'https://cdn.example/seal.png');
  });

  it('a row without a picture never gets a seal', () => {
    cardsWith([promise(1), promise(2), promise(3), promise(4), promise(5), blank()]);
    expect(screen.queryAllByRole('img')).toHaveLength(0);
  });
});

describe('a slot the dashboard left empty', () => {
  // This is the bug that was live: six configured items, two of them blank, rendered as two
  // empty dashed cards in the middle of the page.
  it('is not rendered as a blank card', () => {
    // Four items, the last one blank. Position 4 is before the marks begin, so there is
    // nothing to put there and the card should simply not exist.
    const cards = cardsWith([promise(1), promise(2), promise(3), blank()]);
    expect(cards).toHaveLength(3);
  });
});

describe('making a seal clickable from the dashboard', () => {
  // The agency asked for the VVR mark to reach VVR's own site. The URL lives on the same trust
  // row the seal already occupies, so whoever writes a seal's caption also sets where it goes.
  const sealsWith = (url) =>
    cardsWith([promise(1), promise(2), promise(3), promise(4), seal({ url }), seal()]);

  it('opens an external site in a new tab, with the referrer withheld', () => {
    sealsWith('https://www.vvr.be');
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', 'https://www.vvr.be/');
    expect(link).toHaveAttribute('target', '_blank');
    // noopener: a tab opened from here can otherwise navigate this one through window.opener.
    expect(link.getAttribute('rel')).toMatch(/noopener/);
    expect(link.getAttribute('rel')).toMatch(/noreferrer/);
  });

  it('links the seal itself, not the card, so the caption stays out of the link text', () => {
    sealsWith('https://www.vvr.be');
    const link = screen.getByRole('link');
    expect(link.querySelector('img')).toBeInTheDocument();
    expect(link.textContent).toBe('');
  });

  it('leaves a seal with no URL as a plain image', () => {
    sealsWith('');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });

  // The CMS write endpoints are open on production, so a hostile value is a real input here,
  // not a hypothetical one. It must render as an unlinked seal rather than as something that
  // runs when a traveller clicks the logo.
  it('refuses a javascript: URL instead of putting it in an href', () => {
    sealsWith('javascript:alert(1)');
    expect(screen.queryAllByRole('link')).toHaveLength(0);
    expect(screen.getAllByRole('img')).toHaveLength(2);
  });
});
