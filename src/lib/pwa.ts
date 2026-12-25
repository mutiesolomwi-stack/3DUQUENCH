import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

const LAST_ONLINE_KEY = 'eduquench-last-online-at';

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

// Shared Workbox SW lifecycle state so UI prompts stay decoupled from main.tsx
interface SwState {
  needRefresh: boolean;
  offlineReady: boolean;
}

let swState: SwState = { needRefresh: false, offlineReady: false };
let swUpdateFn: ((reloadPage?: boolean) => Promise<void>) | null = null;
let swInitialized = false;
const swListeners = new Set<(state: SwState) => void>();

function emitSwState(next: Partial<SwState>) {
  swState = { ...swState, ...next };
  swListeners.forEach((listener) => listener(swState));
}

export function registerServiceWorker(): void {
  if (swInitialized || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }
  swInitialized = true;

  try {
    swUpdateFn = registerSW({
      immediate: true,
      onNeedRefresh() {
        emitSwState({ needRefresh: true });
      },
      onOfflineReady() {
        emitSwState({ offlineReady: true });
      },
      onRegisterError() {
        // Optional in constrained sandboxed preview iframes
      },
    });
  } catch {
    // Ignore registration issues in restricted environments
  }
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

  const updateApp = async () => {
    if (swUpdateFn) {
      await swUpdateFn(true);
    } else {
      window.location.reload();
    }
  };

  const dismissUpdate = () => emitSwState({ needRefresh: false });
  const dismissOfflineReady = () => emitSwState({ offlineReady: false });

  return {
    needRefresh: state.needRefresh,
    offlineReady: state.offlineReady,
    updateApp,
    dismissUpdate,
    dismissOfflineReady,
  };
}
