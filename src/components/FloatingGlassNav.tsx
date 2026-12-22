import React, { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useTheme } from '../lib/theme';

export interface GlassNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active?: boolean;
  onClick: () => void;
}

interface FloatingGlassNavProps {
  items: GlassNavItem[];
  onLogoClick: () => void;
  actionLabel: string;
  onActionClick: () => void;
  actionVariant?: 'accent' | 'contrast';
  userInitials?: string;
  onUserClick?: () => void;
}

export const FloatingGlassNav: React.FC<FloatingGlassNavProps> = ({
  items,
  onLogoClick,
  actionLabel,
  onActionClick,
  actionVariant = 'accent',
  userInitials,
  onUserClick,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        if (y > 72 && delta > 6) {
          setHidden(true);
        } else if (delta < -6 || y <= 40) {
          setHidden(false);
        }
        lastY = y;
        ticking = false;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className="no-print fixed inset-x-0 top-3 z-30 flex justify-center px-3 sm:top-4 sm:px-5"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        transform: hidden ? 'translateY(-96px)' : 'translateY(0)',
        opacity: hidden ? 0 : 1,
        transition: 'transform 200ms ease-out, opacity 200ms ease-out',
        pointerEvents: hidden ? 'none' : 'auto',
      }}
    >
      <nav
        aria-label="Primary navigation"
        className="floating-glass-pill flex h-13 w-full max-w-[960px] items-center justify-between gap-2 rounded-full px-2 sm:h-14 sm:gap-3 sm:px-3"
      >
        {/* Zone 1: Brand */}
        <button
          type="button"
          onClick={onLogoClick}
          className="flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-transform active:scale-[0.97]"
          aria-label="Eduquench home"
        >
          <BrandLogo size={30} />
          <span className="hidden text-[15px] font-semibold tracking-[-0.025em] text-[var(--tone-ink)] whitespace-nowrap sm:inline">
            Eduquench
          </span>
        </button>

        {/* Zone 2: Expanding Active-Pill Center Nav */}
        <div className="flex min-w-0 items-center gap-0.5 sm:gap-1">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                aria-label={item.label}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap transition-all duration-200 active:scale-[0.96] sm:px-3 ${
                  item.active
                    ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)] shadow-sm'
                    : 'text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                <span className={item.active ? 'inline' : 'hidden md:inline'}>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Zone 3: Utilities */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)] active:scale-[0.95]"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" strokeWidth={1.7} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.7} />
            )}
          </button>

          <button
            type="button"
            onClick={onActionClick}
            className={`hidden h-9 shrink-0 items-center rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-transform active:scale-[0.98] sm:inline-flex ${
              actionVariant === 'accent'
                ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]'
                : 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)] hover:opacity-90'
            }`}
          >
            {actionLabel}
          </button>

          {userInitials && onUserClick ? (
            <button
              type="button"
              onClick={onUserClick}
              aria-label="Account and role menu"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tone-accent-soft)] text-[12px] font-semibold text-[var(--tone-accent)] ring-1 ring-[var(--tone-accent-border)] transition-transform hover:opacity-90 active:scale-[0.95]"
            >
              {userInitials}
            </button>
          ) : (
            <button
              type="button"
              onClick={onActionClick}
              className={`inline-flex h-9 shrink-0 items-center rounded-full px-3 text-[12.5px] font-medium whitespace-nowrap transition-transform active:scale-[0.98] sm:hidden ${
                actionVariant === 'accent'
                  ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)]'
                  : 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
              }`}
            >
              {actionLabel}
            </button>
          )}
        </div>
      </nav>
    </header>
  );
};
