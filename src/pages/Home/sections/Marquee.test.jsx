import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import Marquee from './Marquee';

// The scrolling belt shows the lines the CMS publishes and has none of its own (23 Dec 2026).
describe('the marquee', () => {
  it('shows the lines SUNSKY published', () => {
    render(<Marquee cms={{ marqueeItems: ['Geen boekingskosten', 'Veilig betalen'] }} />);
    expect(screen.getAllByText('Geen boekingskosten').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Veilig betalen').length).toBeGreaterThan(0);
  });

  it.each([[null], [{}], [{ marqueeItems: [] }], [{ marqueeItems: ['', '  '] }]])('draws nothing without published lines (%j)', (cms) => {
    const { container } = render(<Marquee cms={cms} />);
    expect(container).toBeEmptyDOMElement();
  });
});
