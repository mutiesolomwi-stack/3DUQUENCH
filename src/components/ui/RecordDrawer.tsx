import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, X } from 'lucide-react';

export interface DrawerTab {
  id: string;
  label: string;
  badge?: number;
}

interface RecordDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  avatarText?: string;
  status?: React.ReactNode;
  tabs?: DrawerTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  footerLeft?: React.ReactNode;
  footerRight?: React.ReactNode;
  children: React.ReactNode;
  widthClass?: string;
}

/**
 * Slide-over Record Detail Drawer.
 * Keeps the underlying paginated table, search query, and filters completely intact
 * while pinning the record header, tabs, and footer actions during detail scroll.
 */
export const RecordDrawer: React.FC<RecordDrawerProps> = ({
  open,
  onClose,
  title,
  subtitle,
  avatarText,
  status,
  tabs,
  activeTab,
  onTabChange,
  footerLeft,
  footerRight,
  children,
  widthClass = 'max-w-[520px]',
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={title}
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={onClose}
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
          />

          {/* Slide-over panel */}
          <motion.aside
            initial={{ x: '100%', opacity: 0.92 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.92 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`relative z-10 flex h-full w-full flex-col border-l border-[var(--tone-border)] bg-[var(--tone-paper-solid)] shadow-2xl ${widthClass}`}
          >
            {/* Sticky Header */}
            <div className="shrink-0 border-b border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-5 pt-4 sm:px-6">
              <div className="flex items-start justify-between gap-3 pb-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  {avatarText && (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[13px] font-semibold text-[var(--tone-accent)]">
                      {avatarText}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h2 className="truncate text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[17px]">
                        {title}
                      </h2>
                      {status}
                    </div>
                    {subtitle && (
                      <p className="mt-0.5 truncate text-[12.5px] text-[var(--tone-ink-subtle)]">
                        {subtitle}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close detail panel"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
                >
                  <X className="h-4 w-4" strokeWidth={1.9} />
                </button>
              </div>

              {tabs && tabs.length > 0 && onTabChange && (
                <div className="no-scrollbar -mb-px flex gap-5 overflow-x-auto">
                  {tabs.map((tab) => {
                    const isActive = tab.id === activeTab;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => onTabChange(tab.id)}
                        className={`relative shrink-0 whitespace-nowrap border-b-2 pb-2.5 text-[13px] font-medium transition-colors ${
                          isActive
                            ? 'border-[var(--tone-accent)] text-[var(--tone-ink)]'
                            : 'border-transparent text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]'
                        }`}
                      >
                        <span>{tab.label}</span>
                        {typeof tab.badge === 'number' && tab.badge > 0 && (
                          <span className="tabular-nums ml-1.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Independently Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="space-y-5">{children}</div>
            </div>

            {/* Sticky Footer */}
            {(footerLeft || footerRight) && (
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-5 py-3.5 sm:px-6">
                <div className="min-w-0 text-[12.5px] text-[var(--tone-ink-muted)]">
                  {footerLeft}
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {footerRight}
                </div>
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};

interface DrawerSectionProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const DrawerSection: React.FC<DrawerSectionProps> = ({ title, subtitle, children }) => (
  <section className="overflow-hidden rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)]">
    <div className="border-b border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-2.5">
      <h3 className="text-[13px] font-semibold text-[var(--tone-ink)]">{title}</h3>
      {subtitle && (
        <p className="mt-0.5 text-[12px] text-[var(--tone-ink-subtle)]">{subtitle}</p>
      )}
    </div>
    <dl className="divide-y divide-[var(--tone-border)]">{children}</dl>
  </section>
);

interface DrawerFieldProps {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
  copyValue?: string;
  highlight?: 'default' | 'accent' | 'success' | 'warning' | 'danger';
}

const VALUE_TONE: Record<NonNullable<DrawerFieldProps['highlight']>, string> = {
  default: 'text-[var(--tone-ink)]',
  accent: 'text-[var(--tone-accent)]',
  success: 'text-[var(--tone-success)]',
  warning: 'text-[var(--tone-warning)]',
  danger: 'text-[var(--tone-danger)]',
};

export const DrawerField: React.FC<DrawerFieldProps> = ({
  label,
  value,
  mono = false,
  copyValue,
  highlight = 'default',
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!copyValue) return;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(copyValue);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex items-start justify-between gap-4 px-4 py-2.5 text-[13px]">
      <dt className="shrink-0 text-[var(--tone-ink-subtle)]">{label}</dt>
      <dd
        className={`flex min-w-0 items-center justify-end gap-1.5 text-right font-medium ${VALUE_TONE[highlight]} ${
          mono ? 'font-mono-code tabular-nums text-[12px]' : 'tabular-nums'
        }`}
      >
        <span className="break-words">{value}</span>
        {copyValue && (
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy ${label}`}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--tone-ink-subtle)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-accent)]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" strokeWidth={2} />
            ) : (
              <Copy className="h-3.5 w-3.5" strokeWidth={1.7} />
            )}
          </button>
        )}
      </dd>
    </div>
  );
};
