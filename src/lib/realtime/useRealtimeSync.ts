import { useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../supabase';

export type RealtimeSyncStatus = 'live' | 'connecting' | 'reconnecting' | 'offline' | 'local';

export interface RealtimeTableBinding {
  /** Postgres table name inside `public` schema */
  table: string;
  /** Optional Postgres filter, e.g. `org_id=eq.<uuid>` or `user_id=eq.<uuid>` */
  filter?: string;
  /** Postgres event type to listen for */
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
}

export interface RealtimeChangeSignal {
  table: string;
  eventType: 'INSERT' | 'UPDATE' | 'DELETE' | 'RECONNECT' | 'FOCUS' | 'ONLINE' | 'BROADCAST';
  at: number;
}

export interface SubscribeRealtimeOptions {
  /** Unique channel name scoped to the active user/org/session */
  channelName: string;
  /** List of table bindings multiplexed onto one WebSocket channel */
  tables: RealtimeTableBinding[];
  /** Optional same-origin BroadcastChannel name for instant cross-tab sync in local/demo mode */
  broadcastChannelName?: string;
  /** Debounce window in ms to coalesce burst updates into a single authoritative refetch */
  debounceMs?: number;
  /** Re-run `onSync` whenever the tab/PWA returns to foreground or regains connectivity */
  syncOnFocus?: boolean;
  /** Enable subscription */
  enabled?: boolean;
  /** Callback fired when data should be re-fetched from Supabase */
  onSync: (signal: RealtimeChangeSignal) => void;
  /** Optional connection state observer */
  onStatus?: (status: RealtimeSyncStatus) => void;
}

const UUID_FILTER_VALUE_RE = /=eq\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

function isSafeFilter(filter?: string): boolean {
  if (!filter) return true;
  if (filter.includes('=eq.')) {
    return UUID_FILTER_VALUE_RE.test(filter);
  }
  return true;
}

/**
 * Multiplexed Supabase Realtime subscription helper.
 *
 * Keeps mobile PWA, laptop PWA, and web browsers synchronized by:
 *   1. Subscribing to all requested tables over a single WebSocket channel.
 *   2. Debouncing rapid bursts into one clean server-authoritative refetch.
 *   3. Triggering a catch-up refetch on reconnect, tab/PWA foreground, and `online`.
 *   4. Mirroring events over BroadcastChannel for instant same-browser multi-tab updates.
 */
export function subscribeRealtimeTables(options: SubscribeRealtimeOptions): () => void {
  const {
    channelName,
    tables,
    broadcastChannelName,
    debounceMs = 250,
    syncOnFocus = true,
    enabled = true,
    onSync,
    onStatus,
  } = options;

  if (!enabled) {
    onStatus?.('local');
    return () => {};
  }

  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let wasSubscribedOnce = false;
  const cleanups: Array<() => void> = [];

  const scheduleSync = (signal: RealtimeChangeSignal) => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) onSync(signal);
    }, debounceMs);
  };

  // Same-origin cross-tab sync (instant updates across multiple browser tabs)
  if (broadcastChannelName && typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(broadcastChannelName);
      bc.onmessage = (evt) => {
        const data = evt.data as { table?: string } | undefined;
        scheduleSync({
          table: data?.table || 'broadcast',
          eventType: 'BROADCAST',
          at: Date.now(),
        });
      };
      cleanups.push(() => bc.close());
    } catch {
      // Ignore BroadcastChannel unavailability
    }
  }

  // Re-sync whenever a mobile PWA is unlocked/foregrounded or connectivity returns
  if (syncOnFocus && typeof window !== 'undefined') {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleSync({ table: '*', eventType: 'FOCUS', at: Date.now() });
      }
    };
    const onFocus = () => {
      scheduleSync({ table: '*', eventType: 'FOCUS', at: Date.now() });
    };
    const onOnline = () => {
      onStatus?.(isSupabaseConfigured() ? 'reconnecting' : 'local');
      scheduleSync({ table: '*', eventType: 'ONLINE', at: Date.now() });
    };
    const onOffline = () => {
      onStatus?.('offline');
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    cleanups.push(() => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    });
  }

  const validBindings = tables.filter((t) => isSafeFilter(t.filter));
  if (!supabase || !isSupabaseConfigured() || validBindings.length === 0) {
    onStatus?.(
      typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'local'
    );
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      cleanups.forEach((fn) => fn());
    };
  }

  onStatus?.(
    typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'connecting'
  );

  let channel = supabase.channel(channelName);
  for (const binding of validBindings) {
    channel = channel.on(
      'postgres_changes',
      {
        event: binding.event || '*',
        schema: 'public',
        table: binding.table,
        ...(binding.filter ? { filter: binding.filter } : {}),
      },
      (payload) => {
        const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
        scheduleSync({ table: binding.table, eventType, at: Date.now() });
      }
    );
  }

  channel.subscribe((status) => {
    if (disposed) return;
    if (status === 'SUBSCRIBED') {
      onStatus?.('live');
      if (wasSubscribedOnce) {
        // Missed events may have occurred while disconnected — catch up from server truth
        scheduleSync({ table: '*', eventType: 'RECONNECT', at: Date.now() });
      }
      wasSubscribedOnce = true;
    } else if (status === 'TIMED_OUT' || status === 'CHANNEL_ERROR') {
      onStatus?.(
        typeof navigator !== 'undefined' && navigator.onLine === false
          ? 'offline'
          : 'reconnecting'
      );
    } else if (status === 'CLOSED') {
      onStatus?.('local');
    }
  });

  cleanups.push(() => {
    void supabase?.removeChannel(channel);
  });

  return () => {
    disposed = true;
    if (timer) clearTimeout(timer);
    cleanups.forEach((fn) => fn());
  };
}

/**
 * Emits a lightweight cross-tab sync hint so multiple open tabs in the same browser
 * refresh immediately without relying solely on local React state.
 */
export function broadcastLocalSync(broadcastChannelName: string, table: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const bc = new BroadcastChannel(broadcastChannelName);
    bc.postMessage({ table, at: Date.now() });
    bc.close();
  } catch {
    // Ignore
  }
}

/**
 * Reusable React hook wrapping `subscribeRealtimeTables` with stable callback refs
 * and live connection status reporting.
 */
export function useRealtimeSync(options: {
  channelName: string;
  tables: RealtimeTableBinding[];
  broadcastChannelName?: string;
  debounceMs?: number;
  syncOnFocus?: boolean;
  enabled?: boolean;
  onSync: (signal: RealtimeChangeSignal) => void;
}): RealtimeSyncStatus {
  const [status, setStatus] = useState<RealtimeSyncStatus>(() =>
    options.enabled !== false && isSupabaseConfigured() ? 'connecting' : 'local'
  );
  const onSyncRef = useRef(options.onSync);
  onSyncRef.current = options.onSync;

  const tablesKey = JSON.stringify(options.tables);

  useEffect(() => {
    const parsedTables = JSON.parse(tablesKey) as RealtimeTableBinding[];
    return subscribeRealtimeTables({
      channelName: options.channelName,
      tables: parsedTables,
      broadcastChannelName: options.broadcastChannelName,
      debounceMs: options.debounceMs,
      syncOnFocus: options.syncOnFocus,
      enabled: options.enabled,
      onSync: (signal) => onSyncRef.current(signal),
      onStatus: setStatus,
    });
  }, [
    options.channelName,
    options.broadcastChannelName,
    options.debounceMs,
    options.syncOnFocus,
    options.enabled,
    tablesKey,
  ]);

  return status;
}
