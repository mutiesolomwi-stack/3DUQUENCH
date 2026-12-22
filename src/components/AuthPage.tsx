import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, Eye, EyeOff, Moon, Sun } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { iosSpringSheet, iosSpringSnappy } from '../lib/motion';
import { useTheme } from '../lib/theme';
import { useEduquench } from '../store/useEduquenchStore';
import type { UserRole } from '../types/eduquench';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthPageProps {
  initialMode?: 'signin' | 'signup';
  onBack: () => void;
  onSuccess: () => void;
}

const DEMO_ROLES: { role: UserRole; label: string; name: string }[] = [
  { role: 'student', label: 'Student', name: 'Wanjiku Kamau' },
  { role: 'teacher', label: 'Teacher', name: 'Grace Muthoni' },
  { role: 'assistant', label: 'Assistant', name: 'Samuel Kipchoge' },
  { role: 'school_admin', label: 'School admin', name: 'Peter Mwangi' },
  { role: 'system_admin', label: 'System admin', name: 'Dr. Margaret Njoroge' },
  { role: 'parent', label: 'Parent', name: 'Esther Kamau' },
];

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signin',
  onBack,
  onSuccess,
}) => {
  const { theme, toggleTheme } = useTheme();
  const { signInWithEmail, signInWithGoogle, resetPassword, signUpStudent, signInAsDemo } =
    useEduquench();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Sign-up fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('+2547');
  const [admissionNo, setAdmissionNo] = useState('');
  const [schoolCode, setSchoolCode] = useState('SHA-M9E');
  const [isMinor, setIsMinor] = useState(true);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+2547');

  const [banner, setBanner] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);

    try {
      if (mode === 'reset') {
        const result = await resetPassword(email);
        setBanner({ kind: result.ok ? 'info' : 'error', text: result.message });
        return;
      }

      if (mode === 'signin') {
        const result = await signInWithEmail(email, password);
        if (!result.ok) {
          setBanner({ kind: 'error', text: result.message });
          return;
        }
        onSuccess();
        return;
      }

      const result = await signUpStudent({
        fullName: `${firstName.trim()} ${lastName.trim()}`.trim(),
        email,
        password,
        phone,
        admissionNo,
        guardianName,
        guardianPhone,
        isMinor,
        schoolCode,
      });
      if (!result.ok) {
        setBanner({ kind: 'error', text: result.message });
        return;
      }
      if (result.message.toLowerCase().includes('confirm your email')) {
        setBanner({ kind: 'info', text: result.message });
        return;
      }
      onSuccess();
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogle = async () => {
    setBanner(null);
    setSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (!result.ok) {
        setBanner({ kind: 'error', text: result.message });
        return;
      }
      if (!result.message.toLowerCase().includes('redirecting')) {
        onSuccess();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const heading =
    mode === 'signin'
      ? 'Welcome back'
      : mode === 'signup'
        ? 'Create your account'
        : 'Reset your password';

  const subtitle =
    mode === 'signin'
      ? 'Sign in to join classes, verify attendance, or review school records.'
      : mode === 'signup'
        ? 'Self sign-ups enter your school’s approval queue before payment.'
        : 'Enter your email and we will prepare a reset link.';

  return (
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-[var(--tone-canvas)] px-4 py-20 sm:px-6">
      {/* Ambient Backdrop Depth Orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-20 h-[380px] w-[380px] rounded-full bg-[var(--tone-accent)] opacity-20 blur-[100px] dark:opacity-30"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-0 h-[420px] w-[420px] rounded-full bg-[var(--tone-accent-teal)] opacity-20 blur-[100px] dark:opacity-25"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--tone-accent)] opacity-15 blur-[95px]"
      />

      {/* Floating Top Utility Row */}
      <div
        className="fixed inset-x-0 top-3 z-20 mx-auto flex max-w-6xl items-center justify-between px-4 sm:top-4 sm:px-6"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <button
          type="button"
          onClick={onBack}
          className="floating-glass-pill inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium text-[var(--tone-ink)] transition-transform active:scale-[0.97]"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.7} />
          <span>Back</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="floating-glass-pill flex h-10 w-10 items-center justify-center rounded-full text-[var(--tone-ink)] transition-transform active:scale-[0.95]"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" strokeWidth={1.7} />
          ) : (
            <Moon className="h-4 w-4" strokeWidth={1.7} />
          )}
        </button>
      </div>

      {/* Frosted Glass Pop-up Card */}
      <motion.main
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={iosSpringSheet}
        className="auth-glass-card relative z-10 w-full max-w-[460px] rounded-[28px] p-7 sm:p-9"
      >
        {/* Sculptural Brand Logo over soft halo */}
        <div className="relative mx-auto flex h-[112px] w-[112px] items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[var(--tone-accent-soft)] blur-2xl"
          />
          <BrandLogo size={104} className="relative z-10" />
        </div>

        <div className="mt-2 text-center">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
            {heading}
          </h1>
          <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--tone-ink-muted)]">
            {subtitle}
          </p>
        </div>

        {/* Sliding Segmented Tab Toggle */}
        {mode !== 'reset' && (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="mt-6 grid grid-cols-2 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/80 p-1"
          >
            {(['signin', 'signup'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setMode(tab);
                    setBanner(null);
                  }}
                  className={`relative h-9 rounded-full text-[13.5px] font-medium transition-colors ${
                    active ? 'text-[var(--tone-pill-ink)]' : 'text-[var(--tone-ink-muted)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="auth-glass-tab"
                      transition={iosSpringSnappy}
                      className="absolute inset-0 rounded-full bg-[var(--tone-pill-bg)]"
                    />
                  )}
                  <span className="relative z-10">
                    {tab === 'signin' ? 'Sign in' : 'Create account'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Continue with Google */}
        {mode !== 'reset' && (
          <>
            <button
              type="button"
              onClick={handleGoogle}
              className="mt-5 flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--tone-border-strong)] bg-white text-[14px] font-medium text-[#141411] transition-transform hover:opacity-95 active:scale-[0.98] dark:bg-[#1f1f1d] dark:text-[#f5f4f0]"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="my-5 flex items-center gap-3 text-[12px] text-[var(--tone-ink-subtle)]">
              <span className="h-px flex-1 bg-[var(--tone-border)]" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-[var(--tone-border)]" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <AnimatePresence initial={false}>
            {mode === 'signup' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={iosSpringSnappy}
                className="space-y-3.5 overflow-hidden"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      First name
                    </label>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Wanjiku"
                      className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      Last name
                    </label>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Kamau"
                      className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      Phone (+254)
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+254712345678"
                      className="tabular-nums h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      Admission no.
                    </label>
                    <input
                      type="text"
                      value={admissionNo}
                      onChange={(e) => setAdmissionNo(e.target.value)}
                      placeholder="ADM-1088"
                      className="font-mono-code h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                    Class invite code
                  </label>
                  <input
                    type="text"
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value)}
                    placeholder="SHA-M9E"
                    className="font-mono-code h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                  <input
                    type="checkbox"
                    checked={isMinor}
                    onChange={(e) => setIsMinor(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--tone-accent)]"
                  />
                  <span>Learner is under 18 (records parent/guardian consent under Kenya DPA 2019).</span>
                </label>

                {isMinor && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Guardian name
                      </label>
                      <input
                        type="text"
                        value={guardianName}
                        onChange={(e) => setGuardianName(e.target.value)}
                        placeholder="Esther Kamau"
                        className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Guardian phone
                      </label>
                      <input
                        type="tel"
                        value={guardianPhone}
                        onChange={(e) => setGuardianPhone(e.target.value)}
                        placeholder="+254722110099"
                        className="tabular-nums h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                      />
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div>
            <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
              Email address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@school.ac.ke"
              autoComplete="email"
              className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
            />
          </div>

          {mode !== 'reset' && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Password
                </label>
                {mode === 'signin' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setBanner(null);
                    }}
                    className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className="h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 pl-3.5 pr-11 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" strokeWidth={1.7} />
                  ) : (
                    <Eye className="h-4 w-4" strokeWidth={1.7} />
                  )}
                </button>
              </div>
            </div>
          )}

          {banner && (
            <div
              role="status"
              className={`rounded-[12px] border px-3.5 py-2.5 text-[13px] ${
                banner.kind === 'error'
                  ? 'border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]'
                  : 'border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink)]'
              }`}
            >
              {banner.text}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 h-12 w-full rounded-full bg-[var(--tone-accent)] text-[14.5px] font-medium text-[var(--tone-ink-on-accent)] shadow-[0_8px_24px_rgba(11,61,145,0.28)] transition-all hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'signin'
                ? 'Sign in'
                : mode === 'signup'
                  ? 'Submit enrollment'
                  : 'Send reset link'}
          </button>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setBanner(null);
              }}
              className="w-full py-1 text-center text-[13px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]"
            >
              Back to sign in
            </button>
          )}
        </form>

        {/* Quiet Role Explorer inside Auth Card */}
        <div className="mt-7 border-t border-[var(--tone-border)]/80 pt-5">
          <p className="text-center text-[12px] font-medium text-[var(--tone-ink-subtle)]">
            Explore a workspace role
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DEMO_ROLES.map((item) => (
              <button
                key={item.role}
                type="button"
                onClick={() => {
                  signInAsDemo(item.role);
                  onSuccess();
                }}
                className="rounded-[10px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/75 px-2.5 py-2 text-center transition-colors hover:border-[var(--tone-accent-border)] hover:bg-[var(--tone-accent-wash)] active:scale-[0.98]"
              >
                <span className="block text-[12.5px] font-medium text-[var(--tone-ink)] whitespace-nowrap">
                  {item.label}
                </span>
                <span className="block truncate text-[11px] text-[var(--tone-ink-subtle)]">
                  {item.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </motion.main>
    </div>
  );
};
