# 08.21 Hotel SEO & URL Optimization: review, approach and estimate

Reviewed on 22 Dec 2026 against `origin/master` (website) and `origin/main` (admin), and the live
www.sunsky.be and www.sunsky.nl pages fetched as Googlebot.

## What already works (no change needed)

- **Permanent hotel URLs** (`/hotel/<country>/<destination>/<hotel>`) are worked out automatically for
  every active hotel, with or without a CMS SEO record. The H1 is the real hotel name, not the slug.
- **The code URL** (`/hotel/157274`) keeps working. Its canonical points at the permanent URL, and
  hreflang names both domains.
- **www and non-www:** `sunsky.be` and `sunsky.nl` answer 301 to `www`; http answers 308 to https.
  Canonical, hreflang and the sitemap always use `www`.
- **Manual CMS overrides** (title, description, H1, slug, NOINDEX) are respected. Draft and archived
  hotel records no longer reach the public page (08.21.10).
- **08.21.09, the CMS Intro and Main Content on the hotel page**, was built on 19 Dec (`346a4d0`) and
  is live. The block sits between "Over dit hotel" and "Hotel in het kort", shows the intro, and puts
  the main content behind "Meer lezen" / "Minder lezen". The full text is in the server HTML before
  any click. The block is hidden when both fields are empty, and one field shows alone. Remaining for
  08.21.09: the acceptance pass on the three test cases, on both domains, desktop and mobile.

## What needs correcting

| # | Item | Finding | Correction |
|---|---|---|---|
| 1 | Hotel sitemap | `/sitemap.xml` lists hotels **only when they have a published SEO record**: 416 of about 56,000 active hotels. A hotel without a record is never listed. | An automatic hotel sitemap from the hotel catalogue: active, a real name and code, a permanent URL that answers 200, not NOINDEX, one per hotel. `/sitemap.xml` becomes a sitemap index naming today's pages sitemap and the hotel sitemaps (Google allows 50,000 URLs per file). Same rules on both domains, each with its own `www` addresses. |
| 2 | Internal links | Search results (Hotel Only and Flight + Hotel), campaign pages, destination pages, homepage hotel cards, header hotel search and favourites all link to the **code URL**. Only the "Populaire hotels" block on SEO pages uses the permanent URL, and it drops every travel parameter. The header hotel search is a click handler, not a link. | Every hotel link uses the permanent URL with the **same query string** it carries today (dates, party, rooms, airport, duration, package). The code URL stays as the fallback until the permanent URL is known, and remains valid with its canonical. The share link uses the permanent URL too. |
| 3 | Page title | Reproduced in code: the hotel page never sets the tab title itself. The server writes it on the first load. Moving to another hotel inside the site keeps the first hotel's title, and leaving a permanent URL even puts the previous hotel's title back. Description and canonical go stale the same way. | The hotel page sets its own title, description and canonical whenever the hotel changes, on both URL forms. The permanent-URL page stops restoring the previous page's title. |
| 4 | Canonical / hreflang | Correct on both domains for the two test hotels. Gaps found: (a) a renamed slug 301s and **drops the query string**, losing the travel selection; (b) the sitemap ignores a hotel's custom CMS slug and lists a URL that 301s; (c) a hotel whose country differs from its destination's country can 404 on its own canonical URL. | Redirects keep the query. The sitemap uses the URL the resolver serves. The hotel lookup uses the same country rule as the canonical. |
| 5 | Duplicates | Hotel Mapping already maps every W2M/Diana code onto one Hotelbeds master, so supplier duplicates cannot get their own page. The real duplicate: **two hotels with the same name in one destination share one URL**, and which one wins is random. The other hotel's page, canonical and links all point at the winner. | A fixed winner (lowest Hotelbeds code). The other hotel gets its own permanent URL (name plus code), so each hotel has exactly one page. No new mapping system. |
| 6 | Meta description | No automatic description: a hotel without a CMS record has none on its permanent URL (Google writes its own snippet). Its code URL builds one from the stay and the description. | An automatic Dutch description from stars, place and the hotel's Dutch description (about 155 characters). The CMS description still wins when written. Note: this replaces the SEO Master §11 rule of "no automatic description", at SUNSKY's request. |
| 7 | Social metadata | The **permanent URL shares as the generic SUNSKY card**: generic og:title, the homepage as og:url, the logo as image. Only the code URL has hotel tags, and its og:url is the code URL. | Hotel Open Graph and Twitter tags on the permanent URL: hotel name, description, permanent URL, hotel photo. The code URL's og:url becomes the permanent URL. |

## Phases (each tested and shown before the next)

| Phase | Items | Where | Estimate |
|---|---|---|---|
| 1 | 3: title, description and canonical on in-site navigation | website | 0.5 day |
| 2 | 4 + 5: redirects keep the query, sitemap slug, country rule, duplicate names | admin + website | 1 day |
| 3 | 2: permanent URLs in every hotel link, travel selection kept | website | 1.5 days |
| 4 | 1: automatic hotel sitemaps and the sitemap index | admin + website | 1.5 days |
| 5 | 6 + 7: automatic meta description, Open Graph and Twitter | admin + website | 1 day |
| 6 | Acceptance: both domains, with and without CMS records, Hotel Only and Flight + Hotel regression; 08.21.09's three cases | both | 0.5 day |

**Total: about 6 working days.**

Within the scope restrictions: no new SEO architecture or mapping system, no SEO records created by
hand, and no change to search, pricing, cache, supplier or booking logic. The results page changes
only the address its hotel links point to.
