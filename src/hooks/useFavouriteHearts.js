import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { fetchFavouriteCodes, addFavourite, removeFavourite } from '../api';
import { useToast } from '../context/ToastContext';
import { rememberDestCode } from '../utils/favDest';

/**
 * The hearts on a list of hotel cards (the results page and the homepage): which hotels are
 * saved, and the click that saves or removes one. A guest is asked to sign in.
 *
 * @returns {{ liked: Object<string, boolean>, toggleLike: (hotelCode, snapshot) => void }}
 *   snapshot: what the Favourites page shows ({ hotelCode, hotelName, destination, stars, imageUrl,
 *   destinationCode })
 */
export default function useFavouriteHearts() {
  const { t } = useTranslation('results');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const isAuth = useSelector((s) => s.auth?.isAuthenticated);
  const [liked, setLiked] = useState({});

  // Load the user's existing favourites so saved hotels show a filled heart.
  useEffect(() => {
    if (!isAuth) return;
    let active = true;
    fetchFavouriteCodes().then((set) => {
      if (!active) return;
      const obj = {};
      set.forEach((code) => { obj[code] = true; });
      setLiked(obj);
    });
    return () => { active = false; };
  }, [isAuth]);

  const toggleLike = (hotelCode, snapshot) => {
    if (!isAuth) { showToast(t('toast.signInFavourites', 'Sign in to save favourites'), 'info'); navigate('/login'); return; }
    const wasLiked = !!liked[hotelCode];
    setLiked((prev) => ({ ...prev, [hotelCode]: !wasLiked }));   // optimistic
    // Capture the hotel's destination code (carried on the snapshot) so the Favourites
    // screen can re-open it with a working live-price search (see utils/favDest).
    if (!wasLiked && snapshot.destinationCode) rememberDestCode(hotelCode, snapshot.destinationCode);
    const req = wasLiked ? removeFavourite(hotelCode) : addFavourite(snapshot);
    req
      .then(() => showToast(
        wasLiked
          ? t('toast.removedFavourite', 'Removed from favourites')
          : t('toast.addedFavourite', 'Added to favourites'),
        'success'
      ))
      .catch(() => {
        setLiked((prev) => ({ ...prev, [hotelCode]: wasLiked }));
        showToast(t('toast.favouriteFailed', 'Couldn’t update favourites. Please try again.'), 'error');
      });
  };

  return { liked, toggleLike };
}
