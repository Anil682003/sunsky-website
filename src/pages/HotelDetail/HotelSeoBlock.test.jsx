import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import HotelSeoBlock from './HotelSeoBlock';
import { hotelSeoBlock } from './hotelSeoContent';

/**
 * The acceptance checks of 08.21.09 "Hotel SEO Content Display" V1.0: both fields filled,
 * one field filled, and neither; the complete content in the DOM without a click.
 *
 * The suite runs in Dutch (src/test/setup.js loads the real i18n, DEFAULT_LANGUAGE = 'nl'),
 * so the copy asserted here is the Dutch the visitor sees.
 *
 * A collapsed panel is `hidden`, which takes it out of the accessibility tree: what is in
 * it is asserted against the DOM, because being in the DOM while hidden is the point.
 */
const show = (page, hotelName = 'Senza The Inn Resort & Spa') => render(
  <MemoryRouter>
    <HotelSeoBlock block={hotelSeoBlock(page)} hotelName={hotelName} icon={null} />
  </MemoryRouter>,
);

const SENZA = {
  intro: 'Ontdek Senza The Inn Resort & Spa aan de Turkse Rivièra.',
  content: '## Op vakantie naar Senza The Inn Resort & Spa\n\nVergelijk de vakanties bij'
    + ' [SUNSKY](/alle-vakanties/turkije).\n\n### Ligging\n- Aan zee\n- Vlak bij Antalya',
};

describe('HotelSeoBlock', () => {
  it('shows the intro, with the main content in the DOM but collapsed', () => {
    const { container } = show(SENZA);

    expect(screen.getByRole('heading', { name: 'Op vakantie naar Senza The Inn Resort & Spa' })).toBeTruthy();
    expect(screen.getByText(SENZA.intro)).toBeTruthy();

    // The body is present before anybody clicks: a crawler reads it and follows its links.
    const body = container.querySelector('.hi-seo-body');
    expect(body.hidden).toBe(true);
    expect(body.textContent).toContain('Vergelijk de vakanties bij');
    expect(body.querySelector('a').getAttribute('href')).toBe('/alle-vakanties/turkije');
    expect(body.querySelector('a').textContent).toBe('SUNSKY');
    expect([...body.querySelectorAll('li')].map((li) => li.textContent)).toEqual(['Aan zee', 'Vlak bij Antalya']);
    // The Markdown renderer is the shared one: "### " is a sub-heading, not a paragraph.
    expect(body.querySelector('h3').textContent).toBe('Ligging');
  });

  it('opens and closes the main content', () => {
    const { container } = show(SENZA);
    const toggle = screen.getByRole('button', { name: /Meer lezen/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    fireEvent.click(toggle);
    expect(container.querySelector('.hi-seo-body').hidden).toBe(false);
    expect(screen.getByRole('button', { name: /Minder lezen/ }).getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: /Minder lezen/ }));
    expect(container.querySelector('.hi-seo-body').hidden).toBe(true);
  });

  it('shows an intro on its own without a toggle over empty space', () => {
    const { container } = show({ intro: 'Korte intro.', content: null });
    expect(screen.getByText('Korte intro.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('.hi-seo-body')).toBeNull();
  });

  it('shows main content on its own, open, with no intro placeholder', () => {
    const { container } = show({ intro: '', content: '## Titel\n\nAlleen hoofdtekst.' });
    expect(screen.getByRole('heading', { name: 'Titel' })).toBeTruthy();
    expect(container.querySelector('.hi-seo-body').hidden).toBe(false);
    expect(screen.getByText('Alleen hoofdtekst.')).toBeTruthy();
    expect(container.querySelector('.hi-seo-intro')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renders nothing when both fields are empty', () => {
    const { container } = show({ intro: '', content: '' });
    expect(container.innerHTML).toBe('');
  });

  it('falls back to the hotel name when the content has no heading of its own', () => {
    show({ intro: 'Intro.', content: 'Geen kop hier.' });
    expect(screen.getByRole('heading', { name: 'Op vakantie naar Senza The Inn Resort & Spa' })).toBeTruthy();
  });
});
