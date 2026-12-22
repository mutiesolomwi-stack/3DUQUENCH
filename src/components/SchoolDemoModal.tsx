import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, X } from 'lucide-react';
import { iosSpringSheet } from '../lib/motion';

export type InquiryModel =
  | 'Free pilot tier'
  | 'School term subscription'
  | 'Per-student fee'
  | 'Commission on class fees';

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
}

const STORAGE_KEY = 'eduquench_school_inquiries';

export const SchoolDemoModal: React.FC<SchoolDemoModalProps> = ({
  open,
  defaultModel = 'School term subscription',
  onClose,
}) => {
  const [schoolName, setSchoolName] = useState('');
  const [contactName, setContactName] = useState('');
  const [role, setRole] = useState('Principal / Deputy');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [studentCount, setStudentCount] = useState('150–400');
  const [model, setModel] = useState<InquiryModel>(defaultModel);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SavedInquiry | null>(null);

  useEffect(() => {
    setModel(defaultModel);
  }, [defaultModel, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleClose = () => {
    setError(null);
    setSubmitted(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!schoolName.trim()) {
      setError('Please enter your school or programme name.');
      return;
    }
    if (!contactName.trim()) {
      setError('Please enter the contact person’s name.');
      return;
    }
    const cleanPhone = phone.replace(/\s+/g, '');
    if (!/^(?:\+254|254|0)[17]\d{8}$/.test(cleanPhone)) {
      setError('Please enter a valid Kenyan mobile number (e.g. +254712345678 or 0712345678).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }

    const record: SavedInquiry = {
      id: `inq-${Date.now()}`,
      schoolName: schoolName.trim(),
      contactName: contactName.trim(),
      role,
      phone: cleanPhone,
      email: email.trim(),
      studentCount,
      model,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    };

    try {
      const existingRaw = window.localStorage.getItem(STORAGE_KEY);
      const existing: SavedInquiry[] = existingRaw ? JSON.parse(existingRaw) : [];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...existing]));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }

    setSubmitted(record);
    setSchoolName('');
    setContactName('');
    setPhone('');
    setEmail('');
    setNotes('');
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
                  {submitted ? 'Demo request saved' : 'Book a school demo & pricing'}
                </h2>
              </div>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close demo request modal"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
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
                        ({submitted.model}, {submitted.studentCount} learners). You will hear back
                        via {submitted.email} or {submitted.phone} to schedule a Google Meet
                        walkthrough and Safaricom Daraja Paybill/Till onboarding checklist.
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
                  Share a few details about your school or holiday revision programme. We’ll tailor
                  term pricing in KES and walk through Daraja setup live.
                </p>

                <div className="grid gap-3.5 sm:grid-cols-2">
                  <label className="block sm:col-span-2">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      School or programme name
                    </span>
                    <input
                      type="text"
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="e.g. Starehe Horizon Academy"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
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
                      placeholder="e.g. Grace Mwangi"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Role
                    </span>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                    >
                      <option>Principal / Deputy</option>
                      <option>Bursar / Accountant</option>
                      <option>Teacher / HOD</option>
                      <option>IT / School Admin</option>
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
                      placeholder="+254712345678"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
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
                      placeholder="principal@school.ac.ke"
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Approx. learners
                    </span>
                    <select
                      value={studentCount}
                      onChange={(e) => setStudentCount(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                    >
                      <option>Under 50</option>
                      <option>50–150</option>
                      <option>150–400</option>
                      <option>400+</option>
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                      Preferred billing model
                    </span>
                    <select
                      value={model}
                      onChange={(e) => setModel(e.target.value as InquiryModel)}
                      className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                    >
                      <option value="Free pilot tier">Free pilot tier</option>
                      <option value="School term subscription">School term subscription</option>
                      <option value="Per-student fee">Per-student fee</option>
                      <option value="Commission on class fees">Commission on class fees</option>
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
                      placeholder="Current platform (Google Meet / Teams) or Paybill/Till status"
                      className="w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 py-2.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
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
                    className="inline-flex h-11 items-center rounded-full border border-[var(--tone-border)] px-5 text-[14px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-border-strong)] hover:text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="inline-flex h-11 items-center rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2"
                  >
                    Request walkthrough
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
