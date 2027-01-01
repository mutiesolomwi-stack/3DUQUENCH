import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Send,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { formatDateShort } from '../../lib/verification';
import {
  buildDemoReplyTemplates,
  buildEmailAppLinks,
  buildSafeChannelHref,
  buildWhatsAppAppLinks,
  type DemoReplyChannel,
  type DemoReplyChannelStatus,
  type DemoReplyRecord,
} from '../../lib/schemas/demoRequests';
import type { DemoRequestStatus, SchoolDemoRequest } from '../../types/eduquench';

interface DemoReplyComposerProps {
  demo: SchoolDemoRequest;
  adminName: string;
  initialChannel?: DemoReplyChannel;
  onStatusChanged?: (demoId: string, nextStatus: DemoRequestStatus) => void;
}

const LOCAL_REPLIES_KEY = 'eduquench_demo_replies_v1';

function readLocalReplies(demoId: string): DemoReplyRecord[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_REPLIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as DemoReplyRecord[];
    return Array.isArray(parsed) ? parsed.filter((r) => r.demoRequestId === demoId) : [];
  } catch {
    return [];
  }
}

function saveLocalReply(record: DemoReplyRecord) {
  try {
    const raw = window.localStorage.getItem(LOCAL_REPLIES_KEY);
    const existing: DemoReplyRecord[] = raw ? JSON.parse(raw) : [];
    const next = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 200);
    window.localStorage.setItem(LOCAL_REPLIES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

const CHANNEL_META: Record<
  DemoReplyChannel,
  { label: string; openLabel: string; icon: React.FC<{ className?: string; strokeWidth?: number }> }
> = {
  email: { label: 'Email', openLabel: 'Open email app', icon: Mail },
  whatsapp: { label: 'WhatsApp', openLabel: 'Open WhatsApp', icon: MessageCircle },
  sms: { label: 'SMS', openLabel: 'Open SMS app', icon: MessageSquare },
};

export const DemoReplyComposer: React.FC<DemoReplyComposerProps> = ({
  demo,
  adminName,
  initialChannel = 'whatsapp',
  onStatusChanged,
}) => {
  const templates = useMemo(() => buildDemoReplyTemplates(demo), [demo]);

  const [channel, setChannel] = useState<DemoReplyChannel>(initialChannel);
  const [subject, setSubject] = useState(templates[0].subject);
  const [body, setBody] = useState(templates[0].body);
  const [markContacted, setMarkContacted] = useState(demo.status === 'new');
  const [channelStatus, setChannelStatus] = useState<DemoReplyChannelStatus>({
    email: false,
    whatsapp: false,
    sms: false,
  });
  const [replies, setReplies] = useState<DemoReplyRecord[]>([]);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setChannel(initialChannel);
  }, [initialChannel, demo.id]);

  useEffect(() => {
    setSubject(templates[0].subject);
    setBody(templates[0].body);
    setMarkContacted(demo.status === 'new');
    setFeedback(null);
  }, [demo.id, demo.status, templates]);

  const fetchChannelHealth = useCallback(async () => {
    try {
      const token = supabase
        ? (await supabase.auth.getSession()).data.session?.access_token
        : undefined;
      const res = await fetch('/api/admin/reply-demo-request', {
        method: 'GET',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; channels?: DemoReplyChannelStatus };
      if (json.ok && json.channels) {
        setChannelStatus(json.channels);
      }
    } catch {
      // Fallback: keep app-launch buttons active
    }
  }, []);

  const loadReplies = useCallback(async () => {
    setLoadingReplies(true);
    try {
      if (supabase && isSupabaseConfigured() && /^[0-9a-f-]{36}$/i.test(demo.id)) {
        const { data, error } = await supabase
          .from('demo_request_replies')
          .select(
            'id, demo_request_id, channel, recipient, subject, body, delivery_status, provider, provider_message_id, error_message, sent_by_name, created_at'
          )
          .eq('demo_request_id', demo.id)
          .order('created_at', { ascending: false })
          .limit(50);

        if (!error && Array.isArray(data)) {
          setReplies(
            data.map((row) => ({
              id: String(row.id),
              demoRequestId: String(row.demo_request_id),
              channel: (row.channel as DemoReplyChannel) || 'email',
              recipient: String(row.recipient || ''),
              subject: row.subject ? String(row.subject) : undefined,
              body: String(row.body || ''),
              deliveryStatus:
                (row.delivery_status as DemoReplyRecord['deliveryStatus']) || 'sent',
              provider: row.provider ? String(row.provider) : undefined,
              providerMessageId: row.provider_message_id
                ? String(row.provider_message_id)
                : undefined,
              errorMessage: row.error_message ? String(row.error_message) : undefined,
              sentByName: row.sent_by_name ? String(row.sent_by_name) : undefined,
              createdAt: String(row.created_at || new Date().toISOString()),
            }))
          );
          return;
        }
      }
      setReplies(readLocalReplies(demo.id));
    } finally {
      setLoadingReplies(false);
    }
  }, [demo.id]);

  useEffect(() => {
    void fetchChannelHealth();
    void loadReplies();
  }, [fetchChannelHealth, loadReplies]);

  const recipient = channel === 'email' ? demo.email : demo.phone;
  const directSendReady = channelStatus[channel];
  const launchHref = useMemo(
    () => buildSafeChannelHref(channel, recipient, subject, body),
    [channel, recipient, subject, body]
  );
  const emailAppLinks = useMemo(
    () => buildEmailAppLinks(demo.email, subject, body),
    [demo.email, subject, body]
  );
  const whatsAppAppLinks = useMemo(
    () => buildWhatsAppAppLinks(demo.phone, body),
    [demo.phone, body]
  );

  const handleCopy = async () => {
    try {
      const fullText = channel === 'email' && subject.trim() ? `${subject.trim()}\n\n${body}` : body;
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ ok: false, text: 'Could not copy automatically. Select the text and copy manually.' });
    }
  };

  const handleSubmitReply = async (mode: 'send' | 'log_manual') => {
    if (!body.trim()) {
      setFeedback({ ok: false, text: 'Please enter a reply message first.' });
      return;
    }

    setSending(true);
    setFeedback(null);

    try {
      const isUuid = /^[0-9a-f-]{36}$/i.test(demo.id);
      if (supabase && isSupabaseConfigured() && isUuid) {
        const token = (await supabase.auth.getSession()).data.session?.access_token;
        if (token) {
          try {
            const res = await fetch('/api/admin/reply-demo-request', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                demoRequestId: demo.id,
                channel,
                subject: channel === 'email' ? subject.trim() : undefined,
                body: body.trim(),
                markContacted,
                mode,
              }),
            });

            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
              const json = (await res.json()) as {
                ok?: boolean;
                code?: string;
                message?: string;
                updatedStatus?: DemoRequestStatus;
                reply?: Record<string, unknown>;
              };
              if (res.ok && json.ok) {
                if (json.reply) {
                  const row = json.reply;
                  const saved: DemoReplyRecord = {
                    id: String(row.id || `reply-${Date.now()}`),
                    demoRequestId: demo.id,
                    channel,
                    recipient,
                    subject: channel === 'email' ? subject.trim() : undefined,
                    body: body.trim(),
                    deliveryStatus:
                      (row.delivery_status as DemoReplyRecord['deliveryStatus']) ||
                      (mode === 'send' ? 'sent' : 'logged_manual'),
                    provider: row.provider ? String(row.provider) : undefined,
                    sentByName: row.sent_by_name ? String(row.sent_by_name) : adminName,
                    createdAt: String(row.created_at || new Date().toISOString()),
                  };
                  setReplies((prev) => [saved, ...prev.filter((r) => r.id !== saved.id)]);
                  saveLocalReply(saved);
                } else {
                  void loadReplies();
                }
                if (json.updatedStatus && json.updatedStatus !== demo.status) {
                  onStatusChanged?.(demo.id, json.updatedStatus);
                }
                setFeedback({ ok: true, text: json.message || 'Reply recorded.' });
                return;
              }
              if (json.code === 'provider_not_configured' || json.code === 'delivery_failed') {
                setFeedback({ ok: false, text: json.message || 'Could not send via provider.' });
                return;
              }
            }
          } catch {
            // Fall through to direct Supabase insert for manual logging
          }
        }

        if (mode === 'log_manual') {
          const { data: userRes } = await supabase.auth.getUser();
          const { data: inserted, error: insErr } = await supabase
            .from('demo_request_replies')
            .insert({
              demo_request_id: demo.id,
              channel,
              recipient,
              subject: channel === 'email' ? subject.trim() || null : null,
              body: body.trim(),
              delivery_status: 'logged_manual',
              provider: 'manual_app',
              sent_by: userRes.user?.id || null,
              sent_by_name: adminName,
            })
            .select(
              'id, demo_request_id, channel, recipient, subject, body, delivery_status, provider, sent_by_name, created_at'
            )
            .maybeSingle();

          if (!insErr && inserted) {
            const saved: DemoReplyRecord = {
              id: String(inserted.id),
              demoRequestId: demo.id,
              channel,
              recipient,
              subject: inserted.subject ? String(inserted.subject) : undefined,
              body: String(inserted.body || body.trim()),
              deliveryStatus: 'logged_manual',
              provider: 'manual_app',
              sentByName: inserted.sent_by_name ? String(inserted.sent_by_name) : adminName,
              createdAt: String(inserted.created_at || new Date().toISOString()),
            };
            setReplies((prev) => [saved, ...prev]);
            saveLocalReply(saved);
            if (markContacted && demo.status === 'new') {
              onStatusChanged?.(demo.id, 'contacted');
            }
            setFeedback({ ok: true, text: `Reply logged as sent via ${CHANNEL_META[channel].label}.` });
            return;
          }
        }
      }

      // Local fallback log when offline or before migration is applied
      const localRecord: DemoReplyRecord = {
        id: `reply-${Date.now()}`,
        demoRequestId: demo.id,
        channel,
        recipient,
        subject: channel === 'email' ? subject.trim() : undefined,
        body: body.trim(),
        deliveryStatus: 'logged_manual',
        provider: 'manual_app',
        sentByName: adminName,
        createdAt: new Date().toISOString(),
      };
      saveLocalReply(localRecord);
      setReplies((prev) => [localRecord, ...prev]);
      if (markContacted && demo.status === 'new') {
        onStatusChanged?.(demo.id, 'contacted');
      }
      setFeedback({
        ok: true,
        text: `Reply logged locally for ${CHANNEL_META[channel].label}.`,
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Channel Selector */}
      <div>
        <div
          role="tablist"
          aria-label="Reply channel"
          className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-1"
        >
          {(['whatsapp', 'sms', 'email'] as DemoReplyChannel[]).map((ch) => {
            const meta = CHANNEL_META[ch];
            const Icon = meta.icon;
            const active = channel === ch;
            return (
              <button
                key={ch}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setChannel(ch);
                  setFeedback(null);
                }}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
                    : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.9} />
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <span className="text-[var(--tone-ink-subtle)]">
            To:{' '}
            <strong className="font-mono-code font-medium text-[var(--tone-ink)]">
              {recipient || 'Not provided'}
            </strong>
          </span>
          <span
            className={`font-medium ${
              directSendReady ? 'text-[var(--tone-success)]' : 'text-[var(--tone-ink-subtle)]'
            }`}
          >
            {directSendReady ? 'Direct send ready' : 'Opens your app'}
          </span>
        </div>
      </div>

      {/* Quick Templates */}
      <div className="flex flex-wrap items-center gap-1.5">
        {templates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => {
              setSubject(tpl.subject);
              setBody(tpl.body);
            }}
            className="rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
          >
            {tpl.label}
          </button>
        ))}
      </div>

      {/* Composer Form */}
      <div className="space-y-3">
        {channel === 'email' && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
              Subject
            </span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              disabled={sending}
              className="h-9 w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[13px] text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none disabled:opacity-60"
            />
          </label>
        )}

        <label className="block">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-[12px] font-medium text-[var(--tone-ink-muted)]">Message</span>
            <span className="tabular-nums text-[11px] text-[var(--tone-ink-subtle)]">
              {body.length} chars
              {channel === 'sms' ? ` · ${Math.max(1, Math.ceil(body.length / 160))} SMS` : ''}
            </span>
          </div>
          <textarea
            rows={5}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            disabled={sending}
            placeholder={`Write your ${CHANNEL_META[channel].label} reply to ${demo.contactName}…`}
            className="w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--tone-ink)] focus:border-[var(--tone-accent)] focus:outline-none disabled:opacity-60"
          />
        </label>

        {demo.status === 'new' && (
          <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--tone-ink-muted)]">
            <input
              type="checkbox"
              checked={markContacted}
              onChange={(e) => setMarkContacted(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--tone-border-strong)] accent-[var(--tone-accent)]"
            />
            <span>Automatically mark this request as Contacted</span>
          </label>
        )}
      </div>

      {feedback && (
        <p
          role="status"
          className={`rounded-lg border px-3 py-2 text-[12.5px] font-medium ${
            feedback.ok
              ? 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
              : 'border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] text-[var(--tone-warning)]'
          }`}
        >
          {feedback.text}
        </p>
      )}

      {/* Open directly in Email or WhatsApp apps */}
      {channel === 'email' && emailAppLinks.length > 0 && (
        <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-3">
          <p className="text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
            Open pre-filled email in:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {emailAppLinks.map((app) => (
              <a
                key={app.id}
                href={app.href}
                target={app.externalTab ? '_blank' : undefined}
                rel={app.externalTab ? 'noopener noreferrer' : undefined}
                title={app.hint}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                  app.id === 'gmail' && !directSendReady
                    ? 'bg-[var(--tone-accent)] text-white hover:bg-[var(--tone-accent-hover)]'
                    : 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]'
                }`}
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>{app.label}</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      )}

      {channel === 'whatsapp' && whatsAppAppLinks.length > 0 && (
        <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-3">
          <p className="text-[11.5px] font-medium text-[var(--tone-ink-subtle)]">
            Open pre-filled chat in:
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {whatsAppAppLinks.map((app) => (
              <a
                key={app.id}
                href={app.href}
                target={app.externalTab ? '_blank' : undefined}
                rel={app.externalTab ? 'noopener noreferrer' : undefined}
                title={app.hint}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium transition-colors ${
                  app.id === 'whatsapp_app' && !directSendReady
                    ? 'bg-[var(--tone-success)] text-white hover:opacity-90'
                    : 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] hover:border-[var(--tone-success)] hover:text-[var(--tone-success)]'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>{app.label}</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {directSendReady ? (
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleSubmitReply('send')}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{sending ? 'Sending…' : `Send via ${CHANNEL_META[channel].label}`}</span>
          </button>
        ) : (
          <>
            {channel === 'sms' && (
              <a
                href={launchHref}
                className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--tone-accent-hover)] ${
                  launchHref === '#' ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{CHANNEL_META[channel].openLabel}</span>
              </a>
            )}
            <button
              type="button"
              disabled={sending}
              onClick={() => void handleSubmitReply('log_manual')}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--tone-border-strong)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] disabled:opacity-60"
            >
              {sending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--tone-success)]" />
              )}
              <span>Log as sent</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 text-[12.5px] font-medium text-[var(--tone-ink-muted)] transition-colors hover:border-[var(--tone-border-strong)] hover:text-[var(--tone-ink)]"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
          ) : (
            <Copy className="h-3.5 w-3.5" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>

        {directSendReady && channel === 'sms' && launchHref !== '#' && (
          <a
            href={launchHref}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
          >
            <ExternalLink className="h-3 w-3" />
            <span>{CHANNEL_META[channel].openLabel}</span>
          </a>
        )}
      </div>

      {/* Reply History Timeline */}
      <div className="border-t border-[var(--tone-border)] pt-4">
        <div className="flex items-center justify-between">
          <h4 className="text-[13px] font-semibold text-[var(--tone-ink)]">
            Reply history ({replies.length})
          </h4>
          {loadingReplies && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--tone-ink-subtle)]" />}
        </div>

        {replies.length === 0 ? (
          <p className="mt-2.5 rounded-xl border border-dashed border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 px-4 py-4 text-center text-[12px] text-[var(--tone-ink-subtle)]">
            No replies sent yet. Choose Email, WhatsApp, or SMS above to respond to{' '}
            {demo.contactName}.
          </p>
        ) : (
          <ul className="mt-2.5 space-y-2.5">
            {replies.map((r) => {
              const Icon = CHANNEL_META[r.channel].icon;
              return (
                <li
                  key={r.id}
                  className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tone-ink)]">
                      <Icon className="h-3.5 w-3.5 text-[var(--tone-accent)]" />
                      <span>{CHANNEL_META[r.channel].label}</span>
                      <span className="font-normal text-[var(--tone-ink-subtle)]">
                        · {r.recipient}
                      </span>
                    </span>
                    <span
                      className={`font-medium ${
                        r.deliveryStatus === 'failed'
                          ? 'text-[var(--tone-danger)]'
                          : 'text-[var(--tone-success)]'
                      }`}
                    >
                      {r.deliveryStatus === 'sent'
                        ? 'Sent'
                        : r.deliveryStatus === 'logged_manual'
                          ? 'Logged sent'
                          : 'Failed'}
                    </span>
                  </div>
                  {r.subject && (
                    <p className="mt-1 text-[12px] font-medium text-[var(--tone-ink)]">
                      {r.subject}
                    </p>
                  )}
                  <p className="mt-1 whitespace-pre-line text-[12px] leading-relaxed text-[var(--tone-ink-muted)]">
                    {r.body}
                  </p>
                  <p className="mt-1.5 text-[11px] text-[var(--tone-ink-subtle)]">
                    {r.sentByName || 'System Admin'} · {formatDateShort(r.createdAt)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
