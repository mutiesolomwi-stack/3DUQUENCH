import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Moon, Search, ShieldAlert, Sun } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEduquench } from '../../store/useEduquenchStore';
import { useTheme } from '../../lib/theme';
import { formatDateShort } from '../../lib/verification';
import { BrandLogo } from '../BrandLogo';

interface CertificateVerifyPageProps {
  initialCode?: string;
  onBack: () => void;
}

export const CertificateVerifyPage: React.FC<CertificateVerifyPageProps> = ({
  initialCode = 'EQ-2027-K9M2',
  onBack,
}) => {
  const { state } = useEduquench();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = useState(initialCode);
  const [searchedCode, setSearchedCode] = useState(initialCode);

  const match = state.certificates.find(
    (c) => c.code.toUpperCase() === searchedCode.trim().toUpperCase()
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchedCode(query);
  };

  return (
    <div className="min-h-dvh bg-[var(--tone-canvas)] px-4 pb-16 pt-20 sm:px-6">
      <div className="fixed inset-x-0 top-3 z-20 mx-auto flex max-w-4xl items-center justify-between px-4 sm:top-4 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="floating-glass-pill inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium text-[var(--tone-ink)]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.7} />
          <span>Back</span>
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Toggle theme"
          className="floating-glass-pill flex h-10 w-10 items-center justify-center rounded-full text-[var(--tone-ink)]"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>

      <div className="mx-auto max-w-2xl">
        <div className="text-center">
          <BrandLogo size={56} className="mx-auto" />
          <h1 className="mt-4 text-balance text-3xl font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
            Verify an Eduquench certificate
          </h1>
          <p className="mt-2 text-[15px] text-[var(--tone-ink-muted)]">
            Public checks show only the minimum details needed to confirm authenticity — protecting
            learner privacy under Kenya’s Data Protection Act.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-8 flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tone-ink-subtle)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter code (e.g. EQ-2027-K9M2)"
              className="font-mono-code h-12 w-full rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] pl-10 pr-4 text-base text-[var(--tone-ink)] focus:border-[var(--tone-accent)] sm:text-[14px]"
            />
          </div>
          <button
            type="submit"
            className="h-12 shrink-0 rounded-full bg-[var(--tone-accent)] px-7 text-[14px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
          >
            Check code
          </button>
        </form>

        <div className="mt-3 flex flex-wrap justify-center gap-3 text-[12.5px] text-[var(--tone-ink-subtle)]">
          <span>Sample codes:</span>
          {state.certificates.slice(0, 2).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setQuery(c.code);
                setSearchedCode(c.code);
              }}
              className="font-mono-code font-medium text-[var(--tone-accent)] hover:underline"
            >
              {c.code}
            </button>
          ))}
        </div>

        {match ? (
          <div className="tone-paper mt-8 p-6 sm:p-8">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div
                  className={`inline-flex items-center gap-1.5 text-[13.5px] font-semibold ${
                    match.status === 'valid'
                      ? 'text-[var(--tone-success)]'
                      : 'text-[var(--tone-danger)]'
                  }`}
                >
                  {match.status === 'valid' ? (
                    <CheckCircle2 className="h-4 w-4" strokeWidth={1.8} />
                  ) : (
                    <ShieldAlert className="h-4 w-4" strokeWidth={1.8} />
                  )}
                  <span>
                    {match.status === 'valid' ? 'Valid certificate' : 'Revoked certificate'}
                  </span>
                </div>

                <h2 className="font-greeting mt-2 text-[34px] leading-tight text-[var(--tone-ink)]">
                  {match.studentName}
                </h2>
                <p className="mt-1 text-[15px] text-[var(--tone-ink-muted)]">{match.classTitle}</p>

                <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-[var(--tone-border)] pt-5 text-[13.5px]">
                  <div>
                    <dt className="text-[var(--tone-ink-subtle)]">Issuing school</dt>
                    <dd className="mt-0.5 font-medium text-[var(--tone-ink)]">{match.orgName}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--tone-ink-subtle)]">Academic period</dt>
                    <dd className="mt-0.5 font-medium text-[var(--tone-ink)]">
                      {match.periodLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--tone-ink-subtle)]">Issued date</dt>
                    <dd className="tabular-nums mt-0.5 font-medium text-[var(--tone-ink)]">
                      {formatDateShort(match.issuedAt)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--tone-ink-subtle)]">Certificate code</dt>
                    <dd className="font-mono-code mt-0.5 font-medium text-[var(--tone-accent)]">
                      {match.code}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex shrink-0 flex-col items-center rounded-2xl border border-[var(--tone-border)] bg-white p-3.5">
                <QRCodeSVG
                  value={`https://eduquench.app/verify/${match.code}`}
                  size={104}
                  fgColor="#0B3D91"
                  bgColor="#FFFFFF"
                />
                <span className="font-mono-code mt-2 text-[11px] text-[#403f3a]">{match.code}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="tone-paper mt-8 p-8 text-center">
            <ShieldAlert
              className="mx-auto h-7 w-7 text-[var(--tone-danger)]"
              strokeWidth={1.6}
            />
            <p className="mt-3 text-[15px] font-medium text-[var(--tone-ink)]">
              No certificate matched “{searchedCode}”.
            </p>
            <p className="mt-1 text-[13.5px] text-[var(--tone-ink-muted)]">
              Check the code printed below the QR square and try again.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
