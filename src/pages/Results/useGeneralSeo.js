import { useEffect, useState } from 'react';
import axiosInstance from '../../services/axiosInstance';
import { ENDPOINTS } from '../../api/endpoints';
import { loadPlacePaths, landingPathFor } from '../../utils/seoPlacePaths';

/**
 * The general SEO text of a normal search (Levent, 24 Dec 2026, 04B.6.13): a search for exactly
 * one country or one destination shows that place's published record under "Alle vakanties"
 * (/alle-vakanties/turkije), the same record its landing page shows. The address stays the
 * search's own: /results is closed to search engines (robots.txt), so the text has one
 * indexable page.
 */
export const GENERAL_TYPE = 'alle-vakanties';

const pages = new Map();      // path → the published record, or null (none)
const inflight = new Map();

async function loadGeneralSeo(place) {
  await loadPlacePaths([place]);
  const path = landingPathFor(GENERAL_TYPE, place);
  if (!path) return null;
  if (pages.has(path)) return pages.get(path);
  if (!inflight.has(path)) {
    inflight.set(path, axiosInstance.get(ENDPOINTS.seoResolve(path))
      .then(({ data }) => {
        const p = data?.data;
        // `authored`: a published record. A draft, or no record, is a page without words of its own.
        const own = p?.status === 'OK' && p.authored && p.canonicalPath === path ? p : null;
        pages.set(path, own);
        return own;
      })
      .finally(() => inflight.delete(path)));
  }
  return inflight.get(path);
}

/**
 * @param {string|null} placeKey "country:TR" or "destination:AYT"; anything else (no place,
 *   several, an area) has no general text.
 * @returns the published record of THIS place, or null: while it loads, when there is none and
 *   when it cannot be loaded, the page keeps its own heading.
 */
export default function useGeneralSeo(placeKey) {
  const [found, setFound] = useState({ key: null, page: null });
  useEffect(() => {
    const [kind, code] = String(placeKey || '').split(':');
    const type = { country: 'country', destination: 'city' }[kind];
    if (!type || !code) return undefined;
    let live = true;
    loadGeneralSeo({ type, code })
      .then((page) => { if (live) setFound({ key: placeKey, page }); })
      .catch(() => {});
    return () => { live = false; };
  }, [placeKey]);
  // Never the previous place's text above this one's hotels.
  return placeKey && found.key === placeKey ? found.page : null;
}

/** Test seam: forget what is known. */
export const __resetGeneralSeo = () => { pages.clear(); inflight.clear(); };
