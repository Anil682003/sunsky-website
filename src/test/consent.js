// Test helpers for a visitor's cookie decision (utils/consentStore, utils/deviceStorage).
//
// Since the cookie review of 2 Dec 2026 a remembered search, party or recent search is kept in
// localStorage only with the Functionele cookies consent. A test that seeds or reads those keys
// in localStorage is testing a visitor who accepted that category, so it says so with
// grantFunctional(); without it the stores use sessionStorage, which utils/deviceStorage.test.js
// covers.
import { buildRecord, consentCookie, clearedConsentCookie } from '../utils/consentStore';

export const grantFunctional = () => {
  document.cookie = consentCookie(buildRecord('granular', { functional: true }), { secure: false });
};

export const clearConsent = () => {
  document.cookie = clearedConsentCookie();
};
