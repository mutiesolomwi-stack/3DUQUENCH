import React from 'react';
import type { Profile } from '../../types/eduquench';

interface StudentSwitcherProps {
  students: Profile[];
  activeStudentId: 'all' | string;
  onSelect: (id: 'all' | string) => void;
}

export const StudentSwitcher: React.FC<StudentSwitcherProps> = ({
  students,
  activeStudentId,
  onSelect,
}) => {
  if (students.length === 0) return null;

  return (
    <div
      role="tablist"
      aria-label="Switch learner"
      className="no-scrollbar flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-1 sm:w-fit"
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeStudentId === 'all'}
        onClick={() => onSelect('all')}
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
          activeStudentId === 'all'
            ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
            : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
        }`}
      >
        <span>All learners</span>
        <span className="tabular-nums text-[12px] text-[var(--tone-ink-subtle)]">
          {students.length}
        </span>
      </button>

      {students.map((student) => {
        const active = activeStudentId === student.id;
        return (
          <button
            key={student.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelect(student.id)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
              active
                ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
                : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
            }`}
          >
            <span>{student.fullName}</span>
            {student.classLevel && (
              <span className="text-[12px] font-normal text-[var(--tone-ink-subtle)]">
                · {student.classLevel}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};
