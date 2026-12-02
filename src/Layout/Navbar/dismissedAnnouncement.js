// Which announcement the visitor closed, remembered per announcement rather than per site:
// closing the autumn sale must not also hide the winter one (the key is announcementKey()).
// Storage can be missing or blocked (private mode), so every access is guarded and the
// announcement simply shows again on the next visit.
//
// A preference: kept between visits only with functional consent, otherwise for this visit
// (utils/deviceStorage).
import { preferenceStorage } from '../../utils/deviceStorage';

const DISMISS_KEY = 'sunsky.announcementDismissed';

export const readDismissed = () => {
  try {
    return preferenceStorage()?.getItem(DISMISS_KEY) ?? null;
  } catch {
    return null;
  }
};

export const writeDismissed = (value) => {
  try {
    preferenceStorage()?.setItem(DISMISS_KEY, value);
  } catch { /* storage blocked: closed for this page view only */ }
};
