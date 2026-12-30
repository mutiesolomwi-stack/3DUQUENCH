import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Plus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { DeviceApprovalQueue } from '../device/DeviceApprovalQueue';
import { formatKES } from '../../lib/verification';
import { ROLE_SHORT_LABELS } from '../../lib/navigation/navConfig';
import {
  KENYAN_CLASS_STREAMS,
  KENYAN_GRADE_OPTIONS,
} from '../../lib/schemas/teacherOnboarding';
import type { MeetingPlatform } from '../../types/eduquench';

interface AdminViewProps {
  onNavigateTab?: (tab: 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications') => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ onNavigateTab }) => {
  const {
    state,
    session,
    currentUser,
    grantExemption,
    updateOrgSettings,
    verifyAuditChain,
    createTeacherAccount,
    createClass,
  } = useEduquench();

  const activeOrgId = session?.activeOrgId || state.organizations[0]?.id;
  const org = state.organizations.find((o) => o.id === activeOrgId) || state.organizations[0];
  const orgId = org?.id || '';
  const orgClasses = state.classes.filter((c) => c.orgId === orgId);
  const orgMembers = state.profiles.filter((p) => p.roles.some((r) => r.orgId === orgId));
  const orgTeachers = useMemo(
    () =>
      orgMembers.filter((p) =>
        p.roles.some((r) => r.orgId === orgId && r.role === 'teacher')
      ),
    [orgMembers, orgId]
  );
  const orgSessions = state.sessions.filter((s) => orgClasses.some((c) => c.id === s.classId));
  const orgPayments = state.payments.filter((p) => p.orgId === orgId);
  const orgAttendance = state.attendance.filter((a) => orgClasses.some((c) => c.id === a.classId));
  const orgAudit = state.auditLog.filter((a) => !a.orgId || a.orgId === orgId);

  const [adminTab, setAdminTab] = useState<'teachers' | 'classes' | 'lessons'>('teachers');

  // Teacher creation state
  const [tFullName, setTFullName] = useState('');
  const [tPhone, setTPhone] = useState('+2547');
  const [tEmail, setTEmail] = useState('');
  const [tSubject, setTSubject] = useState('');
  const [tPasscode, setTPasscode] = useState('');
  const [tSubmitting, setTSubmitting] = useState(false);
  const [tBanner, setTBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [createdTeacher, setCreatedTeacher] = useState<{
    fullName: string;
    teacherLoginCode: string;
    passcode: string;
    subject: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Class & stream creation state
  const [cGrade, setCGrade] = useState<string>(KENYAN_GRADE_OPTIONS[2]);
  const [cStream, setCStream] = useState<string>(KENYAN_CLASS_STREAMS[0]);
  const [cCustomStream, setCCustomStream] = useState('');
  const [cPeriod, setCPeriod] = useState('Term 1, 2027');
  const [cFee, setCFee] = useState('2500');
  const [cTeacherId, setCTeacherId] = useState('');
  const [cSubmitting, setCSubmitting] = useState(false);
  const [cBanner, setCBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  // Lesson creation state
  const [lTitle, setLTitle] = useState('');
  const [lSubject, setLSubject] = useState('Mathematics');
  const [lClassLevel, setLClassLevel] = useState('Grade 9 East');
  const [lTeacherId, setLTeacherId] = useState('');
  const [lSchedule, setLSchedule] = useState('Mon & Wed · 4:00 PM EAT');
  const [lFee, setLFee] = useState('1500');
  const [lPlatform, setLPlatform] = useState<MeetingPlatform>('google_meet');
  const [lMeetingUrl, setLMeetingUrl] = useState('');
  const [lSubmitting, setLSubmitting] = useState(false);
  const [lBanner, setLBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const [exName, setExName] = useState('');
  const [exAdm, setExAdm] = useState('');
  const [exReason, setExReason] = useState('');
  const [exSaved, setExSaved] = useState(false);

  const [budgetInput, setBudgetInput] = useState(String(org?.smsBudgetKES ?? 12000));

  useEffect(() => {
    if (org) setBudgetInput(String(org.smsBudgetKES));
  }, [org?.id, org?.smsBudgetKES]);

  useEffect(() => {
    if (!cTeacherId && orgTeachers[0]?.id) {
      setCTeacherId(orgTeachers[0].id);
    }
    if (!lTeacherId && orgTeachers[0]?.id) {
      setLTeacherId(orgTeachers[0].id);
    }
  }, [orgTeachers, cTeacherId, lTeacherId]);

  const classStreamOptions = useMemo(() => {
    const levels = new Set<string>();
    for (const cls of orgClasses) {
      if (cls.academicLevel?.trim()) levels.add(cls.academicLevel.trim());
    }
    for (const grade of KENYAN_GRADE_OPTIONS) {
      for (const stream of KENYAN_CLASS_STREAMS.slice(0, 4)) {
        levels.add(`${grade} ${stream}`);
      }
    }
    return Array.from(levels);
  }, [orgClasses]);

  const copyText = (text: string, id: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2200);
  };

  const handleCreateTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    setTBanner(null);
    setCreatedTeacher(null);
    setTSubmitting(true);
    try {
      const res = await createTeacherAccount({
        fullName: tFullName,
        phone: tPhone,
        email: tEmail,
        subject: tSubject,
        passcode: tPasscode,
      });
      if (!res.ok || !res.teacher) {
        setTBanner({ kind: 'error', text: res.message || 'Unable to create teacher account.' });
        return;
      }
      setCreatedTeacher({
        fullName: res.teacher.fullName,
        teacherLoginCode: res.teacher.teacherLoginCode,
        passcode: res.teacher.passcode,
        subject: res.teacher.subject,
      });
      setTBanner({ kind: 'success', text: res.message });
      setTFullName('');
      setTPhone('+2547');
      setTEmail('');
      setTSubject('');
      setTPasscode('');
    } finally {
      setTSubmitting(false);
    }
  };

  const handleCreateClassStream = async (e: React.FormEvent) => {
    e.preventDefault();
    setCBanner(null);
    const resolvedStream = (cCustomStream.trim() || cStream).trim();
    if (!resolvedStream) {
      setCBanner({ kind: 'error', text: 'Choose or enter a stream name (e.g. East, West).' });
      return;
    }
    const classTitle = `${cGrade} ${resolvedStream}`.trim();
    const assignedTeacher = cTeacherId || orgTeachers[0]?.id || currentUser?.id || '';
    if (!assignedTeacher) {
      setCBanner({ kind: 'error', text: 'Create or assign a teacher first.' });
      return;
    }
    setCSubmitting(true);
    try {
      const res = await createClass({
        title: classTitle,
        subject: 'Homeroom & Core',
        academicLevel: classTitle,
        programName: `${org.name} Curriculum`,
        periodName: cPeriod.trim() || 'Term 1, 2027',
        type: 'multi_week',
        teacherIds: [assignedTeacher],
        meetingPlatform: 'google_meet',
        meetingUrl: '',
        feeFullKES: Number(cFee) || 0,
        scheduleSummary: 'Mon–Fri timetable',
      });
      if (!res.ok) {
        setCBanner({ kind: 'error', text: res.message });
        return;
      }
      setCBanner({ kind: 'success', text: `Created class & stream "${classTitle}".` });
      setLClassLevel(classTitle);
      setCCustomStream('');
    } finally {
      setCSubmitting(false);
    }
  };

  const handleCreateLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    setLBanner(null);
    const assignedTeacher = lTeacherId || orgTeachers[0]?.id || currentUser?.id || '';
    if (!assignedTeacher) {
      setLBanner({ kind: 'error', text: 'Create or select a teacher to assign this lesson.' });
      return;
    }
    setLSubmitting(true);
    try {
      const res = await createClass({
        title: lTitle.trim(),
        subject: lSubject.trim() || 'General',
        academicLevel: lClassLevel.trim() || 'Grade 9',
        programName: `${org.name} Lessons`,
        periodName: cPeriod.trim() || 'Term 1, 2027',
        type: 'weekly',
        teacherIds: [assignedTeacher],
        meetingPlatform: lPlatform,
        meetingUrl: lMeetingUrl.trim(),
        feeFullKES: Number(lFee) || 0,
        scheduleSummary: lSchedule.trim() || 'Scheduled weekly',
      });
      if (!res.ok) {
        setLBanner({ kind: 'error', text: res.message });
        return;
      }
      setLBanner({
        kind: 'success',
        text: `Lesson "${lTitle.trim()}" created and assigned for ${lClassLevel}.`,
      });
      setLTitle('');
      setLMeetingUrl('');
    } finally {
      setLSubmitting(false);
    }
  };

  const totalCollected = orgPayments
    .filter((p) => p.status !== 'refunded')
    .reduce((sum, p) => sum + p.amountKES, 0);

  const verifiedAll = orgAttendance.filter((r) =>
    ['verified_present', 'excused', 'overridden'].includes(r.status)
  ).length;
  const overallRate = orgAttendance.length
    ? Math.round((verifiedAll / orgAttendance.length) * 100)
    : 0;

  const handleGrantExemption = (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgClasses[0]) return;
    grantExemption(orgClasses[0].id, exName, exAdm, exReason);
    setExName('');
    setExAdm('');
    setExReason('');
    setExSaved(true);
    window.setTimeout(() => setExSaved(false), 3000);
  };

  if (!org) {
    return (
      <div className="tone-paper p-8 text-center">
        <h1 className="font-greeting text-[32px] text-[var(--tone-ink)]">No school linked yet</h1>
        <p className="mt-2 text-[14px] text-[var(--tone-ink-muted)]">
          Register or approve a school organization first to create teachers, classes, streams, and lessons.
        </p>
        {onNavigateTab && (
          <button
            type="button"
            onClick={() => onNavigateTab('setup')}
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white"
          >
            <BookOpen className="h-4 w-4" />
            <span>Open school setup</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            School administration · {org.name} ({org.county})
          </p>
          <h1 className="font-greeting mt-1 text-[38px] leading-tight text-[var(--tone-ink)] sm:text-[44px]">
            Overview, users, classes &amp; reports
          </h1>
        </div>
        {onNavigateTab && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('setup')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[var(--tone-border-strong)] bg-[var(--tone-paper)] px-4 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
            >
              <BookOpen className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.7} />
              <span>Manage classes</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
            >
              <FileSpreadsheet className="h-4 w-4" strokeWidth={1.7} />
              <span>Open reports</span>
            </button>
          </div>
        )}
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">School attendance rate</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {overallRate}%
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Across {orgSessions.length} sessions
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Confirmed M-Pesa total</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {formatKES(totalCollected)}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            {org.shortCodeType} {org.shortCode} · Daraja reconciled
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">School users</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-accent)]">
            {orgMembers.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Staff, students &amp; linked parents
          </p>
        </div>
        <div className="tone-paper p-5">
          <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">Active classes</p>
          <p className="tabular-nums mt-1 text-[28px] font-semibold text-[var(--tone-ink)]">
            {orgClasses.length}
          </p>
          <p className="mt-1 text-[12px] text-[var(--tone-ink-muted)]">
            Status: <span className="capitalize font-medium">{org.status}</span>
          </p>
        </div>
      </div>

      {/* Quick Create: Teachers, Classes & Streams, and Lessons */}
      <section className="tone-paper overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
              Create teachers, classes, streams &amp; lessons
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              Teachers receive a unique login code automatically when added here.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-1">
            {(
              [
                ['teachers', 'Teachers', UserPlus],
                ['classes', 'Classes & streams', Layers],
                ['lessons', 'Lessons', GraduationCap],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = adminTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setAdminTab(key)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--tone-accent)] text-white'
                      : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {/* TAB 1: TEACHERS */}
          {adminTab === 'teachers' && (
            <div className="space-y-6">
              <form onSubmit={handleCreateTeacher} className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Teacher full name
                  </label>
                  <input
                    type="text"
                    required
                    value={tFullName}
                    onChange={(e) => setTFullName(e.target.value)}
                    placeholder="e.g. Grace Muthoni"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Phone (+254)
                  </label>
                  <input
                    type="tel"
                    required
                    value={tPhone}
                    onChange={(e) => setTPhone(e.target.value)}
                    placeholder="+254712345678"
                    className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Email (optional)
                  </label>
                  <input
                    type="email"
                    value={tEmail}
                    onChange={(e) => setTEmail(e.target.value)}
                    placeholder="grace@school.ac.ke"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Subject speciality (optional)
                  </label>
                  <input
                    type="text"
                    value={tSubject}
                    onChange={(e) => setTSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Initial passcode (optional)
                  </label>
                  <input
                    type="text"
                    value={tPasscode}
                    onChange={(e) => setTPasscode(e.target.value)}
                    placeholder="Defaults to last 6 phone digits"
                    className="font-mono-code h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13px]"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={tSubmitting}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{tSubmitting ? 'Creating…' : 'Create teacher & generate code'}</span>
                  </button>
                </div>
              </form>

              {tBanner && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-[13px] ${
                    tBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success)]/40 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {tBanner.text}
                </div>
              )}

              {createdTeacher && (
                <div className="rounded-2xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-[var(--tone-accent)]">
                        Teacher login code created
                      </p>
                      <p className="mt-1 text-[15px] font-semibold text-[var(--tone-ink)]">
                        {createdTeacher.fullName}
                        {createdTeacher.subject ? ` · ${createdTeacher.subject}` : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-[13px]">
                        <span>
                          Unique code:{' '}
                          <strong className="font-mono-code rounded bg-[var(--tone-paper)] px-2 py-0.5 text-[var(--tone-accent)]">
                            {createdTeacher.teacherLoginCode}
                          </strong>
                        </span>
                        <span>
                          Passcode:{' '}
                          <strong className="font-mono-code rounded bg-[var(--tone-paper)] px-2 py-0.5 text-[var(--tone-ink)]">
                            {createdTeacher.passcode}
                          </strong>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(
                          `Eduquench Teacher Login\nName: ${createdTeacher.fullName}\nTeacher Code: ${createdTeacher.teacherLoginCode}\nPasscode: ${createdTeacher.passcode}`,
                          'new-teacher'
                        )
                      }
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white"
                    >
                      {copiedId === 'new-teacher' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{copiedId === 'new-teacher' ? 'Copied' : 'Copy login details'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div>
                <h3 className="mb-2.5 text-[14px] font-semibold text-[var(--tone-ink)]">
                  School teachers ({orgTeachers.length})
                </h3>
                {orgTeachers.length === 0 ? (
                  <p className="text-[13px] text-[var(--tone-ink-subtle)]">
                    No teachers added yet. Create one above to generate their unique login code.
                  </p>
                ) : (
                  <div className="divide-y divide-[var(--tone-border)] rounded-xl border border-[var(--tone-border)]">
                    {orgTeachers.map((teacher) => {
                      const assignedCount = orgClasses.filter(
                        (c) => c.teacherId === teacher.id || c.teacherIds?.includes(teacher.id)
                      ).length;
                      return (
                        <div
                          key={teacher.id}
                          className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[14px] font-medium text-[var(--tone-ink)]">
                              {teacher.fullName}
                              {teacher.teacherSubject ? (
                                <span className="ml-2 text-[12px] font-normal text-[var(--tone-ink-subtle)]">
                                  · {teacher.teacherSubject}
                                </span>
                              ) : null}
                            </p>
                            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                              {teacher.phone} {teacher.email ? `· ${teacher.email}` : ''} ·{' '}
                              {assignedCount} lesson{assignedCount === 1 ? '' : 's'}
                            </p>
                          </div>
                          {teacher.teacherLoginCode ? (
                            <div className="flex items-center gap-2">
                              <span className="font-mono-code rounded-full border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/40 px-3 py-1 text-[12px] font-medium text-[var(--tone-accent)]">
                                {teacher.teacherLoginCode}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(teacher.teacherLoginCode || '', teacher.id)}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
                                aria-label={`Copy code for ${teacher.fullName}`}
                              >
                                {copiedId === teacher.id ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11.5px] text-[var(--tone-ink-subtle)]">
                              Email / phone login
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CLASSES & STREAMS */}
          {adminTab === 'classes' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateClassStream}
                className="grid gap-3 md:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Grade / Form
                  </label>
                  <select
                    value={cGrade}
                    onChange={(e) => setCGrade(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  >
                    {KENYAN_GRADE_OPTIONS.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Stream preset
                  </label>
                  <select
                    value={cStream}
                    onChange={(e) => setCStream(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  >
                    {KENYAN_CLASS_STREAMS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Or custom stream name
                  </label>
                  <input
                    type="text"
                    value={cCustomStream}
                    onChange={(e) => setCCustomStream(e.target.value)}
                    placeholder="e.g. Acacia, Lions, K"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Term / period
                  </label>
                  <input
                    type="text"
                    required
                    value={cPeriod}
                    onChange={(e) => setCPeriod(e.target.value)}
                    placeholder="Term 1, 2027"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Class fee (KES)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cFee}
                    onChange={(e) => setCFee(e.target.value)}
                    className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Class teacher
                  </label>
                  <select
                    value={cTeacherId}
                    onChange={(e) => setCTeacherId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  >
                    {orgTeachers.length === 0 ? (
                      <option value={currentUser?.id || ''}>
                        {currentUser?.fullName || 'Assign later'} (School Admin)
                      </option>
                    ) : (
                      orgTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                          {t.teacherLoginCode ? ` (${t.teacherLoginCode})` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div className="md:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                    Will create:{' '}
                    <strong className="text-[var(--tone-ink)]">
                      {cGrade} {cCustomStream.trim() || cStream}
                    </strong>
                  </p>
                  <button
                    type="submit"
                    disabled={cSubmitting}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{cSubmitting ? 'Creating…' : 'Create class & stream'}</span>
                  </button>
                </div>
              </form>
              {cBanner && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-[13px] ${
                    cBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success)]/40 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {cBanner.text}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: LESSONS */}
          {adminTab === 'lessons' && (
            <div className="space-y-5">
              <form
                onSubmit={handleCreateLesson}
                className="grid gap-3 md:grid-cols-2 lg:grid-cols-3"
              >
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Lesson title
                  </label>
                  <input
                    type="text"
                    required
                    value={lTitle}
                    onChange={(e) => setLTitle(e.target.value)}
                    placeholder="e.g. Grade 9 Algebra & Equations"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Subject
                  </label>
                  <input
                    type="text"
                    required
                    value={lSubject}
                    onChange={(e) => setLSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Class / stream
                  </label>
                  <input
                    list="admin-class-streams"
                    required
                    value={lClassLevel}
                    onChange={(e) => setLClassLevel(e.target.value)}
                    placeholder="Grade 9 East"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                  <datalist id="admin-class-streams">
                    {classStreamOptions.map((opt) => (
                      <option key={opt} value={opt} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Assigned teacher
                  </label>
                  <select
                    value={lTeacherId}
                    onChange={(e) => setLTeacherId(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  >
                    {orgTeachers.length === 0 ? (
                      <option value={currentUser?.id || ''}>
                        {currentUser?.fullName || 'School Admin'} (Create a teacher first)
                      </option>
                    ) : (
                      orgTeachers.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.fullName}
                          {t.teacherSubject ? ` — ${t.teacherSubject}` : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Schedule (EAT)
                  </label>
                  <input
                    type="text"
                    value={lSchedule}
                    onChange={(e) => setLSchedule(e.target.value)}
                    placeholder="Mon & Wed · 4:00 PM EAT"
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Lesson fee (KES)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={lFee}
                    onChange={(e) => setLFee(e.target.value)}
                    className="tabular-nums h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Meeting platform
                  </label>
                  <select
                    value={lPlatform}
                    onChange={(e) => setLPlatform(e.target.value as MeetingPlatform)}
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="microsoft_teams">Microsoft Teams</option>
                    <option value="zoom">Zoom</option>
                    <option value="custom_link">Custom link</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Joining link URL (optional — teacher can also add/edit later)
                  </label>
                  <input
                    type="url"
                    value={lMeetingUrl}
                    onChange={(e) => setLMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="h-10 w-full rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[13.5px]"
                  />
                </div>
                <div className="md:col-span-2 lg:col-span-3 flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={lSubmitting}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{lSubmitting ? 'Creating…' : 'Create lesson'}</span>
                  </button>
                </div>
              </form>
              {lBanner && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-[13px] ${
                    lBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success)]/40 bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {lBanner.text}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* School Users & Classes Directory */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="tone-paper overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[var(--tone-border)] px-5 py-4">
            <Users className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              School users ({orgMembers.length})
            </h2>
          </div>
          <div className="max-h-72 divide-y divide-[var(--tone-border)] overflow-y-auto">
            {orgMembers.map((member) => {
              const orgRoles = member.roles
                .filter((r) => r.orgId === org.id)
                .map((r) => ROLE_SHORT_LABELS[r.role]);
              return (
                <div key={member.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--tone-ink)]">
                      {member.fullName}
                    </p>
                    <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                      {member.email}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap justify-end gap-1">
                    {orgRoles.map((label) => (
                      <span
                        key={label}
                        className="rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 px-2.5 py-0.5 text-[11px] font-medium text-[var(--tone-ink-muted)]"
                      >
                        {label}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="tone-paper overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[var(--tone-border)] px-5 py-4">
            <BookOpen className="h-4 w-4 text-[var(--tone-accent)]" strokeWidth={1.8} />
            <h2 className="text-[16px] font-semibold text-[var(--tone-ink)]">
              Classes ({orgClasses.length})
            </h2>
          </div>
          <div className="max-h-72 divide-y divide-[var(--tone-border)] overflow-y-auto">
            {orgClasses.length === 0 ? (
              <p className="p-5 text-[13.5px] text-[var(--tone-ink-subtle)]">
                No classes registered for {org.name} yet.
              </p>
            ) : (
              orgClasses.map((cls) => (
                <div key={cls.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] font-medium text-[var(--tone-ink)]">
                      {cls.title}
                    </p>
                    <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
                      {cls.academicLevel} · {cls.scheduleSummary}
                    </p>
                  </div>
                  <span className="font-mono-code shrink-0 rounded-full border border-[var(--tone-border)] px-2.5 py-0.5 text-[11px] text-[var(--tone-accent)]">
                    {cls.inviteCode}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Device Change Requests Approval Queue */}
      <DeviceApprovalQueue orgId={org.id} />

      {/* Attendance Trend Chart (clean inline SVG bar visual) + SMS Budget */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="tone-paper p-6 lg:col-span-7">
          <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
            Weekly verified attendance trend
          </h2>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
            Share of students meeting time and check thresholds per week (Term 1, 2027).
          </p>
          <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-[var(--tone-border)] pb-2">
            {[
              ['Wk 1', 72],
              ['Wk 2', 78],
              ['Wk 3', 84],
              ['Wk 4', 81],
              ['Wk 5', 89],
              ['Wk 6', 91],
              ['Wk 7', overallRate || 86],
            ].map(([label, pct]) => (
              <div key={String(label)} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="tabular-nums text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                  {pct}%
                </span>
                <div
                  className="w-full max-w-[44px] rounded-t-lg bg-[var(--tone-accent)]/85 transition-all"
                  style={{ height: `${pct}%` }}
                />
                <span className="text-[11.5px] text-[var(--tone-ink-subtle)]">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="tone-paper p-6 lg:col-span-5">
          <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
            SMS &amp; WhatsApp message budget
          </h2>
          <p className="mt-1 text-[13px] text-[var(--tone-ink-subtle)]">
            Free push and in-app alerts run first. Paid SMS uses Africa’s Talking.
          </p>
          <div className="mt-5">
            <div className="flex justify-between text-[13.5px]">
              <span className="text-[var(--tone-ink-muted)]">Spent this month</span>
              <span className="tabular-nums font-semibold text-[var(--tone-ink)]">
                {formatKES(org.smsSpentKES)} / {formatKES(org.smsBudgetKES)}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--tone-paper-muted)]">
              <div
                className="h-full rounded-full bg-[var(--tone-accent)]"
                style={{
                  width: `${Math.min(100, (org.smsSpentKES / Math.max(1, org.smsBudgetKES)) * 100)}%`,
                }}
              />
            </div>
          </div>
          <div className="mt-5 flex gap-2">
            <input
              type="number"
              value={budgetInput}
              onChange={(e) => setBudgetInput(e.target.value)}
              className="tabular-nums h-10 flex-1 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3 text-[14px]"
            />
            <button
              type="button"
              onClick={() => updateOrgSettings(org.id, { smsBudgetKES: Number(budgetInput) || 12000 })}
              className="h-10 rounded-full bg-[var(--tone-pill-bg)] px-4 text-[13px] font-medium text-[var(--tone-pill-ink)]"
            >
              Update cap
            </button>
          </div>
          <label className="mt-4 inline-flex items-center gap-2 text-[13px] text-[var(--tone-ink-muted)]">
            <input
              type="checkbox"
              checked={org.whatsappEnabled}
              onChange={(e) =>
                updateOrgSettings(org.id, { whatsappEnabled: e.target.checked })
              }
              className="h-4 w-4 accent-[var(--tone-accent)]"
            />
            <span>Enable WhatsApp reminders (paid by school)</span>
          </label>
        </section>
      </div>

      {/* Grant Free Access (Scholarship / Staff / Trial) */}
      <section className="tone-paper p-6">
        <h2 className="text-[17px] font-semibold text-[var(--tone-ink)]">
          Grant manual exemption (scholarship, staff, or free trial)
        </h2>
        <form onSubmit={handleGrantExemption} className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={exName}
            onChange={(e) => setExName(e.target.value)}
            placeholder="Student full name"
            className="h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <input
            type="text"
            required
            value={exAdm}
            onChange={(e) => setExAdm(e.target.value)}
            placeholder="Admission no."
            className="font-mono-code h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <input
            type="text"
            required
            value={exReason}
            onChange={(e) => setExReason(e.target.value)}
            placeholder="Reason (e.g., County bursary)"
            className="h-11 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 px-3.5 text-base sm:text-[13.5px]"
          />
          <button
            type="submit"
            className="h-11 rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white"
          >
            Grant access
          </button>
        </form>
        {exSaved && (
          <p className="mt-2 text-[13px] font-medium text-[var(--tone-success)]">
            Exemption recorded and appended to the audit log.
          </p>
        )}
      </section>

      {/* Scoped Immutable Hash-Chained Audit Log Viewer */}
      <AuditLogViewer
        entries={orgAudit}
        onVerifyChain={verifyAuditChain}
      />
    </div>
  );
};
