# Hotel SEO 08.21 and 08.21.09: acceptance pass

Date: 22 December 2026
Branches: website `feat/hotel-seo-0821` (Phases 1–5, last commit `a3cc2e2`), admin `feat/hotel-seo-0821` (last commit `f5fac693`). Neither is deployed yet.

## How it was tested

- **What Google sees.** The production website server was built from the branch and asked for each test page as Googlebot, as `www.sunsky.be` and as `www.sunsky.nl`. Each page was fetched in four forms: the permanent URL, the permanent URL with travel dates, the old number URL (`/hotel/196912`), and the number URL with travel dates. A script checked 369 points on the HTML.
- **What a visitor sees.** The website ran in a browser against the live admin. Two hotel paths were followed from search results to a live price: Hotel Only and Flight + Hotel.
- **The one-field content cases.** No live hotel has only one of its two content fields filled. A local stand-in for the admin passed the live answers through, but blanked the main content for Senza and the intro for Delphin Imperial. Nothing was written to the live CMS.

Test hotels:

| Hotel | Situation |
|---|---|
| Senza The Inn Resort & Spa (196912) | CMS page with intro and main content |
| Delphin Imperial (157274) | CMS page with intro and main content |
| No 81 Hotel (593002) | Published CMS page, nothing the site uses filled in |
| Monart City (1672) | No CMS page |

## Results

**369 of 369 server checks passed.** All browser checks passed.

### 08.21 P1

| # | Requirement | Result |
|---|---|---|
| 1 | Automatic hotel sitemap | **Pass, with a condition.** `/sitemap.xml` is now an index. Today it names only `sitemap-pages.xml`, which holds exactly the 1,515 URLs of the live sitemap, on both domains. The hotel files (`sitemap-hotels-1.xml` …) appear once the admin change is deployed. Against a stand-in they listed 416 hotels, with nothing lost or doubled. Hotels that are inactive, duplicate or set to NOINDEX are left out, as unit tests prove. `robots.txt` still points to `/sitemap.xml`. |
| 2 | Internal links use permanent URLs | **Pass.** All 18 Hotel Only result cards and all 20 Flight + Hotel cards link to permanent URLs. The homepage cards, header search and share links do too (Phase 3). Each link keeps its dates, travellers and flight (`transport`, `origins`, `pkgOut`, `pkgBack`). Links are plain `<a href>`, so they can be crawled. |
| 2 | Number URLs keep working | **Pass.** `/hotel/196912` opens the hotel, and its canonical names the permanent URL. |
| 3 | Page title follows the hotel | **Pass.** Moving Senza → Delphin Imperial → Monart City → FAQ updates the title, description and canonical every time, and the FAQ goes back to the site title. On the server, every form of every test hotel had a title naming the hotel. |
| 4 | Canonical and hreflang | **Pass.** There is exactly one canonical on each page. It is the permanent URL on that page's own domain, without the query, in all four URL forms. Hreflang gives nl-BE, nl-NL and x-default, all pointing to the permanent path. Old slug forms (number used as the name, capital letters) answer 301 with the travel query kept. `sunsky.be`, `sunsky.nl` and `http://` already redirect to `https://www.` on the live hosting. |
| 5 | One canonical per hotel per domain | **Pass.** All four URL forms of a hotel give the same canonical. Hotels sharing a name get their own address (`name-code`) instead of fighting over one. |

### 08.21 P2

| # | Requirement | Result |
|---|---|---|
| 6 | Automatic meta description, H1 is the real name, CMS overrides kept | **Pass.** Monart City, with no CMS page, now gets "4-sterren in Alanya, Turkse Riviera. Dit moderne hotel…" (live today: no description). The CMS title and description still win for Senza and Delphin Imperial. The H1 is the hotel's real name in every case. |
| 7 | Open Graph and Twitter tags | **Pass.** og:title equals the page title, and og:description equals the description. og:url is the permanent URL, keeping the shared dates when a link carries them. og:image is the hotel's own photo, or the CMS hero image if one is set. The Twitter card is `summary_large_image`. |

### Regression

| Path | Result |
|---|---|
| Hotel Only (Antalya, 1 May 2027, 2 adults) | Results → Sherwood Exclusive Kemer on its permanent URL, still showing 1 May, 2 adults and Alleen hotel. A live price came back (€577 p.p.), with **Nu boeken** offered. |
| Flight + Hotel (Antalya from Brussels) | Results → Senza on its permanent URL, still showing the Brussels flight. A live price came back (€876 p.p.), with **Nu boeken** offered. |

Nothing was booked. Search, pricing, cache, supplier and booking code were not changed.

### 08.21.09 content block

| Case | Desktop | Mobile (375 px) | In the HTML Google gets |
|---|---|---|---|
| Both fields (Senza) | Heading, intro, **Meer lezen** | Same; Meer lezen opens the full text with its subheadings | H1, intro and main content |
| Intro only (Senza, stand-in) | Heading and intro, no Meer lezen | Same | H1 and intro, no empty article |
| Main content only (Delphin, stand-in) | Heading and the main content, open, with no empty intro | Same | H1 and main content, no empty intro |
| Both empty (No 81 Hotel) | No block | No block | No block |
| No CMS page (Monart City) | No block | No block | No block |

There was no sideways scrolling on mobile in any case.

Screenshots: `docs/hotel-seo-08.21-acceptance/`.

## Points for Levent

1. **The hotel sitemap needs the admin deployed.** Until then the sitemap index holds only the pages sitemap, which is the same as today's sitemap.
2. **The whole hotel list goes into the sitemap.** About 56,000 active hotels will be listed automatically, as the ticket asks, instead of only hotels with a CMS page. Google will need some weeks to work through them.
3. **Same-name hotels.** When two hotels share a name, the older record keeps the plain address and the other gets `-code` added. Before, whichever came first in a query held the plain address. So a few plain addresses may now point to a different hotel than before. The old address still opens a hotel, and the canonical says which one is meant.
4. **Shared links keep their dates.** og:url keeps the shared dates on the permanent path, so a shared link opens on the same trip. The canonical never carries them.
5. **Not covered here:** Favourites (needs a signed-in account), and Google's own URL Inspection tool. That one can only run once the change is live: the HTML it would read was checked above, Googlebot user agent included.
