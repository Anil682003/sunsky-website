import { useCallback, useEffect, useState } from 'react';
import axiosInstance from '../services/axiosInstance';

/**
 * Links to the canonical landing pages (Levent, 10 Dec 2026).
 *
 * A card that is one holiday type and one place (Zonvakanties → Turkije) opens that place's SEO
 * landing page, /zonvakanties/turkije, which shows the same results page the card's /results link
 * did. The place slugs are the SEO resolver's own (admin GET /website/seo/place-paths), so a link
 * built here always resolves. Until the answer is in, or for a place without a page, the card
 * keeps its /results link: nothing ever links to a page that does not exist.
 */

const known = new Map();      // 'c:TR' / 'd:AYT' → 'turkije' / 'turkije/antalya', or null (no page)
// 'zonvakanties|NSR' → 'italie/sardinie': a destination that is part of a combined page for that
// holiday type (Levent, 11 Dec 2026). Only types with such a page are listed.
const combined = new Map();
const inflight = new Map();   // request key → Promise

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const codeOf = (d) => String(d?.code ?? '').trim().toUpperCase();
const keyOf = (d) => (d?.type === 'country' ? `c:${codeOf(d)}` : d?.type === 'city' ? `d:${codeOf(d)}` : null);

/** Fetch the paths of the places not known yet. Never throws: a failure keeps the old links. */
export function loadPlacePaths(dests = []) {
  const countries = new Set();
  const destinations = new Set();
  for (const d of Array.isArray(dests) ? dests : []) {
    const k = keyOf(d);
    if (!k || !codeOf(d) || known.has(k)) continue;
    (d.type === 'country' ? countries : destinations).add(codeOf(d));
  }
  if (!countries.size && !destinations.size) return Promise.resolve();
  const qs = new URLSearchParams();
  if (countries.size) qs.set('countries', [...countries].sort().join(','));
  if (destinations.size) qs.set('destinations', [...destinations].sort().join(','));
  const req = qs.toString();
  if (!inflight.has(req)) {
    inflight.set(req, axiosInstance.get(`/website/seo/place-paths?${req}`)
      .then(({ data }) => {
        const out = data?.data || {};
        countries.forEach((c) => known.set(`c:${c}`, out.countries?.[c] || null));
        destinations.forEach((c) => known.set(`d:${c}`, out.destinations?.[c] || null));
        for (const [type, byCode] of Object.entries(out.combined || {})) {
          for (const [code, path] of Object.entries(byCode || {})) combined.set(`${type}|${code}`, path);
        }
      })
      .catch(() => {})
      .finally(() => inflight.delete(req)));
  }
  return inflight.get(req);
}

/** PURE over what is known. The landing page of a holiday type + place, or null. */
export function landingPathFor(typeSlug, dest) {
  const slug = String(typeSlug ?? '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  const path = (dest?.type === 'city' && combined.get(`${slug}|${codeOf(dest)}`)) || known.get(keyOf(dest));
  return path ? `/${slug}/${path}` : null;
}

/**
 * The landing-page link function for a set of places, re-rendering once their paths are in.
 * @returns (typeSlug, dest) => '/zonvakanties/turkije' | null
 */
export function useLandingPaths(dests) {
  const key = (Array.isArray(dests) ? dests : []).map(keyOf).filter(Boolean).sort().join(',');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!key) return undefined;
    let live = true;
    const list = key.split(',').map((k) => ({ type: k.startsWith('c:') ? 'country' : 'city', code: k.slice(2) }));
    loadPlacePaths(list).then(() => { if (live) setTick((n) => n + 1); });
    return () => { live = false; };
  }, [key]);
  // `tick` changes the function's identity once the paths are in, so memos built on it rerun.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useCallback((typeSlug, dest) => landingPathFor(typeSlug, dest), [tick]);
}

/** Test seam: forget what is known. */
export const __resetPlacePaths = () => { known.clear(); combined.clear(); inflight.clear(); };
