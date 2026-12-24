import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SeoContent from './SeoContent';

const show = (text) => render(<MemoryRouter><SeoContent text={text} /></MemoryRouter>);

describe('SeoContent: lists and links (Levent, 16 Dec 2026)', () => {
  it('renders a bullet list and a same-tab link to a page on this site', () => {
    const { container } = show('## Waarom\n\nKijk bij [Bodrum](/all-inclusive/turkije/bodrum).\n- Aquapark\n- Miniclub');
    const link = screen.getByRole('link', { name: 'Bodrum' });
    expect(link.getAttribute('href')).toBe('/all-inclusive/turkije/bodrum');
    expect(link.getAttribute('target')).toBeNull();
    expect([...container.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['Aquapark', 'Miniclub']);
    expect(container.querySelector('h2').textContent).toBe('Waarom');
  });

  it('opens another site in a new tab, and never links an unsafe target', () => {
    show('[Info](https://www.visitturkey.com) en [x](javascript:alert(1))');
    const link = screen.getByRole('link', { name: 'Info' });
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.queryByRole('link', { name: 'x' })).toBeNull();
    expect(screen.getByText(/\[x\]\(javascript:alert\(1\)\)/)).toBeTruthy();
  });
});
