// Launch blocker, 23 Dec 2026: while the CMS is loading, slow or down the homepage may show nothing of
// its own (no figures, promises, hotels, places or stock photos), only its search and neutral blocks.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Home from './Home';

let cms = null;
vi.mock('../../api', () => ({
  useHomepageConfig: () => ({ data: cms }),
  useFooterConfig: () => ({ data: null }),
  useHolidayTypes: () => ({ data: null }),
  useCountries: () => ({ data: [], loading: false, error: null }),
  searchAirports: vi.fn(() => Promise.resolve([])),
}));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api/filters', () => ({ fetchPackages: vi.fn(() => Promise.resolve({ hotels: [] })) }));
vi.mock('../../hooks/useDepartureAirports', () => ({ useDepartureAirports: () => ({ airports: [] }) }));
vi.mock('../../services/axiosInstance', () => ({
  default: { get: vi.fn(() => Promise.resolve({ data: {} })), post: vi.fn(() => Promise.resolve({ data: {} })) },
  SUPPLIER_TIMEOUT: 25000,
}));

const DEMO = /mln|miljoen|million|2M|48|award|gratis annul|free cancel|prijsgarantie|price guarantee|10[.,]000|24\/7|duizenden|thousands|Rixos|Mallorca|Antalya/i;
const draw = () => render(<MemoryRouter><Home /></MemoryRouter>);
beforeEach(() => { cms = null; });

describe('the homepage before the CMS answers, or while it is down', () => {
  it('is the search and neutral blocks, with no text, figure or picture of its own', () => {
    const { container } = draw();
    expect(screen.getByTestId('home-skeleton')).toBeInTheDocument();
    expect(screen.getByTestId('hero-skeleton')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /zoeken/i })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(DEMO);
    expect(screen.queryAllByRole('heading')).toHaveLength(0);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/unsplash/);
  });
});

describe('the homepage once the CMS answers', () => {
  it('shows what is published, and nothing for a section that has no content or is switched off', () => {
    cms = {
      hero: { title: 'Waar ga jij de zon achterna?', badgeText: 'Meer dan 20 jaar ervaring' },
      marqueeItems: ['Geen boekingskosten'],
      stats: [{ value: '2M+', label: 'Oude cijfers' }],
      sectionVisibility: { stats: false },
    };
    const { container } = draw();
    expect(screen.queryByTestId('home-skeleton')).toBeNull();
    expect(screen.queryByTestId('hero-skeleton')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Waar ga jij de zon achterna?');
    expect(screen.getAllByText('Geen boekingskosten').length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/2M|Oude cijfers/);
    // Hotels, places, promises: none published here, so none drawn.
    expect(container.querySelectorAll('article')).toHaveLength(0);
    expect(container.innerHTML).not.toMatch(/unsplash/);
  });
});
