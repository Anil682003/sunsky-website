import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SelectMenu from './SelectMenu';

// Levent, 2 Jan 2027: no dropdown outside the screen.
describe('SelectMenu stays on the screen', () => {
  afterEach(() => vi.restoreAllMocks());
  const openAt = (left, right) => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(390);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left, right, width: right - left, top: 0, bottom: 100, height: 100 });
    render(<SelectMenu ariaLabel="Sort" value="a" align="end" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />);
    fireEvent.click(screen.getByRole('button'));
    return screen.getByRole('listbox').parentElement.style.translate;
  };
  it('moves in from the left edge', () => expect(openAt(-16, 244)).toBe('24px 0'));
  it('moves in from the right edge', () => expect(openAt(200, 400)).toBe('-18px 0'));
  it('stays where it is when it fits', () => expect(openAt(60, 320)).toBe(''));
});
