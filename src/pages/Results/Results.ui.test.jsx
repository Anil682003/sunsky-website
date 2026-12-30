import { describe, it, expect, beforeEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Results from './Results';
import styles from './Results.module.css';
import { filterDefaults } from './filterDefaults';

// The search controls live in the search bar's panels (client mock, 23/11/2026): a field's
// panel has to be opened before its controls exist.
const barField = (label) => screen.getByRole('button', { name: new RegExp(`^${label}`) });
const openBar = (user, label) => user.click(barField(label));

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

// Board options are DYNAMIC — the sidebar lists exactly the boards the cache reports for this
// search, with counts. A response without boardFacets means "no board filter available".
const BOARD_FACETS = { RO: 4, SC: 3, BB: 6, HB: 5, FB: 2, AI: 20, UAI: 1 };

const HERE = dirname(fileURLToPath(import.meta.url));
const JSX = readFileSync(resolve(HERE, 'Results.jsx'), 'utf8');
const CSS = readFileSync(resolve(HERE, 'Results.module.css'), 'utf8');

const results = Array.from({ length: 20 }, (_, i) => ({
  hotelCode: String(200 + i), hotelName: `Hotel ${i}`, boardCode: 'AI', roomType: 'DBL',
  classification: 'NOR', refundable: true, totalAmount: 100 + i * 10, perPerson: 50 + i * 5,
  currency: 'EUR', nightlyBreakdown: [],
}));

beforeEach(() => {
  // Most tests drive the filters; the collapsed start is covered in Results.ui.test.jsx.
  filterDefaults.allOpen = true;
  globalThis.fetch = vi.fn((url) =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(
        String(url).includes('/hotels/bulk')
          ? { data: [] }
          : { nights: 3, count: 20, results, cheapest: results[0], hasMore: false,
              boardFacets: BOARD_FACETS,
              diagnostics: { candidateCount: 20, rejectedByCNEM: 0, rejectedByCNES: 0 } }
      ),
    })
  );
});

const renderResults = () =>
  render(
    <MemoryRouter initialEntries={['/results?destination=AYT&destinationLabel=Antalya&checkIn=2026-08-15&checkOut=2026-08-18&adults=2&children=0&rooms=1']}>
      <Results />
    </MemoryRouter>
  );

const settled = () =>
  waitFor(() => expect(screen.queryByText(/De beste deals zoeken/)).not.toBeInTheDocument());

// Board and content-facet checkboxes carry their hotel count in the label ("All Inclusive (20)"),
// so match on the name and let the count vary.
const boardCheck = (name) =>
  screen.getAllByRole('checkbox', { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(\\d+\\)$`) })[0];

describe('stylesheet integrity', () => {
  // A `styles.foo` that has no matching `.foo` in the CSS module silently renders as
  // `undefined` -> the element loses ALL styling. This is the classic way a redesign
  // "breaks the UI" without breaking the build, so assert every reference resolves.
  it('every styles.* referenced in the JSX exists in the CSS module', () => {
    const used = new Set([...JSX.matchAll(/styles\.([A-Za-z0-9_]+)/g)].map((m) => m[1]));
    const defined = new Set([...CSS.matchAll(/\.([A-Za-z][A-Za-z0-9_]*)/g)].map((m) => m[1]));
    const missing = [...used].filter((c) => !defined.has(c));
    expect(missing, `class(es) used in JSX but absent from Results.module.css: ${missing.join(', ')}`).toEqual([]);
  });

  it('the new filter controls carry real styles, not undefined class names', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await openBar(user, 'Vervoer');
    for (const el of [...screen.getAllByRole('radio'), ...screen.getAllByRole('slider')]) {
      expect(el.className).not.toMatch(/undefined/);
      expect(el.className.trim()).not.toBe('');
    }
  });
});

describe('sidebar layout', () => {
  it('keeps the existing sections and adds the new ones, in order', async () => {
    renderResults();
    await settled();
    // Scope to the sidebar — result cards also use <h3> for the hotel name.
    const aside = screen.getByRole('heading', { name: 'Filters', level: 2 }).closest('aside');
    const headings = within(aside).getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    // Travel time / Distance / Family & Kids / Beoordeling are conditional — they appear only
    // when the URL carries a night range, or when the scope actually has those content facets
    // (it doesn't here). Everything else is unconditional and this is the order it ships in.
    //
    // What re-runs the SEARCH (transport, destination, date, duration, travellers, departure
    // airports) moved to the search bar above the results (client mock, 23/11/2026) and is not
    // repeated here: the sidebar only narrows what came back.
    //
    // No 'Cancellation': the filter was removed because the site no longer states a rate's
    // cancellation terms anywhere in the journey, so offering to filter by them promised a
    // distinction nothing downstream would show.
    expect(headings).toEqual([
      'Totale reisprijs', 'Verzorging', 'Sterren', 'Soort accommodatie', 'Vakantietypes', "Vakantiethema's",
      'Faciliteiten', 'Activiteiten',
    ]);
  });

  it('the search bar carries the search fields, in the mock’s order', async () => {
    renderResults();
    await settled();
    const bar = screen.getByRole('search');
    const labels = within(bar).getAllByRole('button')
      .map((b) => b.querySelector('[class*="barLabel"]')?.textContent)
      .filter(Boolean);
    expect(labels).toEqual([
      'Bestemming', 'Vertrekdatum', 'Reisduur', 'Reizigers & kamers', 'Vervoer', 'Vertrekluchthavens',
    ]);
    expect(within(bar).getByRole('button', { name: /Zoek vakanties/ })).toBeInTheDocument();
  });

  it('renders the dual-handle price slider as two labelled inputs', async () => {
    renderResults();
    await settled();
    const labels = screen.getAllByRole('slider').map((s) => s.getAttribute('aria-label'));
    expect(labels).toEqual(['Minimumprijs', 'Maximumprijs']);
  });

  it('exposes the segmented controls as accessible radio groups', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    // Each lives in its own search-bar panel. 'Cancellation policy' is gone with its filter, and
    // the price-view toggle too (Unified Results §8.1, T26: total price only).
    await openBar(user, 'Vervoer');
    expect(screen.getAllByRole('radiogroup').map((g) => g.getAttribute('aria-label'))).toEqual(['Soort vervoer']);
    await openBar(user, 'Reisduur');
    expect(screen.getAllByRole('radiogroup').map((g) => g.getAttribute('aria-label'))).toEqual(['Reisduur']);
    // The 'Any' radio belonged to the cancellation group — it must not have survived it.
    expect(screen.queryByRole('radio', { name: 'Any' })).not.toBeInTheDocument();
  });

  // ── The seam ──
  // The dates and travellers are edited in place; only the button commits them. So the button
  // exists exactly while there is something to commit — never as a control that would re-run
  // the identical search, and never absent while the results are out of date.
  const saveBtn = () => screen.getAllByRole('button', { name: /wijzigingen opslaan/i })[0];

  it('has nothing to save on arrival', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await openBar(user, 'Reizigers & kamers');
    // Present, because it belongs to the travellers rather than appearing and vanishing;
    // disabled, because nothing has been edited.
    expect(saveBtn()).toBeDisabled();
    // The old bottom-of-sidebar notice is gone with the button it belonged to.
    expect(screen.queryByText('Je zoekopdracht is gewijzigd')).not.toBeInTheDocument();
  });

  it('becomes pressable once a traveller changes', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await openBar(user, 'Reizigers & kamers');
    await user.click(screen.getAllByRole('button', { name: 'Meer volwassenen' })[0]);
    await waitFor(() => expect(saveBtn()).toBeEnabled());
  });

  it('goes quiet again once the change has been saved', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await openBar(user, 'Reizigers & kamers');
    await user.click(screen.getAllByRole('button', { name: 'Meer volwassenen' })[0]);
    await waitFor(() => expect(saveBtn()).toBeEnabled());
    await user.click(saveBtn());
    // Saving closes the panel; reopened, there is nothing left to save.
    await openBar(user, 'Reizigers & kamers');
    await waitFor(() => expect(saveBtn()).toBeDisabled());
  });

  // §15: the date and the two duration controls are NOT what this button is for. Picking a
  // trip length re-searches on the spot, and must not leave the traveller looking at a button
  // waiting to be pressed.
  it('is not raised by an exact travel duration, which applies itself', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await openBar(user, 'Reisduur');
    const lengths = screen.getAllByRole('checkbox', { name: /^\d+ dagen/ });
    await user.click(lengths[lengths.length - 1]);
    await openBar(user, 'Reizigers & kamers');
    await waitFor(() => expect(saveBtn()).toBeDisabled());
  });

  // Ticking a filter refines what came back; it does not change the SEARCH, so it must not
  // raise the notice — that would ask the traveller to press a button for nothing.
  it('is not raised by a filter below the line', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(boardCheck('All inclusive'));
    await waitFor(() => expect(screen.getAllByRole('checkbox', { name: /^All inclusive/ })[0]).toBeChecked());
    expect(screen.queryByText('Je zoekopdracht is gewijzigd')).not.toBeInTheDocument();
  });

  it('shows every board option the cache reported, with its hotel count', async () => {
    renderResults();
    await settled();
    for (const b of ['Logies', 'Zelfverzorging', 'Logies & ontbijt', 'Halfpension',
                     'Volpension', 'All inclusive', 'Ultra all inclusive']) {
      expect(boardCheck(b)).toBeInTheDocument();
    }
    // Counts come from the response, not from a hardcoded list.
    expect(screen.getAllByRole('checkbox', { name: 'All inclusive (20)' })[0]).toBeInTheDocument();
  });

  it('offers no board filter when the search reports none', async () => {
    globalThis.fetch = vi.fn((url) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(
          String(url).includes('/hotels/bulk')
            ? { data: [] }
            : { nights: 3, count: 20, results, cheapest: results[0], hasMore: false,
                diagnostics: { candidateCount: 20, rejectedByCNEM: 0, rejectedByCNES: 0 } }
        ),
      })
    );
    renderResults();
    await settled();
    expect(screen.queryByRole('checkbox', { name: /All Inclusive/ })).not.toBeInTheDocument();
  });

  it('hides the B2B rate-class codes from the consumer UI', async () => {
    renderResults();
    await settled();
    // NOR/NRF/NRP/PAQ/DIS/SEN/RFE are internal Hotelbeds rate classes.
    for (const code of ['NOR', 'NRF', 'NRP', 'PAQ', 'DIS', 'SEN', 'RFE']) {
      expect(screen.queryByText(new RegExp(`\\b${code}\\b`))).not.toBeInTheDocument();
    }
    // ...and the old "Rate Type" section is gone. Its plain-English replacement, Cancellation,
    // has since been removed too, so neither spelling of this filter may reappear.
    expect(screen.queryByText('Rate Type')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancellation')).not.toBeInTheDocument();
  });
});

// Levent, 6 Dec 2026: the sidebar opens calm. Every section is shut except the price, and a
// list longer than six shows six plus "Alle N tonen".
describe('filter sections start collapsed', () => {
  beforeEach(() => { filterDefaults.allOpen = false; });

  it('shows the board options only once the section is opened', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    expect(screen.queryAllByRole('checkbox', { name: /^All inclusive/ })).toHaveLength(0);
    // the price range is the one section that stays open
    expect(screen.getAllByRole('slider').length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole('heading', { name: 'Verzorging' })[0]);
    expect(boardCheck('Halfpension')).toBeInTheDocument();
  });

  it('caps a long list at six with a "show all" toggle', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await user.click(screen.getAllByRole('heading', { name: 'Verzorging' })[0]);
    // seven boards: the seventh waits behind the toggle
    expect(screen.queryAllByRole('checkbox', { name: /^Ultra all inclusive/ })).toHaveLength(0);
    await user.click(screen.getAllByRole('button', { name: /Alle 7 tonen/ })[0]);
    expect(boardCheck('Ultra all inclusive')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Minder tonen/ })[0]);
    expect(screen.queryAllByRole('checkbox', { name: /^Ultra all inclusive/ })).toHaveLength(0);
  });
});

describe('mobile drawer', () => {
  // The trigger is `display:none` above the mobile breakpoint, and jsdom never matches
  // the media query that reveals it. Role queries therefore compute an empty accessible
  // name for it, so select it structurally instead of pretending it isn't there.
  const filtersBtn = () => {
    const el = document.querySelector('button[class*="mobileFilterBtn"]');
    if (!el) throw new Error('mobile Filters button not rendered');
    return el;
  };

  it('renders the same filter set as the desktop sidebar', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    const before = screen.getAllByRole('slider').length;   // 2 (sidebar only)
    await user.click(filtersBtn());

    // Two "Filters" headings now exist (sidebar + drawer); the drawer's is the second.
    const panel = document.querySelector('div[class*="drawer"] [class*="drawerBody"]')
      ?? screen.getAllByRole('heading', { name: 'Filters', level: 2 })[1].closest('div').parentElement;

    for (const section of ['Totale reisprijs', 'Verzorging', 'Vakantietypes', "Vakantiethema's"]) {
      expect(within(panel).getByText(section)).toBeInTheDocument();
    }
    // The drawer mirrors the sidebar, so the removed filter must be absent from BOTH — a
    // drawer that kept it would be the likeliest place for it to survive unnoticed.
    expect(within(panel).queryByText('Cancellation')).not.toBeInTheDocument();
    // The drawer mounts a second, complete copy of the controls.
    expect(screen.getAllByRole('slider').length).toBe(before * 2);
  });

  it('surfaces the active-filter count on the mobile button', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    expect(filtersBtn().textContent).not.toMatch(/\d/);
    await user.click(boardCheck('Halfpension'));
    await waitFor(() => expect(filtersBtn().textContent).toMatch(/1/));
  });

  it('closes on the overlay/close button', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();

    await user.click(filtersBtn());
    expect(screen.getAllByRole('heading', { name: 'Filters', level: 2 })).toHaveLength(2);

    await user.click(document.querySelector('button[class*="drawerClose"]'));
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { name: 'Filters', level: 2 })).toHaveLength(1));
  });
});

describe('result card', () => {
  it('keeps the existing card anatomy intact', async () => {
    renderResults();
    await settled();
    const card = screen.getAllByRole('article')[0];

    expect(within(card).getByRole('heading')).toHaveTextContent('Hotel 0');
    expect(within(card).getByText('Antalya')).toBeInTheDocument();
    expect(within(card).getByText('All inclusive')).toBeInTheDocument();   // board chip
    // The room type is not part of the approved card (UI changes, Nov 2026): neither its
    // label nor its code.
    expect(within(card).queryByText('Tweepersoons')).not.toBeInTheDocument();
    expect(within(card).getByRole('button', { name: /bewaren bij favorieten/i })).toBeInTheDocument();
    // "View holiday" is a real link (it opens the detail page in a new tab, so it must be
    // middle-clickable and copyable), not a button.
    const deal = within(card).getByRole('link', { name: /bekijk vakantie/i });
    expect(deal).toHaveAttribute('href', expect.stringContaining('/hotel/200'));
    expect(within(card).getByText('Beste prijs')).toBeInTheDocument();     // cheapest card
    // The headline uses the display symbol (€, not the ISO code) — mixing "€100.00" with
    // "EUR 33.33" on one stub read as two currencies.
    expect(card.textContent).toMatch(/€/);
    // Hotel Only: the total for the whole stay (Levent, 23 Dec 2026), never a nightly or
    // per-person price, and no head-count (the sidebar states the party).
    expect(card.textContent).toMatch(/totaal verblijf/);
    expect(card.textContent).not.toMatch(/p\.p\.|\/ night|volwassen/);
    // …and the stay is stated in DAYS, matching the Travel-time filter beside it.
    expect(card.textContent).toMatch(/\(\d+ dagen\)/);
    expect(card.textContent).not.toMatch(/\d+ nachten/);
  });

  it('never shows the raw inventory room code', async () => {
    renderResults();
    await settled();
    const card = screen.getAllByRole('article')[0];
    expect(within(card).queryByText('DBL')).not.toBeInTheDocument();
  });
});

// HD-15.1: the phone's opened search bar can be closed again, and closing searches nothing.
describe('the opened search bar on a phone', () => {
  // The phone's stylesheet block shows these two; jsdom applies the desktop one, so by class.
  const closeButton = () => document.querySelector(`.${styles.barHeadClose}`);
  const open = async () => {
    fireEvent.click(document.querySelector(`.${styles.barSummary}`));
    return closeButton();
  };
  const adults = async (user) => {
    await user.click(screen.getByRole('button', { name: /^Reizigers & kamers/ }));
    await user.click(screen.getAllByRole('button', { name: 'Meer volwassenen' })[0]);
  };

  it('X folds it without a new request', async () => {
    renderResults();
    await settled();
    const x = await open();
    const before = globalThis.fetch.mock.calls.length;
    expect(x).toHaveAccessibleName('Sluiten');
    fireEvent.click(x);
    expect(closeButton()).toBeNull();
    await new Promise((r) => { setTimeout(r, 400); });
    expect(globalThis.fetch.mock.calls.length).toBe(before);
  });

  it('Escape closes the field first, then the bar', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await open();
    await user.click(screen.getByRole('button', { name: /^Reisduur/ }));
    expect(screen.getByRole('dialog', { name: 'Reisduur' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Reisduur' })).not.toBeInTheDocument();
    expect(closeButton()).not.toBeNull();
    await user.keyboard('{Escape}');
    expect(closeButton()).toBeNull();
  });

  it('travellers changed but not saved are put back, without a request', async () => {
    const user = userEvent.setup();
    renderResults();
    await settled();
    await open();
    const before = globalThis.fetch.mock.calls.length;
    await adults(user);
    fireEvent.click(closeButton());
    await open();
    await user.click(screen.getByRole('button', { name: /^Reizigers & kamers/ }));
    expect(screen.getAllByRole('button', { name: /wijzigingen opslaan/i })[0]).toBeDisabled();
    expect(globalThis.fetch.mock.calls.length).toBe(before);
  });
});
