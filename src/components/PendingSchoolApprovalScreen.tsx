import React, { useState } from 'react';
import { Building2, Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import type { Organization, Profile } from '../types/eduquench';
import { formatDateShort } from '../lib/verification';

interface PendingSchoolApprovalScreenProps {
  organization: Organization;
  applicant: Profile | null;
  onRefresh: () => Promise<void>;
  onSignOut: () => void | Promise<void>;
}

export const PendingSchoolApprovalScreen: React.FC<PendingSchoolApprovalScreenProps> = ({
  organization,
  applicant,
  onRefresh,
  onSignOut,
}) => {
  const [checking, setChecking] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isDeclined = organization.status === 'suspended';

  const handleCheckStatus = async () => {
    setChecking(true);
    setFeedback(null);
    try {
      await onRefresh();
      setFeedback(
        isDeclined
          ? 'Still awaiting review. Contact support or your platform administrator.'
          : 'Status checked. Your application is still pending approval.'
      );
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl py-6 sm:py-10">
      <section className="tone-paper overflow-hidden">
        <div className="border-b border-[var(--tone-border)] px-6 py-6 sm:px-8">
          <div
            className={`inline-flex items-center gap-2 text-[13px] font-semibold ${
              isDeclined ? 'text-[var(--tone-danger)]' : 'text-[var(--tone-warning)]'
            }`}
          >
            {isDeclined ? (
              <ShieldAlert className="h-4 w-4" strokeWidth={1.85} />
            ) : (
              <Clock className="h-4 w-4" strokeWidth={1.85} />
            )}
            <span>
              {isDeclined
                ? 'School application declined / suspended'
                : 'School account pending approval'}
            </span>
          </div>

          <h1 className="font-greeting mt-2 text-[32px] leading-tight text-[var(--tone-ink)] sm:text-[38px]">
            {isDeclined
              ? 'Access is currently paused'
              : 'Your school application is under review'}
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--tone-ink-muted)]">
            {isDeclined
              ? `Your School Admin access for ${organization.name} is not active right now. Review the note below or contact the Eduquench System Admin.`
              : `Thank you for applying to register ${organization.name}. For school safety, new School Admin accounts must be approved by the System Admin before you can manage classes, teachers, students, or M-Pesa payments.`}
          </p>
        </div>

        <div className="space-y-5 px-6 py-6 sm:px-8">
          {isDeclined && organization.rejectionReason && (
            <div className="rounded-2xl border border-[var(--tone-danger)]/25 bg-[var(--tone-danger-soft)] p-4 text-[13.5px] text-[var(--tone-danger)]">
              <p className="font-semibold">Reviewer note</p>
              <p className="mt-0.5">{organization.rejectionReason}</p>
            </div>
          )}

          <div className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-5">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--tone-ink)]">
              <Building2 className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
              <span>Application summary</span>
            </div>
            <dl className="mt-3 grid gap-3 text-[13.5px] sm:grid-cols-2">
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">School name</dt>
                <dd className="font-medium text-[var(--tone-ink)]">{organization.name}</dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">County</dt>
                <dd className="font-medium text-[var(--tone-ink)]">{organization.county} County</dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Applicant</dt>
                <dd className="font-medium text-[var(--tone-ink)]">
                  {organization.applicantName || applicant?.fullName || 'School Admin Applicant'}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Contact</dt>
                <dd className="font-medium text-[var(--tone-ink)]">
                  {organization.applicantEmail || applicant?.email || '—'}
                  {(organization.applicantPhone || applicant?.phone)
                    ? ` · ${organization.applicantPhone || applicant?.phone}`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Submitted</dt>
                <dd className="tabular-nums font-medium text-[var(--tone-ink)]">
                  {formatDateShort(organization.createdAt)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Status</dt>
                <dd
                  className={`font-semibold capitalize ${
                    isDeclined ? 'text-[var(--tone-danger)]' : 'text-[var(--tone-warning)]'
                  }`}
                >
                  {isDeclined ? 'Declined / Suspended' : 'Pending approval'}
                </dd>
              </div>
            </dl>
          </div>

          {feedback && (
            <p className="text-[13px] font-medium text-[var(--tone-ink-muted)]">{feedback}</p>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={checking}
              onClick={() => void handleCheckStatus()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
            >
              <RefreshCw
                className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`}
                strokeWidth={1.8}
              />
              <span>{checking ? 'Checking…' : 'Check approval status'}</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--tone-border-strong)] px-5 text-[13.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.8} />
              <span>Sign out</span>
            </button>
          </div>
          <p className="text-[12px] text-[var(--tone-ink-subtle)]">
            This screen unlocks automatically as soon as your school account is approved.
          </p>
        </div>
      </section>
    </div>
  );
};
