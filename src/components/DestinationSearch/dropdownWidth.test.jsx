import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import DestinationSearch from './DestinationSearch';
import { dropdownBox, MAX_WIDTH, SIDE_MARGIN } from './dropdownWidth';

const searchSpy = vi.fn();
vi.mock('../../api/filters', () => ({ searchDestinationsAndHotels: (...a) => searchSpy(...a) }));
vi.mock('../../utils/hotelPaths', () => ({ fetchHotelPaths: () => Promise.resolve(new Map()) }));

const LONG = 'Pickalbatros Palace Resort & Aqua Park Port Ghalib - All Inclusive with Unlimited Water Park Access';

describe('dropdownBox', () => {
  const input = { left: 500, width: 430 };
  const at = (o) => dropdownBox({ need: 0, input, viewport: 1440, ...o });

  it('short names: exactly the search box', () => {
    expect(at({ need: 300 })).toEqual({ width: 430, left: 0 });
  });
  it('a long name: as wide as it needs, centred below the box', () => {
    expect(at({ need: 560 })).toEqual({ width: 560, left: -65 });
  });
  it('never wider than 700px', () => {
    expect(at({ need: 1200 }).width).toBe(MAX_WIDTH);
  });
  it('keeps its width when the next names are shorter', () => {
    expect(at({ need: 440, previous: 600 }).width).toBe(600);
  });
  it('near the edge of the page it moves aside rather than off the page', () => {
    const b = at({ need: 700, input: { left: 100, width: 380 } });
    expect(100 + b.left).toBe(SIDE_MARGIN);
    const r = at({ need: 700, input: { left: 700, width: 300 }, viewport: 1024 });
    expect(700 + r.left + r.width).toBe(1024 - SIDE_MARGIN);
  });
  it('phone: the whole screen between the margins, whatever the names', () => {
    expect(at({ need: 200, input: { left: 18, width: 354 }, viewport: 390, mobile: true })).toEqual({ width: 358, left: -2 });
  });
});

describe('the dropdown on the page', () => {
  let names;       // the width the names ask for, as the browser would measure it
  beforeEach(() => {
    localStorage.clear();
    names = 300;
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function width() {
      return this.dataset.measuring ? names : parseFloat(this.style.width) || 400;
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 400, width: 400, top: 0, right: 800, bottom: 42, height: 42 });
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1440);
    searchSpy.mockImplementation((q) => Promise.resolve({
      destinations: [], zones: [], hotels: [{ hotelCode: q, name: `${LONG} ${q}`, destinationName: 'Marsa Alam', country: 'Egypte' }],
    }));
  });
  afterEach(() => vi.restoreAllMocks());

  const panel = (text) => screen.getByText(text).closest('[class*="dropdown"]');
  const search = async (q) => {
    fireEvent.focus(screen.getByRole('textbox'));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: q } });
    await waitFor(() => expect(screen.getByText(`${LONG} ${q}`)).toBeTruthy());
    return panel(`${LONG} ${q}`);
  };

  it('grows for a long name, animated, and does not shrink while typing goes on', async () => {
    render(<DestinationSearch onSelect={() => {}} />);
    expect((await search('pic')).style.width).toBe('400px');
    names = 620;
    const grown = await search('pick');
    expect(grown.style.width).toBe('621px');
    expect(grown.className).toMatch(/dropdownGrows/);
    names = 450;
    expect((await search('picka')).style.width).toBe('621px');
  });

  it('closed and opened again, it starts from the names it then lists', async () => {
    render(<DestinationSearch onSelect={() => {}} />);
    names = 620;
    await search('pick');
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    names = 450;
    const again = await search('picka');
    expect(again.style.width).toBe('451px');
    expect(again.className).not.toMatch(/dropdownGrows/);
  });

  it('stays centred when the search box itself changes width', async () => {
    let resized;
    vi.stubGlobal('ResizeObserver', class { constructor(cb) { resized = cb; } observe() {} disconnect() {} });
    render(<DestinationSearch onSelect={() => {}} />);
    names = 599;
    const list = await search('pick');
    expect(list.style.left).toBe('-100px');
    HTMLElement.prototype.getBoundingClientRect.mockReturnValue({ left: 400, width: 300, top: 0, right: 700, bottom: 42, height: 42 });
    act(() => resized());
    expect(list.style.left).toBe('-150px');
    vi.unstubAllGlobals();
  });

  it('a name wraps: no "...", no single line', async () => {
    render(<DestinationSearch onSelect={() => {}} />);
    await search('pick');
    const css = getComputedStyle(screen.getByText(`${LONG} pick`));
    expect(css.textOverflow).not.toBe('ellipsis');
    expect(css.whiteSpace).not.toBe('nowrap');
    expect(css.overflow).not.toBe('hidden');
  });
});
