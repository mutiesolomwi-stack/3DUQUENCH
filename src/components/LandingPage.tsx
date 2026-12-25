import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  FileCheck2,
  Layers,
  ListChecks,
  Lock,
  Radio,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  Wifi,
} from 'lucide-react';
import { FloatingGlassNav, type GlassNavItem } from './FloatingGlassNav';
import { BrandLogo } from './BrandLogo';
import { SchoolDemoModal, type InquiryModel } from './SchoolDemoModal';
import { PWAInstallButton } from './PWAInstallButton';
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

const INITIAL_DEMO_CHECKS: DemoCheckItem[] = [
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
    detail: 'Tap to simulate verifying live lesson presence',
    done: false,
  },
];

const TRUST_SIGNALS = [
  { title: 'Safaricom Daraja ready', detail: 'Paybill & Till callbacks' },
  { title: 'Kenya DPA 2019 aligned', detail: 'Guardian consent on file' },
  { title: 'Google Meet & Teams', detail: 'Zero video hosting cost' },
  { title: 'East Africa Time · KES', detail: 'Offline-ready mobile PWA' },
];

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

interface PricingOption {
  id: string;
  name: string;
  priceLabel: string;
  cadence: string;
  summary: string;
  points: string[];
  ctaLabel: string;
  action: 'signup' | 'demo';
  model: InquiryModel;
  featured?: boolean;
}

const PRICING_OPTIONS: PricingOption[] = [
  {
    id: 'free',
    name: 'Free pilot tier',
    priceLabel: 'KES 0',
    cadence: 'Start with a single class',
    summary: 'Ideal for testing attendance verification with one stream before rolling out school-wide.',
    points: [
      'Rotating 6-digit code and device binding',
      'Manual approval queue & join gateway',
      'Offline-ready PWA for learners',
      'Sample school workspace included',
    ],
    ctaLabel: 'Start free trial',
    action: 'signup',
    model: 'Free pilot tier',
  },
  {
    id: 'subscription',
    name: 'School term subscription',
    priceLabel: 'Custom quote',
    cadence: 'Per school, per term or year',
    summary: 'Full multi-stream access tailored to junior and senior secondary schools across Kenya.',
    points: [
      'Unlimited classes, timetables & holidays',
      'Safaricom Daraja Paybill / Till integration',
      'Parent portal, guardian consent & audit log',
      'CSV / PDF exports & QR certificates',
    ],
    ctaLabel: 'Request school pricing',
    action: 'demo',
    model: 'School term subscription',
    featured: true,
  },
  {
    id: 'flexible',
    name: 'Per-student or commission',
    priceLabel: 'Flexible KES',
    cadence: 'Pay per learner or % of fee',
    summary: 'Built for paid holiday revision programmes and cohort bootcamps collecting via M-Pesa.',
    points: [
      'Small per-active-student fee option',
      'Or percentage commission on class fees',
      'School receives funds on its own shortcode',
      'Reconciliation ledger & bursar reports',
    ],
    ctaLabel: 'Book a school demo',
    action: 'demo',
    model: 'Commission on class fees',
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
  const [activePillar, setActivePillar] = useState(0);
  const [activeShowcase, setActiveShowcase] = useState(SHOWCASE_VIEWS[0].id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [demoChecks, setDemoChecks] = useState<DemoCheckItem[]>(INITIAL_DEMO_CHECKS);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoModel, setDemoModel] = useState<InquiryModel>('School term subscription');
  const [showMobileStickyCta, setShowMobileStickyCta] = useState(false);

  const completedCount = demoChecks.filter((c) => c.done).length;
  const allDemoDone = completedCount === demoChecks.length;
  const progressPct = (completedCount / demoChecks.length) * 100;

  useEffect(() => {
    const onScroll = () => {
      setShowMobileStickyCta(window.scrollY > 560);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

  const resetDemo = () => {
    setDemoChecks(INITIAL_DEMO_CHECKS);
  };

  const openDemoModal = (model: InquiryModel = 'School term subscription') => {
    setDemoModel(model);
    setDemoModalOpen(true);
  };

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const desktopNavItems: GlassNavItem[] = [
    { id: 'how-it-works', label: 'How it works', icon: ListChecks, onClick: () => scrollTo('how-it-works') },
    { id: 'pillars', label: 'Pillars', icon: Layers, onClick: () => scrollTo('pillars') },
    { id: 'pricing', label: 'Pricing', icon: CreditCard, onClick: () => scrollTo('pricing') },
    { id: 'faq', label: 'FAQ', icon: FileCheck2, onClick: () => scrollTo('faq') },
  ];

  const mobileMenuItems: GlassNavItem[] = [
    { id: 'how-it-works', label: 'How it works', icon: ListChecks, onClick: () => scrollTo('how-it-works') },
    { id: 'pillars', label: 'Five core pillars', icon: Layers, onClick: () => scrollTo('pillars') },
    { id: 'views', label: 'Role workspaces', icon: Smartphone, onClick: () => scrollTo('views') },
    { id: 'pricing', label: 'For schools & pricing', icon: CreditCard, onClick: () => scrollTo('pricing') },
    { id: 'faq', label: 'Questions & FAQ', icon: FileCheck2, onClick: () => scrollTo('faq') },
    { id: 'verify', label: 'Verify certificate', icon: Award, onClick: onOpenCertVerify },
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
    <div className="min-h-dvh bg-[var(--tone-canvas)] pb-20 text-[var(--tone-ink)] md:pb-0">
      <FloatingGlassNav
        items={desktopNavItems}
        mobileMenuItems={mobileMenuItems}
        onLogoClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        actionLabel="Sign in"
        onActionClick={() => onGoToAuth('signin')}
        actionVariant="accent"
        rightSlot={
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
        }
      />

      {/* SECTION 1: Hero Split (canvas) */}
      <section className="mx-auto max-w-6xl px-5 pb-12 pt-24 sm:px-6 sm:pb-20 sm:pt-32">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left 6 cols */}
          <div className="lg:col-span-6">
            <p className="text-[13px] font-medium text-[var(--tone-ink-muted)]">
              Kenyan secondary schools · Online classes
            </p>

            <h1 className="mt-3.5 text-balance text-[32px] font-semibold leading-[1.08] tracking-[-0.025em] text-[var(--tone-ink)] sm:text-[42px] lg:text-[50px]">
              Verified attendance. M-Pesa-gated access.
            </h1>

            <p className="mt-4 max-w-[50ch] text-[15.5px] leading-[1.6] text-[var(--tone-ink-muted)] sm:mt-5 sm:text-[16.5px]">
              Only paid, approved students join your Google Meet or Teams classes — backed by
              rotating codes, device checks, and an immutable audit trail.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3.5 sm:mt-8">
              <button
                type="button"
                onClick={() => onGoToAuth('signup')}
                className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[15px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] shadow-[0_8px_24px_rgba(11,61,145,0.22)] transition-all hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2 sm:px-7"
              >
                <span>Start free school trial</span>
                <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
              </button>

              <button
                type="button"
                onClick={() => openDemoModal('School term subscription')}
                className="inline-flex h-12 shrink-0 items-center rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-5 text-[14.5px] font-medium whitespace-nowrap text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
              >
                Book a school demo
              </button>
            </div>

            <p className="mt-4 text-[13px] text-[var(--tone-ink-subtle)]">
              Installable PWA · Offline schedule &amp; receipts · Light &amp; dark modes saved
            </p>
          </div>

          {/* Right 6 cols: Interactive live preview */}
          <div className="lg:col-span-6">
            <div className="rounded-[24px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-4 sm:p-6">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    Interactive lesson preview · Grade 9 East Mathematics
                  </p>
                  <p className="mt-0.5 text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                    Algebra &amp; Simultaneous Equations
                  </p>
                </div>
                <span
                  aria-live="polite"
                  className="shrink-0 tabular-nums text-[13px] font-semibold text-[var(--tone-ink)]"
                >
                  {completedCount} / {demoChecks.length}
                </span>
              </div>

              {/* Thin animated progress bar */}
              <div
                role="progressbar"
                aria-valuenow={completedCount}
                aria-valuemin={0}
                aria-valuemax={demoChecks.length}
                aria-label="Sample attendance verification progress"
                className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--tone-border)]/70"
              >
                <motion.div
                  className="h-full rounded-full bg-[var(--tone-accent)]"
                  initial={false}
                  animate={{ width: `${progressPct}%` }}
                  transition={iosSpringSnappy}
                />
              </div>

              <div className="mt-4 space-y-2.5 sm:mt-5">
                {demoChecks.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={item.done}
                    aria-label={`${item.label}: ${item.done ? 'logged' : 'tap to verify'}`}
                    onClick={() => toggleDemoCheck(item.id)}
                    className={`tone-paper flex w-full items-center gap-3.5 px-3.5 py-3 text-left transition-all hover:border-[var(--tone-accent)]/60 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] sm:px-4 sm:py-3.5 ${
                      !item.done ? 'ring-1 ring-[var(--tone-accent)]/25' : ''
                    }`}
                  >
                    <motion.span
                      initial={false}
                      animate={{ scale: item.done ? [1, 1.18, 1] : 1 }}
                      transition={{ duration: 0.22 }}
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        item.done
                          ? 'border-[var(--tone-accent)] bg-[var(--tone-accent)] text-white'
                          : 'border-[var(--tone-accent)] bg-transparent'
                      }`}
                    >
                      {item.done && <Check className="h-3 w-3" strokeWidth={2.5} />}
                    </motion.span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block text-[14px] font-medium ${
                          item.done ? 'text-[var(--tone-ink)]' : 'text-[var(--tone-accent)]'
                        }`}
                      >
                        {item.label}
                      </span>
                      <span className="block text-[12.5px] leading-[1.4] text-[var(--tone-ink-subtle)]">
                        {item.detail}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 tabular-nums text-[12px] font-medium ${
                        item.done ? 'text-[var(--tone-ink-subtle)]' : 'text-[var(--tone-accent)]'
                      }`}
                    >
                      {item.done ? 'Logged' : 'Verify'}
                    </span>
                  </button>
                ))}
              </div>

              <AnimatePresence initial={false}>
                {allDemoDone && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={iosSpringSnappy}
                    role="status"
                    aria-live="polite"
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--tone-success)]/25 bg-[var(--tone-success-soft)] px-3.5 py-2.5 text-[12.5px] font-medium text-[var(--tone-success)]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.9} />
                      <span>Verified — logged to sample attendance register</span>
                    </span>
                    <button
                      type="button"
                      onClick={resetDemo}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] rounded"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
                      <span>Reset</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 text-[12.5px]">
                <button
                  type="button"
                  onClick={onOpenCertVerify}
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--tone-accent)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] rounded"
                >
                  <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Check sample QR certificate</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  aria-pressed={soundEnabled}
                  className="text-[var(--tone-ink-subtle)] hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] rounded"
                >
                  Chime {soundEnabled ? 'on' : 'off'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Trust & Kenyan Readiness Strip (hairline-bordered, honest) */}
      <section
        aria-label="Platform standards and readiness"
        className="border-y border-[var(--tone-border)] bg-[var(--tone-paper)]"
      >
        <div className="mx-auto max-w-6xl px-5 py-7 sm:px-6 sm:py-8">
          <div className="grid grid-cols-2 gap-x-6 gap-y-5 lg:grid-cols-4">
            {TRUST_SIGNALS.map((signal) => (
              <div key={signal.title}>
                <p className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--tone-ink)]">
                  {signal.title}
                </p>
                <p className="mt-0.5 text-[13px] text-[var(--tone-ink-subtle)]">{signal.detail}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 border-t border-[var(--tone-border)]/70 pt-4 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Built for Kenyan junior &amp; senior secondary schools (Grades 7–12 / Forms 1–4) ·
            Interactive preview preloaded with sample school{' '}
            <span className="font-medium text-[var(--tone-ink-muted)]">
              Starehe Horizon Academy
            </span>
          </p>
        </div>
      </section>

      {/* SECTION 3: How It Works — Full-Bleed Accent Editorial Band */}
      <section
        id="how-it-works"
        className="bg-[var(--tone-accent)] py-16 text-white dark:bg-[var(--tone-accent-deep)] sm:py-22"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="text-[13px] font-medium text-white/80">How each lesson works</p>
              <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-white sm:text-[38px]">
                From M-Pesa payment to verified register in three quiet steps.
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onGoToAuth('signup')}
              className="inline-flex h-11 shrink-0 items-center gap-2 self-start rounded-full bg-white px-6 text-[14px] font-semibold whitespace-nowrap text-[#0b3d91] transition-transform hover:opacity-95 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b3d91] md:self-auto"
            >
              <span>Create school account</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.9} />
            </button>
          </div>

          <div className="mt-10 grid gap-8 border-t border-white/20 pt-8 md:mt-12 md:grid-cols-3">
            <div>
              <p className="tabular-nums text-[12.5px] font-medium text-white/75">
                01 · Pay with M-Pesa
              </p>
              <p className="mt-2.5 max-w-[38ch] text-[15.5px] leading-[1.6] text-white/95">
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
              <p className="mt-2.5 max-w-[38ch] text-[15.5px] leading-[1.6] text-white/95">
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
              <p className="mt-2.5 max-w-[38ch] text-[15.5px] leading-[1.6] text-white/95">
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

      {/* SECTION 4: Feature Pillars — Horizontal Expanding Accordion Gallery (paper) */}
      <section
        id="pillars"
        className="border-b border-[var(--tone-border)] bg-[var(--tone-paper)] py-20 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="max-w-[60ch]">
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
                  className="pillar-panel-desktop relative overflow-hidden rounded-[22px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
                >
                  <img
                    src={pillar.image}
                    alt={pillar.label}
                    referrerPolicy="no-referrer"
                    className={`absolute inset-0 h-full w-full object-cover transition-all duration-500 ${
                      expanded ? 'scale-100 grayscale-0' : 'scale-105 grayscale brightness-50'
                    }`}
                  />

                  <div
                    className={`absolute inset-0 transition-opacity duration-500 ${
                      expanded
                        ? 'bg-gradient-to-r from-[#0a1220]/90 via-[#0a1220]/62 to-[#0a1220]/20 opacity-100'
                        : 'bg-[#0b101b]/45 opacity-100'
                    }`}
                  />

                  <div
                    className={`absolute inset-0 flex items-center justify-center transition-opacity duration-300 ${
                      expanded ? 'pointer-events-none opacity-0' : 'opacity-100'
                    }`}
                  >
                    <Icon className="h-6 w-6 text-white/90" strokeWidth={1.6} />
                  </div>

                  <div
                    className={`relative z-10 flex h-full max-w-[460px] flex-col justify-between p-8 text-white transition-all duration-300 ${
                      expanded
                        ? 'translate-x-0 opacity-100 delay-150'
                        : 'pointer-events-none -translate-x-3 opacity-0'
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
                  className="pillar-panel-mobile relative block w-full overflow-hidden rounded-[20px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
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

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <p className="tabular-nums text-[13px] text-[var(--tone-ink-muted)]">
              <strong className="font-semibold text-[var(--tone-ink)]">
                {PILLARS[activePillar].index}
              </strong>{' '}
              · {PILLARS[activePillar].label}
            </p>
            <div className="flex items-center gap-1.5" role="group" aria-label="Select pillar">
              {PILLARS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePillar(idx)}
                  aria-label={`Show pillar ${p.index}: ${p.label}`}
                  aria-pressed={idx === activePillar}
                  className={`h-1.5 rounded-full transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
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

      {/* SECTION 5: Interactive Multi-View Showcase (canvas) */}
      <section id="views" className="mx-auto max-w-6xl px-5 py-20 sm:px-6 sm:py-24">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-[54ch]">
            <p className="text-[13px] font-medium text-[var(--tone-accent)]">
              One platform, every role
            </p>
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
                  id={`tab-${view.id}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-controls={`panel-${view.id}`}
                  onClick={() => setActiveShowcase(view.id)}
                  className={`relative shrink-0 rounded-full px-4 py-2 text-[13px] font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] ${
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
            id={`panel-${currentShowcase.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${currentShowcase.id}`}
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
              <p className="mt-3 max-w-[46ch] text-[15px] leading-[1.6] text-[var(--tone-ink-muted)]">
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
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[var(--tone-ink)]">
                        Grade 9 East — Mathematics
                      </span>
                      <span className="text-[12px] font-medium text-[var(--tone-success)]">
                        Paid · Ready
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                      <span className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                        4:00 PM – 5:15 PM EAT · Google Meet
                      </span>
                      <span className="rounded-full bg-[var(--tone-accent)] px-3 py-1 text-[12px] font-medium whitespace-nowrap text-white">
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
                    <div className="flex flex-wrap gap-2">
                      <span className="rounded-full bg-[var(--tone-accent)] px-3.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-white">
                        Send check
                      </span>
                      <span className="rounded-full border border-[var(--tone-border)] px-3.5 py-1.5 text-[12px] font-medium whitespace-nowrap text-[var(--tone-ink)]">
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
                      <div
                        key={name}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[12.5px]"
                      >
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
                  <div className="tone-paper flex flex-wrap items-center justify-between gap-3 p-4">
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
                  <div className="tone-paper flex flex-wrap items-center justify-between gap-2 p-4 text-[13px]">
                    <div>
                      <p className="font-medium text-[var(--tone-ink)]">
                        Today’s lesson · Mathematics
                      </p>
                      <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                        Joined on time at 4:02 PM EAT · 2 / 2 live checks passed
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[var(--tone-success)]">
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                      <span>Verified</span>
                    </span>
                  </div>
                  <div className="tone-paper flex flex-wrap items-center justify-between gap-2 p-4 text-[13px]">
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

      {/* SECTION 6: For Schools & Pricing (paper) */}
      <section
        id="pricing"
        className="border-t border-[var(--tone-border)] bg-[var(--tone-paper)] py-20 sm:py-24"
      >
        <div className="mx-auto max-w-6xl px-5 sm:px-6">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[58ch]">
              <p className="text-[13px] font-medium text-[var(--tone-accent)]">
                For schools &amp; pricing
              </p>
              <h2 className="mt-2 text-balance text-3xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[36px]">
                Flexible term billing built around Kenyan schools.
              </h2>
              <p className="mt-3 text-[15.5px] leading-[1.6] text-[var(--tone-ink-muted)]">
                Start with a free pilot class, subscribe by school term, or choose per-student or
                M-Pesa fee commission billing. Every class fee settles directly to your school’s
                Paybill or Till.
              </p>
            </div>
          </div>

          <div className="mt-10 grid gap-5 lg:grid-cols-3">
            {PRICING_OPTIONS.map((plan) => (
              <div
                key={plan.id}
                className={`flex flex-col justify-between rounded-[22px] border p-6 sm:p-7 ${
                  plan.featured
                    ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-wash)]'
                    : 'border-[var(--tone-border)] bg-[var(--tone-canvas)]'
                }`}
              >
                <div>
                  <p className="text-[13px] font-medium text-[var(--tone-accent)]">{plan.name}</p>
                  <p className="mt-2 tabular-nums text-[28px] font-semibold tracking-[-0.02em] text-[var(--tone-ink)]">
                    {plan.priceLabel}
                  </p>
                  <p className="mt-0.5 text-[13px] text-[var(--tone-ink-subtle)]">{plan.cadence}</p>
                  <p className="mt-4 text-[14.5px] leading-[1.55] text-[var(--tone-ink-muted)]">
                    {plan.summary}
                  </p>

                  <ul className="mt-5 space-y-2.5 border-t border-[var(--tone-border)]/80 pt-5 text-[14px] text-[var(--tone-ink-muted)]">
                    {plan.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <Check
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--tone-accent)]"
                          strokeWidth={2}
                        />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    plan.action === 'signup' ? onGoToAuth('signup') : openDemoModal(plan.model)
                  }
                  className={`mt-7 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2 ${
                    plan.featured
                      ? 'bg-[var(--tone-accent)] text-[var(--tone-ink-on-accent)] hover:bg-[var(--tone-accent-hover)]'
                      : 'border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] text-[var(--tone-ink)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]'
                  }`}
                >
                  <span>{plan.ctaLabel}</span>
                  <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 7: FAQ Accordion (canvas) */}
      <section id="faq" className="mx-auto max-w-3xl px-5 py-20 sm:px-6 sm:py-24">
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
                  id={`faq-btn-${idx}`}
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${idx}`}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 py-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--tone-accent)] rounded"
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
                      id={`faq-panel-${idx}`}
                      role="region"
                      aria-labelledby={`faq-btn-${idx}`}
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={iosSpringSnappy}
                    >
                      <p className="max-w-[65ch] pb-5 text-[15px] leading-[1.65] text-[var(--tone-ink-muted)]">
                        {item.a}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 8: Closing CTA Band (canvas) */}
      <section className="mx-auto max-w-6xl px-5 pb-20 sm:px-6">
        <div className="flex flex-col gap-6 rounded-[24px] border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] p-8 sm:p-12 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-balance text-2xl font-semibold tracking-[-0.015em] text-[var(--tone-ink)] sm:text-[32px]">
              Ready to run calmer, verifiable online classes?
            </h2>
            <p className="mt-2 max-w-[52ch] text-[15px] text-[var(--tone-ink-muted)]">
              Create your school account or explore the student, teacher, school admin, and parent
              workspaces in one place.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 md:shrink-0">
            <button
              type="button"
              onClick={() => onGoToAuth('signup')}
              className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[15px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] transition-transform hover:bg-[var(--tone-accent-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] focus-visible:ring-offset-2 sm:px-7"
            >
              <span>Create school account</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </button>
            <button
              type="button"
              onClick={() => openDemoModal('School term subscription')}
              className="inline-flex h-12 shrink-0 items-center rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-5 text-[14.5px] font-medium whitespace-nowrap text-[var(--tone-ink)] transition-colors hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
            >
              Book a school demo
            </button>
          </div>
        </div>
      </section>

      {/* SECTION 9: Multi-Column Footer (paper) */}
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
                  <button
                    type="button"
                    onClick={() => scrollTo('how-it-works')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    How it works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('pillars')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Core pillars
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('views')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Role workspaces
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => scrollTo('pricing')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    For schools &amp; pricing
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
                <li>
                  <button
                    type="button"
                    onClick={onOpenCertVerify}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Verify certificate
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Access</p>
              <ul className="mt-3 space-y-2 text-[13.5px] text-[var(--tone-ink-muted)]">
                <li>
                  <button
                    type="button"
                    onClick={() => onGoToAuth('signin')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Sign in
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => onGoToAuth('signup')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Start free school trial
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => openDemoModal('School term subscription')}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Book a school demo
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={toggleTheme}
                    className="hover:text-[var(--tone-ink)] focus-visible:outline-none focus-visible:underline"
                  >
                    Switch to {theme === 'dark' ? 'light' : 'dark'} mode (saved)
                  </button>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-2 border-t border-[var(--tone-border)] pt-6 text-[12.5px] text-[var(--tone-ink-subtle)] sm:flex-row sm:items-center sm:justify-between">
            <p className="tabular-nums">© 2026 Eduquench · Kenya · KES</p>
            <p>Installable Progressive Web App · Offline schedule &amp; receipt support</p>
          </div>
        </div>
      </footer>

      {/* Mobile-only Sticky Bottom CTA (compact, <= 15% viewport height) */}
      <AnimatePresence>
        {showMobileStickyCta && !demoModalOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            transition={iosSpringSnappy}
            className="no-print fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-[var(--tone-border)] bg-[var(--tone-paper)]/95 px-4 pb-[max(0.65rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-md md:hidden"
          >
            <button
              type="button"
              onClick={() => openDemoModal('School term subscription')}
              className="text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink)] hover:text-[var(--tone-accent)]"
            >
              Book demo
            </button>
            <button
              type="button"
              onClick={() => onGoToAuth('signup')}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] shadow-sm active:scale-[0.98]"
            >
              <span>Start free trial</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <SchoolDemoModal
        open={demoModalOpen}
        defaultModel={demoModel}
        onClose={() => setDemoModalOpen(false)}
      />
    </div>
  );
};
