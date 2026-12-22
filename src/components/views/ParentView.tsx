import React from 'react';
import { ShieldCheck } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { StatusBadge } from '../StatusBadge';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';

export const ParentView: React.FC = () => {
  const { state, currentUser } = useEduquench();

  const childIds =
    currentUser?.linkedChildIds && currentUser.linkedChildIds.length > 0
      ? currentUser.linkedChildIds
      : ['usr-student-1'];

  const linkedChildren = state.profiles.filter((p) => childIds.includes(p.id));

  return (
    <div className="space-y-8">
      <div>
        <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
          Parent / guardian read-only view · Verified relationship
        </p>
        <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
          Your child’s attendance &amp; receipts
        </h1>
      </div>

      {linkedChildren.map((child) => {
        const records = state.attendance.filter((r) => r.studentId === child.id);
        const payments = state.payments.filter((p) => p.studentId === child.id);
        const verified = records.filter((r) =>
          ['verified_present', 'excused', 'overridden'].includes(r.status)
        ).length;
        const pct = records.length ? Math.round((verified / records.length) * 100) : 0;

        return (
          <section key={child.id} className="space-y-5">
            <div className="tone-paper flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-mono-code text-[12px] text-[var(--tone-accent)]">
                  {child.admissionNo} · Starehe Horizon Academy
                </p>
                <h2 className="mt-1 text-[24px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                  {child.fullName}
                </h2>
                <p className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-[var(--tone-ink-muted)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--tone-success)]" strokeWidth={1.7} />
                  <span>
                    Guardian consent recorded{' '}
                    {child.guardianConsentAt ? formatDateShort(child.guardianConsentAt) : 'on file'}
                  </span>
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Attendance rate</p>
                <p className="tabular-nums text-[38px] font-semibold leading-none text-[var(--tone-ink)]">
                  {pct}%
                </p>
                <p className="tabular-nums mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
                  {verified} of {records.length} sessions verified
                </p>
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-12">
              <div className="tone-paper overflow-hidden lg:col-span-7">
                <div className="border-b border-[var(--tone-border)] px-5 py-4">
                  <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                    Recent sessions
                  </h3>
                </div>
                <div className="divide-y divide-[var(--tone-border)]">
                  {records.map((rec) => {
                    const ses = state.sessions.find((s) => s.id === rec.sessionId);
                    return (
                      <div
                        key={rec.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-[13.5px]"
                      >
                        <div>
                          <p className="font-medium text-[var(--tone-ink)]">
                            {ses?.title || rec.sessionId}
                          </p>
                          <p className="tabular-nums text-[12.5px] text-[var(--tone-ink-subtle)]">
                            {rec.minutesPresent} min present ·{' '}
                            {rec.joinedAt ? formatEAT(rec.joinedAt, true) : 'Not joined'}
                          </p>
                        </div>
                        <StatusBadge status={rec.status} compact />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="tone-paper overflow-hidden lg:col-span-5">
                <div className="border-b border-[var(--tone-border)] px-5 py-4">
                  <h3 className="text-[16px] font-semibold text-[var(--tone-ink)]">
                    M-Pesa payments &amp; receipts
                  </h3>
                </div>
                <div className="divide-y divide-[var(--tone-border)]">
                  {payments.length === 0 ? (
                    <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                      No payment records found for {child.fullName}.
                    </p>
                  ) : (
                    payments.map((pay) => (
                      <div key={pay.id} className="px-5 py-3.5 text-[13.5px]">
                        <div className="flex items-center justify-between">
                          <span className="font-medium text-[var(--tone-ink)]">
                            {formatKES(pay.amountKES)}
                          </span>
                          <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
                            {pay.mpesaReceipt}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                          {pay.classTitle} · {formatDateShort(pay.createdAt)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
};
