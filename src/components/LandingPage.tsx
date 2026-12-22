import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  Layers,
  Lock,
  Radio,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  Wifi,
} from 'lucide-react';
import { FloatingGlassNav, type GlassNavItem } from './FloatingGlassNav';
import { BrandLogo } from './BrandLogo';
import { iosSpringSnappy, playSoftChime } from '../lib/motion';
import { useTheme } from '../lib/theme';

interface LandingPageProps {
  onGoToAuth: (mode?: 'signin' | 'signup') => void;
  onOpenCertVerify: () => void;
}

interface DemoCheckItem {
  id: string;
  label: string;
  detail: string;
  done: boolean;
}

const PILLARS = [
  {
    id: 'mpesa',
    index: '01',
    label: 'M-Pesa Access Gating',
    icon: Wallet,
    image: '/src/assets/images/pillar_mpesa_gating_1797928481002.jpg',
    quote: 'Every seat in the lesson begins with a confirmed payment.',
    body: 'Safaricom Daraja STK Push confirms funds against each school’s own Paybill or Till before issuing a personal join link, short code, and QR credential.',
  },
  {
    id: 'live',
    index: '02',
    label: 'Layered Live Verification',
    icon: Radio,
    image: '/src/assets/images/pillar_live_verification_1797928481497.jpg',
    quote: 'Presence is earned through calm checks, never a shared code.',
    body: 'A 30-second rotating code, single registered device binding, and random pop-up prompts confirm who actually attended Google Meet, Teams, or Zoom lessons.',
  },
  {
    id: 'fair',
    index: '03',
    label: 'Built for Real Mobile Data',
    icon: Wifi,
    image: '/src/assets/images/pillar_fair_connectivity_1797928480480.jpg',
    quote: 'A dropped bundle should never erase a student’s effort.',
    body: 'Ten-minute disconnect grace, single automatic prompt retry, and a teacher-reviewed connection claim flow keep attendance fair on low-bandwidth phones.',
  },
  {
    id: 'audit',
    index: '04',
    label: 'Immutable Audit Trail',
    icon: Lock,
    image: '/src/assets/images/pillar_immutable_audit_1797928482041.jpg',
    quote: 'Every override and approval leaves a record nobody can alter.',
    body: 'Attendance edits require a written reason. Payments, exemptions, refunds, and exports append to a hash-chained log locked even from system administrators.',
  },
  {
    id: 'parents',
    index: '05',
    label: 'Guardian Clarity & Consent',
    icon: Users,
    image: '/src/assets/images/pillar_parent_transparency_1797928483222.jpg',
    quote: 'Parents see honest attendance and receipts without chasing anyone.',
    body: 'Read-only guardian dashboards display linked children’s verified sessions and M-Pesa history, with explicit consent records aligned with Kenya’s Data Protection Act.',
  },
];

const SHOWCASE_VIEWS = [
  {
    id: 'student',
    label: 'Student',
    icon: Smartphone,
    title: 'One calm screen for joining, verifying, and receipts',
    description:
      'Designed around 375px Android and iPhone screens so learners can enter Google Meet or Teams through Eduquench, submit the rotating code, and keep every M-Pesa receipt in one place.',
    points: [
      'Personal access credential with scannable QR code',
      'Live Join button gated by Daraja payment status',
      'One-tap pop-up check responses and connection claims',
      'Cached schedule and history readable offline as a PWA',
    ],
  },
  {
    id: 'teacher',
    label: 'Teacher',
    icon: BookOpen,
    title: 'Open, monitor, and close a lesson in a few taps',
    description:
      'Teachers share one rotating 6-digit code in the meeting, dispatch random checks when needed, and review device or connection requests with full accountability.',
    points: [
      'One-tap attendance window open and close controls',
      'Real-time rotating code with 30-second countdown bar',
      'Pending queue for joins, devices, and dropped data',
      'Manual overrides always require a written audit reason',
    ],
  },
  {
    id: 'admin',
    label: 'School Admin',
    icon: BarChart3,
    title: 'School-wide trends, exemptions, and reconciliation',
    description:
      'Principals and bursars track attendance percentages across streams, reconcile Daraja collections against entitlements, manage SMS budgets, and issue verifiable certificates.',
    points: [
      'Payment vs. attendance and late-arrival exports (CSV / PDF)',
      'Manual scholarships, staff, and trial access grants',
      'Two-stage refund approvals (teacher first, system admin final)',
      'Monthly SMS and WhatsApp message budget controls',
    ],
  },
  {
    id: 'parent',
    label: 'Parent',
    icon: Users,
    title: 'Quiet, read-only visibility into your child’s classes',
    description:
      'After school admin confirmation, guardians view each linked child’s attendance percentage, verified lesson history, missed sessions, and M-Pesa payment confirmations.',
    points: [
      'Clear status words paired with icons — never colour alone',
      'Full payment receipts and access credential history',
      'Recorded guardian consent under Kenya DPA 2019',
      'Optional SMS or push alerts for missed lessons',
    ],
  },
];

const FAQS = [
  {
    q: 'Does pasting a fake M-Pesa SMS unlock a class?',
    a: 'No. Eduquench confirms payments directly through Safaricom’s Daraja API (STK Push and C2B confirmation). If a learner pastes an SMS message, the system extracts only the receipt code and looks it up against confirmed Daraja records — no match means no access.',
  },
  {
    q: 'Which meeting platforms work with Eduquench?',
    a: 'Eduquench does not replace your video app. Teachers attach a Google Meet, Microsoft Teams, or Zoom link (with Meet and Teams prioritized for free school tiers). Students always enter through Eduquench’s join gateway so the join time, entitlement, and device are logged first.',
  },
  {
    q: 'What happens if a student loses mobile data mid-lesson?',
    a: 'A disconnect shorter than 10 minutes does not break presence. Missed pop-up checks retry once when the phone reconnects, and students can submit an “I had connection issues” note for teacher review afterward.',
  },
  {
    q: 'How are under-18 students protected under Kenyan law?',
    a: 'Eduquench collects only what schools need, requires guardian details and recorded consent for minors, keeps optional selfie checks strictly opt-in and short-lived, prevents student-to-student private DMs, and enforces school-level isolation with an append-only audit log.',
  },
  {
    q: 'Can one person hold multiple roles across classes or schools?',
    a: 'Yes. Roles belong to memberships rather than logins, so a teacher at Starehe Horizon Academy can also switch into a parent view to check their own child’s attendance without signing out.',
  },
  {
    q: 'Can students install Eduquench on low-storage phones?',
    a: 'Yes. Eduquench is a lightweight Progressive Web App that installs straight from Chrome or Safari with no app store download. Saved schedules, attendance history, and receipts remain viewable offline.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onGoToAuth, onOpenCertVerify }) => {
  const { theme, toggleTheme } = useTheme();
  const [activePillar, setActivePillar] = useState(PILLARS.length - 1); // Start with rightmost expanded
  const [activeShowcase, setActiveShowcase] = useState(SHOWCASE_VIEWS[0].id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [demoChecks, setDemoChecks] = useState<DemoCheckItem[]>([
    {
      id: 'd1',
      label: 'M-Pesa payment confirmed',
      detail: 'Receipt UBC4X8N2KP · Daraja callback matched',
      done: true,
    },
    {
      id: 'd2',
      label: 'Joined on registered device',
      detail: 'Samsung Galaxy A14 · 4:02 PM EAT',
      done: true,
    },
    {
      id: 'd3',
      label: 'Rotating 6-digit code & prompt',
      detail: 'Tap to simulate verifying live presence',
      done: false,
    },
  ]);

  const completedCount = demoChecks.filter((c) => c.done).length;
  const progressPct = (completedCount / demoChecks.length) * 100;

  const toggleDemoCheck = (id: string) => {
    setDemoChecks((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextDone = !item.done;
        if (soundEnabled) playSoftChime(nextDone);
        return { ...item, done: nextDone };
      })
    );
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const navItems: GlassNavItem[] = [
    { id: 'pillars', label: 'Pillars', icon: Layers, onClick: () => scrollTo('pillars') },
    { id: 'views', label: 'Workspaces', icon: Smartphone, onClick: () => scrollTo('views') },
    { id: 'faq', label: 'Questions', icon: FileCheck2, onClick: () => scrollTo('faq') },
    { id: 'verify', label: 'Verify', icon: Award, onClick: onOpenCertVerify },
  ];

  const handlePillarKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActivePillar((idx + 1) % PILLARS.length);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActivePillar((idx - 1 + PILLARS.length) % PILLARS.length);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActivePillar(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActivePillar(PILLARS.length - 1);
    }
  };

  const currentShowcase =
    SHOWCASE_VIEWS.find((v) => v.id === activeShowcase) ?? SHOWCASE_VIEWS[0];

  return (
    <div className="min-h-dvh bg-[var(--tone-canvas)] text-[var(--tone-ink)]">
      <FloatingGlassNav
        items={navItems}
        onLogoClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        actionLabel="Sign in"
        onActionClick={() => onGoToAuth('signin')}
        actionVariant="accent"
      />

      {/* SECTION 1: Hero Split (canvas) */}
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-28 sm:px-6 sm:pb-24 sm:pt-36">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          {/* Left 6 cols */}
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2.5 text-[13px] font-medium text-[var(--tone-ink-muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--tone-accent)]" />
              <span>Kenyan secondary schools · Online classes</span>
            </div>

            <h1 className="mt-5 text-balance text-4xl font-semibold leading-[1.06] tracking-[-0.025em] text-[var(--tone-ink)] sm:text-[52px]">
              Verified attendance and M-Pesa access, built on calm evidence.
            </h1>

            <p className="mt-5 max-w-xl text-[16px] leading-[1.6] text-[var(--tone-ink-muted)] sm:text-[17px]">
              Only paid, approved students enter your online lessons. Every present mark is backed
              by a rotating code, device binding, and random checks — with an audit trail nobody
              can alter.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => onGoToAuth('signin')}
                className="inline-flex h-12 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-7 text-[15px] font-medium text-[var(--tone-ink-on-accent)] shadow-[0_8px_24px_rgba(11,61,145,0.22)] transition-all hover:bg-[var(--tone-accent-hover)] active:scale-[0.98]"
              >
                <span>Open Eduquench</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </div>

            <p className="mt-5 text-[13px] text-[var(--tone-ink-subtle)]">
              Works offline · Google &amp; email ready · Light &amp; dark modes
            </p>
          </div>

          {/* Right 6 cols: Interactive live preview */}
          <div className="lg:col-span-6">
            <div className="rounded-[24px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    Live lesson preview · Grade 9 East Mathematics
                  </p>
                  <p className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                    Algebra &amp; Simultaneous Equations
                  </p>
                </div>
                <span className="tabular-nums text-[13px] font-semibold text-[var(--tone-ink)]">
                  {completedCount} / {demoChecks.length}
                </span>
              </div>

              {/* Thin animated progress bar */}
              <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--tone-border)]/70">
                <motion.div
                  className="h-full rounded-full bg-[var(--tone-accent)]"
                  initial={false}
                  animate={{ width: `${progressPct}%` }}
                  transition={iosSpringSnappy}
                />
              </div>

              <div className="mt-5 space-y-2.5">
                {demoChecks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleDemoCheck(item.id)}
                    className="tone-paper flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-transform active:scale-[0.99]"
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        item.done
                          ? 'border-[var(--tone-accent)] bg-[var(--tone-accent)] text-white'
                          : 'border-[var(--tone-border-strong)] bg-transparent'
                      }`}
                    >
                      {item.done && <Check className="h-3 w-3" strokeWidth={2.5} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-[14px] font-medium ${
                          item.done
                            ? 'text-[var(--tone-ink)]'
                            : 'text-[var(--tone-ink-muted)]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="block truncate text-[12.5px] text-[var(--tone-ink-subtle)]">
                        {item.detail}
                      </span>
                    </span>
                    <span className="tabular-nums text-[12px] font-medium text-[var(--tone-ink-subtle)]">
                      {item.done ? 'Logged' : 'Tap'}
                    </span>
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px]">
                <button
                  type="button"
                  onClick={onOpenCertVerify}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--tone-accent)] hover:underline"
                >
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Check sample QR certificate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className="text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)]"
                >
                  Chime {soundEnabled ? 'on' : 'off'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Feature Pillars — Horizontal Expanding Accordion Gallery (paper) */}
      <section
        id="pillars"
        className="border-t border-[var(--tone-border)] bg-[var(--tone-paper)] py-20 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-[13px] font-medium text-[var(--tone-accent)]">Five core pillars</p>
            <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[38px]">
              Evidence at every step, without slowing the lesson.
            </h2>
            <p className="mt-3 text-[15.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
              Designed for Kenyan junior and senior secondary classes running on Google Meet,
              Microsoft Teams, or Zoom over everyday mobile connections.
            </p>
          </div>

          {/* Desktop Horizontal Accordion */}
          <div
            className="mt-10 hidden h-[440px] gap-3 lg:flex"
            role="tablist"
            aria-label="Eduquench pillars"
          >
            {PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              const expanded = idx === activePillar;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  role="tab"
                  aria-selected={expanded}
                  aria-label={`${pillar.index}. ${pillar.label}`}
                  onClick={() => setActivePillar(idx)}
                  onMouseEnter={() => setActivePillar(idx)}
                  onFocus={() => setActivePillar(idx)}
                  onKeyDown={(e) => handlePillarKeyDown(e, idx)}
                  style={{
                    flexGrow: expanded ? 6.6 : 0.88,
                    flexBasis: 0,
                    minWidth: '76px',
                  }}
                  className="pillar-panel-desktop relative overflow-hidden rounded-[22px] text-left focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
                >
                  <img
                    src={pillar.image}
                    alt={pillar.label}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ${
                      expanded ? 'scale-100 grayscale-0' : 'scale-105 grayscale brightness-50'
                    }`}
                  />

                  {/* Scrim */}
                  <div
                    className={`absolute inset-0 transition-opacity duration-500 ${
                      expanded
                        ? 'bg-gradient-to-r from-[#0a1220]/90 via-[#0a1220]/62 to-[#0a1220]/20 opacity-100'
                        : 'bg-[#0b101b]/45 opacity-100'
                    }`}
                  />

                  {/* Collapsed centered icon */}
                  <div
                    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
                      expanded ? 'pointer-events-none opacity-0' : 'opacity-100'
                    }`}
                  >
                    <Icon className="h-6 w-6 text-white/90" strokeWidth={1.6} />
                  </div>

                  {/* Expanded Editorial Copy */}
                  <div
                    className={`relative z-10 flex h-full max-w-[460px] flex-col justify-between p-8 text-white transition-all duration-300 ${
                      expanded ? 'translate-x-0 opacity-100 delay-150' : 'pointer-events-none -translate-x-3 opacity-0'
                    }`}
                  >
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 backdrop-blur-sm">
                      <Icon className="h-5 w-5 text-white" strokeWidth={1.6} />
                    </div>

                    <div>
                      <p className="font-greeting text-[38px] leading-[1.06] tracking-[-0.01em] text-white sm:text-[42px]">
                        “{pillar.quote}”
                      </p>
                      <p className="mt-4 max-w-md text-[14.5px] leading-[1.6] text-white/85">
                        {pillar.body}
                      </p>
                    </div>

                    <p className="tabular-nums text-[12.5px] font-medium text-white/75">
                      — {pillar.index} · {pillar.label}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Mobile / Tablet Vertical Stacked Accordion */}
          <div className="mt-8 space-y-2.5 lg:hidden">
            {PILLARS.map((pillar, idx) => {
              const Icon = pillar.icon;
              const expanded = idx === activePillar;
              return (
                <button
                  key={pillar.id}
                  type="button"
                  onClick={() => setActivePillar(idx)}
                  aria-expanded={expanded}
                  style={{ height: expanded ? '280px' : '68px' }}
                  className="pillar-panel-mobile relative block w-full overflow-hidden rounded-[20px] text-left"
                >
                  <img
                    src={pillar.image}
                    alt={pillar.label}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 h-full w-full object-cover ${
                      expanded ? 'grayscale-0' : 'grayscale brightness-50'
                    }`}
                  />
                  <div
                    className={`absolute inset-0 ${
                      expanded
                        ? 'bg-gradient-to-t from-[#0a1220]/92 via-[#0a1220]/65 to-[#0a1220]/30'
                        : 'bg-[#0a1220]/60'
                    }`}
                  />
                  <div className="relative z-10 flex h-full flex-col justify-between p-5 text-white">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-3">
                        <Icon className="h-5 w-5 shrink-0 text-white" strokeWidth={1.6} />
                        <span className="text-[15px] font-medium">{pillar.label}</span>
                      </span>
                      <span className="tabular-nums text-[12.5px] text-white/75">
                        {pillar.index}
                      </span>
                    </div>
                    {expanded && (
                      <div className="pt-4">
                        <p className="font-greeting text-[28px] leading-[1.1] text-white">
                          “{pillar.quote}”
                        </p>
                        <p className="mt-2.5 text-[13.5px] leading-[1.55] text-white/85">
                          {pillar.body}
                        </p>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Caption & minimal indicator */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <p className="tabular-nums text-[13px] text-[var(--tone-ink-muted)]">
              <strong className="font-semibold text-[var(--tone-ink)]">
                {PILLARS[activePillar].index}
              </strong>{' '}
              · {PILLARS[activePillar].label}
            </p>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {PILLARS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePillar(idx)}
                  aria-label={`Show pillar ${p.index}`}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    idx === activePillar
                      ? 'w-7 bg-[var(--tone-accent)]'
                      : 'w-2 bg-[var(--tone-border-strong)] hover:bg-[var(--tone-ink-subtle)]'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Full-Bleed Accent Editorial Band */}
      <section className="bg-[var(--tone-accent)] py-20 text-white dark:bg-[var(--tone-accent-deep)] sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-[13px] font-medium text-white/80">How each lesson works</p>
              <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-white sm:text-[38px]">
                From payment to verified register in three quiet steps.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onGoToAuth('signup')}
              className="inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-full bg-white px-6 text-[14px] font-semibold text-[#0b3d91] transition-transform hover:opacity-95 active:scale-[0.98] md:self-auto"
            >
              <span>Create an account</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>

          <div className="mt-12 grid gap-8 border-t border-white/20 pt-8 md:grid-cols-3">
            <div>
              <p className="tabular-nums text-[12.5px] font-medium text-white/75">
                01 · Pay with M-Pesa
              </p>
              <p className="mt-2.5 text-[15.5px] leading-[1.6] text-white/95">
                Learners or guardians approve an{' '}
                <code className="font-mono-code rounded bg-white/15 px-1.5 py-0.5 text-[13px]">
                  STK Push
                </code>{' '}
                directly to the school’s Paybill or Till. Full term, monthly, per-session, and
                instalments are supported.
              </p>
            </div>
            <div>
              <p className="tabular-nums text-[12.5px] font-medium text-white/75">
                02 · Join through Eduquench
              </p>
              <p className="mt-2.5 text-[15.5px] leading-[1.6] text-white/95">
                One tap logs the join event, checks device binding, and redirects straight into
                Google Meet or Teams. Students enter the{' '}
                <code className="font-mono-code rounded bg-white/15 px-1.5 py-0.5 text-[13px]">
                  30s code
                </code>{' '}
                shown in class.
              </p>
            </div>
            <div>
              <p className="tabular-nums text-[12.5px] font-medium text-white/75">
                03 · Lock the record
              </p>
              <p className="mt-2.5 text-[15.5px] leading-[1.6] text-white/95">
                Eduquench computes attendance from time present and passed checks, appending every
                change to a{' '}
                <code className="font-mono-code rounded bg-white/15 px-1.5 py-0.5 text-[13px]">
                  SHA-256
                </code>{' '}
                hash-chained audit log.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 4: Interactive Multi-View Showcase (canvas) */}
      <section id="views" className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-24">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-[13px] font-medium text-[var(--tone-accent)]">One platform, every role</p>
            <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[36px]">
              Built for the work each person actually does.
            </h2>
          </div>

          <div
            className="inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] p-1 no-scrollbar"
            role="tablist"
            aria-label="Preview workspace roles"
          >
            {SHOWCASE_VIEWS.map((view) => {
              const active = view.id === activeShowcase;
              return (
                <button
                  key={view.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveShowcase(view.id)}
                  className={`relative shrink-0 rounded-full px-4 py-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'text-[var(--tone-pill-ink)]'
                      : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="showcase-pill"
                      transition={iosSpringSnappy}
                      className="absolute inset-0 rounded-full bg-[var(--tone-pill-bg)]"
                    />
                  )}
                  <span className="relative z-10">{view.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={currentShowcase.id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={iosSpringSnappy}
            className="tone-paper mt-8 grid gap-8 p-6 sm:p-8 lg:grid-cols-12 lg:items-center"
          >
            <div className="lg:col-span-5">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
                <currentShowcase.icon className="h-5 w-5" strokeWidth={1.7} />
              </div>
              <h3 className="mt-4 text-balance text-[24px] font-semibold leading-snug tracking-[-0.015em] text-[var(--tone-ink)]">
                {currentShowcase.title}
              </h3>
              <p className="mt-3 text-[15px] leading-[1.6] text-[var(--tone-ink-muted)]">
                {currentShowcase.description}
              </p>
              <ul className="mt-5 space-y-2.5 text-[14px] text-[var(--tone-ink-muted)]">
                {currentShowcase.points.map((pt) => (
                  <li key={pt} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]"
                      strokeWidth={1.8}
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Clean Architectural Wireframe Diagram */}
            <div className="rounded-[20px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-5 sm:p-6 lg:col-span-7">
              <div className="flex items-center justify-between border-b border-[var(--tone-accent-border)]/70 pb-3">
                <span className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                  {currentShowcase.label} workspace layout
                </span>
                <span className="font-mono-code text-[11.5px] text-[var(--tone-ink-subtle)]">
                  EAT · KES
                </span>
              </div>

              {currentShowcase.id === 'student' && (
                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <div className="tone-paper p-4 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-[var(--tone-ink)]">
                        Grade 9 East — Mathematics
                      </span>
                      <span className="text-[12px] font-medium text-[var(--tone-success)]">
                        Paid · Ready
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                        4:00 PM – 5:15 PM EAT · Google Meet
                      </span>
                      <span className="rounded-full bg-[var(--tone-accent)] px-3 py-1 text-[12px] font-medium text-white">
                        Join class
                      </span>
                    </div>
                  </div>
                  <div className="tone-paper p-4">
                    <p className="text-[12px] text-[var(--tone-ink-subtle)]">Attendance rate</p>
                    <p className="mt-1 tabular-nums text-[24px] font-semibold text-[var(--tone-ink)]">
                      96%
                    </p>
                  </div>
                  <div className="tone-paper p-4">
                    <p className="text-[12px] text-[var(--tone-ink-subtle)]">Access credential</p>
                    <p className="font-mono-code mt-1 text-[18px] font-medium text-[var(--tone-accent)]">
                      EQ-7K4M9R
                    </p>
                  </div>
                </div>
              )}

              {currentShowcase.id === 'teacher' && (
                <div className="mt-5 space-y-3">
                  <div className="tone-paper flex flex-wrap items-center justify-between gap-4 p-4">
                    <div>
                      <p className="text-[12px] text-[var(--tone-ink-subtle)]">
                        Active rotating code
                      </p>
                      <p className="font-mono-code tabular-nums text-[28px] font-medium tracking-[0.18em] text-[var(--tone-accent)]">
                        482 910
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <span className="rounded-full bg-[var(--tone-accent)] px-3.5 py-1.5 text-[12px] font-medium text-white">
                        Send check
                      </span>
                      <span className="rounded-full border border-[var(--tone-border)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--tone-ink)]">
                        Close window
                      </span>
                    </div>
                  </div>
                  <div className="tone-paper divide-y divide-[var(--tone-border)] px-4">
                    {[
                      ['Wanjiku Kamau', 'Verified present', '2 / 2 checks'],
                      ['Brian Otieno', 'Pending review', 'Connection claim'],
                      ['Amina Hassan', 'Verified present', 'Scholarship'],
                    ].map(([name, status, note]) => (
                      <div key={name} className="flex items-center justify-between py-2.5 text-[12.5px]">
                        <span className="font-medium text-[var(--tone-ink)]">{name}</span>
                        <span className="text-[var(--tone-ink-muted)]">{status}</span>
                        <span className="tabular-nums text-[var(--tone-ink-subtle)]">{note}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {currentShowcase.id === 'admin' && (
                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  {[
                    ['Verified rate', '91%'],
                    ['Daraja collected', 'KES 8,400'],
                    ['Open approvals', '3'],
                  ].map(([k, v]) => (
                    <div key={k} className="tone-paper p-4">
                      <p className="text-[12px] text-[var(--tone-ink-subtle)]">{k}</p>
                      <p className="mt-1 tabular-nums text-[20px] font-semibold text-[var(--tone-ink)]">
                        {v}
                      </p>
                    </div>
                  ))}
                  <div className="tone-paper p-4 sm:col-span-3">
                    <p className="text-[12px] text-[var(--tone-ink-subtle)]">
                      Term 1 weekly attendance trend
                    </p>
                    <div className="mt-3 flex h-16 items-end gap-2">
                      {[68, 74, 82, 79, 88, 91, 93].map((h, i) => (
                        <div
                          key={i}
                          className="flex-1 rounded-t-md bg-[var(--tone-accent)]/85"
                          style={{ height: `${h}%` }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {currentShowcase.id === 'parent' && (
                <div className="mt-5 space-y-3">
                  <div className="tone-paper flex items-center justify-between p-4">
                    <div>
                      <p className="text-[14px] font-semibold text-[var(--tone-ink)]">
                        Wanjiku Kamau · ADM-1042
                      </p>
                      <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                        Guardian consent on file · Grade 9 East
                      </p>
                    </div>
                    <span className="tabular-nums text-[22px] font-semibold text-[var(--tone-success)]">
                      96%
                    </span>
                  </div>
                  <div className="tone-paper flex items-center justify-between p-4 text-[13px]">
                    <span className="text-[var(--tone-ink-muted)]">
                      Last receipt · <span className="font-mono-code">UBC4X8N2KP</span>
                    </span>
                    <span className="tabular-nums font-medium text-[var(--tone-ink)]">
                      KES 2,400 · Paid
                    </span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* SECTION 5: FAQ Accordion (paper) */}
      <section
        id="faq"
        className="border-t border-[var(--tone-border)] bg-[var(--tone-paper)] py-20 sm:py-24"
      >
        <div className="mx-auto max-w-3xl px-5 sm:px-6">
          <div className="text-center">
            <p className="text-[13px] font-medium text-[var(--tone-accent)]">Questions</p>
            <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[36px]">
              Clear answers before term starts.
            </h2>
          </div>

          <div className="mt-10 divide-y divide-[var(--tone-border)] border-y border-[var(--tone-border)]">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full items-center justify-between gap-4 py-5 text-left"
                  >
                    <span className="text-[16px] font-medium text-[var(--tone-ink)]">{item.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-[var(--tone-ink-subtle)] transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[var(--tone-accent)]' : ''
                      }`}
                      strokeWidth={1.6}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={iosSpringSnappy}
                        className="overflow-hidden"
                      >
                        <p className="pb-5 text-[15px] leading-[1.65] text-[var(--tone-ink-muted)]">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 6: Closing CTA Band (canvas) */}
      <section className="mx-auto max-w-6xl px-5 py-20 sm:px-6">
        <div className="flex flex-col gap-6 rounded-[24px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-8 sm:p-12 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-balance text-2xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[32px]">
              Ready to run calmer, verifiable online classes?
            </h2>
            <p className="mt-2 text-[15px] text-[var(--tone-ink-muted)]">
              Sign in to explore the student, teacher, school admin, system admin, and parent
              workspaces in one place.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onGoToAuth('signin')}
            className="inline-flex h-12 shrink-0 items-center gap-2 self-start rounded-full bg-[var(--tone-accent)] px-7 text-[15px] font-medium text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] md:self-auto"
          >
            <span>Sign in to Eduquench</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
      </section>

      {/* SECTION 7: Multi-Column Footer (paper) */}
      <footer className="border-t border-[var(--tone-border)] bg-[var(--tone-paper)]">
        <div className="mx-auto max-w-6xl px-5 py-12 sm:px-6">
          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2">
                <BrandLogo size={28} />
                <span className="text-[15px] font-semibold tracking-[-0.025em] text-[var(--tone-ink)]">
                  Eduquench
                </span>
              </div>
              <p className="mt-3 text-[13.5px] leading-[1.55] text-[var(--tone-ink-muted)]">
                Verified attendance and M-Pesa access for Kenyan secondary schools.
              </p>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Product</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li>
                  <button type="button" onClick={() => scrollTo('pillars')} className="hover:text-[var(--tone-ink)]">
                    Core pillars
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => scrollTo('views')} className="hover:text-[var(--tone-ink)]">
                    Role workspaces
                  </button>
                </li>
                <li>
                  <button type="button" onClick={onOpenCertVerify} className="hover:text-[var(--tone-ink)]">
                    Verify certificate
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Standards</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li>Kenya DPA 2019 aligned</li>
                <li>Safaricom Daraja ready</li>
                <li>East Africa Time (EAT)</li>
              </ul>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Access</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li>
                  <button type="button" onClick={() => onGoToAuth('signin')} className="hover:text-[var(--tone-ink)]">
                    Sign in
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onGoToAuth('signup')} className="hover:text-[var(--tone-ink)]">
                    Student enrollment
                  </button>
                </li>
                <li>
                  <button type="button" onClick={toggleTheme} className="hover:text-[var(--tone-ink)]">
                    Switch to {theme === 'dark' ? 'light' : 'dark'} mode
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-[var(--tone-border)] pt-6 text-[12.5px] text-[var(--tone-ink-subtle)] sm:flex-row sm:items-center sm:justify-between">
            <p className="tabular-nums">© 2027 Eduquench · Kenya · KES</p>
            <p>Installable Progressive Web App · Offline schedule &amp; receipt support</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
