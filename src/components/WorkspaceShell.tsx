import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  CloudOff,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  Stethoscope,
  Sun,
  Type,
  UserCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { FloatingGlassNav, type GlassNavItem } from './FloatingGlassNav';
import { StudentView } from './views/StudentView';
import { TeacherView } from './views/TeacherView';
import { AdminView } from './views/AdminView';
import { SystemAdminView } from './views/SystemAdminView';
import { ParentView } from './views/ParentView';
import { ChatView } from './views/ChatView';
import { ReportsAndCertsView } from './views/ReportsAndCertsView';
import { SetupWorkspace } from './setup/SetupWorkspace';
import { NotificationBell } from './notifications/NotificationBell';
import { NotificationsView } from './notifications/NotificationsView';
import { PWAInstallButton } from './PWAInstallButton';
import { PendingSchoolApprovalScreen } from './PendingSchoolApprovalScreen';
import { MenuDiagnosticModal } from './diagnostics/MenuDiagnosticModal';
import { useEduquench } from '../store/useEduquenchStore';
import { useTheme } from '../lib/theme';
import { formatEAT } from '../lib/verification';
import { iosSpringSheet } from '../lib/motion';
import {
  canAccessSetupTab,
  hasPermission,
  MENU_CONFIG_VERSION,
  resolveAuthorizedMenu,
  resolveSafeTab,
  ROLE_OPTIONS,
  ROLE_SHORT_LABELS,
  type WorkspaceTab,
} from '../lib/navigation/navConfig';
import { APP_VERSION } from '../lib/appVersion';
import { saveAccountPreferences } from '../lib/auth/accountContextSync';

interface WorkspaceShellProps {
  onGoLanding: () => void;
  onOpenCertVerify: (code?: string) => void;
  onOpenInvitePreview: (token: string) => void;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  onGoLanding,
  onOpenCertVerify,
  onOpenInvitePreview,
}) => {
  const {
    state,
    session,
    currentUser,
    isLiveAuth,
    syncStatus,
    lastSyncedAt,
    accountContextError,
    authorizedRoles,
    refreshAccountContext,
    refreshWorkspaceData,
    switchRole,
    switchActiveOrg,
    signOut,
  } = useEduquench();
  const { theme, toggleTheme, fontPref, setFontPref, fontScale, setFontScale } = useTheme();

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
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setAccountOpen(false);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
      onGoLanding();
    }
  };

  const requestedRole = session?.activeRole || 'student';
  const requestedOrgId = session?.activeOrgId || state.organizations[0]?.id || '';
  const memberships = currentUser?.roles || [];

  // Single authoritative menu & permission resolution shared by Android/mobile, tablet & web
  const menuResolution = useMemo(
    () =>
      resolveAuthorizedMenu({
        memberships,
        activeRole: requestedRole,
        activeOrgId: requestedOrgId,
        isLiveAuth,
      }),
    [memberships, requestedRole, requestedOrgId, isLiveAuth]
  );

  const activeRole = menuResolution.activeRole;
  const activeOrgId = menuResolution.activeOrgId || requestedOrgId;
  const activeOrg = state.organizations.find((o) => o.id === activeOrgId) || state.organizations[0];
  const isPendingSchoolAdmin =
    activeRole === 'school_admin' && Boolean(activeOrg) && activeOrg.status !== 'approved';
  const safeTab = isPendingSchoolAdmin ? 'dashboard' : resolveSafeTab(tab, activeRole);
  const canAccessSetup = !isPendingSchoolAdmin && canAccessSetupTab(activeRole);
  const navDefinitions = isPendingSchoolAdmin
    ? menuResolution.navItems.filter((item) => item.id === 'dashboard')
    : menuResolution.navItems;

  // Allow diagnostics for admins, or during dev/localhost preview testing
  const isLocalDevHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      import.meta.env.DEV);
  const canViewDiagnostics =
    hasPermission(activeRole, 'diagnostics:view') || isLocalDevHost || !isLiveAuth;

  // Organizations this user is permitted to switch between
  const accessibleOrgs = useMemo(() => {
    if (!currentUser) return state.organizations;
    if (currentUser.roles.some((r) => r.role === 'system_admin')) return state.organizations;
    const allowedIds = new Set(currentUser.roles.map((r) => r.orgId));
    const filtered = state.organizations.filter((o) => allowedIds.has(o.id));
    return filtered.length > 0 ? filtered : activeOrg ? [activeOrg] : [];
  }, [activeOrg, currentUser, state.organizations]);

  const handleNavClick = (id: string) => {
    if (id === 'verify') {
      onOpenCertVerify('EQ-2027-K9M2');
      return;
    }
    setTab(id as WorkspaceTab);
  };

  const navItems: GlassNavItem[] = navDefinitions.map((def) => ({
    id: def.id,
    label: def.label,
    icon: def.icon,
    active: def.id === safeTab,
    onClick: () => handleNavClick(def.id),
  }));

  const logoutNavItem: GlassNavItem = {
    id: 'logout',
    label: signingOut ? 'Logging out…' : 'Log out',
    icon: LogOut,
    onClick: () => void handleSignOut(),
  };

  const mobileMenuItems: GlassNavItem[] = navItems.flatMap((item) =>
    item.id === 'notifications' ? [item, logoutNavItem] : [item]
  );

  // Mobile bottom bar never silently drops authorized items:
  // If > 5 authorized items exist, keep the first 4 primary items + a "More" button opening the full drawer.
  const hasOverflowMobileNav = navItems.length > 5;
  const mobileBarItems = hasOverflowMobileNav ? navItems.slice(0, 4) : navItems;

  const workspaceNavDefs = navDefinitions.filter((d) => d.section === 'workspace');
  const toolNavDefs = navDefinitions.filter((d) => d.section === 'tools');

  // Role switcher displays strictly authorized roles for live accounts,
  // or clearly labeled demo explorer choices during offline preview mode.
  const displayedRoleOptions = isLiveAuth
    ? ROLE_OPTIONS.filter((opt) => authorizedRoles.includes(opt.role))
    : ROLE_OPTIONS;

  const handleThemeToggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    toggleTheme();
    if (isLiveAuth) void saveAccountPreferences({ theme: next });
  };

  const handleFontPrefChange = (next: 'editorial' | 'system') => {
    setFontPref(next);
    if (isLiveAuth) void saveAccountPreferences({ fontPref: next });
  };

  const handleFontScaleChange = (next: 'default' | 'large' | 'xlarge') => {
    setFontScale(next);
    if (isLiveAuth) void saveAccountPreferences({ fontScale: next });
  };

  const renderSyncPill = () => {
    const isSyncing = syncStatus === 'syncing';
    const isOffline = syncStatus === 'offline';
    const isError = syncStatus === 'error';
    const label = isOffline
      ? 'Offline'
      : isError
        ? 'Sync error'
        : isSyncing
          ? 'Syncing…'
          : syncStatus === 'synced'
            ? 'Synced'
            : 'Local';

    return (
      <button
        type="button"
        onClick={() => void refreshAccountContext()}
        title={lastSyncedAt ? `Last synced ${formatEAT(lastSyncedAt)}` : 'Synchronize account'}
        className={`inline-flex min-h-[30px] items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] font-medium transition-colors ${
          isError
            ? 'border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
            : isOffline
              ? 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
              : syncStatus === 'synced'
                ? 'border-[var(--tone-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                : 'border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 text-[var(--tone-ink-muted)]'
        }`}
      >
        {isError ? (
          <AlertCircle className="h-3 w-3 shrink-0" strokeWidth={1.9} />
        ) : isOffline ? (
          <CloudOff className="h-3 w-3 shrink-0" strokeWidth={1.9} />
        ) : isSyncing ? (
          <RefreshCw className="h-3 w-3 shrink-0 animate-spin" strokeWidth={1.9} />
        ) : (
          <CheckCircle2 className="h-3 w-3 shrink-0" strokeWidth={1.9} />
        )}
        <span>{label}</span>
      </button>
    );
  };

  const renderMain = () => {
    if (isPendingSchoolAdmin && activeOrg) {
      return (
        <PendingSchoolApprovalScreen
          organization={activeOrg}
          applicant={currentUser}
          onRefresh={async () => {
            await refreshAccountContext();
            await refreshWorkspaceData('*');
          }}
          onSignOut={handleSignOut}
        />
      );
    }
    if (safeTab === 'setup' && canAccessSetup) {
      return <SetupWorkspace onOpenInvitePreview={onOpenInvitePreview} />;
    }
    if (safeTab === 'chat') return <ChatView />;
    if (safeTab === 'reports') {
      return <ReportsAndCertsView onVerifyCert={(c) => onOpenCertVerify(c)} />;
    }
    if (safeTab === 'notifications') {
      return <NotificationsView onNavigateTab={(next) => setTab(next)} />;
    }
    if (activeRole === 'student') return <StudentView />;
    if (activeRole === 'teacher' || activeRole === 'assistant') {
      return <TeacherView onOpenSetup={canAccessSetup ? () => setTab('setup') : undefined} />;
    }
    if (activeRole === 'system_admin') return <SystemAdminView />;
    if (activeRole === 'school_admin') {
      return <AdminView onNavigateTab={(next) => setTab(next)} />;
    }
    return <ParentView />;
  };

  return (
    <div className="min-h-dvh bg-[var(--tone-canvas)] pb-24 text-[var(--tone-ink)] md:pb-16 lg:flex lg:pb-0">
      {/* Desktop / Laptop Persistent Unified Sidebar (driven by shared navConfig) */}
      <aside
        aria-label="Desktop workspace navigation"
        className="no-print hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-[252px] lg:shrink-0 lg:flex-col lg:border-r lg:border-[var(--tone-border)] lg:bg-[var(--tone-paper)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--tone-border)] px-5 py-4">
          <button
            type="button"
            onClick={onGoLanding}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-85"
          >
            <BrandLogo size={32} />
            <div className="min-w-0">
              <p className="text-[15.5px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
                Eduquench
              </p>
              <p className="truncate text-[11px] text-[var(--tone-ink-subtle)]">
                {activeOrg?.brandLabel || activeOrg?.name || 'Verified attendance'}
              </p>
            </div>
          </button>
        </div>

        {/* Multi-institution selector when user belongs to > 1 school */}
        {accessibleOrgs.length > 1 && (
          <div className="border-b border-[var(--tone-border)] px-4 py-3">
            <label
              htmlFor="desktop-org-select"
              className="mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--tone-ink-subtle)]"
            >
              Institution
            </label>
            <select
              id="desktop-org-select"
              value={activeOrgId}
              onChange={(e) => switchActiveOrg(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 px-2.5 text-[12.5px] font-medium text-[var(--tone-ink)] focus:border-[var(--tone-accent)]"
            >
              {accessibleOrgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
          <div>
            <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--tone-ink-subtle)]">
              Workspace
            </p>
            <div className="space-y-0.5">
              {workspaceNavDefs.map((item) => {
                const Icon = item.icon;
                const active = item.id === safeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[12px] px-3 text-[13.5px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                        : 'text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.7} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[var(--tone-ink-subtle)]">
              Tools
            </p>
            <div className="space-y-0.5">
              {toolNavDefs.map((item) => {
                const Icon = item.icon;
                const active = item.id === safeTab;
                return (
                  <React.Fragment key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-[12px] px-3 text-[13.5px] font-medium transition-colors ${
                        active
                          ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                          : 'text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.7} />
                      <span>{item.label}</span>
                    </button>
                    {item.id === 'notifications' && (
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={() => void handleSignOut()}
                        className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[12px] px-3 text-[13.5px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-danger-soft)] hover:text-[var(--tone-danger)] disabled:opacity-60"
                      >
                        <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                        <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
                      </button>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </nav>

        {/* Sidebar Footer: Sync Status, Theme, Account */}
        <div className="space-y-2.5 border-t border-[var(--tone-border)] p-3.5">
          <div className="flex items-center justify-between gap-2 px-1">
            {renderSyncPill()}
            <button
              type="button"
              onClick={handleThemeToggle}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-2 text-left transition-colors hover:border-[var(--tone-accent-border)]"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tone-accent-soft)] text-[12px] font-semibold text-[var(--tone-accent)]">
              {currentUser?.avatarInitials || 'EQ'}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-[var(--tone-ink)]">
                {currentUser?.fullName || 'Eduquench Member'}
              </p>
              <p className="truncate text-[11.5px] text-[var(--tone-ink-subtle)]">
                {ROLE_SHORT_LABELS[activeRole]}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="min-w-0 flex-1">
        {/* Mobile & Tablet Floating Glass Top Bar (passes mobileMenuItems so mobile gets ONE clean drawer, never duplicate icon pills) */}
        <div className="lg:hidden">
          <FloatingGlassNav
            items={navItems}
            mobileMenuItems={mobileMenuItems}
            onLogoClick={onGoLanding}
            actionLabel={ROLE_SHORT_LABELS[activeRole]}
            onActionClick={() => setAccountOpen(true)}
            actionVariant="contrast"
            userInitials={currentUser?.avatarInitials || 'EQ'}
            onUserClick={() => setAccountOpen(true)}
            rightSlot={
              <div className="flex shrink-0 items-center gap-1">
                <NotificationBell
                  onOpenCentre={() => setTab('notifications')}
                  onNavigate={(next) => setTab(next)}
                />
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  aria-label="Log out"
                  title="Log out"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-danger-soft)] hover:text-[var(--tone-danger)] active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-danger)]/40 disabled:opacity-60 sm:w-auto sm:gap-1.5 sm:border sm:border-[var(--tone-border)] sm:bg-[var(--tone-paper)] sm:px-3"
                >
                  <LogOut className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" strokeWidth={1.8} />
                  <span className="hidden text-[12.5px] font-medium sm:inline">
                    {signingOut ? 'Logging out…' : 'Log out'}
                  </span>
                </button>
              </div>
            }
          />
        </div>

        {/* Desktop Compact Top Utility Bar */}
        <header className="no-print sticky top-0 z-20 hidden items-center justify-between border-b border-[var(--tone-border)] bg-[var(--tone-canvas)]/90 px-8 py-3 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-3 text-[13px] text-[var(--tone-ink-subtle)]">
            <span className="font-semibold text-[var(--tone-ink)]">
              {navDefinitions.find((d) => d.id === safeTab)?.label || 'Dashboard'}
            </span>
            <span>·</span>
            <span>{activeOrg?.name || 'Eduquench'}</span>
            {lastSyncedAt && (
              <>
                <span>·</span>
                <span className="tabular-nums text-[12px]">
                  Updated {formatEAT(lastSyncedAt)}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <NotificationBell
              onOpenCentre={() => setTab('notifications')}
              onNavigate={(next) => setTab(next)}
            />
            <button
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              aria-label="Log out"
              title="Log out"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-danger)]/35 hover:bg-[var(--tone-danger-soft)] hover:text-[var(--tone-danger)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-danger)]/40 disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)]"
            >
              <span>{ROLE_SHORT_LABELS[activeRole]}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-5 pt-24 sm:px-6 sm:pt-28 lg:px-8 lg:pb-14 lg:pt-8">
          {accountContextError && (
            <div
              role="alert"
              className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] px-4 py-3 text-[13px] text-[var(--tone-danger)]"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                <span>Could not verify your role memberships: {accountContextError}</span>
              </span>
              <button
                type="button"
                onClick={() => void refreshAccountContext()}
                className="rounded-full border border-[var(--tone-danger)]/40 px-3 py-1 text-[12px] font-semibold"
              >
                Retry
              </button>
            </div>
          )}
          {renderMain()}
        </main>
      </div>

      {/* Mobile Bottom Navigation (same authoritative items, >= 44px touch targets, never truncates without "More") */}
      <nav
        aria-label="Mobile workspace navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--tone-border)] bg-[var(--tone-paper)] px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 backdrop-blur-md md:hidden"
      >
        {mobileBarItems.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              aria-current={item.active ? 'page' : undefined}
              className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-medium transition-colors ${
                item.active ? 'text-[var(--tone-accent)]' : 'text-[var(--tone-ink-subtle)]'
              }`}
            >
              <Icon className="h-5 w-5" strokeWidth={item.active ? 2 : 1.6} />
              <span>{item.label}</span>
            </button>
          );
        })}
        {hasOverflowMobileNav && (
          <button
            type="button"
            onClick={() => setAccountOpen(true)}
            aria-label="Open full navigation and account menu"
            className="flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] font-medium text-[var(--tone-ink-subtle)] transition-colors hover:text-[var(--tone-ink)]"
          >
            <Menu className="h-5 w-5" strokeWidth={1.6} />
            <span>More</span>
          </button>
        )}
      </nav>

      {/* Account, Authorized Role Switcher, Institution & Preferences Drawer */}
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
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-semibold text-[var(--tone-ink)]">
                    {currentUser?.fullName || 'Eduquench Member'}
                  </p>
                  <p className="truncate text-[13px] text-[var(--tone-ink-subtle)]">
                    {currentUser?.email}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    {renderSyncPill()}
                    <span className="font-mono-code text-[11px] text-[var(--tone-ink-subtle)]">
                      v{APP_VERSION} · {MENU_CONFIG_VERSION}
                    </span>
                  </div>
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

              {/* Mobile drawer mirror of all authorized navigation sections */}
              <div className="mt-5 border-t border-[var(--tone-border)] pt-4 lg:hidden">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--tone-ink-subtle)]">
                  Sections ({navDefinitions.length})
                </p>
                <div className="space-y-1">
                  {navDefinitions.map((item) => {
                    const Icon = item.icon;
                    const active = item.id === safeTab;
                    return (
                      <React.Fragment key={item.id}>
                        <button
                          type="button"
                          onClick={() => {
                            handleNavClick(item.id);
                            setAccountOpen(false);
                          }}
                          className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-[13px] font-medium transition-colors ${
                            active
                              ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                              : 'text-[var(--tone-ink-muted)] hover:bg-[var(--tone-paper-muted)] hover:text-[var(--tone-ink)]'
                          }`}
                        >
                          <Icon className="h-4 w-4 shrink-0" strokeWidth={active ? 2 : 1.7} />
                          <span>{item.label}</span>
                        </button>
                        {item.id === 'notifications' && (
                          <button
                            type="button"
                            disabled={signingOut}
                            onClick={() => void handleSignOut()}
                            className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 text-[13px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:bg-[var(--tone-danger-soft)] hover:text-[var(--tone-danger)] disabled:opacity-60"
                          >
                            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.7} />
                            <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
                          </button>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {/* Active Institution Switcher */}
              {accessibleOrgs.length > 1 && (
                <div className="mt-6 border-t border-[var(--tone-border)] pt-5">
                  <label
                    htmlFor="drawer-org-select"
                    className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-ink)]"
                  >
                    <Building2 className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                    <span>Active institution</span>
                  </label>
                  <select
                    id="drawer-org-select"
                    value={activeOrgId}
                    onChange={(e) => switchActiveOrg(e.target.value)}
                    className="mt-2.5 h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 px-3 text-[13px] font-medium text-[var(--tone-ink)] focus:border-[var(--tone-accent)]"
                  >
                    {accessibleOrgs.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name} ({org.county})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Role Switcher (Strictly authorized roles in live mode) */}
              <div className="mt-6 border-t border-[var(--tone-border)] pt-5">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  <UserCheck className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                  <span>
                    {isLiveAuth ? 'Your authorized roles' : 'Active role workspace (demo)'}
                  </span>
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {displayedRoleOptions.map((opt) => (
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

              {/* Synced Reading & Theme Preferences */}
              <div className="mt-6 border-t border-[var(--tone-border)] pt-5">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  <Type className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
                  <span>Reading &amp; display preferences</span>
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleFontPrefChange('editorial')}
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
                    onClick={() => handleFontPrefChange('system')}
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
                      onClick={() => handleFontScaleChange(sc)}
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
                {isLiveAuth && (
                  <p className="mt-2 text-[11.5px] text-[var(--tone-ink-subtle)]">
                    Saved preferences sync automatically across your phone, laptop, and browser.
                  </p>
                )}
              </div>

              <div className="mt-6 space-y-2 border-t border-[var(--tone-border)] pt-5">
                <PWAInstallButton variant="row" />
                {canViewDiagnostics && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountOpen(false);
                      setDiagnosticsOpen(true);
                    }}
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[var(--tone-border)] text-[13px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
                  >
                    <Stethoscope className="h-3.5 w-3.5" />
                    <span>Menu &amp; role diagnostics</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-full bg-[var(--tone-danger-soft)] text-[13px] font-medium text-[var(--tone-danger)] transition-opacity disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{signingOut ? 'Logging out…' : 'Log out'}</span>
                </button>
              </div>
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <MenuDiagnosticModal open={diagnosticsOpen} onClose={() => setDiagnosticsOpen(false)} />
    </div>
  );
};
