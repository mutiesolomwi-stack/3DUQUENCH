import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Ban,
  Check,
  Copy,
  ExternalLink,
  Link2,
  QrCode,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { invitationCreateSchema } from '../../lib/schemas/invitations';
import { formatEAT } from '../../lib/verification';
import { iosSpringSheet } from '../../lib/motion';
import type { ClassCourse, InvitationLink } from '../../types/eduquench';

interface InviteLinkModalProps {
  classItem: ClassCourse | null;
  onClose: () => void;
  onOpenPreview: (token: string) => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

type FieldErrors = Partial<Record<'expiryDays' | 'maxUses' | 'label', string>>;

export const InviteLinkModal: React.FC<InviteLinkModalProps> = ({
  classItem,
  onClose,
  onOpenPreview,
  onNotify,
}) => {
  const { state, createInvitationLink, revokeInvitationLink } = useEduquench();

  const [expiryDays, setExpiryDays] = useState('7');
  const [maxUses, setMaxUses] = useState('');
  const [label, setLabel] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [creating, setCreating] = useState(false);

  const [latestCreated, setLatestCreated] = useState<{
    token: string;
    url: string;
    expiresAt: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showQrFor, setShowQrFor] = useState<string | null>(null);

  useEffect(() => {
    if (!classItem) return;
    setExpiryDays('7');
    setMaxUses('');
    setLabel('');
    setErrors({});
    setLatestCreated(null);
    setCopiedId(null);
    setShowQrFor(null);
  }, [classItem]);

  useEffect(() => {
    if (!classItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [classItem, onClose]);

  const classLinks = useMemo(() => {
    if (!classItem) return [];
    return state.invitationLinks
      .filter((l) => l.classId === classItem.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [classItem, state.invitationLinks]);

  const copyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify('success', 'Invitation link copied to clipboard.');
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2200);
    } catch {
      onNotify('error', 'Could not copy automatically. Select the link text and copy it manually.');
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classItem) return;
    setErrors({});

    const parsed = invitationCreateSchema.safeParse({
      expiryDays,
      maxUses: maxUses.trim() === '' ? undefined : maxUses,
      label: label.trim() || undefined,
    });

    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '') as keyof FieldErrors;
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    setCreating(true);
    const res = await createInvitationLink(classItem.id, parsed.data);
    setCreating(false);

    if (!res.ok || !res.url || !res.token || !res.link) {
      onNotify('error', res.message);
      return;
    }

    setLatestCreated({
      token: res.token,
      url: res.url,
      expiresAt: res.link.expiresAt,
    });
    setShowQrFor(res.url);
    setLabel('');
    setMaxUses('');
    onNotify('success', res.message);
  };

  const handleRevoke = async (link: InvitationLink) => {
    const res = await revokeInvitationLink(link.id);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const getLinkState = (link: InvitationLink): { label: string; active: boolean } => {
    if (link.revokedAt) return { label: 'Revoked', active: false };
    if (new Date(link.expiresAt).getTime() <= Date.now()) return { label: 'Expired', active: false };
    if (link.maxUses !== undefined && link.usesCount >= link.maxUses) {
      return { label: 'Limit reached', active: false };
    }
    return { label: 'Active', active: true };
  };

  return (
    <AnimatePresence>
      {classItem && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby="invite-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={iosSpringSheet}
            onClick={(e) => e.stopPropagation()}
            className="tone-paper max-h-[calc(100dvh-2rem)] w-full max-w-2xl overflow-y-auto p-6"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                  {classItem.academicLevel} · {classItem.subject}
                </p>
                <h2
                  id="invite-modal-title"
                  className="mt-0.5 text-[21px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                >
                  Generate Invitation Link
                </h2>
                <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
                  Students who open this link submit a join request for your approval before
                  M-Pesa payment unlocks.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close invitation dialog"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Generate form */}
            <form
              onSubmit={(e) => void handleGenerate(e)}
              noValidate
              className="mt-5 rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/45 p-4 sm:p-5"
            >
              <div className="grid gap-3.5 sm:grid-cols-3">
                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Expiry (days)
                  </span>
                  <select
                    value={expiryDays}
                    onChange={(e) => setExpiryDays(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    <option value="1">1 day</option>
                    <option value="3">3 days</option>
                    <option value="7">7 days (default)</option>
                    <option value="14">14 days</option>
                    <option value="30">30 days</option>
                  </select>
                  {errors.expiryDays && (
                    <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                      {errors.expiryDays}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Max uses{' '}
                    <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={maxUses}
                    onChange={(e) => setMaxUses(e.target.value)}
                    placeholder="Unlimited"
                    className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {errors.maxUses && (
                    <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                      {errors.maxUses}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Note{' '}
                    <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    placeholder="e.g. Week 2 intake"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {errors.label && (
                    <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                      {errors.label}
                    </span>
                  )}
                </label>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={creating}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  <Link2 className="h-4 w-4" strokeWidth={1.8} />
                  <span>{creating ? 'Generating…' : 'Generate link'}</span>
                </button>
              </div>
            </form>

            {/* Newly Generated Link Card with Copy + QR */}
            {latestCreated && (
              <div className="mt-5 rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-semibold text-[var(--tone-accent)]">
                      New invitation link ready · Copy now
                    </p>
                    <p className="font-mono-code mt-2 break-all rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper)] px-3 py-2 text-[12.5px] text-[var(--tone-ink)]">
                      {latestCreated.url}
                    </p>
                    <p className="mt-1.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                      Expires {formatEAT(latestCreated.expiresAt, true)}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void copyText(latestCreated.url, 'latest')}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                      >
                        {copiedId === 'latest' ? (
                          <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.8} />
                        )}
                        <span>{copiedId === 'latest' ? 'Copied' : 'Copy link'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPreview(latestCreated.token)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.7} />
                        <span>Open form</span>
                      </button>
                    </div>
                  </div>

                  {showQrFor === latestCreated.url && (
                    <div className="flex shrink-0 flex-col items-center rounded-xl border border-[var(--tone-border)] bg-white p-3">
                      <QRCodeSVG
                        value={latestCreated.url}
                        size={112}
                        fgColor="#0B3D91"
                        level="M"
                      />
                      <span className="mt-1.5 text-[11px] font-medium text-[#3b4252]">
                        Scan to request
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Existing Invitation Links */}
            <div className="mt-6">
              <h3 className="text-[14px] font-semibold text-[var(--tone-ink)]">
                Invitation links for {classItem.title}
              </h3>

              {classLinks.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-[var(--tone-border)] px-4 py-6 text-center text-[13.5px] text-[var(--tone-ink-muted)]">
                  No invitation links yet. Generate one above to share with students.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-[var(--tone-border)] rounded-2xl border border-[var(--tone-border)]">
                  {classLinks.map((link) => {
                    const status = getLinkState(link);
                    const fullUrl = link.shareToken
                      ? `${window.location.origin}/invite/${link.shareToken}`
                      : null;
                    return (
                      <li key={link.id} className="p-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-code text-[12.5px] font-medium text-[var(--tone-ink)]">
                                {link.tokenPreview}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 text-[12px] font-medium ${
                                  status.active
                                    ? 'text-[var(--tone-success)]'
                                    : 'text-[var(--tone-ink-subtle)]'
                                }`}
                              >
                                <span
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    status.active ? 'bg-[var(--tone-success)]' : 'bg-[var(--tone-ink-subtle)]'
                                  }`}
                                />
                                {status.label}
                              </span>
                            </div>
                            {link.label && (
                              <p className="mt-0.5 text-[13px] font-medium text-[var(--tone-ink-muted)]">
                                {link.label}
                              </p>
                            )}
                            <p className="tabular-nums mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
                              {link.usesCount}
                              {link.maxUses ? ` / ${link.maxUses}` : ''} uses · Expires{' '}
                              {formatEAT(link.expiresAt, true)}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {fullUrl && status.active && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void copyText(fullUrl, link.id)}
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                                >
                                  {copiedId === link.id ? (
                                    <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
                                  ) : (
                                    <Copy className="h-3.5 w-3.5" />
                                  )}
                                  <span>{copiedId === link.id ? 'Copied' : 'Copy'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowQrFor((curr) => (curr === fullUrl ? null : fullUrl))
                                  }
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                                >
                                  <QrCode className="h-3.5 w-3.5" />
                                  <span>QR</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => link.shareToken && onOpenPreview(link.shareToken)}
                                  className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  <span>Preview</span>
                                </button>
                              </>
                            )}
                            {status.active && (
                              <button
                                type="button"
                                onClick={() => void handleRevoke(link)}
                                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--tone-border)] px-3 text-[12px] font-medium text-[var(--tone-danger)] hover:border-[var(--tone-danger)] hover:bg-[var(--tone-danger-soft)]"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                <span>Revoke</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {fullUrl && showQrFor === fullUrl && !latestCreated && (
                          <div className="mt-3 flex items-center gap-4 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-3">
                            <div className="rounded-lg bg-white p-2">
                              <QRCodeSVG value={fullUrl} size={92} fgColor="#0B3D91" level="M" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-[12.5px] font-medium text-[var(--tone-ink)]">
                                Scan to open join request form
                              </p>
                              <p className="font-mono-code mt-1 break-all text-[11.5px] text-[var(--tone-ink-subtle)]">
                                {fullUrl}
                              </p>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
