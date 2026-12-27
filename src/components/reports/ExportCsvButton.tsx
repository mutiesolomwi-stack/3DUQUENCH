import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { triggerCsvDownload } from '../../lib/reports/attendanceCsv';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

export interface CsvExportResult {
  csv: string;
  filename: string;
  rowCount: number;
}

export interface ExportCsvButtonProps {
  /** Optional server API route (e.g. `/api/exports/student-attendance`) */
  serverUrl?: string;
  /** Whether to try the server endpoint when a live Supabase JWT is active */
  preferServer?: boolean;
  /** Fallback/local generator producing exact CSV content and filename */
  buildLocalCsv: () => CsvExportResult;
  label?: string;
  size?: 'sm' | 'md';
  variant?: 'secondary' | 'primary';
  className?: string;
}

/**
 * Reusable mobile-first CSV export button with loading state, graceful empty handling
 * ("No records to export"), and RLS-enforced server export support.
 */
export const ExportCsvButton: React.FC<ExportCsvButtonProps> = ({
  serverUrl,
  preferServer = true,
  buildLocalCsv,
  label = 'Export CSV',
  size = 'md',
  variant = 'secondary',
  className = '',
}) => {
  const [exporting, setExporting] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'empty' | 'error';
    text: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const showFeedback = (tone: 'success' | 'empty' | 'error', text: string) => {
    setFeedback({ tone, text });
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback(null), 4500);
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    setFeedback(null);

    try {
      // 1. Prefer server-side CSV generation under the user's Supabase Bearer token (strict RLS)
      if (preferServer && serverUrl && supabase && isSupabaseConfigured()) {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (accessToken) {
          const response = await fetch(serverUrl, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              Accept: 'text/csv, application/json',
            },
          });

          const contentType = response.headers.get('content-type') || '';

          if (response.ok && contentType.includes('text/csv')) {
            const csvText = await response.text();
            const disposition = response.headers.get('content-disposition') || '';
            const match = disposition.match(/filename="([^"]+)"/i);
            const filename = match?.[1] || buildLocalCsv().filename;
            triggerCsvDownload(csvText, filename);
            showFeedback('success', `Downloaded ${filename}`);
            return;
          }

          if (response.status === 404 && contentType.includes('application/json')) {
            const payload = (await response.json().catch(() => ({}))) as {
              empty?: boolean;
              message?: string;
            };
            if (payload.empty) {
              showFeedback('empty', payload.message || 'No records to export.');
              return;
            }
          }

          // Fall back cleanly if server route isn't configured with Supabase env vars (503)
          if (response.status !== 503 && contentType.includes('application/json')) {
            const payload = (await response.json().catch(() => ({}))) as { message?: string };
            if (response.status === 401 || response.status === 403) {
              showFeedback('error', payload.message || 'You are not allowed to export these records.');
              return;
            }
          }
        }
      }

      // 2. Shared pure CSV generator over already RLS-scoped client state
      const result = buildLocalCsv();
      if (result.rowCount === 0) {
        showFeedback('empty', 'No records to export.');
        return;
      }

      triggerCsvDownload(result.csv, result.filename);
      showFeedback('success', `Downloaded ${result.filename}`);
    } catch (err) {
      showFeedback(
        'error',
        err instanceof Error ? err.message : 'Could not export CSV right now.'
      );
    } finally {
      setExporting(false);
    }
  };

  const sizeClass =
    size === 'sm' ? 'min-h-[38px] px-3.5 text-[12.5px]' : 'min-h-[42px] px-4 text-[13px]';
  const variantClass =
    variant === 'primary'
      ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]'
      : 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] text-[var(--tone-ink)] hover:border-[var(--tone-accent)]';

  return (
    <div className={`inline-flex flex-col items-start gap-1.5 sm:items-end ${className}`}>
      <button
        type="button"
        onClick={() => void handleExport()}
        disabled={exporting}
        aria-busy={exporting}
        className={`inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium transition-all active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 ${sizeClass} ${variantClass}`}
      >
        {exporting ? (
          <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.9} aria-hidden="true" />
        ) : (
          <Download className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        )}
        <span>{exporting ? 'Exporting…' : label}</span>
      </button>

      {feedback && (
        <p
          role="status"
          className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
            feedback.tone === 'success'
              ? 'text-[var(--tone-success)]'
              : feedback.tone === 'error'
                ? 'text-[var(--tone-danger)]'
                : 'text-[var(--tone-ink-subtle)]'
          }`}
        >
          {feedback.tone === 'success' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
          )}
          <span>{feedback.text}</span>
        </p>
      )}
    </div>
  );
};
