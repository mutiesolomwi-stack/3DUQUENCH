import { isSupabaseConfigured, supabase } from '../supabase';

export type LiveSessionEventType =
  | 'window:updated'
  | 'code:submitted'
  | 'challenge:sent'
  | 'challenge:answered'
  | 'challenge:missed';

export interface LiveBroadcastPayload {
  type: LiveSessionEventType;
  sessionId: string;
  eventId: string;
  at: string;
  data?: Record<string, string | number | boolean | null>;
}

/**
 * Subscribes to live session updates over Supabase Realtime Broadcast AND
 * a same-origin BroadcastChannel so multiple open browser tabs stay in sync
 * even in local/offline preview mode.
 */
export function subscribeToLiveSession(
  sessionId: string,
  onEvent: (payload: LiveBroadcastPayload) => void
): () => void {
  const seenIds = new Set<string>();
  const safeDispatch = (payload: LiveBroadcastPayload) => {
    if (!payload || payload.sessionId !== sessionId) return;
    if (seenIds.has(payload.eventId)) return; // idempotency guard
    seenIds.add(payload.eventId);
    if (seenIds.size > 200) {
      const oldest = seenIds.values().next().value;
      if (oldest) seenIds.delete(oldest);
    }
    onEvent(payload);
  };

  let bc: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    bc = new BroadcastChannel(`eduquench:session:${sessionId}`);
    bc.onmessage = (evt: MessageEvent<LiveBroadcastPayload>) => {
      safeDispatch(evt.data);
    };
  }

  let supaChannel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
  if (supabase && isSupabaseConfigured()) {
    supaChannel = supabase
      .channel(`session:${sessionId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'live' }, (msg) => {
        if (msg.payload) {
          safeDispatch(msg.payload as LiveBroadcastPayload);
        }
      })
      .subscribe();
  }

  return () => {
    bc?.close();
    if (supaChannel && supabase) {
      void supabase.removeChannel(supaChannel);
    }
  };
}

export function broadcastLiveSessionEvent(payload: LiveBroadcastPayload): void {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(`eduquench:session:${payload.sessionId}`);
      bc.postMessage(payload);
      bc.close();
    } catch {
      // Ignore closed channel errors
    }
  }

  if (supabase && isSupabaseConfigured()) {
    const channel = supabase.channel(`session:${payload.sessionId}`);
    void channel.send({
      type: 'broadcast',
      event: 'live',
      payload,
    });
  }
}
