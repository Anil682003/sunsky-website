import { useCallback, useEffect, useMemo } from 'react';
import { useHolidayTypeCountries, useHolidayTypeScope, useHomepageConfig } from '../../api';
import { destUrl, dateRangeForHolidayType } from '../../utils/cmsDestinations';
import { entryOf } from '../../utils/entryRules';
import { withThemeRule } from '../../utils/themeRule';
import { withThemeTicked } from '../../utils/holidayThemes';

/**
 * What a holiday type searches, and how a card of it links to the results page.
 *
 * ONE implementation for the holiday-type page's cards (HolidayType) and for the SEO landing page
 * of a type + place (/zonvakanties/turkije, SeoLanding), so the landing page shows exactly the
 * search the card opened (Levent, 10 Dec 2026: the landing page is the existing results page).
 *
 * `slug` null: nothing is fetched and `ready` is true at once (a page without a holiday type).
 */
export default function useHolidayTypeSearch(slug) {
  const { execute, data, loading, error } = useHolidayTypeCountries();
  // Where this type applies, for "Show all". Its failure is not the page's failure: the grid
  // is drawn from the countries call, so a scope that does not answer costs the button its
  // precision, nothing more.
  const { execute: loadScope, data: scope, error: scopeError } = useHolidayTypeScope();

  useEffect(() => {
    if (slug) Promise.resolve(execute(slug)).catch(() => {});
  }, [slug, execute]);

  useEffect(() => {
    if (slug) Promise.resolve(loadScope(slug)).catch(() => {});
  }, [slug, loadScope]);

  const holidayType = data?.holidayType ?? null;
  const holidayTypeId = holidayType?.id ?? null;
  // The type's feature rule (dashboard → GeoData → Holiday Types): every search link narrows its
  // places by it, the same rule a homepage card linked to this type applies.
  const rule = holidayType?.search ?? scope?.holidayType?.search ?? null;
  /* Memoised because it is a dependency of the grid: `?? []` hands back a new empty array on
     every render while the request is in flight, which would rebuild the grid each time. */
  const countries = useMemo(() => data?.countries ?? [], [data]);

  // What the dashboard picked for this holiday type (homepage config).
  const { data: cms, error: cmsError } = useHomepageConfig();
  /**
   * UI-21 (Ch1 §12B.3): the departure window this card carries, if the dashboard switched one
   * on. It rides every link out of this page so the search opens inside it.
   * Memoised: an unstable identity here would rebuild every link on every render.
   */
  const cardRange = useMemo(
    () => dateRangeForHolidayType(cms, { id: holidayTypeId, slug }),
    [cms, holidayTypeId, slug]
  );

  /* Last Minute and All Inclusive are doors, not places (§12B.2, UI-20): one is a departure
     window and the other a board, so the dashboard links them to no country at all. What keeps
     the category is `entry`, which the server applies where the traveller has not chosen; the
     type's own id would be a `themes=` filter, and for these two that matches no hotel. */
  const door = entryOf(slug);
  /* A theme with a feature rule and no places of its own (Family, Aquapark, Adults Only…): the
     rule IS the theme, so like a door it searches everywhere by the rule. Its `themes=` id is
     left off: with no places linked it matches no hotel. */
  const scopeEmpty = !!scope && !(scope.destinations?.length || scope.zones?.length || scope.hotelCodes?.length);
  const ruleOnly = !door && !!rule?.criteria?.length && !!data && !countries.length && scopeEmpty;
  // A THEME (category Theme: Honeymoon, All Inclusive, …) arrives on the results page TICKED under
  // Holiday Themes (`hthemes`), removable — not as its rule applied out of sight, nor as a holiday
  // type (Levent, 18 Nov 2026). A holiday type (Zonvakanties) keeps `themes=` + its rule, as before.
  const isTheme = holidayType?.category === 'Theme' && holidayTypeId != null;
  const typeFilterId = ruleOnly || isTheme ? null : holidayTypeId;
  const typeLink = useCallback(
    (href) => (isTheme ? withThemeTicked(href, holidayTypeId) : withThemeRule(href, rule)),
    [isTheme, holidayTypeId, rule]
  );
  /** The /results link of one place ({ type: 'country' | 'city', code, name, countryName? }). */
  const searchLinkFor = useCallback(
    (dest) => typeLink(destUrl(dest, typeFilterId, slug, cardRange)),
    [typeLink, typeFilterId, slug, cardRange]
  );

  // Everything the links depend on has answered (or failed): the countries, the scope and the
  // homepage config. Before that a link could still change (ruleOnly, the card window).
  const ready = !slug || ((data != null || error != null) && (scope != null || scopeError != null) && (cms != null || cmsError != null));

  return {
    data, loading, error, execute, scope, cms,
    holidayType, holidayTypeId, rule, countries, cardRange,
    door, scopeEmpty, ruleOnly, isTheme, typeFilterId, typeLink, searchLinkFor, ready,
  };
}
