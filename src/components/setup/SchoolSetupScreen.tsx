import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Building2, CheckCircle2, Plus, X } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { schoolSetupSchema } from '../../lib/schemas/setup';
import { iosSpringSheet } from '../../lib/motion';

interface SchoolSetupScreenProps {
  onOpenClasses: () => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

const KENYAN_COUNTIES = [
  'Nairobi',
  'Mombasa',
  'Kisumu',
  'Nakuru',
  'Kiambu',
  'Uasin Gishu',
  'Machakos',
  'Kajiado',
  'Meru',
  'Nyeri',
  'Kakamega',
  'Kilifi',
  'Bungoma',
  'Kisii',
];

type FieldErrors = Partial<Record<'name' | 'county' | 'shortCode' | 'brandLabel' | 'logoUrl', string>>;

function mapZodErrors(issues: { path: PropertyKey[]; message: string }[]): FieldErrors {
  const errs: FieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '') as keyof FieldErrors;
    if (key && !errs[key]) errs[key] = issue.message;
  }
  return errs;
}

export const SchoolSetupScreen: React.FC<SchoolSetupScreenProps> = ({
  onOpenClasses,
  onNotify,
}) => {
  const { state, session, currentUser, switchActiveOrg, createSchool, updateSchool } =
    useEduquench();

  const isSystemAdmin =
    session?.activeRole === 'system_admin' ||
    Boolean(currentUser?.roles.some((r) => r.role === 'system_admin'));
  const isSchoolAdmin = session?.activeRole === 'school_admin' || isSystemAdmin;
  const canCreateSchool = isSystemAdmin || state.organizations.length === 0;

  const activeOrg =
    state.organizations.find((o) => o.id === session?.activeOrgId) ?? state.organizations[0];

  const [editName, setEditName] = useState(activeOrg?.name ?? '');
  const [editCounty, setEditCounty] = useState(activeOrg?.county ?? 'Nairobi');
  const [editShortCode, setEditShortCode] = useState(activeOrg?.shortCode ?? '');
  const [editShortCodeType, setEditShortCodeType] = useState<'Paybill' | 'Till'>(
    activeOrg?.shortCodeType ?? 'Paybill'
  );
  const [editBrandLabel, setEditBrandLabel] = useState(activeOrg?.brandLabel ?? '');
  const [editLogoUrl, setEditLogoUrl] = useState(activeOrg?.logoUrl ?? '');
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [savingEdit, setSavingEdit] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCounty, setNewCounty] = useState('Nairobi');
  const [newShortCode, setNewShortCode] = useState('');
  const [newShortCodeType, setNewShortCodeType] = useState<'Paybill' | 'Till'>('Paybill');
  const [newBrandLabel, setNewBrandLabel] = useState('');
  const [newLogoUrl, setNewLogoUrl] = useState('');
  const [createErrors, setCreateErrors] = useState<FieldErrors>({});
  const [savingCreate, setSavingCreate] = useState(false);

  useEffect(() => {
    if (!activeOrg) return;
    setEditName(activeOrg.name);
    setEditCounty(activeOrg.county);
    setEditShortCode(activeOrg.shortCode);
    setEditShortCodeType(activeOrg.shortCodeType);
    setEditBrandLabel(activeOrg.brandLabel);
    setEditLogoUrl(activeOrg.logoUrl ?? '');
    setEditErrors({});
  }, [activeOrg]);

  useEffect(() => {
    if (!createOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [createOpen]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    setEditErrors({});

    const parsed = schoolSetupSchema.safeParse({
      name: editName,
      county: editCounty,
      shortCode: editShortCode,
      shortCodeType: editShortCodeType,
      brandLabel: editBrandLabel,
      logoUrl: editLogoUrl,
    });

    if (!parsed.success) {
      setEditErrors(mapZodErrors(parsed.error.issues));
      return;
    }

    setSavingEdit(true);
    const res = await updateSchool(activeOrg.id, parsed.data);
    setSavingEdit(false);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateErrors({});

    const parsed = schoolSetupSchema.safeParse({
      name: newName,
      county: newCounty,
      shortCode: newShortCode,
      shortCodeType: newShortCodeType,
      brandLabel: newBrandLabel,
      logoUrl: newLogoUrl,
    });

    if (!parsed.success) {
      setCreateErrors(mapZodErrors(parsed.error.issues));
      return;
    }

    setSavingCreate(true);
    const res = await createSchool(parsed.data);
    setSavingCreate(false);
    if (res.ok) {
      setCreateOpen(false);
      setNewName('');
      setNewShortCode('');
      setNewBrandLabel('');
      setNewLogoUrl('');
      onNotify('success', res.message);
    } else {
      onNotify('error', res.message);
    }
  };

  const orgClassCount = activeOrg
    ? state.classes.filter((c) => c.orgId === activeOrg.id && !c.archivedAt).length
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            Organization setup · Multi-tenant root
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[42px]">
            School profile &amp; M-Pesa shortcode
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canCreateSchool && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
            >
              <Plus className="h-4 w-4" strokeWidth={1.9} />
              <span>Create school</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenClasses}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
          >
            <span>Manage classes ({orgClassCount})</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {/* Multi-school switcher (visible to System Admin or when multiple orgs exist) */}
      {isSystemAdmin && state.organizations.length > 1 && (
        <section className="tone-paper p-5">
          <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
            Active school context (System Admin)
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {state.organizations.map((org) => {
              const active = org.id === activeOrg?.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => switchActiveOrg(org.id)}
                  className={`inline-flex h-9 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
                    active
                      ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                      : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)]'
                  }`}
                >
                  <span>{org.name}</span>
                  <span className="text-[11.5px] opacity-75">· {org.status}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Active school details / form */}
      {!activeOrg ? (
        <section className="tone-paper flex flex-col items-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <Building2 className="h-6 w-6" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 text-[19px] font-semibold text-[var(--tone-ink)]">
            No school yet
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] text-[var(--tone-ink-muted)]">
            Create your first school organization to set up Paybill or Till details, classes, and
            live lesson schedules. You will become School Admin automatically.
          </p>
          {canCreateSchool && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.9} />
              <span>Create your first school</span>
            </button>
          )}
        </section>
      ) : (
        <section className="tone-paper p-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--tone-border)] pb-5">
            <div className="flex items-center gap-3.5">
              {activeOrg.logoUrl ? (
                <img
                  src={activeOrg.logoUrl}
                  alt={activeOrg.name}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-xl border border-[var(--tone-border)] object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
                  <Building2 className="h-6 w-6" strokeWidth={1.6} />
                </div>
              )}
              <div>
                <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-[var(--tone-ink)]">
                  {activeOrg.name}
                </h2>
                <p className="mt-0.5 text-[13px] text-[var(--tone-ink-subtle)]">
                  {activeOrg.county} · {activeOrg.shortCodeType}{' '}
                  <span className="font-mono-code text-[var(--tone-ink)]">{activeOrg.shortCode}</span>{' '}
                  · <span className="capitalize">{activeOrg.status}</span>
                </p>
              </div>
            </div>

            <span className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--tone-success)]">
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.8} />
              <span>All times in EAT (Africa/Nairobi)</span>
            </span>
          </div>

          <form onSubmit={(e) => void handleSaveOrg(e)} noValidate className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  School name
                </span>
                <input
                  type="text"
                  value={editName}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditName(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {editErrors.name && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {editErrors.name}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  M-Pesa short code
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={editShortCode}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditShortCode(e.target.value)}
                  placeholder="e.g. 522533"
                  className="font-mono-code tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {editErrors.shortCode && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {editErrors.shortCode}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Short code type
                </span>
                <select
                  value={editShortCodeType}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditShortCodeType(e.target.value as 'Paybill' | 'Till')}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                >
                  <option value="Paybill">Paybill</option>
                  <option value="Till">Till (Buy Goods)</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  County
                </span>
                <select
                  value={editCounty}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditCounty(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                >
                  {KENYAN_COUNTIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                {editErrors.county && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {editErrors.county}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Display label <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                </span>
                <input
                  type="text"
                  value={editBrandLabel}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditBrandLabel(e.target.value)}
                  placeholder="Short name on receipts"
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {editErrors.brandLabel && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {editErrors.brandLabel}
                  </span>
                )}
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Logo URL <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                </span>
                <input
                  type="url"
                  value={editLogoUrl}
                  disabled={!isSchoolAdmin}
                  onChange={(e) => setEditLogoUrl(e.target.value)}
                  placeholder="https://school.ac.ke/logo.png"
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] disabled:opacity-65 focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {editErrors.logoUrl && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {editErrors.logoUrl}
                  </span>
                )}
              </label>
            </div>

            {isSchoolAdmin ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--tone-border)] pt-5">
                <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                  {canCreateSchool
                    ? 'System Admins can create additional schools and assign initial admins.'
                    : 'Contact a System Admin to register an additional school.'}
                </p>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="inline-flex h-11 items-center rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
                >
                  {savingEdit ? 'Saving…' : 'Save school details'}
                </button>
              </div>
            ) : (
              <p className="border-t border-[var(--tone-border)] pt-4 text-[13px] text-[var(--tone-ink-subtle)]">
                Read-only view for teachers. Ask your School Admin to update organization settings.
              </p>
            )}
          </form>
        </section>
      )}

      {/* Create School Modal */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCreateOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-school-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.form
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleCreateSchool(e)}
              noValidate
              className="tone-paper max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    New organization
                  </p>
                  <h2
                    id="create-school-title"
                    className="mt-0.5 text-[21px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                  >
                    Create a school
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  aria-label="Close modal"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    School name
                  </span>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Nakuru Girls High School"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.name && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.name}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    M-Pesa short code
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={newShortCode}
                    onChange={(e) => setNewShortCode(e.target.value)}
                    placeholder="e.g. 600123"
                    className="font-mono-code tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.shortCode && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.shortCode}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Short code type
                  </span>
                  <select
                    value={newShortCodeType}
                    onChange={(e) => setNewShortCodeType(e.target.value as 'Paybill' | 'Till')}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    <option value="Paybill">Paybill</option>
                    <option value="Till">Till (Buy Goods)</option>
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    County
                  </span>
                  <select
                    value={newCounty}
                    onChange={(e) => setNewCounty(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    {KENYAN_COUNTIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Short brand label <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="text"
                    value={newBrandLabel}
                    onChange={(e) => setNewBrandLabel(e.target.value)}
                    placeholder="e.g. Nakuru Girls"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Logo URL <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="url"
                    value={newLogoUrl}
                    onChange={(e) => setNewLogoUrl(e.target.value)}
                    placeholder="https://school.ac.ke/logo.png"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {createErrors.logoUrl && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {createErrors.logoUrl}
                    </span>
                  )}
                </label>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCreate}
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  {savingCreate ? 'Creating…' : 'Create school'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
