import React, { useState } from 'react';
import { Lock, Paperclip, Pin, Send, Trash2 } from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { formatEAT } from '../../lib/verification';
import type { ChatMessage } from '../../types/eduquench';

export const ChatView: React.FC = () => {
  const { state, session, sendChatMessage, togglePinMessage, deleteMessage } = useEduquench();
  const [channel, setChannel] = useState<ChatMessage['channel']>('discussion');
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState('');
  const [notice, setNotice] = useState('');

  const role = session?.activeRole || 'student';
  const canModerate =
    role === 'teacher' ||
    role === 'assistant' ||
    role === 'school_admin' ||
    role === 'system_admin';
  const activeClass = state.classes[0];

  if (!activeClass) {
    return (
      <div className="tone-paper p-8 text-center">
        <h1 className="font-greeting text-[32px] text-[var(--tone-ink)]">No class channels yet</h1>
        <p className="mt-2 text-[14px] text-[var(--tone-ink-muted)]">
          Once your school creates a class or lesson, its announcements and discussion threads will appear here.
        </p>
      </div>
    );
  }

  const messages = state.messages
    .filter((m) => m.classId === activeClass.id && m.channel === channel)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const res = sendChatMessage({
      classId: activeClass.id,
      channel,
      body: draft,
      attachmentName: attachment.trim() || undefined,
    });
    if (!res.ok) {
      setNotice(res.message);
      return;
    }
    setDraft('');
    setAttachment('');
    setNotice('');
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
          {activeClass.title} · Enrolled members only
        </p>
        <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
          Class chat &amp; announcements
        </h1>
      </div>

      {/* Channel Tabs */}
      <div className="inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] p-1 no-scrollbar">
        {(
          [
            ['announcements', 'Announcements'],
            ['discussion', 'Discussion'],
            ['private_teacher', 'Private to teacher'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setChannel(id);
              setNotice('');
            }}
            className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
              channel === id
                ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Minor Safety Policy Note */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] px-4 py-3 text-[13px] text-[var(--tone-ink-muted)]">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]" strokeWidth={1.7} />
        <span>
          To protect learners under 18, students cannot start private chats with each other.
          Student-to-teacher threads are logged and reviewable by the school admin on request.
        </span>
      </div>

      {/* Messages Container */}
      <div className="tone-paper flex min-h-[420px] flex-col overflow-hidden">
        <div className="flex-1 space-y-3 p-5">
          {messages.length === 0 ? (
            <p className="py-12 text-center text-[14px] text-[var(--tone-ink-subtle)]">
              No messages in this channel yet.
            </p>
          ) : (
            messages.map((msg) => (
              <article
                key={msg.id}
                className={`rounded-2xl border p-4 ${
                  msg.pinned
                    ? 'border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)]'
                    : 'border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                    <span className="font-semibold text-[var(--tone-ink)]">{msg.authorName}</span>
                    <span className="capitalize text-[var(--tone-ink-subtle)]">
                      {msg.authorRole.replace('_', ' ')}
                    </span>
                    <span className="tabular-nums text-[var(--tone-ink-subtle)]">
                      · {formatEAT(msg.createdAt)}
                    </span>
                    {msg.pinned && (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--tone-accent)]">
                        <Pin className="h-3 w-3" /> Pinned
                      </span>
                    )}
                  </div>
                  {canModerate && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => togglePinMessage(msg.id)}
                        aria-label="Pin message"
                        className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper)] hover:text-[var(--tone-accent)]"
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMessage(msg.id)}
                        aria-label="Delete message"
                        className="rounded-full p-1.5 text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper)] hover:text-[var(--tone-danger)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                <p className="mt-2 text-[14.5px] leading-[1.55] text-[var(--tone-ink)]">
                  {msg.body}
                </p>
                {msg.attachmentName && (
                  <p className="font-mono-code mt-2 inline-flex items-center gap-1.5 text-[12px] text-[var(--tone-accent)]">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{msg.attachmentName}</span>
                  </p>
                )}
              </article>
            ))
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSend}
          className="border-t border-[var(--tone-border)] bg-[var(--tone-paper)] p-4"
        >
          {notice && (
            <p className="mb-2 text-[12.5px] font-medium text-[var(--tone-danger)]">{notice}</p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                channel === 'announcements' && !canModerate
                  ? 'Only teachers can post announcements'
                  : 'Write a message for the class...'
              }
              disabled={channel === 'announcements' && !canModerate}
              className="h-11 flex-1 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-4 text-base text-[var(--tone-ink)] disabled:opacity-60 sm:text-[14px]"
            />
            <input
              type="text"
              value={attachment}
              onChange={(e) => setAttachment(e.target.value)}
              placeholder="Optional file name"
              disabled={channel === 'announcements' && !canModerate}
              className="font-mono-code h-11 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-4 text-base text-[var(--tone-ink)] sm:w-48 sm:text-[13px]"
            />
            <button
              type="submit"
              disabled={channel === 'announcements' && !canModerate}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white disabled:opacity-50"
            >
              <Send className="h-4 w-4" strokeWidth={1.8} />
              <span>Send</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
