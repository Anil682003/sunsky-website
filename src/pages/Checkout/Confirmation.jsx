import { useState, useEffect, useRef } from 'react';
import { useTicketTerms } from '../../utils/ticketTerms';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useToast } from '../../context/ToastContext';
import { useCompanyContact } from '../../api';
import HotelPhotoFallback from '../../components/HotelPhotoFallback/HotelPhotoFallback';
import i18n from '../../i18n';
import './Confirmation.css';
import { formatDiscount } from '../../utils/promotions';
import { moneyFull } from '../../utils/money';
import { bookedRoomName, bookedFullRoomName } from '../../utils/roomLabel';
import NoCoolingOff from '../../components/NoCoolingOff/NoCoolingOff';
import HotelInfoBox from '../../components/HotelInfoBox/HotelInfoBox';
import SupplierRemarks from '../../components/SupplierRemarks/SupplierRemarks';

/* ── tiny SVG helper (same pattern as Checkout) ── */
const S = ({ children, size = 16, sw = 2, fill = 'none', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor"
    strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...rest}>{children}</svg>
);

const ICON = {
  check:  <S sw={2.5}><path d="M20 6L9 17l-5-5" /></S>,
  arrow:  <S sw={2.5}><path d="M5 12h14" /><path d="M12 5l7 7-7 7" /></S>,
  copy:   <S><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" /></S>,
  mail:   <S><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 7l-10 7L2 7" /></S>,
  pin:    <S><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" /><circle cx="12" cy="10" r="3" /></S>,
  cal:    <S><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></S>,
  moon:   <S><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z" /></S>,
  users:  <S><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" /></S>,
  user:   <S><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" /><circle cx="12" cy="7" r="4" /></S>,
  plane:  <S><path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></S>,
  bed:    <S><path d="M2 20v-8a2 2 0 012-2h16a2 2 0 012 2v8" /><path d="M4 10V6a2 2 0 012-2h12a2 2 0 012 2v4" /><line x1="2" y1="20" x2="22" y2="20" /></S>,
  board:  <S><path d="M18 8h1a4 4 0 010 8h-1" /><path d="M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8z" /></S>,
  shield: <S><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" /><path d="M9 12l2 2 4-4" /></S>,
  card:   <S><rect x="1" y="4" width="22" height="16" rx="2" /><line x1="1" y1="10" x2="23" y2="10" /></S>,
  download: <S><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></S>,
  calPlus: <S><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /><line x1="12" y1="14" x2="12" y2="18" /><line x1="10" y1="16" x2="14" y2="16" /></S>,
  phone:  <S><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72c.13.96.36 1.9.7 2.81a2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0122 16.92z" /></S>,
  passport: <S><rect x="4" y="2" width="16" height="20" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M8 17h8" /></S>,
  briefcase: <S><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 21V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v16" /></S>,
  sun:    <S><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" /></S>,
  doc:    <S><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></S>,
  laptop: <S><rect x="3" y="4" width="18" height="12" rx="2" /><line x1="2" y1="20" x2="22" y2="20" /></S>,
};

// Dates are read by the browser, so they need the reader's locale rather than a hard-coded en-GB.
const dateLocale = () => (i18n.language === 'nl' ? 'nl-BE' : 'en-GB');
const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
};
// mirrors the admin traveller rules: <2 INF, <12 CHD, else ADT
const AGE_TYPE_KEY = { INF: 'infant', CHD: 'child', ADT: 'adult' };
const ageTypeLabel = (code) => i18n.t(`checkout:ageType.${AGE_TYPE_KEY[code]}`, { INF: 'Infant', CHD: 'Child', ADT: 'Adult' }[code]);
const ageType = (dob) => {
  const b = new Date(dob); const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  const m = now.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < b.getDate())) a--;
  const code = a < 2 ? 'INF' : a < 12 ? 'CHD' : 'ADT';
  return { code, label: ageTypeLabel(code) };
};

/* eased count-up for the paid amount */
function useCountUp(target, dur = 1100, delay = 600) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf; const t0 = performance.now() + delay;
    const tick = (t) => {
      if (t < t0) { raf = requestAnimationFrame(tick); return; }
      const p = Math.min(1, (t - t0) / dur);
      // To the cent: the amount paid can have cents (Pricing Logic's rounding, 26 Nov 2026).
      setV(Math.round(target * (1 - Math.pow(1 - p, 3)) * 100) / 100);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, dur, delay]);
  return v;
}

// "2027-01-27" → "27/01/2027", the one date format SUNSKY prints.
const dmyDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

export default function Confirmation({
  booking, bookingRef, travellers, customerType, priv, pro,
  insurance, insAmount, holderIsLead, holder,
  payMethod, card, idealBank, pricing, ccy,
  // What the server charged now, as it answered when the booking was created:
  // { plan: 'full', amount } or { plan: 'deposit', amount, balance, balanceDueDate }.
  payment = null,
  reservationPending = false,
  // Decided at the checkout (it owns the live rate) and passed in, so this page never has to
  // re-derive refundability from a rateKey and risk disagreeing with what was accepted.
  nonRefundable = false,
  // The information box as saved with the booking (server answer; null when it was not shown).
  hotelInfo = null,
  // The Hotelbeds rate comments the customer accepted before booking (null for other suppliers).
  rateComments = null,
}) {
  const { t } = useTranslation('checkout');
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data: company } = useCompanyContact();
  const [copied, setCopied] = useState(false);
  const rootRef = useRef(null);

  const isFlight = booking.kind === 'flight';
  const ticketTerms = useTicketTerms();
  const isTransfer = booking.kind === 'transfer';
  // This is a record of what was CHARGED, so it shows the exact amount: cents only when the
  // charge had any. Rounding here (as it used to, to the nearest euro) misstated the payment.
  // The booking summary: always two decimals in the SUNSKY notation (utils/money.js), € 1.012,60.
  const money = (n) => moneyFull(Math.round((Number(n) || 0) * 100) / 100, { currency: ccy });
  // A deposit booking has paid its deposit; the balance follows from My Bookings.
  const isDeposit = payment?.plan === 'deposit' && Number(payment.amount) > 0;
  const paidNow = isDeposit ? Number(payment.amount) : pricing.total;
  const balanceDue = isDeposit ? Number(payment.balance) || 0 : 0;
  const dueDate = isDeposit && payment.balanceDueDate ? dmyDate(payment.balanceDueDate) : '';
  const animPaid = useCountUp(paidNow);

  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, []);

  /* scroll-reveal for the lower sections */
  useEffect(() => {
    const els = rootRef.current?.querySelectorAll('.ckc-reveal:not(.vis)') || [];
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('vis'); obs.unobserve(e.target); } });
    }, { threshold: 0.08 });
    els.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const lead = travellers[0] || {};
  const destination = (booking.loc || '').split(',')[1]?.trim() || (booking.loc || '').split(',')[0]?.trim() || t('checkout:confirmation.theSun', 'the sun');
  // One person fills the checkout whether or not it is a business booking, so the contact
  // details are theirs either way — the company block below only adds who it was booked for.
  const customerEmail = priv.email;
  const paidOn = new Date().toLocaleDateString(dateLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

  const payLabel = payMethod === 'card'
    ? `${(detectBrandName(card.number) || t('checkout:payment.card', 'Card'))} •••• ${card.number.replace(/\D/g, '').slice(-4) || '••••'}`
    : payMethod === 'ideal' ? `${t('checkout:payment.ideal', 'iDEAL')} — ${idealBank || t('checkout:confirmation.yourBank', 'your bank')}`
    : payMethod === 'bancontact' ? t('checkout:payment.bancontact', 'Bancontact') : t('checkout:payment.paypal', 'PayPal');

  const copyRef = async () => {
    try {
      await navigator.clipboard.writeText(bookingRef);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showToast(t('checkout:confirmation.yourReference', { ref: bookingRef, defaultValue: 'Your reference: {{ref}}' }), 'info');
    }
  };

  /* Real "Add to calendar": generates and downloads an .ics file built from the
     booking's machine-readable dates (the old button only showed a fake toast). */
  const downloadIcs = () => {
    const start = booking.api?.hotel?.checkin
      || booking.api?.flight?.depdate
      || booking.api?.transfer?.outbound?.slice(0, 10);
    const end = booking.api?.hotel?.checkout || booking.api?.flight?.retdate || start;
    if (!start) { showToast(t('checkout:confirmation.tripDatesUnavailable', 'Trip dates unavailable for this booking'), 'info'); return; }
    const d8 = (iso) => iso.replaceAll('-', '');
    const endNext = (() => { const d = new Date(`${end}T00:00:00`); d.setDate(d.getDate() + 1); return d.toISOString().slice(0, 10); })();
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SunSky//Booking//EN', 'BEGIN:VEVENT',
      // The site's own host, not a placeholder domain: the UID only has to be unique to us.
      `UID:${bookingRef}@${window.location.host || 'holidaybooking.be'}`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
      `DTSTART;VALUE=DATE:${d8(start)}`,
      `DTEND;VALUE=DATE:${d8(endNext)}`,
      `SUMMARY:${t('checkout:confirmation.icsSummaryPrefix', 'SunSky trip')} — ${(booking.hotelName || t('checkout:confirmation.yourBooking', 'Your booking')).replace(/[,;]/g, ' ')}`,
      `DESCRIPTION:${t('checkout:confirmation.icsBookingReference', { ref: bookingRef, defaultValue: 'Booking reference {{ref}}' })}`,
      'END:VEVENT', 'END:VCALENDAR',
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const a = document.createElement('a');
    a.href = url; a.download = `sunsky-${bookingRef}.ics`; a.click();
    URL.revokeObjectURL(url);
    showToast(t('checkout:confirmation.calendarDownloaded', 'Calendar file downloaded'), 'success');
  };

  /* build a hotel-voucher payload from this booking and open the printable voucher */
  const openVoucher = () => {
    const stripDay = (s) => (s || '').replace(/^[A-Za-z]+\s/, '').replace('.', '');
    const adt = travellers.filter((t) => !t.dateOfBirth || ageType(t.dateOfBirth).code === 'ADT').length;
    const chd = travellers.length - adt;
    navigate('/voucher', {
      state: {
        voucher: {
          reference: bookingRef,
          // The supplier reference isn't returned to the browser yet — never show
          // an invented one on a legal document.
          supplierRef: '—',
          bookingDate: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }),
          status: 'Confirmed',
          hotel: { name: booking.hotelName, stars: Math.min(booking.stars, 5), location: booking.loc },
          // No check-in / check-out time (Remarks Filter V1.2): the hotel's own times are only in the
          // general hotel information; a SUNSKY default would be a promise the hotel never made.
          checkIn: { date: stripDay(booking.flight?.outDate) || booking.dateLabel },
          checkOut: { date: stripDay(booking.flight?.retDate) || '' },
          nights: booking.nights, roomCount: 1, guests: travellers.length,
          board: booking.meal || booking.board,
          travelers: travellers.map((t, i) => ({
            n: i + 1,
            title: t.title || (t.gender === 'FEMALE' ? 'Mrs' : 'Mr'),
            type: t.dateOfBirth ? ageType(t.dateOfBirth).code : 'ADT',
            gender: t.gender ? t.gender.charAt(0) + t.gender.slice(1).toLowerCase() : '—',
            name: `${t.firstName} ${t.lastName}`,
            dob: fmtDate(t.dateOfBirth),
          })),
          rooms: [{
            label: 'ROOM 1', type: bookedRoomName(booking, i18n.language), fullType: bookedFullRoomName(booking, i18n.language),
            occupancy: `${adt} ${adt === 1 ? 'Adult' : 'Adults'}${chd > 0 ? ` + ${chd} ${chd === 1 ? 'Child' : 'Children'}` : ''}`,
            board: booking.meal || booking.board, status: 'Confirmed',
            // No fabricated per-room confirmation number — the booking reference
            // is the customer's proof until supplier refs are surfaced.
            confirmation: bookingRef,
            assigned: travellers.map((t) => `${t.firstName} ${t.lastName}`),
          }],
          contact: {
            // Only data we actually have — no placeholder hotel phone/fax/email.
            address: [booking.loc],
          },
          stay: {},
          important: [
            'Deposit on arrival.',
            'Please note: if cancelled, modified or in case of no-show, the hotel price of the reservation will be charged.',
          ],
          remarks: [],
          // The agency's real contact (Company Settings) and the site the booking was made on.
          // The voucher leaves out any line that is empty rather than print a guess.
          emergency: { phone: company?.phone || '', email: company?.email || '', website: window.location.host || '' },
          generated: `${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} ${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} CET`,
        },
      },
    });
  };

  const TIMELINE = [
    { icon: ICON.mail, title: t('checkout:confirmation.timeline.email.title', 'Confirmation email'), sub: t('checkout:confirmation.timeline.email.sub', 'Arriving in your inbox right now') },
    { icon: ICON.doc, title: t('checkout:confirmation.timeline.docs.title', 'Travel documents'), sub: t('checkout:confirmation.timeline.docs.sub', '7 days before departure') },
    { icon: ICON.laptop, title: t('checkout:confirmation.timeline.checkin.title', 'Online check-in'), sub: t('checkout:confirmation.timeline.checkin.sub', 'Opens 48h before your flight') },
    { icon: ICON.sun, title: t('checkout:confirmation.timeline.enjoy.title', 'Enjoy your holiday!'), sub: t('checkout:confirmation.timeline.enjoy.sub', { destination, defaultValue: '{{destination}} awaits you' }) },
  ];

  return (
    <div className="ckc" ref={rootRef}>
      {/* ═══ CELEBRATION HERO ═══ */}
      <header className="ckc-hero">
        <div className="ckc-hero-bg">
          <span className="ckc-glow g1" /><span className="ckc-glow g2" /><span className="ckc-gridbg" />
        </div>
        <div className="ckc-confetti" aria-hidden="true">
          {Array.from({ length: 26 }).map((_, i) => <i key={i} />)}
        </div>
        <div className="ckc-hero-inner">
          <div className="ckc-check-wrap">
            <span className="ckc-ring r1" /><span className="ckc-ring r2" /><span className="ckc-ring r3" />
            <svg className="ckc-check" viewBox="0 0 96 96">
              <circle className="ckc-check-bg" cx="48" cy="48" r="44" />
              <circle className="ckc-check-circ" cx="48" cy="48" r="44" />
              <path className="ckc-check-tick" d="M30 50l13 13 24-27" />
            </svg>
          </div>
          <h1 className="ckc-title hd">{/* Critical Corrections Addendum A: a paid online booking stays Pending until SUNSKY has
              checked and confirmed it, so this page never says "confirmed". */}
          {reservationPending ? t('checkout:confirmation.paymentReceived', 'Payment received!') : t('checkout:confirmation.bookingReceived', 'Booking received!')}</h1>
          {reservationPending ? (
            <p className="ckc-sub">
              {t('checkout:confirmation.pendingSubStart', { name: lead.firstName ? `, ${lead.firstName}` : '', defaultValue: 'Thanks{{name}} — your payment for' })}
              {' '}<b>{destination}</b>{' '}
              {t('checkout:confirmation.pendingSubEnd', 'went through. We’re finalising the reservation with the airline now and will email your confirmation & tickets shortly. Your booking reference is below.')}
            </p>
          ) : (
            <p className="ckc-sub">
              {t('checkout:confirmation.receivedSubStart', { name: lead.firstName ? `, ${lead.firstName}` : '', defaultValue: 'Thanks{{name}}, we have your booking for' })}
              {' '}<b>{destination}</b>{' '}
              {t('checkout:confirmation.receivedSubEnd', 'Our team is checking it now and will email your booking confirmation as soon as it is confirmed. Your booking reference is below.')}
            </p>
          )}
          <div className="ckc-ref-row">
            <button className={`ckc-ref${copied ? ' copied' : ''}`} onClick={copyRef} title={t('checkout:confirmation.copyBookingReference', 'Copy booking reference')}>
              <span className="ckc-ref-label">{t('checkout:confirmation.bookingReference', 'Booking reference')}</span>
              <span className="ckc-ref-val hd">{bookingRef}</span>
              <span className="ckc-ref-copy">{copied ? <>{ICON.check} {t('checkout:confirmation.copied', 'Copied!')}</> : <>{ICON.copy} {t('checkout:confirmation.copy', 'Copy')}</>}</span>
            </button>
          </div>
          <div className="ckc-mail-note">{ICON.mail} {t('checkout:confirmation.receiptSentTo', 'Payment receipt sent to')} <b>{customerEmail || t('checkout:confirmation.yourEmailAddress', 'your email address')}</b></div>
        </div>
      </header>

      <div className="ckc-main">
        {/* ═══ BOARDING-PASS TICKET ═══ */}
        <div className="ckc-ticket">
          <div className="ckc-ticket-main">
            <div className="ckc-ticket-img">
              {booking.img
                ? <img src={booking.img} alt={booking.hotelName} onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                : null}
              <div className="hotel-fallback-fill"><HotelPhotoFallback variant="tile" seed={booking.hotelCode || booking.hotelName} /></div>
              <div className="ckc-ticket-imgov" />
              <div className="ckc-ticket-imgtxt">
                <span className="ckc-ticket-stars">{'★'.repeat(Math.min(booking.stars, 5))}</span>
                <span className="ckc-ticket-name hd">{booking.hotelName}</span>
                <span className="ckc-ticket-loc">{ICON.pin} {booking.loc}</span>
              </div>
              <span className="ckc-paid-badge">{ICON.check} {t('checkout:confirmation.paid', 'Paid')}</span>
            </div>
            <div className="ckc-ticket-body">
              <div className="ckc-ticket-chips">
                <span className="ckc-chip">{ICON.cal} {booking.dateLabel}</span>
                {isFlight && <span className="ckc-chip">{ICON.plane} {booking.loc}</span>}
                {isTransfer && <span className="ckc-chip">{ICON.pin} {booking.transfer?.type === 'SHARED' ? t('checkout:transfer.shared', 'Shared') : t('checkout:transfer.private', 'Private')} {t('checkout:confirmation.transfer', 'transfer')}</span>}
                {!isFlight && !isTransfer && <span className="ckc-chip">{ICON.moon} {t('checkout:duration.nights', { count: booking.nights, defaultValue_one: '{{count}} night', defaultValue_other: '{{count}} nights' })}</span>}
                <span className="ckc-chip">{ICON.users} {pricing.pax} {t('checkout:duration.travellers', { count: pricing.pax, defaultValue_one: 'traveller', defaultValue_other: 'travellers' })}</span>
                {!isFlight && !isTransfer && <span className="ckc-chip">{ICON.board} {booking.board}</span>}
              </div>
              {booking.transfer && (
                <div className="ckc-ticket-flights">
                  <div className="ckc-leg">
                    <span className="ckc-leg-dir">{t('checkout:confirmation.out', 'OUT')}</span>
                    <div className="ckc-leg-route">
                      <b>{booking.transfer.time || ''}</b><span className="ckc-leg-line"><i className="ckc-leg-plane">{ICON.pin}</i></span><b>{booking.transfer.vehicle || ''}</b>
                    </div>
                    <span className="ckc-leg-meta">{booking.transfer.from} → {booking.transfer.to}{booking.transfer.date ? ` · ${booking.transfer.date}` : ''}</span>
                  </div>
                  {booking.transfer.retDate && (
                    <div className="ckc-leg">
                      <span className="ckc-leg-dir ret">{t('checkout:confirmation.ret', 'RET')}</span>
                      <div className="ckc-leg-route"><b>{t('checkout:confirmation.returnTransfer', 'Return transfer')}</b></div>
                      <span className="ckc-leg-meta">{booking.transfer.to} → {booking.transfer.from} · {booking.transfer.retDate}</span>
                    </div>
                  )}
                </div>
              )}
              {booking.flight && (
                <div className="ckc-ticket-flights">
                  <div className="ckc-leg">
                    <span className="ckc-leg-dir">{t('checkout:confirmation.out', 'OUT')}</span>
                    <div className="ckc-leg-route">
                      <b>{booking.flight.outDep}</b><span className="ckc-leg-line"><i className="ckc-leg-plane">{ICON.plane}</i></span><b>{booking.flight.outArr}</b>
                    </div>
                    <span className="ckc-leg-meta">{booking.flight.outFrom} → {booking.flight.outTo} · {booking.flight.outAirline} · {booking.flight.outDate}</span>
                  </div>
                  {booking.flight.retDep && (
                    <div className="ckc-leg">
                      <span className="ckc-leg-dir ret">{t('checkout:confirmation.ret', 'RET')}</span>
                      <div className="ckc-leg-route">
                        <b>{booking.flight.retDep}</b><span className="ckc-leg-line"><i className="ckc-leg-plane ret">{ICON.plane}</i></span><b>{booking.flight.retArr}</b>
                      </div>
                      <span className="ckc-leg-meta">{booking.flight.retFrom} → {booking.flight.retTo} · {booking.flight.retAirline} · {booking.flight.retDate}</span>
                    </div>
                  )}
                </div>
              )}
              {!isFlight && !isTransfer && (
                <div className="ckc-ticket-room">
                  {ICON.bed}
                  <div><b>{bookedRoomName(booking, i18n.language)}</b>{bookedFullRoomName(booking, i18n.language) && <span>{bookedFullRoomName(booking, i18n.language)}</span>}<span>{booking.meal} · {t('checkout:confirmation.includedInPrice', 'included in price')}</span></div>
                </div>
              )}
            </div>
          </div>

          <div className="ckc-ticket-stub">
            <div className="ckc-stub-paid">
              <span className="ckc-stub-label">
                {isDeposit ? t('checkout:confirmation.depositPaid', 'Deposit paid') : t('checkout:confirmation.totalPaid', 'Total paid')}
              </span>
              <span className="ckc-stub-amount hd">{money(animPaid)}</span>
              <span className="ckc-stub-method">{ICON.card} {payLabel}</span>
              <span className="ckc-stub-date">{paidOn}</span>
              {isDeposit && balanceDue > 0 && (
                <span className="ckc-stub-balance">
                  {dueDate
                    ? t('checkout:confirmation.balanceByShort', { amount: money(balanceDue), date: dueDate, defaultValue: 'Balance {{amount}} by {{date}}' })
                    : t('checkout:confirmation.balanceLaterShort', { amount: money(balanceDue), defaultValue: 'Balance {{amount}} before departure' })}
                </span>
              )}
            </div>
            {/* no decorative QR — it wasn't scannable and invited confusion */}
            <span className="ckc-stub-ref hd">{bookingRef}</span>
            <span className="ckc-stub-hint">{t('checkout:confirmation.bookingReference', 'Booking reference')}</span>
          </div>
        </div>

        {/* ═══ ACTIONS ═══ */}
        <div className="ckc-actions ckc-reveal">
          <button className="ckc-act primary" onClick={() => navigate('/account/bookings')}>{ICON.arrow} {t('checkout:confirmation.viewMyBookings', 'View my bookings')}</button>
          {!isFlight && !isTransfer && <button className="ckc-act" onClick={openVoucher}>{ICON.download} {t('checkout:confirmation.downloadVoucher', 'Download voucher')}</button>}
          <button className="ckc-act" onClick={downloadIcs}>{ICON.calPlus} {t('checkout:confirmation.addToCalendar', 'Add to calendar')}</button>
          <button className="ckc-act ghost" onClick={() => navigate('/')}>{t('checkout:confirmation.backToHome', 'Back to home')}</button>
        </div>

        {/* ═══ DETAIL CARDS ═══ */}
        <div className="ckc-grid">
          {/* travellers */}
          <section className="ckc-card ckc-reveal">
            <div className="ckc-card-head"><span className="ckc-card-ico">{ICON.users}</span><h3 className="hd">{t('checkout:confirmation.travellers', 'Travellers')}</h3><span className="ckc-card-n">{travellers.length}</span></div>
            {travellers.map((tr, i) => {
              const at = tr.dateOfBirth ? ageType(tr.dateOfBirth) : null;
              return (
                <div className="ckc-trav" key={i}>
                  <span className="ckc-trav-av">{(tr.firstName || 'T').slice(0, 1)}{(tr.lastName || String(i + 1)).slice(0, 1)}</span>
                  <div className="ckc-trav-info">
                    <div className="ckc-trav-name">
                      {tr.title ? `${tr.title} ` : ''}{tr.firstName} {tr.lastName}
                      {i === 0 && <span className="ckc-mini-badge lead">{t('checkout:confirmation.lead', 'Lead')}</span>}
                      {at && <span className={`ckc-mini-badge ${at.code.toLowerCase()}`}>{at.code}</span>}
                    </div>
                    <div className="ckc-trav-meta">
                      {tr.nationality}{tr.dateOfBirth ? ` · ${t('checkout:confirmation.born', { date: fmtDate(tr.dateOfBirth), defaultValue: 'born {{date}}' })}` : ''}
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* customer */}
          <section className="ckc-card ckc-reveal">
            <div className="ckc-card-head">
              <span className="ckc-card-ico">{customerType === 'private' ? ICON.user : ICON.briefcase}</span>
              <h3 className="hd">{t('checkout:confirmation.bookedBy', 'Booked by')}</h3>
            </div>
            <div className="ckc-kv">
              <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.name', 'Name')}</span><b>{priv.firstName} {priv.lastName}</b></div>
              {priv.hasEmail && priv.email && <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.email', 'Email')}</span><b>{priv.email}</b></div>}
              <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.phone', 'Phone')}</span><b>{priv.phone}</b></div>
              {priv.nationality && <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.nationality', 'Nationality')}</span><b>{priv.nationality}</b></div>}
              {(priv.street || priv.city) && (
                <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.address', 'Address')}</span><b>{[`${priv.street} ${priv.houseNumber}`.trim(), priv.postalCode && `${priv.postalCode} ${priv.city}`.trim(), priv.country].filter(Boolean).join(', ')}</b></div>
              )}
              {/* A business booking adds the company it was made for; the person above stays
                  the contact, which is exactly how the customer record was created. */}
              {customerType === 'professional' && (
                <>
                  <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.company', 'Company')}</span><b>{pro.legalName}</b></div>
                  <div className="ckc-kv-row"><span>{t('checkout:confirmation.kv.vat', 'VAT')}</span><b>{pro.vatNumber}</b></div>
                </>
              )}
            </div>
          </section>

          {/* insurance */}
          {insurance && insurance.id !== 'none' && (
            <section className="ckc-card ckc-reveal">
              <div className="ckc-card-head"><span className="ckc-card-ico green">{ICON.shield}</span><h3 className="hd">{insurance.name}</h3><span className="ckc-card-amt">{money(insAmount)}</span></div>
              <div className="ckc-covers">
                {insurance.covers.map((c) => <span key={c} className="ckc-cover">{ICON.check} {c}</span>)}
              </div>
              <div className="ckc-card-foot">
                {t('checkout:confirmation.policyHolder', 'Policy holder:')} <b>{holderIsLead ? `${lead.firstName} ${lead.lastName}` : `${holder.firstName} ${holder.lastName}`}</b> · {t('checkout:confirmation.documentsSentByEmail', 'documents sent by email')}
              </div>
            </section>
          )}

          {/* payment breakdown */}
          <section className="ckc-card ckc-reveal">
            <div className="ckc-card-head"><span className="ckc-card-ico">{ICON.card}</span><h3 className="hd">{t('checkout:confirmation.paymentSummary', 'Payment summary')}</h3></div>
            <div className="ckc-kv">
              {isTransfer
                ? <div className="ckc-kv-row"><span>{t('checkout:summary.transferPerVehicle', 'Transfer (per vehicle)')}</span><b>{money(pricing.base)}</b></div>
                : booking.api?.hotel && !booking.api?.flight
                ? <div className="ckc-kv-row"><span>{t('checkout:summary.hotelStayTotal', 'Hotel, total stay')}</span><b>{money(pricing.base)}</b></div>
                : <div className="ckc-kv-row"><span>{t('checkout:summary.paxTimesPrice', { count: pricing.ppHeads ?? pricing.pax, price: money((pricing.ppHeads ?? pricing.pax) !== pricing.pax ? Math.round((pricing.base / pricing.ppHeads) * 100) / 100 : booking.ppPrice), defaultValue: '{{count}} × {{price}} p.p.' })}</span><b>{money(pricing.base)}</b></div>}
              {pricing.roomExtraTotal > 0 && <div className="ckc-kv-row"><span>{t('checkout:summary.roomUpgrade', 'Room upgrade')}</span><b>{money(pricing.roomExtraTotal)}</b></div>}
              {pricing.transferTotal > 0 && <div className="ckc-kv-row"><span>{t('checkout:summary.airportTransfer', 'Airport transfer (per vehicle)')}</span><b>{money(pricing.transferTotal)}</b></div>}
              {insAmount > 0 && <div className="ckc-kv-row"><span>{insurance?.name}</span><b>{money(insAmount)}</b></div>}
              {/* The promotion SUNSKY accepted the booking with: one line under its name. */}
              {pricing.promotion && Number(pricing.promotion.amount) > 0 && (
                <div className="ckc-kv-row" data-testid="promotion-line"><span>{pricing.promotion.name}</span><b>{formatDiscount(pricing.promotion.amount)}</b></div>
              )}
              {isDeposit ? (
                <>
                  <div className="ckc-kv-row"><span>{t('checkout:confirmation.tripTotal', 'Trip total')}</span><b>{money(pricing.total)}</b></div>
                  <div className="ckc-kv-row total"><span>{t('checkout:confirmation.depositPaidWith', { method: payLabel, defaultValue: 'Deposit paid with {{method}}' })}</span><b>{money(paidNow)}</b></div>
                  {balanceDue > 0 && (
                    <div className="ckc-kv-row balance">
                      <span>{dueDate
                        ? t('checkout:confirmation.balanceBy', { date: dueDate, defaultValue: 'Balance to pay by {{date}}' })
                        : t('checkout:confirmation.balanceLater', 'Balance to pay before departure')}</span>
                      <b>{money(balanceDue)}</b>
                    </div>
                  )}
                </>
              ) : (
                <div className="ckc-kv-row total"><span>{t('checkout:confirmation.paidWith', { method: payLabel, defaultValue: 'Paid with {{method}}' })}</span><b>{money(pricing.total)}</b></div>
              )}
            </div>
            {isDeposit && balanceDue > 0 && (
              <p className="ckc-balance-note">
                {ICON.cal}
                <span>{t('checkout:confirmation.balanceNote', 'Pay the balance by card from My Bookings at any time, signed in with the email address of this booking.')}</span>
              </p>
            )}
          </section>

          {booking.flight && (
            <section className="ckc-card ckc-reveal ckc-nr">
              <div className="ckc-card-head">
                <span className="ckc-card-ico amber">{ICON.plane}</span>
                <h3 className="hd">{t('common:ticketTerms.title', 'Cancelling the flight')}</h3>
              </div>
              <p className="ckc-nr-text">{ticketTerms}</p>
            </section>
          )}

          {/* The non-refundable condition, repeated on the confirmation — the one document the
              traveller keeps. Scoped to the accommodation, exactly as it was accepted. */}
          {nonRefundable && (
            <section className="ckc-card ckc-reveal ckc-nr">
              <div className="ckc-card-head">
                <span className="ckc-card-ico amber">{ICON.doc}</span>
                <h3 className="hd">{t('checkout:nonRefundable.title', 'Non-refundable accommodation')}</h3>
              </div>
              <p className="ckc-nr-text">
                {t('checkout:confirmation.nonRefundableText', 'This accommodation has a non-refundable rate. If you cancel the booking, 100% cancellation costs apply to')} <b>{t('checkout:confirmation.thisAccommodation', 'this accommodation')}</b> {t('checkout:confirmation.nonRefundableTextEnd', 'from the moment the booking is confirmed. Your flight, transfer and insurance follow their own conditions.')}
              </p>
              <div className="ckc-card-foot">{t('checkout:confirmation.acceptedThisCondition', 'You accepted this condition when you paid.')}</div>
            </section>
          )}

          {!isFlight && !isTransfer && <NoCoolingOff className="ckc-reveal" />}

          {/* "Belangrijke informatie van het hotel" exactly as saved with this booking: the same
              data the travel confirmation and the accommodation voucher print. */}
          {!isFlight && !isTransfer && hotelInfo && <HotelInfoBox snapshot={hotelInfo} className="ckc-reveal" />}
          {/* The specific conditions of the booked rate, as accepted before booking (Rate Comments V1.2). */}
          {!isFlight && !isTransfer && rateComments && <SupplierRemarks text={rateComments} className="ckc-reveal" />}
        </div>

        {/* ═══ WHAT HAPPENS NEXT ═══ */}
        <section className="ckc-next ckc-reveal">
          <h3 className="ckc-next-title hd">{ICON.sun} {t('checkout:confirmation.whatHappensNext', 'What happens next?')}</h3>
          <div className="ckc-timeline">
            {TIMELINE.map((tl, i) => (
              <div className="ckc-tl-step" key={tl.title} style={{ '--d': `${0.15 + i * 0.18}s` }}>
                <span className="ckc-tl-dot">{tl.icon}</span>
                <span className="ckc-tl-name hd">{tl.title}</span>
                <span className="ckc-tl-sub">{tl.sub}</span>
                {i < TIMELINE.length - 1 && <span className="ckc-tl-line" />}
              </div>
            ))}
          </div>
        </section>

        {/* ═══ HELP STRIP ═══ */}
        <div className="ckc-help ckc-reveal">
          <div className="ckc-help-txt">
            <b>{t('checkout:confirmation.helpQuestion', 'Questions about your booking?')}</b>
            <span>{t('checkout:confirmation.helpText', 'Our travel experts are here 7 days a week.')}</span>
          </div>
          {/* The agency's real phone and email from Company Settings. These were placeholders
              (+32 2 808 60 68, help@sunsky.travel) that reached nobody. */}
          {(company?.phone || company?.email) && (
            <div className="ckc-help-links">
              {company.phone && <a className="ckc-help-item" href={`tel:${company.phone.replace(/[^+\d]/g, '')}`}>{ICON.phone} {company.phone}</a>}
              {company.email && <a className="ckc-help-item" href={`mailto:${company.email}`}>{ICON.mail} {company.email}</a>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function detectBrandName(num) {
  const n = (num || '').replace(/\D/g, '');
  if (/^3[47]/.test(n)) return 'Amex';
  if (/^4/.test(n)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'Mastercard';
  if (/^6/.test(n)) return 'Discover';
  return '';
}
