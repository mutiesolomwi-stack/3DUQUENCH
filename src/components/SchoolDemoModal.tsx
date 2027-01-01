import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import { iosSpringSheet } from '../lib/motion';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  DEMO_ROLES,
  INQUIRY_MODELS,
  STUDENT_COUNT_BANDS,
  schoolDemoRequestSchema,
} from '../lib/schemas/demoRequests';

export type InquiryModel = (typeof INQUIRY_MODELS)[number];

interface SchoolDemoModalProps {
  open: boolean;
  defaultModel?: InquiryModel;
  onClose: () => void;
}

interface SavedInquiry {
  id: string;
  schoolName: string;
  contactName: string;
  role: string;
  phone: string;
  email: string;
  studentCount: string;
  model: InquiryModel;
  notes: string;
  createdAt: string;
  adminNotified: boolean;
  emailSent: boolean;
  deliveryMode: 'server' | 'rpc' | 'local';
}

const STORAGE_KEY = 'eduquench_school_inquiries';

function saveLocalInquiryBackup(record: SavedInquiry) {
  try {
    const existingRaw = window.localStorage.getItem(STORAGE_KEY);
    const existing: SavedInquiry[] = existingRaw ? JSON.parse(existingRaw) : [];
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...existing].slice(0, 50)));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export const SchoolDemoModal: React.FC<SchoolDemoModalProps> = ({
  open,
  defaultModel = 'School term subscription',
  onClose,
}) => {
  const [schoolName, setSchoolName] = useState('');
  const [contactName, setContactName] = useState('');
  const [role, setRole] = useState<string>(DEMO_ROLES[0]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [studentCount, setStudentCount] = useState<string>(STUDENT_COUNT_BANDS[2]);
  const [model, setModel] = useState<InquiryModel>(defaultModel);
  const [notes, setNotes] = useState('');
  const [website, setWebsite] = useState(''); // Honeypot
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SavedInquiry | null>(null);

  useEffect(() => {
    setModel(defaultModel);
  }, [defaultModel, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, submitting]);

  const handleClose = () => {
    if (submitting) return;
    setError(null);
    setSubmitted(null);
    onClose();
  };

  const resetForm = () => {
    setSchoolName('');
    setContactName('');
    setPhone('');
    setEmail('');
    setNotes('');
    setWebsite('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);

    const parsed = schoolDemoRequestSchema.safeParse({
      schoolName,
      contactName,
      role,
      phone,
      email,
      studentCount,
      model,
      notes,
      website,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please check your booking details.');
      return;
    }

    const payload = parsed.data;
    setSubmitting(true);

    try {
      // 1. Primary path: server API route (rate-limited, saves booking, notifies all System Admins + optional email)
      let apiHandled = false;
      try {
        const res = await fetch('/api/demo-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const json = (await res.json()) as {
            ok?: boolean;
            id?: string;
            createdAt?: string;
            notifiedCount?: number;
            emailSent?: boolean;
            code?: string;
            message?: string;
          };

          if (res.ok && json.ok) {
            const record: SavedInquiry = {
              id: json.id || `inq-${Date.now()}`,
              schoolName: payload.schoolName,
              contactName: payload.contactName,
              role: payload.role,
              phone: payload.phone,
              email: payload.email,
              studentCount: payload.studentCount,
              model: payload.model,
              notes: payload.notes,
              createdAt: json.createdAt || new Date().toISOString(),
              adminNotified: (json.notifiedCount ?? 0) > 0,
              emailSent: Boolean(json.emailSent),
              deliveryMode: 'server',
            };
            saveLocalInquiryBackup(record);
            setSubmitted(record);
            resetForm();
            apiHandled = true;
          } else if (res.status === 400 || res.status === 429) {
            setError(json.message || 'Please check your booking details and try again.');
            apiHandled = true;
          } else if (json.code !== 'service_role_missing' && res.status !== 404) {
            // Try RPC fallback if backend table/service-role isn't ready; otherwise surface error
            console.warn('Demo API route returned non-ok status:', res.status, json.message);
          }
        }
      } catch {
        // Network or static preview without Node API route — fall through to Supabase RPC
      }

      if (apiHandled) return;

      // 2. Fallback path: direct Supabase SECURITY DEFINER RPC (persists booking & notifies System Admins)
      if (supabase && isSupabaseConfigured()) {
        const { data, error: rpcErr } = await supabase.rpc('submit_school_demo_request', {
          p_school_name: payload.schoolName,
          p_contact_name: payload.contactName,
          p_contact_role: payload.role,
          p_phone: payload.phone,
          p_email: payload.email,
          p_student_count: payload.studentCount,
          p_billing_model: payload.model,
          p_notes: payload.notes || null,
        });

        if (rpcErr) {
          setError(
            rpcErr.message.includes('submit_school_demo_request')
              ? 'Demo booking service is being updated. Please try again shortly.'
              : rpcErr.message
          );
          return;
        }

        const result = (data || {}) as {
          id?: string;
          created_at?: string;
          notified_count?: number;
        };

        const record: SavedInquiry = {
          id: result.id || `inq-${Date.now()}`,
          schoolName: payload.schoolName,
          contactName: payload.contactName,
          role: payload.role,
          phone: payload.phone,
          email: payload.email,
          studentCount: payload.studentCount,
          model: payload.model,
          notes: payload.notes,
          createdAt: result.created_at || new Date().toISOString(),
          adminNotified: (result.notified_count ?? 0) > 0,
          emailSent: false,
          deliveryMode: 'rpc',
        };
        saveLocalInquiryBackup(record);
        setSubmitted(record);
        resetForm();
        return;
      }

      // 3. Offline / local-only preview fallback (when Supabase is not configured)
      const record: SavedInquiry = {
        id: `inq-${Date.now()}`,
        schoolName: payload.schoolName,
        contactName: payload.contactName,
        role: payload.role,
        phone: payload.phone,
        email: payload.email,
        studentCount: payload.studentCount,
        model: payload.model,
        notes: payload.notes,
        createdAt: new Date().toISOString(),
        adminNotified: false,
        emailSent: false,
        deliveryMode: 'local',
      };
      saveLocalInquiryBackup(record);
      window.dispatchEvent(new CustomEvent('eduquench:demo-request-created', { detail: record }));
      setSubmitted(record);
      resetForm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={handleClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="school-demo-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            className="tone-paper relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto p-6 sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                  For Kenyan secondary schools
                </p>
                <h2
                  id="school-demo-title"
                  className="mt-1 text-[22px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                >
                  {submitted ? 'Demo request sent' : 'Book a school demo & pricing'}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={submitting}
                aria-label="Close demo request modal"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] disabled:opacity-50"
              >
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </div>

            {submitted ? (
              <div className="mt-5">
                <div className="rounded-[18px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2
                      className="mt-0.5 h-5 w-5 shrink-0 text-[var(--tone-success)]"
                      strokeWidth={1.8}
                    />
                    <div>
                      <p className="text-[15px] font-semibold text-[var(--tone-ink)]">
                        Thank you, {submitted.contactName}.
                      </p>
                      <p className="mt-1.5 text-[14px] leading-[1.55] text-[var(--tone-ink-muted)]">
                        We saved your walkthrough request for{' '}
                        <strong className="font-medium text-[var(--tone-ink)]">
                          {submitted.schoolName}
                        </strong>{' '}
                        ({submitted.model}, {submitted.studentCount} learners).{' '}
                        {submitted.deliveryMode !== 'local'
                          ? submitted.adminNotified
                            ? 'Our System Admin team has been notified immediately and will reach out via '
                            : 'Your booking is now in the System Admin queue and our team will reach out via '
                          : 'Your booking has been saved locally and queued for review. We will contact you via '}
                        {submitted.email} or {submitted.phone} to schedule a Google Meet walkthrough
                        and Safaricom Daraja Paybill/Till onboarding checklist.
                      </p>
                      <p className="mt-3 text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                        Reference:{' '}
                        <span className="font-mono-code text-[var(--tone-accent)]">
                          {submitted.id.slice(0, 8).toUpperCase()}
                        </span>
                        {submitted.emailSent ? ' · Email alert sent to System Admin' : ''}
                      </p>
                    </div>
                  </div>
                </div>
                <div className="mt-5 flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex h-11 items-center rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
                <p className="text-[14px] leading-[1.55] text-[var(--tone-ink-muted)]">
                  Share a few details about your school or holiday revision programme. We’ll notify
                  our System Admin team right away to schedule your walkthrough and tailor term
                  pricing in KES.
                </p>

                {/* Invisible honeypot field against automated spam */}
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
                />

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      School or programme name
                    </span>
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      disabled={submitting}
                      placeholder="e.g. Starehe Horizon Academy"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Your name
                    </span>
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      disabled={submitting}
                      placeholder="e.g. Grace Mwangi"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Role
                    </span>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      disabled={submitting}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    >
                      {DEMO_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Phone (+254)
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      disabled={submitting}
                      placeholder="+254712345678"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Email address
                    </span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                      placeholder="principal@school.ac.ke"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Approx. learners
                    </span>
                    <select
                      value={studentCount}
                      onChange={(e) => setStudentCount(e.target.value)}
                      disabled={submitting}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    >
                      {STUDENT_COUNT_BANDS.map((band) => (
                        <option key={band} value={band}>
                          {band}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Preferred billing model
                    </span>
                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value as InquiryModel)}
                      disabled={submitting}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    >
                      {INQUIRY_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Notes <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                    </span>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      disabled={submitting}
                      placeholder="Current platform (Google Meet / Teams) or Paybill/Till status"
                      className="w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 py-2.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 disabled:opacity-60 sm:text-[14px]"
                    />
                  </label>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl bg-[var(--tone-danger-soft)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--tone-danger)]"
                  >
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={submitting}
                    className="inline-flex h-11 items-center rounded-full border border-[var(--tone-border)] px-5 text-[14px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-border-strong)] hover:text-[var(--tone-ink)] disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2 disabled:opacity-70"
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>{submitting ? 'Sending request…' : 'Request walkthrough'}</span>
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
