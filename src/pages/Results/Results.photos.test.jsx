import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';
import { hotelGallery } from '../HotelDetail/hotelGallery';

vi.mock('react-router-dom', async (orig) => ({ ...(await orig()), useNavigate: () => vi.fn() }));
vi.mock('react-redux', () => ({ useSelector: (fn) => fn({ auth: { isAuthenticated: false } }) }));
vi.mock('../../context/ToastContext', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../api', () => ({
  fetchFavouriteCodes: vi.fn(() => Promise.resolve(new Set())),
  addFavourite: vi.fn(), removeFavourite: vi.fn(),
}));
// The content-filter API (admin) is a different transport from the price cache (fetch), so it
// needs its own stub — without one these tests fire real axios requests, which is both slow
// and non-deterministic. Empty facet lists = "this scope has no content facets", which is the
// state that decides whether the optional sidebar sections render at all.
const EMPTY_FACETS = {
  holiday: [], stars: [], facilities: [], activities: [],
  accommodation: [], kids: [], beachDistance: [], centreDistance: [],
};
vi.mock('../../api/filters', () => ({
  fetchFacets: vi.fn(() => Promise.resolve({
    scope: { countries: [], destinations: ['AYT'], hotelCount: 0 },
    matchedDestinations: ['AYT'],
    included: { hotelCodes: false, attributes: false },
    facets: EMPTY_FACETS,
  })),
  fetchCountries: vi.fn(() => Promise.resolve([{ code: 'TR', name: 'Turkey' }])),
  fetchDestinations: vi.fn(() => Promise.resolve([])),
  // The Where filter's ScopePicker resolves zones on mount; a factory that omits an export the
  // tree imports throws at render, not at import, so every test in the file fails at once.
  fetchZones: vi.fn(() => Promise.resolve([])),
  // The week an undated Hotel Only search prices (null = keep the default week, which is
  // what every test here asserts against).
  fetchUndatedStay: vi.fn(() => Promise.resolve(null)),
  fetchDestinationCountries: vi.fn(() => Promise.resolve([])),
  fetchArrivalAirports: vi.fn(() => Promise.resolve([])),
  fetchThemes: vi.fn(() => Promise.resolve([])),
  searchDestinationsAndHotels: vi.fn(() => Promise.resolve({ destinations: [], hotels: [] })),
  fetchMatchingHotels: vi.fn(() => Promise.resolve({ count: 0, hotelCodes: [], attributes: {} })),
}));


// Card photos: the first render's cards load their photo at once (top 6 first); the
// no-photo tile only for a hotel without photos, or whose photo failed at every size.
const results = Array.from({ length: 20 }, (_, i) => ({
  hotelCode: String(400 + i), hotelName: `Hotel ${i}`, boardCode: 'AI', roomType: 'DBL',
  classification: 'NOR', refundable: true, totalAmount: 100 + i * 10, perPerson: 50 + i * 5,
  currency: 'EUR', nightlyBreakdown: [],
}));
const photo = (i) => `https://photos.hotelbeds.com/giata/00/0000${i}/0000${i}a_hb_a_001.jpg`;
const extra = (i, n) => `https://photos.hotelbeds.com/giata/00/0000${i}/0000${i}a_hb_a_00${n}.jpg`;
const info = results.map((r, i) => ({
  hotelCode: r.hotelCode, name: r.hotelName,
  // the first hotel has a 3-photo gallery; the last hotel has no photo
  images: i === 19 ? [] : [{ url: photo(i), visualOrder: 1 }, ...(i === 0 ? [{ url: extra(0, 2), visualOrder: 2 }, { url: extra(0, 3), visualOrder: 3 }] : [])],
}));

beforeEach(() => {
  globalThis.fetch = vi.fn((url) => Promise.resolve({
    ok: true,
    json: () => Promise.resolve(String(url).includes('/hotels/bulk')
      ? { data: info }
      : { nights: 3, count: 20, results, cheapest: results[0], hasMore: false, boardFacets: {} }),
  }));
});

const renderPage = () => render(
  <MemoryRouter initialEntries={['/results?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1']}>
    <Results />
  </MemoryRouter>
);
const cardImgs = (c) => [...c.querySelectorAll('article img')].filter((img) => /photos\.hotelbeds\.com/.test(img.getAttribute('src') || ''));

describe('result card photos', () => {
  it('the first render loads every card photo at once, the top 6 at high priority', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardImgs(container).length).toBe(19));
    const imgs = cardImgs(container);
    expect(imgs.every((img) => img.getAttribute('loading') === 'eager')).toBe(true);
    expect(imgs.slice(0, 6).every((img) => img.getAttribute('fetchpriority') === 'high')).toBe(true);
    expect(imgs.slice(6).every((img) => img.getAttribute('fetchpriority') !== 'high')).toBe(true);
  });

  it('while a photo downloads the card shows the shimmer, not "no images"', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardImgs(container).length).toBe(19));
    const first = container.querySelector('article');
    expect(first.textContent).not.toMatch(/Geen afbeeldingen|No images available/);
  });

  it('a hotel without photos, and a photo that fails at every size, show the no-photo tile', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardImgs(container).length).toBe(19));
    const cards = [...container.querySelectorAll('article')];
    expect(cards[19].textContent).toMatch(/Geen afbeeldingen|No images available/);
    // fail the first card's photo down its whole size chain
    for (let n = 0; n < 6; n++) {
      const img = cards[0].querySelector('img[src*="photos.hotelbeds.com"]');
      if (!img) break;
      fireEvent.error(img);
    }
    await waitFor(() => expect(cards[0].textContent).toMatch(/Geen afbeeldingen|No images available/));
  });

  it('once a card photo has loaded, the next and previous photos are fetched in the background', async () => {
    const fetched = [];
    const RealImage = globalThis.Image;
    globalThis.Image = class { set src(v) { fetched.push(v); } };
    try {
      const { container } = renderPage();
      await waitFor(() => expect(cardImgs(container).length).toBe(19));
      const first = container.querySelector('article img[src*="photos.hotelbeds.com"]');
      fireEvent.load(first);
      // Prefetched at the size the card will actually request, which is `bigger` on every
      // screen now. Prefetching a different variant from the one the <img> asks for would warm
      // the wrong file and the card would still wait for its own download.
      const bigger = (u) => u.replace('/giata/', '/giata/bigger/');
      expect(fetched).toEqual([bigger(extra(0, 2)), bigger(extra(0, 3))]);
      // the same photos are never fetched twice
      fireEvent.load(first);
      expect(fetched).toHaveLength(2);
      // a card with a single photo prefetches nothing
      fireEvent.load(cardImgs(container)[1]);
      expect(fetched).toHaveLength(2);
    } finally {
      globalThis.Image = RealImage;
    }
  });
});

// The card announces the hotel page's own gallery: "1/119" on the card and "View all 40 photos" on
// the page it opens were two different answers about the same hotel.
describe('a card shows the same photos as the hotel page (max 40, one per room type)', () => {
  const pic = (kind, n) => `https://photos.hotelbeds.com/giata/00/000777/000777a_hb_${kind}_${String(n).padStart(3, '0')}.jpg`;
  const many = Array.from({ length: 119 }, (_, n) => ({ url: pic('p', n), imageTypeCode: 'PIS', visualOrder: n }));
  // 3 pool photos (one of them listed twice) + 10 photos of 2 room types = 5 in the gallery
  const rooms = [
    ...[1, 2, 3, 3].map((n) => ({ url: pic('a', n), imageTypeCode: 'PIS', visualOrder: n })),
    ...Array.from({ length: 10 }, (_, n) => ({ url: pic('ro', n), imageTypeCode: 'HAB', roomCode: n < 5 ? 'DBL.ST' : 'SUI.ST', visualOrder: 300 + n })),
  ];

  beforeEach(() => {
    const data = info.map((h, i) => (i === 0 ? { ...h, images: many } : i === 1 ? { ...h, images: rooms } : h));
    globalThis.fetch = vi.fn((url) => Promise.resolve({
      ok: true,
      json: () => Promise.resolve(String(url).includes('/hotels/bulk')
        ? { data }
        : { nights: 3, count: 20, results, cheapest: results[0], hasMore: false, boardFacets: {} }),
    }));
  });

  it('the counter on the card and in the full-screen viewer', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardImgs(container).length).toBe(19));
    const cards = [...container.querySelectorAll('article')];
    const count = (el) => el.textContent.match(/\d+\s*\/\s*(\d+)/)?.[1];
    const counter = (card) => count(card.querySelector('[class*="rcPhotoCount"]'));
    expect(counter(cards[0])).toBe(String(hotelGallery(many).photos.length));
    expect(counter(cards[0])).toBe('40');
    expect(counter(cards[1])).toBe('5');

    fireEvent.click(cards[0].querySelector('[class*="rcImgBtn"]'));
    const viewer = await waitFor(() => {
      const el = document.querySelector('[class*="lbCounter"]');
      expect(el).toBeTruthy();
      return el;
    });
    expect(count(viewer)).toBe('40');
  });

  it('the previous arrow on the first photo goes to photo 40, not 119', async () => {
    const { container } = renderPage();
    await waitFor(() => expect(cardImgs(container).length).toBe(19));
    const card = container.querySelector('article');
    fireEvent.click(card.querySelector('[class*="rcArrowPrev"]'));
    await waitFor(() => expect(card.querySelector('[class*="rcPhotoCount"]').textContent).toBe('40/40'));
  });
});
