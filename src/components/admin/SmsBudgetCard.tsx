import React from 'react';
import { MessageSquare } from 'lucide-react';
import { formatKES } from '../../lib/verification';

interface SmsBudgetCardProps {
  spentKES: number;
  budgetKES: number;
  budgetInput: string;
  onBudgetInputChange: (val: string) => void;
  onUpdateCap: () => void;
  whatsappEnabled: boolean;
  onToggleWhatsapp: (enabled: boolean) => void;
}

export const SmsBudgetCard: React.FC<SmsBudgetCardProps> = ({
  spentKES,
  budgetKES,
  budgetInput,
  onBudgetInputChange,
  onUpdateCap,
  whatsappEnabled,
  onToggleWhatsapp,
}) => {
  const safeCap = Math.max(1, budgetKES);
  const pct = Math.min(100, Math.round((spentKES / safeCap) * 100));
  const isNearLimit = pct >= 80;

  return (
    <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            SMS &amp; WhatsApp budget
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            In-app alerts run first. Paid SMS uses Africa’s Talking.
          </p>
        </div>
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--tone-paper-muted)] text-[var(--tone-ink-muted)]"
          aria-hidden="true"
        >
          <MessageSquare className="h-4 w-4" strokeWidth={1.8} />
        </span>
      </div>

      <div className="mt-5">
        <div className="flex items-baseline justify-between gap-2 text-[13px]">
          <span className="text-[var(--tone-ink-muted)]">Spent this month</span>
          <span className="tabular-nums font-semibold text-[var(--tone-ink)]">
            {formatKES(spentKES)}{' '}
            <span className="font-normal text-[var(--tone-ink-subtle)]">
              / {formatKES(budgetKES)}
            </span>
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
          <div
            className={`h-full rounded-full transition-all ${
              isNearLimit ? 'bg-[var(--tone-warning)]' : 'bg-[var(--tone-accent)]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-1.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
          <span className="tabular-nums font-medium text-[var(--tone-ink-muted)]">{pct}%</span> of
          monthly messaging cap used
        </p>
      </div>

      <div className="mt-4 flex gap-2">
        <input
          type="number"
          min={0}
          value={budgetInput}
          onChange={(e) => onBudgetInputChange(e.target.value)}
          aria-label="Monthly SMS budget cap in KES"
          className="tabular-nums h-10 flex-1 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[13.5px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none"
        />
        <button
          type="button"
          onClick={onUpdateCap}
          className="h-10 shrink-0 whitespace-nowrap rounded-lg bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)] transition-opacity hover:opacity-90"
        >
          Update cap
        </button>
      </div>

      <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--tone-ink-muted)]">
        <input
          type="checkbox"
          checked={whatsappEnabled}
          onChange={(e) => onToggleWhatsapp(e.target.checked)}
          className="h-4 w-4 accent-[var(--tone-accent)]"
        />
        <span>Enable WhatsApp reminders (paid by school)</span>
      </label>
    </section>
  );
};
