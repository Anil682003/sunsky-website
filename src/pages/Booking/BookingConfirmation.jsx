import { Navigate } from 'react-router-dom';

/** No page of its own yet: opens the published one instead of a placeholder word. */
export default function BookingConfirmation() {
  return <Navigate to="/account/bookings" replace />;
}
