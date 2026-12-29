# SUNSKY Website

The customer site of SUNSKY: search, compare, book and pay for hotels, flights, packages and
transfers. It serves holidaybooking.be, sunsky.be and sunsky.nl from one build. Last checked against
the code on 29 December 2026.

**New to the project? Start with the [sunsky-admin README](https://github.com/Anil682003/sunsky-admin#readme):**
it explains how the three repositories work together and how a package price is made.

| | |
|---|---|
| Stack | React 19, Vite 8, React Router 7, Redux Toolkit (login only), CSS Modules, i18next, Stripe |
| Language | JavaScript, no TypeScript |
| Branch | `master` |
| Production | PM2 `sunsky-website`, port 8080, behind Caddy |

This site holds no data and decides no price. It shows what the admin and the cache answer, and the
admin calculates every price again before a booking is made.

## Where the data comes from

| Source | Setting | Used for |
|---|---|---|
| Admin API (sunsky-admin) | `VITE_API_URL` | packages, live checks, flights, filters, CMS texts, SEO, login, bookings, payment |
| Price cache (SunSkyCache) | `VITE_CACHE_API_URL` | Hotel Only prices, hotel card content, the price strip on the hotel page |
| Stripe | `VITE_STRIPE_PUBLIC_KEY` | card, Bancontact, iDEAL, PayPal |

Without `VITE_CACHE_API_URL` the code uses the **production** cache.

## How the main pages work

### Results (`src/pages/Results/`)

1. The address holds the whole search: destinations, dates, travellers, transport, filters.
2. The filters ask the admin which destinations and hotels match (`/hotel-filters/facets`).
3. Prices:
   - **Flight + Hotel**: `POST /flight-availability/packages`, in groups of up to 20 destinations when no
     date or length is chosen, 4 groups at once, 45 seconds at most each (`packageResults.js`). The list
     fills as groups answer. Hotels without a valid flight are not shown.
   - **Hotel Only**: `/contracts/cheapest` in the cache, 20 hotels per page.
4. Names, photos and reviews come from `/hotels/bulk`.
5. "Recommended" is a random order that stays the same during a visit (`src/utils/resultSeed.js`).

### Hotel page (`src/pages/HotelDetail/`)

- The date and price table for packages comes from `/flight-availability/package-matrix`: stored prices.
- **"Check price & availability"** asks the suppliers live (`/hotel-availability/search`, the flight
  confirm). From then on the confirmed price counts.
- Choosing another flight is checked live before it is applied (`flightSave.js`).
- The number of days shown is always the length the customer chose. When a flight lands the next day,
  that date is shown at the flight.

### Checkout (`src/pages/Checkout/`)

Traveller details, support package and insurance, then payment. The booking is created with
`POST /website/online-bookings`. The admin can refuse with a reason such as `PRICE_CHANGED`;
`bookingError.js` turns that into a message.

## Where things are

| Path | Contents |
|---|---|
| `src/routes/routes.config.jsx` | every page and its address |
| `src/pages/` | one folder per page; `SeoLanding` serves the SEO addresses |
| `src/api/` | admin calls; `filters.js` has the filters and the package search |
| `src/services/axiosInstance.js` | admin client: login token, automatic renewal |
| `src/utils/` | pure helpers with tests next to them: prices, rounding, margins, SEO, dates |
| `src/i18n/locales/nl`, `en` | texts, one file per page |
| `server/` | production server: static files, SEO tags, sitemap, redirects |
| `scripts/warm-show-all.mjs` | keeps the homepage's big searches ready (PM2 `sunsky-show-all-warmer`) |

## Production server (`server/index.js`)

Plain `node:http` without packages, so a deploy without `npm install` cannot break it. It serves
`dist/`, gives hotel, SEO and landing pages their own title, description, language links and share card,
redirects moved addresses, answers 404 for unknown ones and builds `robots.txt` and the sitemap from
the admin's list.

## Run it locally

Node 24 (`.nvmrc`; 20.19 is the minimum).

```sh
npm ci
npm run dev      # http://localhost:5173
npm test         # Vitest
npm run build    # into dist/
npm start        # serves dist/ on :8080
```

Put your own values in `.env.local`, which git ignores and Vite reads first. Every setting is explained
in `.env.example`:

| Setting | Meaning |
|---|---|
| `VITE_API_URL` | admin API, including `/api` |
| `VITE_CACHE_API_URL` | price cache |
| `VITE_STRIPE_PUBLIC_KEY` | Stripe **publishable** key, a test key outside production |
| `VITE_PAYMENT_MODE` | `test` or `live`; the admin has the final say |
| `VITE_TRUSTPILOT_BU_ID` | shows the Trustpilot widget; without it nothing is shown |
| `VITE_GTM_CONTAINER_ID` | analytics, loaded only after consent |

`VITE_` values are built into the public bundle: never put a secret there. A change needs a new build.

`npm run lint` reports known older findings; compare with the list in [TESTING.md](TESTING.md).

## Deploy

On the server, in PowerShell. It builds beside the live version and switches only when the build
succeeds:

```powershell
cd C:\projects\sunsky-website\sunsky-website; git fetch origin; git merge --no-edit origin/master; npx vite build --outDir dist-next --emptyOutDir; if ($LASTEXITCODE -eq 0) { robocopy dist\assets dist-next\assets /XC /XN /XO /NFL /NDL /NJH /NJS | Out-Null; Rename-Item dist dist-old; Rename-Item dist-next dist; Remove-Item dist-old -Recurse -Force; pm2 restart sunsky-website } else { "BUILD FAILED - live site untouched" }
```

When the website needs something new from the admin, deploy the admin first. New packages need `npm ci`
before the build.

## Rules that prevent real damage

1. **Never commit `.env`, `.env.production` or `src/utils/ip.js`.** They are tracked in git, and the
   server keeps its own version with the live payment key.
2. **Keep `<title>` in `index.html` on one line.** The server replaces it.
3. **No packages in `server/`.** `src/utils/hotelImage.js` is also used there, so keep it free of browser code.
4. **No third-party script in `index.html`.** Trackers and widgets load only after consent
   (`src/utils/consentStore.js`); `src/test/preConsent.test.jsx` fails otherwise.
5. **Never ask Hotelbeds for the `xl` photo.** Many hotels answer 403; use `hotelImageChain()`.
6. **Every text in Dutch and English.** Dutch is the default language.
7. **Every customer action shows a message**: `showToast(text, "success")` or `"error"`.
8. **Copied rules stay identical.** `src/utils/marginRules.js` and `src/utils/roundingRule.js` are copies
   from sunsky-admin: change them there first.
9. **A child always has an age.** Hotelbeds refuses a search without one.

## More documentation

| Document | For |
|---|---|
| [TESTING.md](TESTING.md) | tests, build and the known lint findings |
| [docs/GTM-SETUP.md](docs/GTM-SETUP.md), [TRACKING-NOTES.md](TRACKING-NOTES.md) | analytics |
| [docs/hotel-seo-08.21-acceptance.md](docs/hotel-seo-08.21-acceptance.md) | hotel SEO addresses and share cards |
| sunsky-admin `docs/handover/03-website.md` | technical handover of this site (13 December 2026) |
| `BACKEND-DECISION.md`, `SunSky-*.md`, `SUNSKY-UI-Backlog.md` | history, not the current state |
