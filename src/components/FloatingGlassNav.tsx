import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useTheme } from '../lib/theme';
import { iosSpringSnappy } from '../lib/motion';

export interface GlassNavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  active?: boolean;
  onClick: () => void;
}

interface FloatingGlassNavProps {
  items: GlassNavItem[];
  mobileMenuItems?: GlassNavItem[];
  onLogoClick: () => void;
  actionLabel: string;
  onActionClick: () => void;
  actionVariant?: 'accent' | 'contrast';
  userInitials?: string;
  onUserClick?: () => void;
  rightSlot?: React.ReactNode;
}

export const FloatingGlassNav: React.FC<FloatingGlassNavProps> = ({
  items,
  mobileMenuItems,
  onLogoClick,
  actionLabel,
  onActionClick,
  actionVariant = 'accent',
  userInitials,
  onUserClick,
  rightSlot,
}) => {
  const { theme, toggleTheme } = useTheme();
  const [hidden, setHidden] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const hasMobileMenu = Boolean(mobileMenuItems && mobileMenuItems.length > 0);

  useEffect(() => {
    let lastY = window.scrollY;
    let ticking = false;

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastY;
        if (!mobileOpen && y > 72 && delta > 6) {
          setHidden(true);
        } else if (delta < -6 || y <= 40 || mobileOpen) {
          setHidden(false);
        }
        lastY = y;
        ticking = false;
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [mobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  return (
    <header
      className="no-print fixed inset-x-0 top-3 z-30 flex flex-col items-center px-3 sm:top-4 sm:px-5"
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
        className="floating-glass-pill flex h-13 w-full max-w-[960px] items-center justify-between gap-2 rounded-full px-2 sm:h-14 sm:gap-4 sm:px-3"
      >
        {/* Zone 1: Brand (single clean wordmark) */}
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            onLogoClick();
          }}
          className="flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-transform active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
          aria-label="Eduquench home"
        >
          <BrandLogo size={30} />
          <span
            className={`text-[15px] font-semibold tracking-[-0.025em] text-[var(--tone-ink)] whitespace-nowrap ${
              hasMobileMenu ? 'inline' : 'hidden sm:inline'
            }`}
          >
            Eduquench
          </span>
        </button>

        {/* Zone 2: Center Nav (desktop clean links; fallback compact icons only if no mobileMenuItems) */}
        <div
          className={`min-w-0 items-center gap-0.5 sm:gap-1 ${
            hasMobileMenu ? 'hidden md:flex' : 'flex'
          }`}
        >
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                aria-current={item.active ? 'page' : undefined}
                aria-label={item.label}
                className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium whitespace-nowrap transition-all duration-200 active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] sm:px-3.5 ${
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
          {rightSlot}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to light mode (saved)' : 'Switch to dark mode (saved)'}
            className={`h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
              hasMobileMenu ? 'hidden sm:flex' : 'flex'
            }`}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" strokeWidth={1.7} />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.7} />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onActionClick();
            }}
            className={`hidden h-9 shrink-0 items-center rounded-full px-4 text-[13px] font-medium whitespace-nowrap transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2 sm:inline-flex ${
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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tone-accent-soft)] text-[12px] font-semibold text-[var(--tone-accent)] ring-1 ring-[var(--tone-accent-border)] transition-transform hover:opacity-90 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
            >
              {userInitials}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onActionClick();
              }}
              className={`inline-flex h-9 shrink-0 items-center rounded-full px-3.5 text-[12.5px] font-medium whitespace-nowrap transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] sm:hidden ${
                actionVariant === 'accent'
                  ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)]'
                  : 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
              }`}
            >
              {actionLabel}
            </button>
          )}

          {hasMobileMenu && (
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-menu"
              aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-2.5 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:bg-[var(--tone-paper-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] md:hidden"
            >
              {mobileOpen ? (
                <X className="h-4 w-4 shrink-0" strokeWidth={1.8} />
              ) : (
                <Menu className="h-4 w-4 shrink-0" strokeWidth={1.8} />
              )}
              <span>{mobileOpen ? 'Close' : 'Menu'}</span>
            </button>
          )}
        </div>
      </nav>

      {/* Mobile Labeled Navigation Sheet */}
      <AnimatePresence>
        {hasMobileMenu && mobileOpen && mobileMenuItems && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 top-[72px] -z-10 bg-black/25 backdrop-blur-[2px] md:hidden"
              aria-hidden="true"
            />
            <motion.div
              id="mobile-nav-menu"
              role="menu"
              aria-label="Mobile sections"
              initial={{ opacity: 0, y: -8, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={iosSpringSnappy}
              className="tone-paper mt-2 w-full max-w-[960px] overflow-hidden p-2 shadow-[0_18px_40px_rgba(12,12,10,0.14)] md:hidden"
            >
              <div className="grid grid-cols-1 divide-y divide-[var(--tone-border)]/70">
                {mobileMenuItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      aria-current={item.active ? 'page' : undefined}
                      onClick={() => {
                        setMobileOpen(false);
                        item.onClick();
                      }}
                      className={`flex min-h-[46px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tone-accent)] ${
                        item.active
                          ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                          : 'text-[var(--tone-ink)] hover:bg-[var(--tone-paper-muted)]'
                      }`}
                    >
                      <Icon
                        className={`h-4.5 w-4.5 shrink-0 ${
                          item.active ? 'text-[var(--tone-pill-ink)]' : 'text-[var(--tone-accent)]'
                        }`}
                        strokeWidth={item.active ? 2 : 1.7}
                      />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="menuitem"
                  onClick={toggleTheme}
                  className="flex min-h-[46px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left text-[15px] font-medium text-[var(--tone-ink)] transition-colors hover:bg-[var(--tone-paper-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tone-accent)]"
                >
                  <span className="flex items-center gap-3">
                    {theme === 'dark' ? (
                      <Sun className="h-4.5 w-4.5 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
                    ) : (
                      <Moon className="h-4.5 w-4.5 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
                    )}
                    <span>Switch to {theme === 'dark' ? 'light' : 'dark'} mode</span>
                  </span>
                  <span className="text-[12px] font-normal text-[var(--tone-ink-subtle)]">Saved</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </header>
  );
};

