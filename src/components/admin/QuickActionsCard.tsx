import React from 'react';
import {
  ArrowUpRight,
  GraduationCap,
  Layers,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';

export type AdminQuickAction = 'teacher' | 'class' | 'lesson' | 'exemption';

interface QuickActionsCardProps {
  onAction: (action: AdminQuickAction) => void;
}

const ACTIONS: {
  id: AdminQuickAction;
  label: string;
  description: string;
  icon: typeof UserPlus;
  primary?: boolean;
}[] = [
  {
    id: 'teacher',
    label: 'Create teacher',
    description: 'Issue a unique login code & passcode',
    icon: UserPlus,
    primary: true,
  },
  {
    id: 'class',
    label: 'Create class',
    description: 'Set up grade stream & fee package',
    icon: Layers,
  },
  {
    id: 'lesson',
    label: 'Add lesson',
    description: 'Schedule subject & meeting link',
    icon: GraduationCap,
  },
  {
    id: 'exemption',
    label: 'Grant access',
    description: 'Scholarship or bursary exemption',
    icon: ShieldCheck,
  },
];

export const QuickActionsCard: React.FC<QuickActionsCardProps> = ({ onAction }) => (
  <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
    <div className="flex items-start justify-between gap-4">
      <div>
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
          Quick actions
        </h2>
        <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
          Common setup tasks for teachers, classes, and student access.
        </p>
      </div>
    </div>

    <div className="mt-5 grid gap-3 sm:grid-cols-2">
      {ACTIONS.map(({ id, label, description, icon: Icon, primary }) => (
        <button
          key={id}
          type="button"
          onClick={() => onAction(id)}
          className={`group flex min-h-[72px] items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
            primary
              ? 'border-[var(--tone-accent)] bg-[var(--tone-accent)] text-white hover:bg-[var(--tone-accent-hover)]'
              : 'border-[var(--tone-border)] bg-[var(--tone-paper)] text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)] hover:bg-[var(--tone-paper-muted)]/60'
          }`}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                primary
                  ? 'bg-white/15 text-white'
                  : 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
              }`}
              aria-hidden="true"
            >
              <Icon className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-semibold">{label}</p>
              <p
                className={`mt-0.5 text-[12px] leading-snug ${
                  primary ? 'text-white/80' : 'text-[var(--tone-ink-subtle)]'
                }`}
              >
                {description}
              </p>
            </div>
          </div>
          <ArrowUpRight
            className={`mt-0.5 h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 ${
              primary ? 'text-white/75' : 'text-[var(--tone-ink-subtle)]'
            }`}
            strokeWidth={1.8}
          />
        </button>
      ))}
    </div>
  </section>
);
