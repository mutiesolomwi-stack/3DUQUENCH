import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

const LAST_ONLINE_KEY = 'eduquench-last-online-at';
const KNOWN_VERSION_KEY = 'eduquench-active-build-version';
const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000; // Check every 30 minutes while open

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const checkStandalone = () => {
      const iosStandalone =
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      setIsInstalled(standaloneQuery.matches || iosStandalone);
    };

    checkStandalone();

    const ua = window.navigator.userAgent.toLowerCase();
    // Detect iPhone, iPad, iPod (including iPadOS 13+ reporting Macintosh with touch)
    const isTouchMac =
      ua.includes('macintosh') &&
      typeof navigator.maxTouchPoints === 'number' &&
      navigator.maxTouchPoints > 1;
    setIsIOS(/iphone|ipad|ipod/.test(ua) || isTouchMac);

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneQuery.addEventListener?.('change', checkStandalone);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneQuery.removeEventListener?.('change', checkStandalone);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
    } catch {
      // Prompt rejected or unavailable
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const stampOnline = () => {
      try {
        localStorage.setItem(LAST_ONLINE_KEY, new Date().toISOString());
      } catch {
        // Ignore storage errors
      }
    };

    if (navigator.onLine) {
      stampOnline();
    }

    const onOnline = () => {
      stampOnline();
      setIsOnline(true);
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function useConnectivityDetails() {
  const isOnline = useOnlineStatus();
  const [justReconnected, setJustReconnected] = useState(false);
  const [lastOnlineAt, setLastOnlineAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_ONLINE_KEY);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (isOnline) {
      const now = new Date().toISOString();
      setLastOnlineAt(now);
      try {
        localStorage.setItem(LAST_ONLINE_KEY, now);
      } catch {
        // Ignore
      }
    } else {
      setJustReconnected(false);
    }
  }, [isOnline]);

  useEffect(() => {
    let wasOffline = !isOnline;
    const onOffline = () => {
      wasOffline = true;
    };
    const onOnline = () => {
      if (wasOffline) {
        setJustReconnected(true);
        wasOffline = false;
        window.setTimeout(() => setJustReconnected(false), 3800);
      }
    };
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { isOnline, justReconnected, lastOnlineAt };
}

// ============================================================================
// Service Worker Update Lifecycle Controller
// ============================================================================

interface SwState {
  needRefresh: boolean;
  offlineReady: boolean;
  isUpdating: boolean;
  activeVersion: string | null;
}

let swState: SwState = {
  needRefresh: false,
  offlineReady: false,
  isUpdating: false,
  activeVersion: null,
};

let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swRegistration: ServiceWorkerRegistration | null = null;
let swInitialized = false;
let controllerReloadScheduled = false;
let lastServerVersionChecked: string | null = null;

const swListeners = new Set<(state: SwState) => void>();

function emitSwState(next: Partial<SwState>) {
  swState = { ...swState, ...next };
  swListeners.forEach((listener) => listener(swState));
}

function reloadOnce() {
  if (controllerReloadScheduled || typeof window === 'undefined') return;
  controllerReloadScheduled = true;
  window.location.reload();
}

function watchInstallingWorker(worker: ServiceWorker | null) {
  if (!worker) return;
  worker.addEventListener('statechange', () => {
    if (worker.state === 'installed' && navigator.serviceWorker.controller) {
      // A brand-new service worker has finished installing and is waiting to activate
      emitSwState({ needRefresh: true });
    }
  });
}

async function checkBuildVersionEndpoint(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return;
    const data = (await res.json()) as { version?: string };
    if (!data.version) return;

    lastServerVersionChecked = data.version;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(KNOWN_VERSION_KEY);
    } catch {
      // Ignore storage access errors
    }

    if (!stored) {
      try {
        localStorage.setItem(KNOWN_VERSION_KEY, data.version);
      } catch {
        // Ignore
      }
      return;
    }

    if (stored !== data.version) {
      // Deployed bundle version changed — prompt user and trigger SW check
      emitSwState({ needRefresh: true });
      await swRegistration?.update();
    }
  } catch {
    // Offline or running dev server without static dist/version.json
  }
}

export async function checkForAppUpdate(): Promise<void> {
  if (typeof window === 'undefined' || navigator.onLine === false) return;
  try {
    await swRegistration?.update();
  } catch {
    // Ignore transient network errors when checking for updates
  }
  await checkBuildVersionEndpoint();
}

export function registerServiceWorker(): void {
  if (swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swInitialized = true;

  // Reload exactly once when the newly activated service worker takes control
  const hadInitialController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadInitialController || swState.isUpdating) {
      reloadOnce();
    }
  });

  // Listen for activation broadcasts from our Workbox SW
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: string; version?: string } | undefined;
    if (data?.type === 'SW_ACTIVATED' && data.version) {
      emitSwState({ activeVersion: data.version });
    }
  });

  try {
    swUpdateFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        emitSwState({ needRefresh: true });
      },
      onOfflineReady() {
        emitSwState({ offlineReady: true });
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration) return;
        swRegistration = registration;

        // 1. If a worker is already waiting (e.g., user reopened the installed app), show banner now
        if (registration.waiting && navigator.serviceWorker.controller) {
          emitSwState({ needRefresh: true });
        }

        // 2. Watch for any newly discovered update
        if (registration.installing) {
          watchInstallingWorker(registration.installing);
        }
        registration.addEventListener('updatefound', () => {
          watchInstallingWorker(registration.installing);
        });

        // 3. Proactively check for updates on launch (when online)
        void checkForAppUpdate();

        // 4. Periodic background check every 30 minutes
        window.setInterval(() => {
          void checkForAppUpdate();
        }, UPDATE_CHECK_INTERVAL_MS);

        // 5. Check when user returns to the installed app or regains internet connectivity
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            void checkForAppUpdate();
          }
        });
        window.addEventListener('focus', () => {
          void checkForAppUpdate();
        });
        window.addEventListener('online', () => {
          void checkForAppUpdate();
        });
      },
      onRegisterError() {
        // Optional in constrained sandboxed preview iframes
      },
    });
  } catch {
    // Ignore registration issues in restricted environments
  }
}

export async function applyPendingAppUpdate(): Promise<void> {
  emitSwState({ isUpdating: true });

  if (lastServerVersionChecked) {
    try {
      localStorage.setItem(KNOWN_VERSION_KEY, lastServerVersionChecked);
    } catch {
      // Ignore
    }
  }

  try {
    // Explicitly instruct any waiting worker to skip waiting immediately
    if (swRegistration?.waiting) {
      swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    }
    // Also trigger vite-plugin-pwa's update handler (sends SKIP_WAITING + awaits controllerchange)
    if (swUpdateFn) {
      await swUpdateFn(true);
    }
  } catch {
    // Fall through to guaranteed reload
  }

  // Fallback reload guard in case controllerchange already fired or no SW is waiting
  window.setTimeout(() => {
    reloadOnce();
  }, 600);
}

/**
 * Deletes all Eduquench caches and forces a fresh reload from the network.
 */
export async function clearAppCachesAndReload(): Promise<void> {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('eduquench-') || key.startsWith('workbox-'))
          .map((key) => caches.delete(key))
      );
    }
    if (swRegistration?.active) {
      swRegistration.active.postMessage({ type: 'CLEAR_OLD_CACHES' });
    }
  } catch {
    // Ignore cache API errors
  }
  reloadOnce();
}

export function useServiceWorkerUpdate() {
  const [state, setState] = useState<SwState>(swState);

  useEffect(() => {
    swListeners.add(setState);
    setState(swState);
    return () => {
      swListeners.delete(setState);
    };
  }, []);

  const dismissUpdate = () => emitSwState({ needRefresh: false });
  const dismissOfflineReady = () => emitSwState({ offlineReady: false });

  return {
    needRefresh: state.needRefresh,
    offlineReady: state.offlineReady,
    isUpdating: state.isUpdating,
    activeVersion: state.activeVersion,
    updateApp: applyPendingAppUpdate,
    checkForUpdate: checkForAppUpdate,
    clearCachesAndReload: clearAppCachesAndReload,
    dismissUpdate,
    dismissOfflineReady,
  };
}
