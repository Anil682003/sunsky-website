import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import styles from './Footer.module.css';
import { useHomepageConfig, useFooterConfig } from '../../api';
import { resolveCmsImageUrl } from '../../utils/cmsImage';
import { cmsText } from '../../utils/cmsText';
import { findLegalLink } from '../../utils/legalLinks';
import { footerGroups, commercialRows } from './footerGroups';
import flagUrl from '../../utils/countryFlag';
import Trustpilot from '../../components/Trustpilot/Trustpilot';
import { useConsent } from '../../context/ConsentContext';
import { useBrandLogo, BUNDLED_LOGO } from '../../hooks/useBrandLogo';
import useIsPhone from '../../hooks/useIsPhone';
import { useTranslation } from 'react-i18next';
import SocialLinks from './socialIcons';

// Shown only until the footer CMS answers (or if it is unreachable), so the
// footer never renders blank.
const FALLBACK_COLS = [
  { title: 'Destinations', links: ['Spain','Turkey','Greece','Egypt','Canary Islands','Italy'] },
  { title: 'Travel Types', links: ['All Inclusive','City Trips','Last Minute','Family Holidays','Adults Only'] },   // Car Holidays: hidden until it works (Levent, 27 Oct 2026)
];

const FALLBACK_PAYS = ['VISA', 'MC', 'AMEX', 'PayPal'];

// A link is internal when it is a site path; anything else (mailto:, https://…)
// has to stay a plain anchor. '#' and blanks are placeholders for pages that do
// not exist yet and must not navigate.
const isPlaceholder = (url) => !url || url === '#';
/**
 * Repair a CMS link that starts with more slashes than it should.
 *
 * A saved footer link read "//p/Bankgegevens-#Bankgegevens" and was dead: a
 * browser reads a leading double slash as the start of a HOST, so it went
 * looking for a site called "p" rather than a page here. The CMS field is for
 * site paths ("/help/customer-service") and nobody enters protocol-relative
 * URLs there, so the extra slashes are always a typo and are collapsed.
 *
 * A real external link carries its scheme (https://, mailto:, tel:) and is left
 * exactly as it is, as is a bare anchor.
 */
const normaliseUrl = (url) => {
  if (typeof url !== 'string') return url;
  const trimmed = url.trim();
  if (!trimmed || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || trimmed.startsWith('#')) return trimmed;
  return trimmed.replace(/^\/{2,}/, '/');
};

const isInternal = (url) => typeof url === 'string' && url.startsWith('/');

/**
 * The one footer entry that cannot be a URL: reopening the cookie consent
 * dialog calls a function. Withdrawing consent has to be as easy as giving it,
 * so it lives in the bottom bar unconditionally — but the CMS also needs to be
 * able to place it in a column, because that is where a reader looks for it,
 * next to the cookie policy. Writing this token as a link's URL does that.
 */
const CONSENT_TOKENS = ['#cookie-settings', '#cookie-instellingen', '#consent'];
const isConsentLink = (url) =>
  typeof url === 'string' && CONSENT_TOKENS.includes(url.trim().toLowerCase());

/** A CMS link, as whichever of the three things it turns out to be. */
function FooterLink({ link, onConsent, className }) {
  const url = normaliseUrl(link.url);
  if (isConsentLink(url)) {
    return (
      <button type="button" className={`${styles.linkBtn} ${className || ''}`} onClick={onConsent}>
        {link.label}
      </button>
    );
  }
  if (isPlaceholder(url)) return <a className={className} href="#">{link.label}</a>;
  return isInternal(url)
    ? <Link className={className} to={url}>{link.label}</Link>
    : <a className={className} href={url} target="_blank" rel="noreferrer">{link.label}</a>;
}

/**
 * One navigation group: a heading and its links on a wide screen, a disclosure
 * button and its panel on a phone.
 *
 * THE LINKS ARE IN THE DOCUMENT EITHER WAY. The panel is hidden when the group
 * is closed, never built on opening: a crawler reads the whole footer on the
 * first render, and nothing has to be fetched to expand a group.
 */
function FooterGroup({ section, phone, open, onToggle, variant, onConsent }) {
  const panelId = `footer-group-${section.key || section.title}`.replace(/\s+/g, '-');
  const flag = section.flag ? flagUrl(section.flag) : null;
  const last = section.links.length - 1;

  return (
    <div className={`${styles.group} ${styles[variant] || ''} ${open ? styles.groupOpen : ''}`}>
      {phone ? (
        <button
          type="button"
          className={styles.groupBtn}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          {flag && <img className={styles.flag} src={flag} alt="" width="24" height="16" loading="lazy" />}
          <span className={styles.groupLabel}>{section.title}</span>
          <span className={styles.sign} aria-hidden="true" />
        </button>
      ) : (
        <h3 className={styles.groupTitle}>
          {flag && <img className={styles.flag} src={flag} alt="" width="24" height="16" loading="lazy" />}
          <span className={styles.groupLabel}>{section.title}</span>
        </h3>
      )}

      <div id={panelId} className={styles.groupLinks} hidden={phone && !open}>
        {section.links.map((l, i) => (
          <FooterLink
            key={`${l.label}-${i}`}
            link={l}
            onConsent={onConsent}
            // A country card closes on its "all holidays" link, which the design
            // sets apart from the airports above it.
            className={variant === 'country' && i === last ? styles.groupAll : undefined}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The site footer (SUNSKY handoff 06R.08.07.02 V2.0).
 *
 * Three bands, in this order: the commercial block of search links, a compact
 * trust and service strip, and the company/legal block with the brand row under
 * it. The commercial block is for the pages a traveller is still choosing on —
 * `commercial` says whether this page is one of them — while the legal block is
 * on every page that has a footer at all.
 */
export default function Footer({ commercial = false, legal = true }) {
  const navigate = useNavigate();
  const { t } = useTranslation('common');
  const { data: footer } = useFooterConfig();
  const { data: cmsConfig } = useHomepageConfig();
  const phone = useIsPhone();
  // One group open at a time, as the approved mobile design has it. Null is
  // every group closed, which is how the footer arrives.
  const [openKey, setOpenKey] = useState(null);
  // Withdrawing consent has to be as easy as giving it, and it has to be reachable from every
  // page. The footer is the only thing on the site that qualifies. This cannot be a CMS link
  // like the others in this footer — it calls a function rather than going to a URL.
  const { reopen } = useConsent();
  const cookiePolicyUrl = findLegalLink(footer, ['cookie'], '/p/privacy-legal#cookie-policy');
  // The help strip points at the page the CMS already calls the FAQ, so renaming
  // or moving it in the dashboard moves this too.
  const helpUrl = findLegalLink(footer, ['vragen'], '/faq');

  // One logo for the whole site, and the header slot leads — see hooks/useBrandLogo. This
  // footer used to prefer its OWN brandLogoUrl, which is why changing the logo in CMS →
  // Layout → Header moved the bar and left the footer showing the previous mark. The footer's
  // own slot is still honoured, but behind the one the agency actually edits.
  const { src: logoUrl, alt: cmsLogoAlt } = useBrandLogo({
    homepage: cmsConfig?.logo?.mainUrl,
    footer: footer?.brandLogoUrl,
  });
  const brandName = footer?.brandName || 'Sunsky';
  const brandDesc = footer?.brandDescription || '';

  const groups = footerGroups(footer?.navigationSections);
  const { countries, wide } = commercialRows(groups.commercial);
  // Nothing from the CMS yet (first paint, or the dashboard is unreachable):
  // the legal block still draws something rather than collapsing to a line.
  const legalGroups = groups.legal.length
    ? groups.legal
    : FALLBACK_COLS.map((c) => ({
        key: c.title, title: c.title, flag: null,
        links: c.links.map((label) => ({ label, url: '#' })),
      }));
  const showCommercial = commercial && countries.length > 0;

  // An icon counts if it has a picture OR a label. It used to require a label,
  // so an uploaded image with no caption was dropped and the author saw nothing
  // appear however many times they uploaded it.
  const pays = (footer?.paymentIcons ?? []).filter(
    (p) => p && p.active !== false && (p.label || p.imageUrl)
  );
  const payItems = pays.length
    ? pays.map((p) => ({ label: p.label || '', imageUrl: resolveCmsImageUrl(p.imageUrl) }))
    : FALLBACK_PAYS.map((label) => ({ label, imageUrl: null }));

  const copyright =
    footer?.copyrightText?.trim() ||
    `© ${new Date().getFullYear()} Sunsky Travel. All rights reserved.`;

  const toggle = (key) => setOpenKey((current) => (current === key ? null : key));
  const groupProps = (section) => ({
    section,
    phone,
    open: openKey === section.key,
    onToggle: () => toggle(section.key),
    onConsent: reopen,
  });

  return (
    <footer className={styles.footer}>
      {showCommercial && (
        <section
          className={`${styles.commercial} ${legal ? '' : styles.commercialOnly}`}
          aria-labelledby="footer-commercial-title"
        >
          <div className={styles.wrap}>
            <h2 id="footer-commercial-title" className={styles.commercialTitle}>
              {t('footer.commercialTitle', 'Jouw volgende vakantie begint hier')}
            </h2>

            <div className={styles.countryRow}>
              {countries.map((s) => <FooterGroup key={s.key} {...groupProps(s)} variant="country" />)}
            </div>

            {wide.length > 0 && (
              <div className={styles.wideRow}>
                {wide.map((s) => <FooterGroup key={s.key} {...groupProps(s)} variant="wide" />)}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Payment, help and reviews: three short answers to the three questions a
          traveller has at the bottom of a page, in one strip rather than three
          panels. */}
      {legal && (
      <div className={styles.service}>
        <div className={`${styles.wrap} ${styles.serviceGrid}`}>
          <div className={styles.serviceItem}>
            <h3 className={styles.serviceTitle}>{t('footer.trustTitle', 'Veilig & vertrouwd')}</h3>
            <div className={`${styles.serviceValue} ${styles.pays}`}>
              {/* The uploaded icon when there is one, the label otherwise. An
                  image that fails to load falls back to its label rather than
                  leaving an empty box in the row. */}
              {payItems.map((p, i) => (
                <span key={`${p.label}-${i}`} className={p.imageUrl ? styles.payImg : styles.pay}>
                  {p.imageUrl ? (
                    <img
                      src={p.imageUrl}
                      alt={p.label || t('footer.paymentMethod', 'Payment method')}
                      loading="lazy"
                      onError={(e) => {
                        const holder = e.currentTarget.parentElement;
                        if (!holder) return;
                        holder.className = styles.pay;
                        holder.textContent = p.label || '';
                      }}
                    />
                  ) : (
                    p.label
                  )}
                </span>
              ))}
            </div>
          </div>

          <div className={styles.serviceItem}>
            <h3 className={styles.serviceTitle}>{t('footer.helpTitle', 'Wij helpen je graag')}</h3>
            <div className={styles.serviceValue}>
              <Link className={styles.serviceLink} to={helpUrl}>
                {t('footer.helpLink', 'Contact & veelgestelde vragen')}
              </Link>
            </div>
          </div>

          <div className={styles.serviceItem}>
            <h3 className={styles.serviceTitle}>{t('footer.shareTitle', 'Deel jouw ervaring')}</h3>
            <div className={styles.serviceValue}>
              <p className={styles.serviceNote}>{t('footer.shareSub', 'Beoordeel ons op Trustpilot')}</p>
              {/* Trustpilot's own button: sized here, styled by them, and absent
                  altogether until the visitor has accepted the cookies it sets. */}
              <Trustpilot template="reviewCollector" height="48px" className={styles.trustCollector} showPlaceholder={false} />
            </div>
          </div>
        </div>
      </div>
      )}

      {legal && (
      <section className={styles.legal}>
        <div className={`${styles.wrap} ${styles.legalGrid}`}>
          {legalGroups.map((s) => <FooterGroup key={s.key} {...groupProps(s)} variant="legalCol" />)}
        </div>
      </section>
      )}

      {legal && (

      <div className={styles.closing}>
        <div className={`${styles.wrap} ${styles.closingGrid}`}>
          <div className={styles.brand}>
            <div className={styles.logo} onClick={() => navigate('/')}>
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={cmsLogoAlt || brandName}
                  className={styles.logoImg}
                  onError={(e) => { if (e.currentTarget.src !== BUNDLED_LOGO) e.currentTarget.src = BUNDLED_LOGO; }}
                />
              ) : (
                <span className={styles.logoText}>{brandName}</span>
              )}
            </div>
            {brandDesc ? <p className={styles.brandDesc}>{cmsText(brandDesc)}</p> : null}
          </div>

          <div className={styles.closingCentre}>
            <p className={styles.copy}>{copyright}</p>
            <div className={styles.bottomLinks}>
              {/* Dutch, like the rest of the site and like the CMS column above these. The
                  settings control has to be reachable from every page, which is why it lives
                  in the bottom bar rather than in a CMS column somebody could delete. */}
              <Link to={cookiePolicyUrl}>{t('footer.cookiePolicy', 'Cookiebeleid')}</Link>
              <button type="button" onClick={reopen}>{t('footer.cookieSettings', 'Cookie-instellingen')}</button>
            </div>
            {footer?.showLegal && footer?.legalText ? (
              <p className={styles.copy}>{footer.legalText}</p>
            ) : null}
          </div>

          {/* Social media icons from CMS → Footer → Social Media. Nothing renders
              until at least one link is filled in and switched on. */}
          <SocialLinks links={footer?.socialLinks} className={styles.social} linkClassName={styles.socialLink} />
        </div>
      </div>
      )}
    </footer>
  );
}
