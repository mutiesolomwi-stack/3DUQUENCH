import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, ChevronRight, Lock, X } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { canAccessSetupTab, canManageSchool } from '../../lib/navigation/navConfig';
import { SchoolSetupScreen } from './SchoolSetupScreen';
import { ClassSetupScreen } from './ClassSetupScreen';
import { SessionScheduleScreen } from './SessionScheduleScreen';
import { ApprovalQueueScreen } from './ApprovalQueueScreen';
import { iosSpringSnappy } from '../../lib/motion';

type SetupSubRoute = 'school' | 'classes' | 'sessions' | 'approvals';

interface SetupWorkspaceProps {
  onOpenInvitePreview: (token: string) => void;
}

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

export const SetupWorkspace: React.FC<SetupWorkspaceProps> = ({ onOpenInvitePreview }) => {
  const { state, session } = useEduquench();
  const role = session?.activeRole ?? 'student';
  const canAccess = canAccessSetupTab(role);
  const isAdmin = canManageSchool(role);

  const [subRoute, setSubRoute] = useState<SetupSubRoute>(() =>
    isAdmin ? 'school' : 'classes'
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!isAdmin && subRoute === 'school') {
      setSubRoute('classes');
    }
  }, [isAdmin, subRoute]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = (kind: 'success' | 'error', text: string) => {
    setToast({ id: Date.now(), kind, text });
  };

  // Enforce RBAC guard for students & parents
  if (!canAccess) {
    return (
      <section className="tone-paper mx-auto flex max-w-lg flex-col items-center px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]">
          <Lock className="h-6 w-6" strokeWidth={1.7} />
        </div>
        <h1 className="mt-4 text-[22px] font-semibold text-[var(--tone-ink)]">
          Access restricted
        </h1>
        <p className="mt-2 text-[14.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
          School, class, and session setup screens are available only to School Admins, System
          Admins, and assigned Teachers.
        </p>
      </section>
    );
  }

  const selectedClass = selectedClassId
    ? state.classes.find((c) => c.id === selectedClassId) ?? null
    : null;

  const orgPendingCount = state.enrollments.filter((e) => {
    if (e.status !== 'pending') return false;
    const cls = state.classes.find((c) => c.id === e.classId);
    if (!cls || cls.orgId !== (session?.activeOrgId || cls.orgId)) return false;
    if (isAdmin) return true;
    const uid = session?.userId;
    return (
      cls.teacherId === uid ||
      cls.assistantId === uid ||
      (cls.teacherIds ?? []).includes(uid || '')
    );
  }).length;

  return (
    <div className="space-y-6">
      {/* Breadcrumb navigation: School (admins only) -> Classes -> Sessions / Approvals */}
      <nav aria-label="Setup navigation breadcrumbs" className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setSubRoute('school');
                  setSelectedClassId(null);
                }}
                aria-current={subRoute === 'school' ? 'page' : undefined}
                className={`rounded-md px-1.5 py-0.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
                  subRoute === 'school'
                    ? 'text-[var(--tone-ink)]'
                    : 'text-[var(--tone-ink-subtle)] hover:text-[var(--tone-accent)]'
                }`}
              >
                School
              </button>

              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]" strokeWidth={1.6} />
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setSubRoute('classes');
              setSelectedClassId(null);
            }}
            aria-current={subRoute === 'classes' ? 'page' : undefined}
            className={`rounded-md px-1.5 py-0.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
              subRoute === 'classes'
                ? 'text-[var(--tone-ink)]'
                : 'text-[var(--tone-ink-subtle)] hover:text-[var(--tone-accent)]'
            }`}
          >
            Classes
          </button>

          {subRoute === 'sessions' && selectedClass && (
            <>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]"
                strokeWidth={1.6}
              />
              <span aria-current="page" className="px-1.5 py-0.5 font-medium text-[var(--tone-ink)]">
                {selectedClass.title} · Sessions
              </span>
            </>
          )}

          {subRoute === 'approvals' && (
            <>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-[var(--tone-ink-subtle)]"
                strokeWidth={1.6}
              />
              <span aria-current="page" className="px-1.5 py-0.5 font-medium text-[var(--tone-ink)]">
                {selectedClass ? `${selectedClass.title} · Approvals` : 'Approval queue'}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedClassId(null);
            setSubRoute('approvals');
          }}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors ${
            subRoute === 'approvals' && !selectedClassId
              ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-wash)] text-[var(--tone-accent)]'
              : 'border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent-border)] hover:text-[var(--tone-ink)]'
          }`}
        >
          <span>Approval queue</span>
          {orgPendingCount > 0 && (
            <span className="tabular-nums rounded-full bg-[var(--tone-warning-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--tone-warning)]">
              {orgPendingCount}
            </span>
          )}
        </button>
      </nav>

      {/* Inline Toast Feedback */}
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={iosSpringSnappy}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-[13.5px] font-medium ${
              toast.kind === 'success'
                ? 'border-[var(--tone-success)]/25 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                : 'border-[var(--tone-danger)]/25 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
            }`}
          >
            <span className="flex items-center gap-2">
              {toast.kind === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.9} />
              )}
              <span>{toast.text}</span>
            </span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 opacity-75 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Screen */}
      {subRoute === 'school' && (
        <SchoolSetupScreen
          onOpenClasses={() => setSubRoute('classes')}
          onNotify={notify}
        />
      )}

      {subRoute === 'classes' && (
        <ClassSetupScreen
          onSelectClassSessions={(classId) => {
            setSelectedClassId(classId);
            setSubRoute('sessions');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onSelectClassApprovals={(classId) => {
            setSelectedClassId(classId);
            setSubRoute('approvals');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onOpenInvitePreview={onOpenInvitePreview}
          onNotify={notify}
        />
      )}

      {subRoute === 'sessions' && selectedClassId && (
        <SessionScheduleScreen classId={selectedClassId} onNotify={notify} />
      )}

      {subRoute === 'approvals' && (
        <ApprovalQueueScreen classId={selectedClassId} onNotify={notify} />
      )}
    </div>
  );
};
