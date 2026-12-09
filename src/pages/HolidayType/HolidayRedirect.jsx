import { Navigate, useLocation, useParams } from 'react-router-dom';
import { holidayLandingPath } from '../../utils/holidayLanding';

/**
 * The old holiday-type address. A holiday type has one landing page, /<slug> (Levent,
 * 9 Dec 2026); the server already answers this path with a 301, and this covers links
 * followed inside the app. Query and hash ride along.
 */
export default function HolidayRedirect() {
  const { slug } = useParams();
  const { search, hash } = useLocation();
  const to = holidayLandingPath(slug);
  return <Navigate to={to ? `${to}${search}${hash}` : '/'} replace />;
}
