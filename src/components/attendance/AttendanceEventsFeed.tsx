import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  Play,
  Radio,
  ShieldAlert,
  Square,
  XCircle,
} from 'lucide-react';
import { formatEAT } from '../../lib/verification';
import type { AttendanceEvent, AttendanceEventType } from '../../types/eduquench';

interface AttendanceEventsFeedProps {
  events: AttendanceEvent[];
  sessionId: string;
}

type FilterKey = 'all' | 'codes' | 'checks' | 'alerts';

const EVENT_META: Record<
  AttendanceEventType,
  { label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }>; tone: string }
> = {
  code_submitted: {
    label: 'Code submitted',
    icon: KeyRound,
    tone: 'text-[var(--tone-accent)]',
  },
  challenge_sent: {
    label: 'Check sent',
    icon: Radio,
    tone: 'text-[var(--tone-accent)]',
  },
  challenge_answered: {
    label: 'Check answered',
    icon: CheckCircle2,
    tone: 'text-[var(--tone-success)]',
  },
  challenge_missed: {
    label: 'Check missed',
    icon: XCircle,
    tone: 'text-[var(--tone-danger)]',
  },
  device_mismatch: {
    label: 'Wrong device',
    icon: ShieldAlert,
    tone: 'text-[var(--tone-danger)]',
  },
  rate_limited: {
    label: 'Rate limited',
    icon: AlertTriangle,
    tone: 'text-[var(--tone-warning)]',
  },
  window_opened: {
    label: 'Window opened',
    icon: Play,
    tone: 'text-[var(--tone-success)]',
  },
  window_closed: {
    label: 'Window closed',
    icon: Square,
    tone: 'text-[var(--tone-ink-subtle)]',
  },
  join: {
    label: 'Joined lesson',
    icon: CheckCircle2,
    tone: 'text-[var(--tone-success)]',
  },
  leave: {
    label: 'Left lesson',
    icon: Square,
    tone: 'text-[var(--tone-ink-subtle)]',
  },
  heartbeat: {
    label: 'Presence ping',
    icon: Radio,
    tone: 'text-[var(--tone-ink-subtle)]',
  },
};

export const AttendanceEventsFeed: React.FC<AttendanceEventsFeedProps> = ({
  events,
  sessionId,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');

  const filtered = useMemo(() => {
    const base = events.filter((e) => e.sessionId === sessionId);
    if (filter === 'codes') return base.filter((e) => e.eventType === 'code_submitted');
    if (filter === 'checks')
      return base.filter((e) =>
        ['challenge_sent', 'challenge_answered', 'challenge_missed'].includes(e.eventType)
      );
    if (filter === 'alerts')
      return base.filter(
        (e) =>
          !e.success ||
          ['challenge_missed', 'device_mismatch', 'rate_limited'].includes(e.eventType)
      );
    return base;
  }, [events, filter, sessionId]);

  return (
    <section className="tone-paper overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
          <div>
            <h2 className="text-[17px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              Live evidence log
            </h2>
            <p className="text-[12px] text-[var(--tone-ink-subtle)]">
              Append-only record of every code attempt, pop-up check, and window change.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['codes', 'Codes'],
              ['checks', 'Checks'],
              ['alerts', 'Alerts'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[32px] rounded-full px-3 text-[12px] font-medium transition-colors ${
                filter === key
                  ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                  : 'border border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[340px] divide-y divide-[var(--tone-border)] overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
            No live verification events match this filter yet.
          </p>
        ) : (
          filtered.slice(0, 40).map((evt) => {
            const meta = EVENT_META[evt.eventType];
            const Icon = meta.icon;
            const statusTone = evt.success
              ? evt.eventType === 'challenge_sent' || evt.eventType === 'window_closed'
                ? meta.tone
                : 'text-[var(--tone-success)]'
              : 'text-[var(--tone-danger)]';

            return (
              <div
                key={evt.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 text-[13px] hover:bg-[var(--tone-paper-muted)]/35 sm:flex-row sm:items-center sm:justify-between sm:px-6"
              >
                <div className="flex items-start gap-2.5">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${statusTone}`} strokeWidth={1.8} />
                  <div>
                    <p className="font-medium text-[var(--tone-ink)]">
                      <span>{meta.label}</span>
                      {evt.studentName ? (
                        <span className="font-normal text-[var(--tone-ink-muted)]">
                          {' '}
                          · {evt.studentName}
                        </span>
                      ) : null}
                      {evt.roundNumber ? (
                        <span className="font-mono-code ml-1.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
                          R#{evt.roundNumber}
                        </span>
                      ) : null}
                    </p>
                    {evt.reason && (
                      <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                        {evt.reason}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-3 pl-6 text-[12px] text-[var(--tone-ink-subtle)] sm:pl-0">
                  {typeof evt.latencyMs === 'number' && (
                    <span className="tabular-nums">{Math.round(evt.latencyMs / 1000)}s</span>
                  )}
                  <span
                    className={`font-medium ${
                      evt.success ? 'text-[var(--tone-success)]' : 'text-[var(--tone-danger)]'
                    }`}
                  >
                    {evt.success ? 'Recorded' : 'Flagged'}
                  </span>
                  <span className="tabular-nums">{formatEAT(evt.createdAt)}</span>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
