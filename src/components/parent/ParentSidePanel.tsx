import React from 'react';
import {
  Bell,
  ChevronRight,
  Clock,
  Receipt,
  RefreshCw,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { EffectiveStatusBadge } from '../StatusBadge';
import { formatDateShort, formatEAT, formatKES } from '../../lib/verification';
import { getAttendanceStatusDetails } from '../../lib/attendance/effectiveStatus';
import type {
  AttendanceOverride,
  AttendanceRecord,
  ClassCourse,
  ClassSession,
  NotificationItem,
  PaymentRecord,
} from '../../types/eduquench';

interface ParentSidePanelProps {
  studentName: string;
  records: AttendanceRecord[];
  payments: PaymentRecord[];
  notifications: NotificationItem[];
  classes: ClassCourse[];
  sessions: ClassSession[];
  overrides: AttendanceOverride[];
  unpaidCount: number;
  refreshing: boolean;
  onSelectAttendance: (record: AttendanceRecord) => void;
  onSelectReceipt: (payment: PaymentRecord) => void;
  onEnrollStudent: () => void;
  onPayFees: () => void;
  onRefresh: () => void;
  onOpenCatalog: () => void;
}

export const ParentSidePanel: React.FC<ParentSidePanelProps> = ({
  studentName,
  records,
  payments,
  notifications,
  classes,
  sessions,
  overrides,
  unpaidCount,
  refreshing,
  onSelectAttendance,
  onSelectReceipt,
  onEnrollStudent,
  onPayFees,
  onRefresh,
  onOpenCatalog,
}) => {
  const recentRecords = records.slice(0, 4);
  const recentPayments = [...payments]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4);
  const recentAlerts = [...notifications]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Attendance Summary (Recent Sessions) */}
      <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              Attendance summary
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
              Recent verified logs for {studentName}
            </p>
          </div>
          <Clock className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]" strokeWidth={1.7} />
        </div>

        {recentRecords.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-5 text-center text-[12.5px] text-[var(--tone-ink-subtle)]">
            No sessions recorded for {studentName} yet.
          </p>
        ) : (
          <ul className="mt-3.5 divide-y divide-[var(--tone-border)] border-t border-[var(--tone-border)]">
            {recentRecords.map((rec) => {
              const ses = sessions.find((s) => s.id === rec.sessionId);
              const cls = classes.find((c) => c.id === rec.classId);
              const details = getAttendanceStatusDetails(rec, overrides);
              return (
                <li key={rec.id}>
                  <button
                    type="button"
                    onClick={() => onSelectAttendance(rec)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[var(--tone-paper-muted)]/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[var(--tone-ink)]">
                        {ses?.title || cls?.title || 'Lesson session'}
                      </p>
                      <p className="tabular-nums mt-0.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
                        {rec.joinedAt ? formatEAT(rec.joinedAt, true) : 'Not joined'}
                      </p>
                    </div>
                    <EffectiveStatusBadge
                      effectiveStatus={details.effectiveStatus}
                      originalStatus={details.originalStatus}
                      isOverridden={details.isOverridden}
                      overrideReason={details.latestReason}
                      compact
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Latest M-Pesa Receipts */}
      <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              Latest M-Pesa receipts
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
              Tap any receipt to copy code or view details
            </p>
          </div>
          <Receipt className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]" strokeWidth={1.7} />
        </div>

        {recentPayments.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-5 text-center">
            <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
              No M-Pesa receipts for {studentName} yet.
            </p>
            <button
              type="button"
              onClick={onOpenCatalog}
              className="mt-2 text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
            >
              Browse classes &amp; fees
            </button>
          </div>
        ) : (
          <ul className="mt-3.5 divide-y divide-[var(--tone-border)] border-t border-[var(--tone-border)]">
            {recentPayments.map((pay) => {
              const title =
                (pay.classTitle && pay.classTitle !== 'Class' ? pay.classTitle : '') ||
                classes.find((c) => c.id === pay.classId)?.title ||
                'Lesson';
              return (
                <li key={pay.id}>
                  <button
                    type="button"
                    onClick={() => onSelectReceipt(pay)}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition-colors hover:bg-[var(--tone-paper-muted)]/35"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium text-[var(--tone-ink)]">
                        {title}
                      </p>
                      <p className="font-mono-code mt-0.5 truncate text-[11.5px] text-[var(--tone-accent)]">
                        {pay.mpesaReceipt}
                      </p>
                      <p className="text-[11px] font-medium text-[var(--tone-success)]">
                        Paid · {pay.paidForOther ? 'By parent' : 'By student'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="tabular-nums text-[13px] font-semibold text-[var(--tone-ink)]">
                        {formatKES(pay.amountKES)}
                      </p>
                      <p className="text-[11px] text-[var(--tone-ink-subtle)]">
                        {formatDateShort(pay.createdAt)}
                      </p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Recent Alerts & Notifications */}
      <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              Recent alerts
            </h3>
            <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
              Payment confirmations &amp; attendance updates
            </p>
          </div>
          <Bell className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]" strokeWidth={1.7} />
        </div>

        {recentAlerts.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-5 text-center text-[12.5px] text-[var(--tone-ink-subtle)]">
            You’re all caught up. Alerts appear here after payments and live lessons.
          </p>
        ) : (
          <ul className="mt-3.5 divide-y divide-[var(--tone-border)] border-t border-[var(--tone-border)]">
            {recentAlerts.map((item) => (
              <li key={item.id} className="py-3 first:pt-3.5 last:pb-0">
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={`text-[13px] font-medium ${
                      item.critical ? 'text-[var(--tone-warning)]' : 'text-[var(--tone-ink)]'
                    }`}
                  >
                    {item.title}
                  </p>
                  <span className="tabular-nums shrink-0 text-[11px] text-[var(--tone-ink-subtle)]">
                    {formatDateShort(item.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--tone-ink-subtle)]">
                  {item.body}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Quick Actions */}
      <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-5">
        <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
          Quick actions
        </h3>
        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-1">
          <button
            type="button"
            onClick={onPayFees}
            className="flex h-10 w-full items-center justify-between rounded-lg bg-[var(--tone-accent)] px-3.5 text-[13px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)]"
          >
            <span className="inline-flex items-center gap-2">
              <Wallet className="h-4 w-4" strokeWidth={1.8} />
              <span>
                {unpaidCount > 0 ? `Pay unpaid fees (${unpaidCount})` : 'Pay school fees'}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 opacity-75" />
          </button>

          <button
            type="button"
            onClick={onEnrollStudent}
            className="flex h-10 w-full items-center justify-between rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)]"
          >
            <span className="inline-flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
              <span>Enroll another learner</span>
            </span>
            <ChevronRight className="h-4 w-4 text-[var(--tone-ink-subtle)]" />
          </button>

          <button
            type="button"
            disabled={refreshing}
            onClick={onRefresh}
            className="flex h-10 w-full items-center justify-between rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-border-strong)] disabled:opacity-60"
          >
            <span className="inline-flex items-center gap-2">
              <RefreshCw
                className={`h-4 w-4 text-[var(--tone-accent)] ${refreshing ? 'animate-spin' : ''}`}
                strokeWidth={1.8}
              />
              <span>{refreshing ? 'Syncing status…' : 'Refresh payment & attendance'}</span>
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};
