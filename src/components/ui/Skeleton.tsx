import React from 'react';

interface SkeletonProps {
  className?: string;
}

/**
 * Base shimmer skeleton block using Eduquench's theme-aware `.tone-wireframe-bone`
 * animation (respects dark mode and `prefers-reduced-motion`).
 */
export const Skeleton: React.FC<SkeletonProps> = ({ className = '' }) => (
  <div aria-hidden="true" className={`tone-wireframe-bone rounded-lg ${className}`} />
);

/** Reusable shimmer skeleton card matching Eduquench's `.tone-paper` surface */
export const SkeletonCard: React.FC<{
  lines?: number;
  showHeader?: boolean;
  className?: string;
}> = ({ lines = 3, showHeader = true, className = '' }) => (
  <div
    aria-hidden="true"
    className={`tone-paper space-y-3.5 p-5 sm:p-6 ${className}`}
  >
    {showHeader && (
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-24 rounded-full" />
          <Skeleton className="h-5 w-48 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-6 w-20 shrink-0 rounded-full" />
      </div>
    )}
    <div className="space-y-2">
      {Array.from({ length: lines }).map((_, idx) => (
        <Skeleton
          key={idx}
          className={`h-3.5 rounded-full ${
            idx === lines - 1 ? 'w-2/3' : idx % 2 === 1 ? 'w-11/12' : 'w-full'
          }`}
        />
      ))}
    </div>
  </div>
);

/** Reusable shimmer list container matching stacked Eduquench list rows */
export const SkeletonList: React.FC<{
  rows?: number;
  showAvatar?: boolean;
  showAction?: boolean;
  className?: string;
}> = ({ rows = 4, showAvatar = true, showAction = false, className = '' }) => (
  <div
    aria-hidden="true"
    className={`tone-paper divide-y divide-[var(--tone-border)] overflow-hidden ${className}`}
  >
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="flex flex-wrap items-center justify-between gap-3 p-5 sm:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {showAvatar && <Skeleton className="h-10 w-10 shrink-0 rounded-full" />}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-44 max-w-[75%] rounded-md" />
            <Skeleton className="h-3 w-64 max-w-full rounded-full" />
          </div>
        </div>
        {showAction && <Skeleton className="h-9 w-24 shrink-0 rounded-full" />}
      </div>
    ))}
  </div>
);

// ---------------------------------------------------------------------------
// Layout-Matched Dashboard & List Skeletons
// ---------------------------------------------------------------------------

/** Matches StudentView: greeting, 3 summary cards, featured live lesson card, class grid, history table */
export const StudentDashboardSkeleton: React.FC = () => (
  <div role="status" aria-label="Loading student dashboard" className="space-y-7 sm:space-y-8">
    <span className="sr-only">Loading student dashboard…</span>

    {/* Greeting header */}
    <div className="space-y-2">
      <Skeleton className="h-3.5 w-36 rounded-full" />
      <Skeleton className="h-10 w-72 max-w-full rounded-xl" />
    </div>

    {/* Summary stat cards */}
    <div className="grid gap-3.5 sm:grid-cols-3 sm:gap-4">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tone-paper space-y-2.5 p-5">
          <Skeleton className="h-3.5 w-28 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-3 w-36 rounded-full" />
        </div>
      ))}
    </div>

    {/* Featured upcoming / live class hero */}
    <div className="tone-paper p-5 sm:p-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="flex gap-2">
            <Skeleton className="h-6 w-20 rounded-full" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <Skeleton className="h-7 w-64 max-w-full rounded-lg" />
          <Skeleton className="h-4 w-52 max-w-full rounded-full" />
          <div className="flex flex-wrap gap-2.5 pt-2">
            <Skeleton className="h-12 w-40 rounded-full" />
            <Skeleton className="h-12 w-32 rounded-full" />
          </div>
        </div>
        <div className="space-y-3 rounded-2xl border border-[var(--tone-border)] p-4 lg:col-span-5">
          <Skeleton className="h-4 w-36 rounded-full" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-full" />
        </div>
      </div>
    </div>

    {/* More upcoming classes grid */}
    <div className="space-y-3">
      <Skeleton className="h-5 w-48 rounded-md" />
      <ClassListSkeleton count={2} />
    </div>

    {/* Attendance history rows */}
    <div className="space-y-3">
      <Skeleton className="h-5 w-44 rounded-md" />
      <SkeletonList rows={4} showAvatar={false} showAction />
    </div>
  </div>
);

/** Matches TeacherView: header, KPI cards, live roster panel, and approval queue */
export const TeacherDashboardSkeleton: React.FC = () => (
  <div role="status" aria-label="Loading teacher dashboard" className="space-y-8">
    <span className="sr-only">Loading teacher dashboard…</span>

    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-40 rounded-full" />
        <Skeleton className="h-10 w-64 max-w-full rounded-xl" />
      </div>
      <Skeleton className="h-10 w-36 rounded-full" />
    </div>

    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="tone-paper space-y-2.5 p-5">
          <Skeleton className="h-3.5 w-28 rounded-full" />
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-3 w-32 rounded-full" />
        </div>
      ))}
    </div>

    <div className="grid gap-5 lg:grid-cols-12">
      <SkeletonCard lines={4} className="lg:col-span-5" />
      <div className="lg:col-span-7">
        <SkeletonList rows={4} showAvatar showAction />
      </div>
    </div>

    <ApprovalQueueSkeleton rows={2} />
  </div>
);

/** Matches DeviceApprovalQueue / ApprovalQueueScreen pending request rows */
export const ApprovalQueueSkeleton: React.FC<{ rows?: number; embedded?: boolean }> = ({
  rows = 3,
  embedded = false,
}) => (
  <div
    role="status"
    aria-label="Loading approval queue"
    className={`divide-y divide-[var(--tone-border)] ${embedded ? '' : 'tone-paper overflow-hidden'}`}
  >
    <span className="sr-only">Loading requests…</span>
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="space-y-3 p-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Skeleton className="h-4.5 w-36 rounded-md" />
              <Skeleton className="h-3.5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3.5 w-52 max-w-full rounded-full" />
            <Skeleton className="h-3.5 w-64 max-w-full rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-24 rounded-full" />
        </div>
        <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:items-center">
          <Skeleton className="h-10 flex-1 rounded-[12px]" />
          <div className="flex gap-2">
            <Skeleton className="h-11 w-28 rounded-full" />
            <Skeleton className="h-11 w-24 rounded-full" />
          </div>
        </div>
      </div>
    ))}
  </div>
);

/** Matches class cards grid in StudentView / ClassSetupScreen */
export const ClassListSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div
    role="status"
    aria-label="Loading classes"
    className="grid gap-3.5 sm:grid-cols-2 lg:gap-4"
  >
    <span className="sr-only">Loading classes…</span>
    {Array.from({ length: count }).map((_, idx) => (
      <div key={idx} className="tone-paper flex flex-col justify-between gap-4 p-5">
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-5 w-44 max-w-[75%] rounded-md" />
            <Skeleton className="h-6 w-16 shrink-0 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-36 rounded-full" />
          <Skeleton className="h-3.5 w-48 max-w-full rounded-full" />
        </div>
        <div className="flex items-center justify-between gap-3 pt-1">
          <Skeleton className="h-4 w-24 rounded-full" />
          <Skeleton className="h-10 w-28 rounded-full" />
        </div>
      </div>
    ))}
  </div>
);

/** Matches scheduled class session list rows in EAT */
export const SessionListSkeleton: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div
    role="status"
    aria-label="Loading sessions"
    className="tone-paper divide-y divide-[var(--tone-border)] overflow-hidden"
  >
    <span className="sr-only">Loading sessions…</span>
    {Array.from({ length: rows }).map((_, idx) => (
      <div
        key={idx}
        className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-48 max-w-full rounded-md" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-56 max-w-full rounded-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-20 rounded-full" />
        </div>
      </div>
    ))}
  </div>
);
