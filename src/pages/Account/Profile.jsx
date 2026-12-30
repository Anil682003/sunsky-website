import { useTranslation } from 'react-i18next';
import { useMe } from '../../api';

const Field = ({ label, value }) => (
  <div style={s.field}>
    <div style={s.fieldLabel}>{label}</div>
    <div style={s.fieldValue}>{value || '—'}</div>
  </div>
);

export default function Profile() {
  const { t } = useTranslation('account');
  const { data: profile, loading, error } = useMe();

  if (loading) return <div className="route-loading" style={s.center}>{t('account:profile.loading', 'Loading profile…')}</div>;
  if (error)   return <div style={{ ...s.center, color: '#dc2626' }}>{error}</div>;
  if (!profile) return null;

  const cp = profile.customerProfile;
  const isPrivate = cp?.type === 'private';
  const isPro = cp?.type === 'professional';

  return (
    <div style={s.page}>
      <div style={s.header}>
        <div style={s.avatar}>{(profile.name || 'U')[0].toUpperCase()}</div>
        <div>
          <div style={s.name}>{profile.name}</div>
          <div style={s.email}>{profile.email}</div>
          <div style={s.roleBadge}>
            {isPro ? t('account:profile.role.professional', 'Professional Account') : t('account:profile.role.private', 'Private Account')}
          </div>
        </div>
      </div>

      {cp && (
        <div style={s.section}>
          <div style={s.sectionTitle}>
            {isPro ? t('account:profile.sectionTitle.company', 'Company Details') : t('account:profile.sectionTitle.personal', 'Personal Details')}
          </div>
          <div style={s.grid}>
            {isPrivate && (
              <>
                <Field label={t('account:profile.fields.firstName', 'First Name')} value={cp.firstName} />
                <Field label={t('account:profile.fields.lastName', 'Last Name')} value={cp.lastName} />
                <Field label={t('account:profile.fields.phone', 'Phone')} value={cp.phone} />
                <Field label={t('account:profile.fields.nationality', 'Nationality')} value={cp.nationality} />
                <Field label={t('account:profile.fields.dateOfBirth', 'Date of Birth')} value={cp.dateOfBirth} />
                <Field label={t('account:profile.fields.gender', 'Gender')} value={cp.gender} />
                <Field label={t('account:profile.fields.customerCode', 'Customer Code')} value={cp.customerCode} />
                <Field label={t('account:profile.fields.preferredLanguage', 'Preferred Language')} value={cp.preferredLanguage} />
              </>
            )}
            {isPro && (
              <>
                <Field label={t('account:profile.fields.tradingName', 'Trading Name')} value={cp.tradingName} />
                <Field label={t('account:profile.fields.legalName', 'Legal Name')} value={cp.legalName} />
                <Field label={t('account:profile.fields.vatNumber', 'VAT Number')} value={cp.vatNumber} />
                <Field label={t('account:profile.fields.industry', 'Industry')} value={cp.industry} />
                <Field label={t('account:profile.fields.website', 'Website')} value={cp.website} />
                <Field label={t('account:profile.fields.customerCode', 'Customer Code')} value={cp.customerCode} />
                <Field label={t('account:profile.fields.contactPerson', 'Contact Person')} value={`${cp.primaryContactFirstName || ''} ${cp.primaryContactLastName || ''}`.trim()} />
                <Field label={t('account:profile.fields.contactPhone', 'Contact Phone')} value={cp.primaryContactPhone} />
              </>
            )}
          </div>
        </div>
      )}

      {cp && (
        <div style={s.section}>
          <div style={s.sectionTitle}>{t('account:profile.sectionTitle.address', 'Address')}</div>
          <div style={s.grid}>
            <Field label={t('account:profile.fields.street', 'Street')} value={[cp.street, cp.houseNumber].filter(Boolean).join(' ')} />
            <Field label={t('account:profile.fields.city', 'City')} value={cp.city} />
            <Field label={t('account:profile.fields.postalCode', 'Postal Code')} value={cp.postalCode} />
            <Field label={t('account:profile.fields.country', 'Country')} value={cp.country} />
          </div>
        </div>
      )}
    </div>
  );
}

const s = {
  /* top padding clears the fixed navbar (~74px) + breathing room */
  page:         { padding: '104px 24px 72px', maxWidth: 760, margin: '0 auto' },
  center:       { textAlign: 'center', padding: '140px 0 60px', color: '#64748b', fontSize: 'var(--fs-body)' },
  header:       { display: 'flex', alignItems: 'center', gap: 20, marginBottom: 32, padding: '20px 24px', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12 },
  avatar:       { width: 56, height: 56, borderRadius: '50%', background: 'linear-gradient(135deg,#f5a51e,#f97316)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 'var(--fs-section)', fontWeight: 700, flexShrink: 0 },
  name:         { fontSize: 'var(--fs-card-title)', fontWeight: 'var(--fw-card-title)', color: '#0f172a', marginBottom: 2 },
  email:        { fontSize: 'var(--fs-small)', color: '#64748b', marginBottom: 6 },
  roleBadge:    { display: 'inline-block', padding: '2px 10px', background: '#eff6ff', color: '#2563eb', borderRadius: 20, fontSize: 'var(--fs-micro)', fontWeight: 700 },
  section:      { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '20px 24px', marginBottom: 16 },
  sectionTitle: { fontSize: 'var(--fs-small)', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 16 },
  grid:         { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '14px 24px' },
  field:        { display: 'flex', flexDirection: 'column', gap: 3 },
  fieldLabel:   { fontSize: 'var(--fs-micro)', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5 },
  fieldValue:   { fontSize: 'var(--fs-body)', fontWeight: 'var(--fw-body)', color: '#1e293b' },
};
