import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import {
  APP_VERSION,
  BUILD_ID,
  BUILD_TIME,
  detectClientPlatform,
  EXPECTED_SW_VERSION,
  getSafeSupabaseHost,
} from '../../lib/appVersion';
import {
  MENU_CONFIG_VERSION,
  resolveAuthorizedMenu,
  ROLE_LABELS,
} from '../../lib/navigation/navConfig';
import { isSupabaseConfigured, SUPABASE_CONFIG } from '../../lib/supabase';
import { checkForAppUpdate, useServiceWorkerUpdate } from '../../lib/pwa';
import { formatEAT } from '../../lib/verification';
import { iosSpringSheet } from '../../lib/motion';

interface MenuDiagnosticModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Authorized Development & Admin Diagnostic View
 *
 * Displays non-sensitive identity, role, permission, menu, and version metadata
 * so developers can compare Android (installed PWA / browser) vs Web side by side.
 * NEVER displays passwords, authentication tokens, cookies, or secret keys.
 */
export const MenuDiagnosticModal: React.FC<MenuDiagnosticModalProps> = ({ open, onClose }) => {
  const {
    state,
    session,
    currentUser,
    isLiveAuth,
    syncStatus,
    lastSyncedAt,
    accountContextSource,
    accountContextError,
    refreshAccountContext,
  } = useEduquench();
  const { activeVersion } = useServiceWorkerUpdate();
  const [copied, setCopied] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const platform = useMemo(() => detectClientPlatform(), [open]);

  const activeRole = session?.activeRole || 'student';
  const activeOrgId = session?.activeOrgId || '';
  const activeOrg = state.organizations.find((o) => o.id === activeOrgId) || null;
  const memberships = currentUser?.roles || [];

  const resolution = useMemo(
    () =>
      resolveAuthorizedMenu({
        memberships,
        activeRole,
        activeOrgId,
        isLiveAuth,
      }),
    [memberships, activeRole, activeOrgId, isLiveAuth]
  );

  const snapshot = useMemo(
    () => ({
      capturedAt: new Date().toISOString(),
      platform: platform.id,
      platformLabel: platform.label,
      displayMode: platform.displayMode,
      viewportWidth: platform.viewportWidth,
      online: platform.online,
      appVersion: APP_VERSION,
      buildId: BUILD_ID,
      builtAt: BUILD_TIME,
      serviceWorkerVersion: activeVersion || EXPECTED_SW_VERSION,
      menuConfigVersion: MENU_CONFIG_VERSION,
      supabaseConfigured: isSupabaseConfigured(),
      supabaseHost: getSafeSupabaseHost(SUPABASE_CONFIG.url),
      authMode: isLiveAuth ? 'supabase_live' : 'local_demo',
      contextSource: accountContextSource,
      syncStatus,
      lastSyncedAt,
      accountContextError,
      authenticatedUserId: session?.userId || null,
      profileId: currentUser?.id || null,
      activeInstitutionId: activeOrgId || null,
      activeInstitutionName: activeOrg?.name || null,
      assignedRoles: memberships.map((m) => ({ orgId: m.orgId, role: m.role })),
      activeRole: resolution.activeRole,
      roleValidated: resolution.roleValidated,
      dashboardRoute: resolution.dashboardRoute,
      permissions: resolution.permissions,
      authorizedMenuItems: resolution.navItems.map((i) => ({
        id: i.id,
        label: i.label,
        route: i.route,
        requiredPermission: i.requiredPermission,
        section: i.section,
      })),
    }),
    [
      platform,
      activeVersion,
      isLiveAuth,
      accountContextSource,
      syncStatus,
      lastSyncedAt,
      accountContextError,
      session?.userId,
      currentUser?.id,
      activeOrgId,
      activeOrg?.name,
      memberships,
      resolution,
    ]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshAccountContext(), checkForAppUpdate()]);
    } finally {
      setRefreshing(false);
    }
  };

  const rows: Array<[string, string]> = [
    ['Platform', `${platform.label} (${platform.displayMode}, ${platform.viewportWidth}px)`],
    ['App version', APP_VERSION],
    ['Build ID', BUILD_ID],
    ['Service worker', activeVersion || `${EXPECTED_SW_VERSION} (not yet queried)`],
    ['Menu config version', MENU_CONFIG_VERSION],
    ['Supabase host', getSafeSupabaseHost(SUPABASE_CONFIG.url)],
    ['Auth mode / source', `${isLiveAuth ? 'Live Supabase' : 'Local demo'} · ${accountContextSource}`],
    ['Sync status', `${syncStatus}${lastSyncedAt ? ` (${formatEAT(lastSyncedAt)})` : ''}`],
    ['Authenticated UUID', session?.userId || 'None'],
    ['Profile ID', currentUser?.id || 'None'],
    ['Institution ID', activeOrg ? `${activeOrgId} (${activeOrg.name})` : activeOrgId || 'None'],
    ['Active role', `${ROLE_LABELS[resolution.activeRole]} (${resolution.activeRole})`],
    ['Role validated', resolution.roleValidated ? 'Yes' : 'No (fallback applied)'],
    ['Dashboard route', resolution.dashboardRoute],
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-sm sm:p-5"
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Menu and account diagnostics"
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            className="tone-paper flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[var(--tone-border)] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
                  Menu &amp; role diagnostics
                </h2>
                <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                  Compare Android and web snapshots side by side. Tokens, passwords, and keys are never shown.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close diagnostics"
                className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4 sm:px-6">
              {accountContextError && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[var(--tone-danger)]/30 bg-[var(--tone-danger-soft)] p-3 text-[12.5px] text-[var(--tone-danger)]">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{accountContextError}</span>
                </div>
              )}

              <dl className="divide-y divide-[var(--tone-border)] rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/30">
                {rows.map(([label, value]) => (
                  <div
                    key={label}
                    className="grid grid-cols-1 gap-1 px-3.5 py-2.5 text-[12.5px] sm:grid-cols-3 sm:gap-3"
                  >
                    <dt className="font-medium text-[var(--tone-ink-subtle)]">{label}</dt>
                    <dd className="font-mono-code break-all text-[var(--tone-ink)] sm:col-span-2">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>

              <div>
                <h3 className="text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  Assigned roles ({memberships.length})
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {memberships.length === 0 ? (
                    <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                      No memberships returned for this session.
                    </span>
                  ) : (
                    memberships.map((m, idx) => (
                      <span
                        key={`${m.orgId}-${m.role}-${idx}`}
                        className="font-mono-code rounded-md border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/50 px-2 py-1 text-[11.5px] text-[var(--tone-ink)]"
                      >
                        {m.role} @ {m.orgId}
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  Authorized menu items ({resolution.navItems.length})
                </h3>
                <div className="mt-2 space-y-1.5">
                  {resolution.navItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--tone-border)] px-3 py-2 text-[12.5px]"
                    >
                      <span className="font-medium text-[var(--tone-ink)]">
                        {item.label}{' '}
                        <span className="font-mono-code text-[11px] text-[var(--tone-ink-subtle)]">
                          ({item.id})
                        </span>
                      </span>
                      <span className="font-mono-code text-[11px] text-[var(--tone-ink-muted)]">
                        {item.requiredPermission} · {item.route}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-[12.5px] font-semibold text-[var(--tone-ink)]">
                  Permissions ({resolution.permissions.length})
                </h3>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {resolution.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="font-mono-code rounded-md border border-[var(--tone-border)] bg-[var(--tone-paper)] px-2 py-0.5 text-[11px] text-[var(--tone-ink-muted)]"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--tone-border)] px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh &amp; check update</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)]"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied JSON' : 'Copy JSON snapshot'}</span>
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
