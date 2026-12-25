import { isSupabaseConfigured, supabase } from '../supabase';
import type { DeviceChangeRequest } from '../../types/eduquench';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Explicit safe column list — NEVER use `select('*')` because
 * `requested_device_token_hash` is revoked from `authenticated` SELECT.
 */
const SAFE_REQUEST_COLUMNS = [
  'id',
  'org_id',
  'user_id',
  'device_name',
  'user_agent',
  'reason',
  'status',
  'previous_device_id',
  'requested_at',
  'reviewed_by',
  'reviewed_at',
  'review_note',
].join(', ');

export interface RawDeviceRequestRow {
  id: string;
  org_id: string;
  user_id: string;
  device_name: string;
  user_agent: string | null;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected';
  previous_device_id: string | null;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export type RealtimeConnectionStatus = 'live' | 'connecting' | 'local';

export function isUuid(value: string | undefined | null): value is string {
  return Boolean(value && UUID_RE.test(value));
}

export function canSyncDeviceRequestsWithSupabase(orgId: string | undefined): boolean {
  return Boolean(supabase && isSupabaseConfigured() && isUuid(orgId));
}

/**
 * Maps a raw DB row into the UI `DeviceChangeRequest` type while keeping
 * secret token hashes completely excluded.
 */
function mapRow(
  row: RawDeviceRequestRow,
  profilesById: Map<string, { fullName: string; admissionNo?: string }>,
  devicesById: Map<string, string>
): DeviceChangeRequest {
  const student = profilesById.get(row.user_id);
  const reviewer = row.reviewed_by ? profilesById.get(row.reviewed_by) : undefined;
  return {
    id: row.id,
    orgId: row.org_id,
    userId: row.user_id,
    studentName: student?.fullName || 'Student',
    admissionNo: student?.admissionNo,
    requestedDeviceTokenHash: '', // Never returned to client views
    deviceName: row.device_name || 'Detected device',
    userAgent: row.user_agent || '',
    reason: row.reason || 'Device change requested by student.',
    status: row.status,
    previousDeviceName: row.previous_device_id
      ? devicesById.get(row.previous_device_id)
      : undefined,
    requestedAt: row.requested_at,
    reviewedBy: reviewer?.fullName,
    reviewedAt: row.reviewed_at || undefined,
    reviewNote: row.review_note || undefined,
  };
}

/**
 * Fetches device change requests for an organization from Supabase using explicit
 * RLS-safe columns, enriched with student/reviewer names and previous device labels.
 */
export async function fetchOrgDeviceChangeRequests(
  orgId: string
): Promise<{ ok: boolean; requests: DeviceChangeRequest[]; error?: string }> {
  if (!supabase || !canSyncDeviceRequestsWithSupabase(orgId)) {
    return { ok: false, requests: [] };
  }

  const { data, error } = await supabase
    .from('device_change_requests')
    .select(SAFE_REQUEST_COLUMNS)
    .eq('org_id', orgId)
    .order('requested_at', { ascending: false })
    .limit(100);

  if (error) {
    return {
      ok: false,
      requests: [],
      error: error.message || 'Could not load device change requests.',
    };
  }

  const rows = (data as unknown as RawDeviceRequestRow[]) || [];
  if (rows.length === 0) {
    return { ok: true, requests: [] };
  }

  // Enrich with student & reviewer names (best-effort; RLS-safe)
  const profileIds = Array.from(
    new Set(
      rows.flatMap((r) => (r.reviewed_by ? [r.user_id, r.reviewed_by] : [r.user_id]))
    )
  );
  const deviceIds = Array.from(
    new Set(rows.map((r) => r.previous_device_id).filter((v): v is string => Boolean(v)))
  );

  const profilesById = new Map<string, { fullName: string; admissionNo?: string }>();
  const devicesById = new Map<string, string>();

  await Promise.all([
    profileIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name, admission_no')
          .in('id', profileIds)
          .then(({ data: profileRows }) => {
            (
              (profileRows as Array<{
                id: string;
                full_name?: string | null;
                admission_no?: string | null;
              }>) || []
            ).forEach((p) => {
              profilesById.set(p.id, {
                fullName: p.full_name || 'Student',
                admissionNo: p.admission_no || undefined,
              });
            });
          })
      : Promise.resolve(),
    deviceIds.length > 0
      ? supabase
          .from('devices')
          .select('id, device_name')
          .in('id', deviceIds)
          .then(({ data: deviceRows }) => {
            ((deviceRows as Array<{ id: string; device_name?: string | null }>) || []).forEach(
              (d) => {
                if (d.device_name) devicesById.set(d.id, d.device_name);
              }
            );
          })
      : Promise.resolve(),
  ]);

  return {
    ok: true,
    requests: rows.map((row) => mapRow(row, profilesById, devicesById)),
  };
}

/**
 * Subscribes to real-time INSERT / UPDATE / DELETE changes on
 * `public.device_change_requests` scoped to the teacher's `org_id`.
 * Also handles same-browser cross-tab updates via BroadcastChannel.
 */
export function subscribeToOrgDeviceChangeRequests(
  orgId: string,
  callbacks: {
    onChange: (eventType: 'INSERT' | 'UPDATE' | 'DELETE') => void;
    onStatus?: (status: RealtimeConnectionStatus) => void;
  }
): () => void {
  const cleanups: Array<() => void> = [];

  // Same-browser cross-tab notification (helpful for instant demo testing in two tabs)
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(`eduquench-device-requests:${orgId}`);
      bc.onmessage = (evt) => {
        const type = (evt.data as { type?: 'INSERT' | 'UPDATE' | 'DELETE' } | undefined)?.type;
        callbacks.onChange(type || 'UPDATE');
      };
      cleanups.push(() => bc.close());
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  if (!supabase || !canSyncDeviceRequestsWithSupabase(orgId)) {
    callbacks.onStatus?.('local');
    return () => cleanups.forEach((fn) => fn());
  }

  callbacks.onStatus?.('connecting');

  const channel = supabase
    .channel(`device-requests:${orgId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'device_change_requests',
        filter: `org_id=eq.${orgId}`,
      },
      (payload) => {
        const eventType = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
        callbacks.onChange(eventType);
      }
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        callbacks.onStatus?.('live');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        callbacks.onStatus?.('local');
      }
    });

  cleanups.push(() => {
    void supabase?.removeChannel(channel);
  });

  return () => {
    cleanups.forEach((fn) => fn());
  };
}

/**
 * Broadcasts a local device request change across browser tabs in the same browser.
 */
export function notifyLocalDeviceRequestChange(
  orgId: string,
  type: 'INSERT' | 'UPDATE' | 'DELETE'
): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const bc = new BroadcastChannel(`eduquench-device-requests:${orgId}`);
    bc.postMessage({ type, at: Date.now() });
    bc.close();
  } catch {
    // Ignore
  }
}
