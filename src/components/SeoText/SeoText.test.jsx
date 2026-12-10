import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SeoText from './SeoText';

describe('SeoText', () => {
  it('shows nothing when no text was written', () => {
    const { container } = render(<SeoText intro="" content="  " />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the intro with Read more right below it; the whole main content closed, but in the page', () => {
    const { container } = render(<SeoText intro="Ontdek Turkije." content={'## Waarom Turkije\n\nZon en zee.'} />);
    expect(screen.getByText('Ontdek Turkije.')).toBeTruthy();
    const btn = screen.getByRole('button');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    // Directly after the intro, before the content.
    expect(container.querySelector('p').nextElementSibling).toBe(btn);
    // Closed: no heading or paragraph shows (no preview), yet all of it is in the page.
    expect(screen.queryByRole('heading', { level: 2 })).toBeNull();
    expect(container.querySelector('[hidden] h2').textContent).toBe('Waarom Turkije');
    // Read more opens all of it; "## " is an H2.
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('heading', { level: 2, name: 'Waarom Turkije' })).toBeTruthy();
    expect(screen.getByText('Zon en zee.')).toBeTruthy();
  });

  it('an intro alone has no Read more', () => {
    render(<SeoText intro="Alleen een intro." content={null} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
