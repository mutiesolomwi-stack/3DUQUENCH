import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Loader2,
  School,
  ShieldCheck,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useEduquench, type InvitationPreview } from '../store/useEduquenchStore';
import { invitationRequestSchema } from '../lib/schemas/invitations';
import { formatEAT } from '../lib/verification';

interface InviteLandingPageProps {
  token: string;
  onBack: () => void;
}

type FieldErrors = Partial<Record<'fullName' | 'phone' | 'email' | 'admissionNo', string>>;

const INVALID_COPY: Record<
  NonNullable<InvitationPreview['reason']>,
  { title: string; body: string }
> = {
  not_found: {
    title: 'Invitation link not found',
    body: 'This invitation link is invalid or mistyped. Ask your teacher or school administrator for a fresh link.',
  },
  revoked: {
    title: 'Invitation link revoked',
    body: 'Your teacher or School Admin closed this invitation link. Request a new one to submit your join request.',
  },
  expired: {
    title: 'Invitation link expired',
    body: 'This invitation link has passed its expiry date. Ask your teacher to generate a new invitation link.',
  },
  max_uses_reached: {
    title: 'Maximum requests reached',
    body: 'This invitation link has reached its allowed number of uses. Contact your teacher for a new link.',
  },
  class_unavailable: {
    title: 'Class unavailable',
    body: 'This class is currently archived or no longer accepting new join requests.',
  },
};

export const InviteLandingPage: React.FC<InviteLandingPageProps> = ({ token, onBack }) => {
  const { validateInvitationToken, submitInvitationRequest } = useEduquench();

  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+254');
  const [email, setEmail] = useState('');
  const [admissionNo, setAdmissionNo] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{ message: string; studentName: string } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void validateInvitationToken(token).then((result) => {
      if (!active) return;
      setPreview(result);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [token, validateInvitationToken]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setSubmitError(null);

    const parsed = invitationRequestSchema.safeParse({
      fullName,
      phone,
      email: email.trim() || undefined,
      admissionNo,
    });

    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '') as keyof FieldErrors;
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    setSubmitting(true);
    const res = await submitInvitationRequest(token, parsed.data);
    setSubmitting(false);

    if (!res.ok) {
      setSubmitError(res.message);
      return;
    }

    setSubmitted({
      message: res.message,
      studentName: parsed.data.fullName,
    });
  };

  return (
    <div className="min-h-dvh bg-[var(--tone-canvas)] px-4 py-8 text-[var(--tone-ink)] sm:px-6 sm:py-12">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BrandLogo size={28} />
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
              Eduquench
            </span>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>Back</span>
          </button>
        </div>

        {loading ? (
          <section className="tone-paper flex flex-col items-center px-6 py-16 text-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--tone-accent)]" strokeWidth={1.8} />
            <p className="mt-3 text-[14px] text-[var(--tone-ink-muted)]">
              Checking invitation link…
            </p>
          </section>
        ) : !preview || !preview.valid ? (
          <section className="tone-paper flex flex-col items-center px-6 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]">
              <AlertCircle className="h-6 w-6" strokeWidth={1.7} />
            </div>
            <h1 className="mt-4 text-[22px] font-semibold text-[var(--tone-ink)]">
              {INVALID_COPY[preview?.reason || 'not_found'].title}
            </h1>
            <p className="mt-2 max-w-sm text-[14.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
              {INVALID_COPY[preview?.reason || 'not_found'].body}
            </p>
            <button
              type="button"
              onClick={onBack}
              className="mt-6 h-11 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              Return to Eduquench
            </button>
          </section>
        ) : submitted ? (
          <section className="tone-paper p-6 text-center sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-success-soft)] text-[var(--tone-success)]">
              <CheckCircle2 className="h-6 w-6" strokeWidth={1.8} />
            </div>
            <h1 className="font-greeting mt-4 text-[32px] leading-tight text-[var(--tone-ink)]">
              Request received, {submitted.studentName.split(' ')[0]}
            </h1>
            <p className="mt-2.5 text-[14.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
              {submitted.message}
            </p>

            <div className="mt-6 rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/55 p-4 text-left text-[13.5px]">
              <p className="font-semibold text-[var(--tone-ink)]">What happens next</p>
              <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-[var(--tone-ink-muted)]">
                <li>Your teacher or School Admin reviews your admission number and phone.</li>
                <li>Once approved, M-Pesa payment unlocks for this class.</li>
                <li>After payment confirmation, you receive your personal class join link.</li>
              </ol>
            </div>

            <button
              type="button"
              onClick={onBack}
              className="mt-6 h-11 w-full rounded-full bg-[var(--tone-accent)] text-[14px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              Done
            </button>
          </section>
        ) : (
          <section className="tone-paper overflow-hidden">
            {/* Class summary banner */}
            <div className="border-b border-[var(--tone-border)] bg-[var(--tone-accent-wash)] p-6">
              <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-accent)]">
                <School className="h-4 w-4" strokeWidth={1.7} />
                <span>{preview.schoolName}</span>
              </p>
              <h1 className="font-greeting mt-1.5 text-[30px] leading-tight text-[var(--tone-ink)] sm:text-[34px]">
                {preview.classTitle}
              </h1>
              <p className="mt-1 text-[14px] text-[var(--tone-ink-muted)]">
                {preview.academicLevel} · {preview.subject}
              </p>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                {preview.scheduleSummary && (
                  <span className="inline-flex items-center gap-1">
                    <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.6} />
                    <span>{preview.scheduleSummary}</span>
                  </span>
                )}
                {preview.expiresAt && (
                  <span>Link valid until {formatEAT(preview.expiresAt, true)}</span>
                )}
              </div>
            </div>

            {/* Request form */}
            <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4 p-6">
              <div className="flex items-start gap-2.5 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 p-3 text-[13px] text-[var(--tone-ink-muted)]">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
                <span>
                  Requesting does not charge you yet. Your teacher must approve your enrollment
                  before M-Pesa payment opens.
                </span>
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-[var(--tone-danger)]/25 bg-[var(--tone-danger-soft)] p-3 text-[13px] font-medium text-[var(--tone-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
                  <span>{submitError}</span>
                </div>
              )}

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Full name
                </span>
                <input
                  type="text"
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Achieng Odhiambo"
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {errors.fullName && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {errors.fullName}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Phone number (+254)
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+254712345678"
                  className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {errors.phone && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {errors.phone}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Admission number
                </span>
                <input
                  type="text"
                  value={admissionNo}
                  onChange={(e) => setAdmissionNo(e.target.value.toUpperCase())}
                  placeholder="e.g. ADM-1098"
                  className="font-mono-code h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base uppercase text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {errors.admissionNo && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {errors.admissionNo}
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                  Email <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                </span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="student@school.ac.ke"
                  className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                />
                {errors.email && (
                  <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                    {errors.email}
                  </span>
                )}
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="mt-2 inline-flex h-12 w-full items-center justify-center rounded-full bg-[var(--tone-accent)] text-[14.5px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
              >
                {submitting ? 'Submitting request…' : 'Request to join class'}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
};
