import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, ChevronRight, Lock, X } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { SchoolSetupScreen } from './SchoolSetupScreen';
import { ClassSetupScreen } from './ClassSetupScreen';
import { SessionScheduleScreen } from './SessionScheduleScreen';
import { iosSpringSnappy } from '../../lib/motion';

type SetupSubRoute = 'school' | 'classes' | 'sessions';

interface ToastMessage {
  id: number;
  kind: 'success' | 'error';
  text: string;
}

export const SetupWorkspace: React.FC = () => {
  const { state, session } = useEduquench();
  const role = session?.activeRole ?? 'student';
  const canAccess =
    role === 'system_admin' ||
    role === 'school_admin' ||
    role === 'teacher' ||
    role === 'assistant';
  const isAdmin = role === 'school_admin' || role === 'system_admin';

  const [subRoute, setSubRoute] = useState<SetupSubRoute>(() =>
    isAdmin ? 'school' : 'classes'
  );
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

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

  return (
    <div className="space-y-6">
      {/* Breadcrumb navigation: School -> Classes -> Sessions */}
      <nav aria-label="Setup navigation breadcrumbs" className="flex flex-wrap items-center gap-1.5 text-[13.5px]">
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
          onNotify={notify}
        />
      )}

      {subRoute === 'sessions' && selectedClassId && (
        <SessionScheduleScreen classId={selectedClassId} onNotify={notify} />
      )}
    </div>
  );
};
