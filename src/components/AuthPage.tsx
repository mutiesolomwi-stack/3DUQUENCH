import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Moon,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { iosSpringSheet, iosSpringSnappy } from '../lib/motion';
import { useTheme } from '../lib/theme';
import { useEduquench } from '../store/useEduquenchStore';
import {
  SELF_SIGNUP_ROLE_OPTIONS,
  type RoleSignUpInput,
  type SelfSignUpRole,
} from '../lib/schemas/auth';
import { listRegisteredSchools, type RegisteredSchoolOption } from '../lib/auth/authService';
import { getDashboardRouteForRole } from '../lib/navigation/navConfig';
import { isSupabaseConfigured, SUPABASE_CONFIG } from '../lib/supabase';
import { KENYAN_COUNTIES } from '../lib/constants/kenyanCounties';
import type { UserRole } from '../types/eduquench';

type AuthMode = 'signin' | 'signup' | 'reset';
type SignInMethod = 'password' | 'student_code' | 'teacher_code' | 'otp';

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

const ROLE_ICONS: Record<SelfSignUpRole, React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  student: GraduationCap,
  teacher: UserCheck,
  school_admin: Building2,
  parent: Users,
};

const INPUT_CLASS =
  'h-11 w-full rounded-[12px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/85 px-3.5 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] sm:text-[14px]';

function redirectToRoleRoute(route?: string) {
  if (!route || typeof window === 'undefined') return;
  try {
    window.history.replaceState({}, '', route);
  } catch {
    // Ignore history API restrictions in sandboxed previews
  }
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = 'signin',
  onBack,
  onSuccess,
}) => {
  const { theme, toggleTheme } = useTheme();
  const {
    state,
    signInWithIdentifier,
    signInStudentByCode,
    signInTeacherByCode,
    requestSignInOtp,
    verifySignInOtp,
    signInWithGoogle,
    resetPassword,
    resendConfirmationEmail,
    signUpWithRole,
    signInAsDemo,
  } = useEduquench();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('password');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [studentInviteCode, setStudentInviteCode] = useState('');
  const [studentAdmPassword, setStudentAdmPassword] = useState('');
  const [teacherCode, setTeacherCode] = useState('');
  const [teacherPasscode, setTeacherPasscode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Shared role selector for both Sign In and Sign Up
  const [selectedRole, setSelectedRole] = useState<SelfSignUpRole>('parent');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+2547');
  const [admissionNo, setAdmissionNo] = useState('');
  const [schoolCode, setSchoolCode] = useState('SHA-M9E');
  const [schoolName, setSchoolName] = useState('');
  const [county, setCounty] = useState('Nairobi');
  const [isMinor, setIsMinor] = useState(true);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('+2547');
  const [registeredSchools, setRegisteredSchools] = useState<RegisteredSchoolOption[]>([]);
  const [parentSchoolMode, setParentSchoolMode] = useState<'select' | 'manual'>('select');
  const [parentSelectedOrgId, setParentSelectedOrgId] = useState('');

  useEffect(() => {
    let active = true;
    const fallbackSchools: RegisteredSchoolOption[] = state.organizations.map((o) => ({
      id: o.id,
      name: o.name,
      county: o.county,
      status: o.status,
    }));
    setRegisteredSchools((prev) => (prev.length > 0 ? prev : fallbackSchools));

    if (isSupabaseConfigured()) {
      void listRegisteredSchools().then((rows) => {
        if (!active || rows.length === 0) return;
        setRegisteredSchools(rows);
        setParentSelectedOrgId((prev) => prev || rows[0].id);
      });
    } else if (fallbackSchools.length > 0) {
      setParentSelectedOrgId((prev) => prev || fallbackSchools[0].id);
    }
    return () => {
      active = false;
    };
  }, [state.organizations]);

  const [banner, setBanner] = useState<{
    kind: 'error' | 'info';
    text: string;
    resendEmail?: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);

    try {
      if (mode === 'reset') {
        const result = await resetPassword(identifier || email);
        setBanner({ kind: result.ok ? 'info' : 'error', text: result.message });
        return;
      }

      if (mode === 'signin') {
        if (signInMethod === 'student_code') {
          const res = await signInStudentByCode(studentInviteCode, studentAdmPassword);
          if (!res.ok) {
            setBanner({ kind: 'error', text: res.message });
            return;
          }
          redirectToRoleRoute(res.dashboardRoute);
          onSuccess();
          return;
        }

        if (signInMethod === 'teacher_code') {
          const res = await signInTeacherByCode(teacherCode, teacherPasscode);
          if (!res.ok) {
            setBanner({ kind: 'error', text: res.message });
            return;
          }
          redirectToRoleRoute(res.dashboardRoute);
          onSuccess();
          return;
        }

        if (signInMethod === 'otp') {
          if (!otpSent) {
            const res = await requestSignInOtp(identifier);
            setBanner({ kind: res.ok ? 'info' : 'error', text: res.message });
            if (res.ok) setOtpSent(true);
            return;
          }
          const res = await verifySignInOtp(identifier, otpCode, selectedRole);
          if (!res.ok) {
            setBanner({ kind: 'error', text: res.message });
            return;
          }
          redirectToRoleRoute(res.dashboardRoute);
          onSuccess();
          return;
        }

        const result = await signInWithIdentifier(identifier, password, selectedRole);
        if (!result.ok) {
          setBanner({
            kind: 'error',
            text: result.message,
            resendEmail:
              result.needsEmailConfirm && identifier.includes('@')
                ? identifier.trim().toLowerCase()
                : undefined,
          });
          return;
        }
        redirectToRoleRoute(result.dashboardRoute);
        onSuccess();
        return;
      }

      const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
      let payload: RoleSignUpInput;

      if (selectedRole === 'student') {
        payload = {
          role: 'student',
          fullName,
          phone,
          email,
          password,
          admissionNo,
          schoolCode,
          isMinor,
          guardianName: isMinor ? guardianName : undefined,
          guardianPhone: isMinor ? guardianPhone : undefined,
        };
      } else if (selectedRole === 'teacher') {
        payload = {
          role: 'teacher',
          fullName,
          phone,
          email,
          password,
          schoolCode,
        };
      } else if (selectedRole === 'school_admin') {
        payload = {
          role: 'school_admin',
          fullName,
          phone,
          email,
          password,
          schoolName,
          county,
        };
      } else {
        const pickedSchool = registeredSchools.find((s) => s.id === parentSelectedOrgId);
        payload = {
          role: 'parent',
          fullName,
          phone,
          email,
          password,
          schoolOrgId: parentSchoolMode === 'select' ? parentSelectedOrgId : undefined,
          schoolName:
            parentSchoolMode === 'manual' ? schoolName.trim() : pickedSchool?.name || undefined,
          county: county || pickedSchool?.county || 'Nairobi',
        };
      }

      const result = await signUpWithRole(payload);
      if (!result.ok) {
        setBanner({ kind: 'error', text: result.message });
        return;
      }
      if (result.needsEmailConfirm) {
        setBanner({
          kind: 'info',
          text: result.message,
          resendEmail: email.trim().toLowerCase(),
        });
        return;
      }
      redirectToRoleRoute(result.dashboardRoute);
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

  const selectedRoleLabel =
    SELF_SIGNUP_ROLE_OPTIONS.find((r) => r.role === selectedRole)?.title || 'Parent / Guardian';
  const shortRoleLabel = selectedRole === 'parent' ? 'Parent' : selectedRoleLabel;

  const heading =
    mode === 'signin'
      ? 'Welcome back'
      : mode === 'signup'
        ? 'Create your account'
        : 'Reset your password';

  const subtitle =
    mode === 'signin'
      ? `Choose who you are and sign in to open your ${shortRoleLabel} dashboard.`
      : mode === 'signup'
        ? 'Choose your role so we set up the right workspace and permissions.'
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

      {/* Frosted Glass Auth Card */}
      <motion.main
        initial={{ opacity: 0, y: 20, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={iosSpringSheet}
        className={`auth-glass-card relative z-10 w-full rounded-[28px] p-6 sm:p-8 ${
          mode === 'signup' || mode === 'signin' ? 'max-w-[520px]' : 'max-w-[460px]'
        }`}
      >
        <div className="relative mx-auto flex h-[100px] w-[100px] items-center justify-center">
          <div
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-[var(--tone-accent-soft)] blur-2xl"
          />
          <BrandLogo size={92} className="relative z-10" />
        </div>

        <div className="mt-2 text-center">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
            {heading}
          </h1>
          <p className="mt-1.5 text-[14px] leading-[1.5] text-[var(--tone-ink-muted)]">
            {subtitle}
          </p>
        </div>

        {!isSupabaseConfigured() && (
          <div
            role="note"
            className="mt-4 rounded-[12px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/50 px-3.5 py-2.5 text-[12.5px] leading-snug text-[var(--tone-ink)]"
          >
            {(() => {
              const missing: string[] = [];
              if (!SUPABASE_CONFIG.url) missing.push('URL');
              if (!SUPABASE_CONFIG.key) missing.push('key');
              const host = typeof window !== 'undefined' ? window.location.hostname : '';
              return (
                <>
                  Supabase Auth env vars missing on{' '}
                  <code className="font-mono-code text-[11.5px]">{host || 'this build'}</code>:{' '}
                  <strong>{missing.join(' & ') || 'URL & key'}</strong>. Push the latest code to
                  GitHub &amp; redeploy on Vercel (or add{' '}
                  <code className="font-mono-code text-[11.5px]">VITE_SUPABASE_URL</code> &amp;{' '}
                  <code className="font-mono-code text-[11.5px]">VITE_SUPABASE_PUBLISHABLE_KEY</code>{' '}
                  in this host&apos;s settings and rebuild).
                </>
              );
            })()}
          </div>
        )}

        {/* Sign In / Create Account Toggle */}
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
                    setOtpSent(false);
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

        {/* Sign In: Role Selector + Method Selector */}
        {mode === 'signin' && (
          <>
            <div className="mt-5">
              <p className="mb-2 text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                Who are you signing in as?
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SELF_SIGNUP_ROLE_OPTIONS.map((opt) => {
                  const Icon = ROLE_ICONS[opt.role];
                  const active = selectedRole === opt.role;
                  return (
                    <button
                      key={opt.role}
                      type="button"
                      onClick={() => {
                        setSelectedRole(opt.role);
                        setSignInMethod(
                          opt.role === 'student'
                            ? 'student_code'
                            : opt.role === 'teacher'
                              ? 'teacher_code'
                              : 'password'
                        );
                        setOtpSent(false);
                        setBanner(null);
                      }}
                      className={`flex items-center gap-2.5 rounded-[14px] border px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)]/55'
                          : 'border-[var(--tone-border)] bg-[var(--tone-paper)]/70 hover:border-[var(--tone-accent-border)]'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-[var(--tone-accent)]' : 'text-[var(--tone-ink-subtle)]'
                        }`}
                        strokeWidth={1.8}
                      />
                      <span className="text-[13px] font-semibold text-[var(--tone-ink)]">
                        {opt.role === 'parent' ? 'Parent' : opt.title}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
                <Lock className="h-3 w-3 shrink-0" />
                <span>System Admins can sign in below and are routed automatically.</span>
              </p>
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              className="mt-4 flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-[var(--tone-border-strong)] bg-white text-[14px] font-medium text-[#141411] transition-transform hover:opacity-95 active:scale-[0.98] dark:bg-[#1f1f1d] dark:text-[#f5f4f0]"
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

            <div className="my-4 flex items-center gap-3 text-[12px] text-[var(--tone-ink-subtle)]">
              <span className="h-px flex-1 bg-[var(--tone-border)]" />
              <span>or</span>
              <span className="h-px flex-1 bg-[var(--tone-border)]" />
            </div>

            {/* Sign-in method selector */}
            <div className="mb-3 flex flex-wrap justify-center gap-1.5">
              {(
                selectedRole === 'student'
                  ? ([
                      ['student_code', 'Student code'],
                      ['password', 'Email / phone'],
                      ['otp', 'One-time code'],
                    ] as const)
                  : selectedRole === 'teacher'
                    ? ([
                        ['teacher_code', 'Teacher code'],
                        ['password', 'Email / phone'],
                        ['otp', 'One-time code'],
                      ] as const)
                    : ([
                        ['password', 'Email / phone'],
                        ['otp', 'One-time code'],
                      ] as const)
              ).map(([method, label]) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => {
                    setSignInMethod(method);
                    setOtpSent(false);
                    setBanner(null);
                  }}
                  className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[12px] font-medium transition-colors ${
                    signInMethod === method
                      ? 'bg-[var(--tone-accent-soft)] text-[var(--tone-accent)] ring-1 ring-[var(--tone-accent-border)]'
                      : 'text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {/* SIGN UP: Role Selection + Dynamic Fields */}
          <AnimatePresence initial={false}>
            {mode === 'signup' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={iosSpringSnappy}
                className="space-y-4 overflow-hidden"
              >
                <div>
                  <p className="mb-2 text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                    Select your role
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {SELF_SIGNUP_ROLE_OPTIONS.map((opt) => {
                      const Icon = ROLE_ICONS[opt.role];
                      const active = selectedRole === opt.role;
                      return (
                        <button
                          key={opt.role}
                          type="button"
                          onClick={() => {
                            setSelectedRole(opt.role);
                            setBanner(null);
                          }}
                          className={`flex items-start gap-2.5 rounded-[14px] border p-3 text-left transition-colors ${
                            active
                              ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-soft)]/55'
                              : 'border-[var(--tone-border)] bg-[var(--tone-paper)]/70 hover:border-[var(--tone-accent-border)]'
                          }`}
                        >
                          <Icon
                            className={`mt-0.5 h-4 w-4 shrink-0 ${
                              active ? 'text-[var(--tone-accent)]' : 'text-[var(--tone-ink-subtle)]'
                            }`}
                            strokeWidth={1.8}
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-semibold text-[var(--tone-ink)]">
                              {opt.title}
                            </p>
                            <p className="text-[11px] leading-snug text-[var(--tone-ink-subtle)]">
                              {opt.subtitle}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-[11.5px] text-[var(--tone-ink-subtle)]">
                    <Lock className="h-3 w-3 shrink-0" />
                    <span>System Admin accounts are provisioned by existing System Admins only.</span>
                  </p>
                </div>

                {/* Common Name & Phone */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      First name
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="Wanjiku"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      Last name
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Kamau"
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                    Phone (+254)
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+254712345678"
                    className={`tabular-nums ${INPUT_CLASS}`}
                  />
                </div>

                {/* STUDENT FIELDS */}
                {selectedRole === 'student' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                          Admission no.
                        </label>
                        <input
                          type="text"
                          required
                          value={admissionNo}
                          onChange={(e) => setAdmissionNo(e.target.value)}
                          placeholder="ADM-1088"
                          className={`font-mono-code ${INPUT_CLASS}`}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                          Class invite code
                        </label>
                        <input
                          type="text"
                          required
                          value={schoolCode}
                          onChange={(e) => setSchoolCode(e.target.value)}
                          placeholder="SHA-M9E"
                          className={`font-mono-code ${INPUT_CLASS}`}
                        />
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 text-[12.5px] text-[var(--tone-ink-muted)]">
                      <input
                        type="checkbox"
                        checked={isMinor}
                        onChange={(e) => setIsMinor(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[var(--tone-accent)]"
                      />
                      <span>
                        Student is under 18 (captures parent/guardian consent under Kenya DPA 2019).
                      </span>
                    </label>

                    {isMinor && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                            Guardian name
                          </label>
                          <input
                            type="text"
                            required
                            value={guardianName}
                            onChange={(e) => setGuardianName(e.target.value)}
                            placeholder="Esther Kamau"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                            Guardian phone
                          </label>
                          <input
                            type="tel"
                            required
                            value={guardianPhone}
                            onChange={(e) => setGuardianPhone(e.target.value)}
                            placeholder="+254722110099"
                            className={`tabular-nums ${INPUT_CLASS}`}
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* TEACHER FIELDS */}
                {selectedRole === 'teacher' && (
                  <div>
                    <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                      School name or code
                    </label>
                    <input
                      type="text"
                      required
                      value={schoolCode}
                      onChange={(e) => setSchoolCode(e.target.value)}
                      placeholder="Starehe Horizon Academy"
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                {/* SCHOOL ADMIN FIELDS */}
                {selectedRole === 'school_admin' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                          School name
                        </label>
                        <input
                          type="text"
                          required
                          value={schoolName}
                          onChange={(e) => setSchoolName(e.target.value)}
                          placeholder="Alliance High School"
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                          County
                        </label>
                        <select
                          required
                          value={county}
                          onChange={(e) => setCounty(e.target.value)}
                          className={INPUT_CLASS}
                        >
                          {KENYAN_COUNTIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <p className="rounded-xl border border-[var(--tone-warning-border)] bg-[var(--tone-warning-soft)] px-3 py-2 text-[12px] leading-snug text-[var(--tone-warning)]">
                      New school account applications require approval before you can manage
                      classes, teachers, students, or M-Pesa payments.
                    </p>
                  </div>
                )}

                {/* PARENT FIELDS — Select registered school OR enter school manually */}
                {selectedRole === 'parent' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Child&apos;s school
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setParentSchoolMode((m) => (m === 'select' ? 'manual' : 'select'))
                        }
                        className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                      >
                        {parentSchoolMode === 'select'
                          ? 'School not listed? Type manually'
                          : 'Choose from registered list'}
                      </button>
                    </div>

                    {parentSchoolMode === 'select' ? (
                      <select
                        required
                        value={parentSelectedOrgId}
                        onChange={(e) => setParentSelectedOrgId(e.target.value)}
                        className={INPUT_CLASS}
                      >
                        <option value="">Select a registered school…</option>
                        {registeredSchools.map((sch) => (
                          <option key={sch.id} value={sch.id}>
                            {sch.name} — {sch.county}
                            {sch.status === 'pending' ? ' (Pending verification)' : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[12px] text-[var(--tone-ink-subtle)]">
                            School name
                          </label>
                          <input
                            type="text"
                            required
                            value={schoolName}
                            onChange={(e) => setSchoolName(e.target.value)}
                            placeholder="e.g. Alliance High School"
                            className={INPUT_CLASS}
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-[12px] text-[var(--tone-ink-subtle)]">
                            County
                          </label>
                          <select
                            required
                            value={county}
                            onChange={(e) => setCounty(e.target.value)}
                            className={INPUT_CLASS}
                          >
                            {KENYAN_COUNTIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}
                    <p className="text-[11.5px] leading-snug text-[var(--tone-ink-subtle)]">
                      After creating your account, you&apos;ll enroll your child from the Parent
                      Dashboard to generate their student login code and pay for lessons.
                    </p>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Email, Phone, or Student Invitation Code Identifier */}
          {mode === 'signup' ? (
            <div>
              <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                Email address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@school.ac.ke"
                autoComplete="email"
                className={INPUT_CLASS}
              />
            </div>
          ) : mode === 'signin' && signInMethod === 'student_code' ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Student username (invitation code)
                </label>
                <input
                  type="text"
                  required
                  value={studentInviteCode}
                  onChange={(e) => setStudentInviteCode(e.target.value.toUpperCase())}
                  placeholder="EQ-9E1042"
                  autoComplete="username"
                  className={`font-mono-code tracking-[0.06em] ${INPUT_CLASS}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Password (admission number)
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={studentAdmPassword}
                  onChange={(e) => setStudentAdmPassword(e.target.value)}
                  placeholder="ADM-1042"
                  autoComplete="current-password"
                  className={`font-mono-code ${INPUT_CLASS}`}
                />
              </div>
              <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">
                Demo preview login: code <span className="font-mono-code font-medium text-[var(--tone-accent)]">EQ-9E1042</span> and password <span className="font-mono-code font-medium text-[var(--tone-accent)]">ADM-1042</span>.
              </p>
            </div>
          ) : mode === 'signin' && signInMethod === 'teacher_code' ? (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Unique teacher code
                </label>
                <input
                  type="text"
                  required
                  value={teacherCode}
                  onChange={(e) => setTeacherCode(e.target.value.toUpperCase())}
                  placeholder="TCH-7K4M9Q"
                  autoComplete="username"
                  className={`font-mono-code tracking-[0.06em] ${INPUT_CLASS}`}
                />
              </div>
              <div>
                <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                  Staff passcode (or last 6 digits of phone)
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={teacherPasscode}
                    onChange={(e) => setTeacherPasscode(e.target.value)}
                    placeholder="Enter your staff passcode"
                    autoComplete="current-password"
                    className={`font-mono-code pr-11 ${INPUT_CLASS}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide passcode' : 'Show passcode'}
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
              <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">
                Your School Admin generates this code when creating your teacher account.
              </p>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                {mode === 'reset' ? 'Email address' : 'Email or phone (+254)'}
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  mode === 'reset' ? 'name@school.ac.ke' : 'name@school.ac.ke or +254712345678'
                }
                autoComplete="username"
                className={INPUT_CLASS}
              />
            </div>
          )}

          {/* OTP Verification Input */}
          {mode === 'signin' && signInMethod === 'otp' && otpSent && (
            <div>
              <label className="mb-1 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                6-digit verification code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                className={`font-mono-code text-center tracking-[0.25em] ${INPUT_CLASS}`}
              />
            </div>
          )}

          {/* Password Field */}
          {(mode === 'signup' || (mode === 'signin' && signInMethod === 'password')) && (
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
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
                  autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                  className={`${INPUT_CLASS} pr-11`}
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
                  ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                  : 'border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[var(--tone-ink)]'
              }`}
            >
              <p>{banner.text}</p>
              {banner.resendEmail && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    setSubmitting(true);
                    try {
                      const res = await resendConfirmationEmail(banner.resendEmail!);
                      setBanner({
                        kind: res.ok ? 'info' : 'error',
                        text: res.message,
                        resendEmail: banner.resendEmail,
                      });
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="mt-2 text-[12.5px] font-semibold text-[var(--tone-accent)] underline underline-offset-2 disabled:opacity-60"
                >
                  Resend confirmation email
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 h-12 w-full rounded-full bg-[var(--tone-accent)] text-[14.5px] font-medium text-[var(--tone-ink-on-accent)] shadow-[0_8px_24px_rgba(11,61,145,0.28)] transition-all hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] disabled:opacity-60"
          >
            {submitting
              ? 'Please wait…'
              : mode === 'reset'
                ? 'Send reset link'
                : mode === 'signup'
                  ? `Create ${selectedRoleLabel} account`
                  : signInMethod === 'otp'
                    ? otpSent
                      ? `Verify & sign in as ${shortRoleLabel}`
                      : 'Send one-time code'
                    : `Sign in as ${shortRoleLabel}`}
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

        {/* Workspace Role Preview Selector */}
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
                  redirectToRoleRoute(getDashboardRouteForRole(item.role));
                  onSuccess();
                }}
                className="rounded-[10px] border border-[var(--tone-border)] bg-[var(--tone-paper)]/75 px-2.5 py-2 text-center transition-colors hover:border-[var(--tone-accent-border)] hover:bg-[var(--tone-accent-wash)] active:scale-[0.98]"
              >
                <span className="block whitespace-nowrap text-[12.5px] font-medium text-[var(--tone-ink)]">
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
