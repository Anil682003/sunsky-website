import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import { installErrorReporting } from './utils/errorReporter';
import { applySiteTheme, storedSiteTheme, activeThemePreview } from './utils/siteTheme';
import { enforceFunctionalConsent } from './utils/deviceStorage';
import { prefetchHotelRecordFromHead } from './pages/HotelDetail/hotelRecord';

installErrorReporting();
// Conveniences stored without the Functionele cookies consent (or from before it existed, or
// before it was withdrawn) are removed before anything reads them.
enforceFunctionalConsent();
// The dashboard colours from the last visit (or a dashboard preview), before the first paint.
// SiteTheme refreshes them once the CMS answers.
applySiteTheme(activeThemePreview() || storedSiteTheme());
// A hotel page: ask for the hotel's record now, in parallel with the app's own start-up.
prefetchHotelRecordFromHead();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
