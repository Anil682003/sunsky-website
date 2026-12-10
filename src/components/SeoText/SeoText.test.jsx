import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SeoText from './SeoText';

describe('SeoText', () => {
  it('shows nothing when no text was written', () => {
    const { container } = render(<SeoText intro="" content="  " />);
    expect(container.innerHTML).toBe('');
  });

  it('shows the intro, and the main content in the page with "## " as H2', () => {
    render(<SeoText intro="Ontdek Turkije." content={'## Waarom Turkije\n\nZon en zee.'} />);
    expect(screen.getByText('Ontdek Turkije.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Waarom Turkije' })).toBeTruthy();
    expect(screen.getByText('Zon en zee.')).toBeTruthy();
  });

  it('an intro alone has no Read more', () => {
    render(<SeoText intro="Alleen een intro." content={null} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
