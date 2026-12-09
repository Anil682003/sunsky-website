import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import HolidayRedirect from './HolidayRedirect';
import { holidayLandingPath } from '../../utils/holidayLanding';

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

describe('/holidays/<slug> → /<slug> (one landing page per holiday type)', () => {
  it('maps a plain slug and refuses anything else', () => {
    expect(holidayLandingPath('zonvakanties')).toBe('/zonvakanties');
    expect(holidayLandingPath('Last-Minute')).toBe('/last-minute');
    expect(holidayLandingPath('evil.com')).toBeNull();
    expect(holidayLandingPath('\\evil')).toBeNull();
    expect(holidayLandingPath('')).toBeNull();
  });

  it('redirects in the app, keeping the query', () => {
    render(
      <MemoryRouter initialEntries={['/holidays/zonvakanties?x=1']}>
        <Routes>
          <Route path="/holidays/:slug" element={<HolidayRedirect />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByTestId('where').textContent).toBe('/zonvakanties?x=1');
  });
});
