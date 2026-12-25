import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  Building2,
  FileSpreadsheet,
  Home,
  LogOut,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  Type,
  UserCheck,
  X,
} from 'lucide-react';
import { FloatingGlassNav, type GlassNavItem } from './FloatingGlassNav';
import { StudentView } from './views/StudentView';
import { TeacherView } from './views/TeacherView';
import { AdminView } from './views/AdminView';
import { ParentView } from './views/ParentView';
import { ChatView } from './views/ChatView';
import { ReportsAndCertsView } from './views/ReportsAndCertsView';
import { SetupWorkspace } from './setup/SetupWorkspace';
import { NotificationBell } from './notifications/NotificationBell';
import { NotificationsView } from './notifications/NotificationsView';
import { PWAInstallButton } from './PWAInstallButton';
import { useEduquench } from '../store/useEduquenchStore';
import { useTheme } from '../lib/theme';
import { iosSpringSheet } from '../lib/motion';
import type { UserRole } from '../types/eduquench';

type WorkspaceTab = 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications';

interface WorkspaceShellProps {
  onGoLanding: () => void;
  onOpenCertVerify: (code?: string) => void;
  onOpenInvitePreview: (token: string) => void;
}

const ROLE_OPTIONS: { role: UserRole; label: string }[] = [
  { role: 'student', label: 'Student' },
  { role: 'teacher', label: 'Teacher' },
  { role: 'assistant', label: 'Assistant' },
  { role: 'school_admin', label: 'School admin' },
  { role: 'system_admin', label: 'System admin' },
  { role: 'parent', label: 'Parent' },
];

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  onGoLanding,
  onOpenCertVerify,
  onOpenInvitePreview,
}) => {
  const { session, currentUser, switchRole, signOut, resetDemoData } = useEduquench();
  const { fontPref, setFontPref, fontScale, setFontScale } = useTheme();
  const [tab, setTab] = useState<WorkspaceTab>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param === 'dashboard' ||
      param === 'setup' ||
      param === 'chat' ||
      param === 'reports' ||
      param === 'notifications'
    ) {
      return param;
    }
    return 'dashboard';
  });
  const [accountOpen, setAccountOpen] = useState(false);

  const activeRole = session?.activeRole || 'student';
  const canAccessSetup =
    activeRole === 'system_admin' ||
    activeRole === 'school_admin' ||
    activeRole === 'teacher' ||
    activeRole === 'assistant';

  const navItems: GlassNavItem[] = [
    {
      id: 'dashboard',
      label: 'Home',
      icon: Home,
      active: tab === 'dashboard' || (tab === 'setup' && !canAccessSetup),
      onClick: () => setTab('dashboard'),
    },
    ...(canAccessSetup
      ? [
          {
            id: 'setup',
            label: 'Setup',
            icon: Building2,
            active: tab === 'setup',
            onClick: () => setTab('setup'),
          },
        ]
      : []),
    {
      id: 'chat',
      label: 'Chat',
      icon: MessageSquare,
      active: tab === 'chat',
      onClick: () => setTab('chat'),
    },
    {
      id: 'reports',
      label: 'Reports',
      icon: FileSpreadsheet,
      active: tab === 'reports',
      onClick: () => setTab('reports'),
    },
    {
      id: 'notifications',
      label: 'Alerts',
      icon: Bell,
      active: tab === 'notifications',
      onClick: () => setTab('notifications'),
    },
    ...(canAccessSetup
      ? []
      : [
          {
            id: 'verify',
            label: 'Verify',
            icon: ShieldCheck,
            onClick: () => onOpenCertVerify('EQ-2027-K9M2'),
          },
        ]),
  ];

  const mobileNavItems = navItems.slice(0, 5);

  const renderMain = () => {
    if (tab === 'setup' && canAccessSetup) {
      return <SetupWorkspace onOpenInvitePreview={onOpenInvitePreview} />;
    }
    if (tab === 'chat') return <ChatView />;
    if (tab === 'reports') return <ReportsAndCertsView onVerifyCert={(c) => onOpenCertVerify(c)} />;
    if (tab === 'notifications') {
      return <NotificationsView onNavigateTab={(next) => setTab(next)} />;
    }
    if (activeRole === 'student') return <StudentView />;
    if (activeRole === 'teacher' || activeRole === 'assistant') return <TeacherView />;
    if (activeRole === 'school_admin' || activeRole === 'system_admin') return <AdminView />;
    return <ParentView />;
  };

  return (
    <div className="min-h-dvh bg-[var(--tone-canvas)] pb-24 text-[var(--tone-ink)] md:pb-16">
      <FloatingGlassNav
        items={navItems}
        onLogoClick={onGoLanding}
        actionLabel={ROLE_OPTIONS.find((r) => r.role === activeRole)?.label || 'Role'}
        onActionClick={() => setAccountOpen(true)}
        actionVariant="contrast"
        userInitials={currentUser?.avatarInitials || 'EQ'}
        onUserClick={() => setAccountOpen(true)}
        rightSlot={
          <NotificationBell
            onOpenCentre={() => setTab('notifications')}
            onNavigate={(next) => setTab(next)}
          />
        }
      />

      <main className="mx-auto max-w-6xl px-5 pt-24 sm:px-6 sm:pt-28">
        {renderMain()}
      </main>

      {/* Mobile Bottom Navigation (<= 5 items, >= 44px touch targets) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--tone-border)] bg-[var(--tone-paper)] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:hidden"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-medium transition-colors ${
                item.active ? 'text-[var(--tone-accent)]' : 'text-[var(--tone-ink-subtle)]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2 : 1.6} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account, Multi-Role Switcher & Accessibility Drawer */}
      <AnimatePresence>
        {accountOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setAccountOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-end bg-black/40 p-3 backdrop-blur-sm sm:p-4"
          >
            <motion.aside
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 40 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col overflow-y-auto p-6"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[16px] font-semibold text-[var(--tone-ink)]">
                    {currentUser?.fullName || 'Eduquench Member'}
                  </p>
                  <p className="text-[13px] text-[var(--tone-ink-subtle)]">
                    {currentUser?.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccountOpen(false)}
                  aria-label="Close account menu"
                  className="rounded-full p-1 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Role Switcher */}
              <div className="mt-6 border-t border-[var(--tone-border)] pt-5">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  <UserCheck className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                  <span>Active role workspace</span>
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {ROLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        switchRole(opt.role);
                        setTab('dashboard');
                        setAccountOpen(false);
                      }}
                      className={`h-10 rounded-xl border text-[13px] font-medium transition-colors ${
                        activeRole === opt.role
                          ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                          : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Reading & Accessibility Preferences */}
              <div className="mt-6 border-t border-[var(--tone-border)] pt-5">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  <Type className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                  <span>Reading preferences</span>
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFontPref('editorial')}
                    className={`h-9 flex-1 rounded-full border text-[12.5px] font-medium ${
                      fontPref === 'editorial'
                        ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                        : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                    }`}
                  >
                    Default font
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontPref('system')}
                    className={`h-9 flex-1 rounded-full border text-[12.5px] font-medium ${
                      fontPref === 'system'
                        ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                        : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                    }`}
                  >
                    System font
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {(['default', 'large', 'xlarge'] as const).map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setFontScale(sc)}
                      className={`h-9 rounded-full border text-[12px] font-medium capitalize ${
                        fontScale === sc
                          ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                          : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)]'
                      }`}
                    >
                      {sc === 'xlarge' ? 'Extra large' : sc}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 space-y-2 border-t border-[var(--tone-border)] pt-5">
                <PWAInstallButton variant="row" />
                <button
                  type="button"
                  onClick={() => {
                    resetDemoData();
                    setAccountOpen(false);
                  }}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--tone-border)] text-[13px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset local sample data</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    signOut();
                    setAccountOpen(false);
                    onGoLanding();
                  }}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--tone-danger-soft)] text-[13px] font-medium text-[var(--tone-danger)]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign out</span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
