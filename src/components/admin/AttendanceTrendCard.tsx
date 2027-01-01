import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BarChart3 } from 'lucide-react';

export interface AttendanceTrendPoint {
  week: string;
  rate: number;
  isCurrent?: boolean;
}

interface AttendanceTrendCardProps {
  data: AttendanceTrendPoint[];
  periodLabel: string;
  overallRate: number;
  hasAttendance: boolean;
}

export const AttendanceTrendCard: React.FC<AttendanceTrendCardProps> = ({
  data,
  periodLabel,
  overallRate,
  hasAttendance,
}) => (
  <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
          Weekly attendance trend
        </h2>
        <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
          Verified presence share · {periodLabel}
        </p>
      </div>
      <div className="text-right">
        <p className="tabular-nums text-[20px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
          {overallRate}%
        </p>
        <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">Current rate</p>
      </div>
    </div>

    {!hasAttendance ? (
      <div className="mt-5 flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 text-center">
        <BarChart3 className="h-5 w-5 text-[var(--tone-ink-subtle)]" strokeWidth={1.6} />
        <p className="mt-2 text-[13px] font-medium text-[var(--tone-ink)]">
          No attendance recorded yet
        </p>
        <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">
          Weekly rates will appear here after your first verified lesson.
        </p>
      </div>
    ) : (
      <div className="mt-5 h-48 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
            <CartesianGrid
              vertical={false}
              stroke="var(--tone-border)"
              strokeDasharray="3 3"
              opacity={0.7}
            />
            <XAxis
              dataKey="week"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--tone-ink-subtle)', fontSize: 12 }}
              dy={6}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--tone-ink-subtle)', fontSize: 11 }}
              tickFormatter={(v) => `${v}%`}
            />
            <Tooltip
              cursor={{ fill: 'var(--tone-paper-muted)', opacity: 0.45 }}
              formatter={(value) => [`${Number(value)}%`, 'Verified']}
              contentStyle={{
                backgroundColor: 'var(--tone-paper-solid)',
                border: '1px solid var(--tone-border)',
                borderRadius: '10px',
                color: 'var(--tone-ink)',
                fontSize: '12.5px',
                boxShadow: '0 8px 20px rgba(0, 0, 0, 0.08)',
              }}
              labelStyle={{
                color: 'var(--tone-ink-subtle)',
                marginBottom: '2px',
                fontWeight: 500,
              }}
            />
            <Bar dataKey="rate" radius={[6, 6, 0, 0]} maxBarSize={32}>
              {data.map((entry) => (
                <Cell
                  key={entry.week}
                  fill={entry.isCurrent ? 'var(--tone-accent)' : 'var(--tone-accent-teal)'}
                  fillOpacity={entry.isCurrent ? 1 : 0.65}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    )}
  </section>
);
