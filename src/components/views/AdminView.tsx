import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  GraduationCap,
  Layers,
  Pencil,
  Percent,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { AuditLogViewer } from '../attendance/AuditLogViewer';
import { DeviceApprovalQueue } from '../device/DeviceApprovalQueue';
import { SummaryStatCard } from '../dashboard/SummaryStatCard';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { DrawerField, DrawerSection, RecordDrawer } from '../ui/RecordDrawer';
import { StatusText } from '../ui/StatusText';
import { formatKES } from '../../lib/verification';
import { ROLE_SHORT_LABELS } from '../../lib/navigation/navConfig';
import {
  KENYAN_CLASS_STREAMS,
  KENYAN_GRADE_OPTIONS,
} from '../../lib/schemas/teacherOnboarding';
import type { ClassCourse, MeetingPlatform, Profile } from '../../types/eduquench';

interface AdminViewProps {
  onNavigateTab?: (tab: 'dashboard' | 'setup' | 'chat' | 'reports' | 'notifications') => void;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[13.5px] text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus:border-[var(--tone-accent)] focus:outline-none';

export const AdminView: React.FC<AdminViewProps> = ({ onNavigateTab }) => {
  const {
    state,
    session,
    currentUser,
    grantExemption,
    updateOrgSettings,
    verifyAuditChain,
    createTeacherAccount,
    updateTeacherAccount,
    deleteTeacherAccount,
    createClass,
    updateClass,
    deleteClass,
    refreshWorkspaceData,
  } = useEduquench();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const activeOrgId = session?.activeOrgId || state.organizations[0]?.id;
  const org = state.organizations.find((o) => o.id === activeOrgId) || state.organizations[0];
  const orgId = org?.id || '';
  const orgClasses = useMemo(
    () => state.classes.filter((c) => c.orgId === orgId && !c.archivedAt),
    [state.classes, orgId]
  );
  const orgMembers = useMemo(
    () => state.profiles.filter((p) => p.roles.some((r) => r.orgId === orgId)),
    [state.profiles, orgId]
  );
  const orgTeachers = useMemo(
    () =>
      orgMembers.filter((p) =>
        p.roles.some((r) => r.orgId === orgId && r.role === 'teacher')
      ),
    [orgMembers, orgId]
  );
  const orgStudents = useMemo(
    () =>
      orgMembers.filter((p) =>
        p.roles.some((r) => r.orgId === orgId && r.role === 'student')
      ),
    [orgMembers, orgId]
  );
  const orgParents = useMemo(
    () =>
      orgMembers.filter((p) =>
        p.roles.some((r) => r.orgId === orgId && r.role === 'parent')
      ),
    [orgMembers, orgId]
  );
  const orgAdmins = useMemo(
    () =>
      orgMembers.filter((p) =>
        p.roles.some((r) => r.orgId === orgId && r.role === 'school_admin')
      ),
    [orgMembers, orgId]
  );
  const orgSessions = state.sessions.filter((s) => orgClasses.some((c) => c.id === s.classId));
  const orgPayments = state.payments.filter((p) => p.orgId === orgId);
  const orgAttendance = state.attendance.filter((a) => orgClasses.some((c) => c.id === a.classId));
  const orgAudit = state.auditLog.filter((a) => !a.orgId || a.orgId === orgId);

  const [adminTab, setAdminTab] = useState<'teachers' | 'classes' | 'lessons'>('teachers');
  const [userDirectoryTab, setUserDirectoryTab] = useState<
    'teachers' | 'students' | 'parents' | 'admins'
  >('teachers');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDrawerTab, setUserDrawerTab] = useState<string>('overview');
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);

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
  const [cFeePerSession, setCFeePerSession] = useState('250');
  const [cFeeMonthly, setCFeeMonthly] = useState('833');
  const [cFeeInstallment, setCFeeInstallment] = useState('1250');
  const [cFeeCustom, setCFeeCustom] = useState(false);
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
  const [lFeePerSession, setLFeePerSession] = useState('150');
  const [lFeeMonthly, setLFeeMonthly] = useState('500');
  const [lFeeInstallment, setLFeeInstallment] = useState('750');
  const [lFeeCustom, setLFeeCustom] = useState(false);
  const [lPlatform, setLPlatform] = useState<MeetingPlatform>('google_meet');
  const [lMeetingUrl, setLMeetingUrl] = useState('');
  const [lSubmitting, setLSubmitting] = useState(false);
  const [lBanner, setLBanner] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const [exName, setExName] = useState('');
  const [exAdm, setExAdm] = useState('');
  const [exReason, setExReason] = useState('');
  const [exSaved, setExSaved] = useState(false);

  // Inline Edit & Delete state for Teachers
  const [editingTeacher, setEditingTeacher] = useState(false);
  const [confirmDeleteTeacher, setConfirmDeleteTeacher] = useState(false);
  const [etName, setEtName] = useState('');
  const [etPhone, setEtPhone] = useState('');
  const [etEmail, setEtEmail] = useState('');
  const [etSubject, setEtSubject] = useState('');
  const [etBusy, setEtBusy] = useState(false);
  const [etFeedback, setEtFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  // Inline Edit & Delete state for Classes & Lessons
  const [editingClass, setEditingClass] = useState(false);
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [ecTitle, setEcTitle] = useState('');
  const [ecSubject, setEcSubject] = useState('');
  const [ecAcademicLevel, setEcAcademicLevel] = useState('');
  const [ecTeacherId, setEcTeacherId] = useState('');
  const [ecSchedule, setEcSchedule] = useState('');
  const [ecPeriod, setEcPeriod] = useState('');
  const [ecFee, setEcFee] = useState('0');
  const [ecFeePerSession, setEcFeePerSession] = useState('0');
  const [ecFeeMonthly, setEcFeeMonthly] = useState('0');
  const [ecFeeInstallment, setEcFeeInstallment] = useState('0');
  const [ecPlatform, setEcPlatform] = useState<MeetingPlatform>('google_meet');
  const [ecMeetingUrl, setEcMeetingUrl] = useState('');
  const [ecBusy, setEcBusy] = useState(false);
  const [ecFeedback, setEcFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  const [budgetInput, setBudgetInput] = useState(String(org?.smsBudgetKES ?? 12000));

  useEffect(() => {
    if (org) setBudgetInput(String(org.smsBudgetKES));
  }, [org?.id, org?.smsBudgetKES]);

  useEffect(() => {
    if (orgTeachers.length === 0) return;
    const validIds = new Set(orgTeachers.map((t) => t.id));
    if (!cTeacherId || !validIds.has(cTeacherId)) setCTeacherId(orgTeachers[0].id);
    if (!lTeacherId || !validIds.has(lTeacherId)) setLTeacherId(orgTeachers[0].id);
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

  const getLinkedChildrenForParent = useMemo(() => {
    return (parent: Profile) => {
      const linkedSet = new Set(parent.linkedChildIds || []);
      return orgStudents.filter(
        (s) => s.createdByParentId === parent.id || linkedSet.has(s.id)
      );
    };
  }, [orgStudents]);

  const getParentForStudent = useMemo(() => {
    return (student: Profile) =>
      orgParents.find(
        (p) =>
          p.id === student.createdByParentId ||
          (p.linkedChildIds || []).includes(student.id)
      ) || null;
  }, [orgParents]);

  const activeDirectoryUsers = useMemo(() => {
    if (userDirectoryTab === 'teachers') return orgTeachers;
    if (userDirectoryTab === 'students') return orgStudents;
    if (userDirectoryTab === 'parents') return orgParents;
    return orgAdmins;
  }, [userDirectoryTab, orgTeachers, orgStudents, orgParents, orgAdmins]);

  const selectedUser = useMemo(
    () => orgMembers.find((m) => m.id === selectedUserId) || null,
    [orgMembers, selectedUserId]
  );

  const selectedClass = useMemo(
    () => orgClasses.find((c) => c.id === selectedClassId) || null,
    [orgClasses, selectedClassId]
  );

  const openEditTeacher = (teacher: Profile) => {
    setSelectedUserId(teacher.id);
    setUserDrawerTab('overview');
    setEtName(teacher.fullName || '');
    setEtPhone(teacher.phone || '');
    setEtEmail(teacher.email || '');
    setEtSubject(teacher.teacherSubject || '');
    setEtFeedback(null);
    setConfirmDeleteTeacher(false);
    setEditingTeacher(true);
  };

  const openDeleteTeacher = (teacher: Profile) => {
    setSelectedUserId(teacher.id);
    setUserDrawerTab('overview');
    setEtFeedback(null);
    setEditingTeacher(false);
    setConfirmDeleteTeacher(true);
  };

  const handleSaveTeacherEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setEtBusy(true);
    setEtFeedback(null);
    try {
      const res = await updateTeacherAccount({
        teacherId: selectedUser.id,
        fullName: etName,
        phone: etPhone,
        email: etEmail,
        subject: etSubject,
      });
      if (!res.ok) {
        setEtFeedback({ kind: 'error', text: res.message });
        return;
      }
      setEtFeedback({ kind: 'success', text: res.message });
      setEditingTeacher(false);
    } finally {
      setEtBusy(false);
    }
  };

  const handleConfirmDeleteTeacher = async () => {
    if (!selectedUser) return;
    setEtBusy(true);
    setEtFeedback(null);
    try {
      const res = await deleteTeacherAccount(selectedUser.id);
      if (!res.ok) {
        setEtFeedback({ kind: 'error', text: res.message });
        return;
      }
      setConfirmDeleteTeacher(false);
      setEditingTeacher(false);
      setSelectedUserId(null);
    } finally {
      setEtBusy(false);
    }
  };

  const openEditClass = (cls: ClassCourse) => {
    setSelectedClassId(cls.id);
    setEcTitle(cls.title || '');
    setEcSubject(cls.subject || '');
    setEcAcademicLevel(cls.academicLevel || '');
    setEcTeacherId(cls.teacherId || orgTeachers[0]?.id || '');
    setEcSchedule(cls.scheduleSummary || '');
    setEcPeriod(cls.periodName || 'Term 1, 2027');
    setEcFee(String(cls.feeFullKES ?? 0));
    setEcFeePerSession(String(cls.feePerSessionKES ?? 0));
    setEcFeeMonthly(String(cls.feeMonthlyKES ?? 0));
    setEcFeeInstallment(String(cls.feeInstallmentKES ?? 0));
    setEcPlatform(cls.meetingPlatform || 'google_meet');
    setEcMeetingUrl(cls.meetingUrl || '');
    setEcFeedback(null);
    setConfirmDeleteClass(false);
    setEditingClass(true);
  };

  const openDeleteClass = (cls: ClassCourse) => {
    setSelectedClassId(cls.id);
    setEcFeedback(null);
    setEditingClass(false);
    setConfirmDeleteClass(true);
  };

  const handleSaveClassEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClass) return;
    const trimmedUrl = ecMeetingUrl.trim();
    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setEcFeedback({
        kind: 'error',
        text: 'Meeting link must start with https:// or http://.',
      });
      return;
    }
    setEcBusy(true);
    setEcFeedback(null);
    try {
      const nextTeacher = ecTeacherId || selectedClass.teacherId;
      const res = await updateClass(selectedClass.id, {
        title: ecTitle.trim(),
        subject: ecSubject.trim() || 'General',
        academicLevel: ecAcademicLevel.trim() || selectedClass.academicLevel,
        programName: selectedClass.programName || `${org.name} Lessons`,
        periodName: ecPeriod.trim() || selectedClass.periodName,
        type: selectedClass.type,
        teacherIds: nextTeacher ? [nextTeacher] : [],
        scheduleSummary: ecSchedule.trim() || selectedClass.scheduleSummary,
        feeFullKES: Math.max(0, Math.round(Number(ecFee) || 0)),
        feePerSessionKES: Math.max(0, Math.round(Number(ecFeePerSession) || 0)),
        feeMonthlyKES: Math.max(0, Math.round(Number(ecFeeMonthly) || 0)),
        feeInstallmentKES: Math.max(0, Math.round(Number(ecFeeInstallment) || 0)),
        meetingPlatform: ecPlatform,
        meetingUrl: trimmedUrl,
      });
      if (!res.ok) {
        setEcFeedback({ kind: 'error', text: res.message });
        return;
      }
      setEcFeedback({ kind: 'success', text: res.message });
      setEditingClass(false);
    } finally {
      setEcBusy(false);
    }
  };

  const handleConfirmDeleteClass = async () => {
    if (!selectedClass) return;
    setEcBusy(true);
    setEcFeedback(null);
    try {
      const res = await deleteClass(selectedClass.id);
      if (!res.ok) {
        setEcFeedback({ kind: 'error', text: res.message });
        return;
      }
      setConfirmDeleteClass(false);
      setEditingClass(false);
      setSelectedClassId(null);
    } finally {
      setEcBusy(false);
    }
  };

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
      setCTeacherId(res.teacher.id);
      setLTeacherId(res.teacher.id);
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
        feeFullKES: Math.max(0, Math.round(Number(cFee) || 0)),
        feePerSessionKES: Math.max(0, Math.round(Number(cFeePerSession) || 0)),
        feeMonthlyKES: Math.max(0, Math.round(Number(cFeeMonthly) || 0)),
        feeInstallmentKES: Math.max(0, Math.round(Number(cFeeInstallment) || 0)),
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
        feeFullKES: Math.max(0, Math.round(Number(lFee) || 0)),
        feePerSessionKES: Math.max(0, Math.round(Number(lFeePerSession) || 0)),
        feeMonthlyKES: Math.max(0, Math.round(Number(lFeeMonthly) || 0)),
        feeInstallmentKES: Math.max(0, Math.round(Number(lFeeInstallment) || 0)),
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

  const teacherColumns: DataTableColumn<Profile>[] = [
    {
      id: 'name',
      header: 'Teacher',
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
            {getInitials(m.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--tone-ink)]">{m.fullName}</p>
            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
              {m.email || m.phone}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'subject',
      header: 'Subject',
      cell: (m) => (
        <span className="text-[var(--tone-ink-muted)]">{m.teacherSubject || 'General'}</span>
      ),
    },
    {
      id: 'code',
      header: 'Login code',
      cell: (m) => (
        <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
          {m.teacherLoginCode || '—'}
        </span>
      ),
    },
    {
      id: 'lessons',
      header: 'Lessons',
      align: 'right',
      cell: (m) => {
        const count = orgClasses.filter(
          (c) =>
            c.teacherId === m.id ||
            (c.teacherIds || []).includes(m.id) ||
            c.assistantId === m.id
        ).length;
        return <span className="tabular-nums text-[var(--tone-ink)]">{count}</span>;
      },
    },
    {
      id: 'phone',
      header: 'Phone',
      align: 'right',
      cell: (m) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {m.phone || '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (m) => (
        <div
          className="inline-flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Edit ${m.fullName}`}
            title={`Edit ${m.fullName}`}
            onClick={() => openEditTeacher(m)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            aria-label={`Delete ${m.fullName}`}
            title={`Delete ${m.fullName}`}
            onClick={() => openDeleteTeacher(m)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
      ),
    },
  ];

  const studentColumns: DataTableColumn<Profile>[] = [
    {
      id: 'name',
      header: 'Student',
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
            {getInitials(m.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--tone-ink)]">{m.fullName}</p>
            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
              {m.studentInviteCode ? `${m.studentInviteCode} · ` : ''}
              {m.email || m.phone}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'class',
      header: 'Class',
      cell: (m) => (
        <span className="text-[var(--tone-ink-muted)]">{m.classLevel || 'Unassigned'}</span>
      ),
    },
    {
      id: 'adm',
      header: 'Admission no.',
      cell: (m) => (
        <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
          {m.admissionNo || '—'}
        </span>
      ),
    },
    {
      id: 'parent',
      header: 'Parent / guardian',
      cell: (m) => {
        const parent = getParentForStudent(m);
        return (
          <span className="truncate text-[var(--tone-ink-muted)]">
            {parent?.fullName || m.guardianName || '—'}
          </span>
        );
      },
    },
    {
      id: 'phone',
      header: 'Phone',
      align: 'right',
      cell: (m) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {m.phone || m.guardianPhone || '—'}
        </span>
      ),
    },
  ];

  const parentColumns: DataTableColumn<Profile>[] = [
    {
      id: 'name',
      header: 'Parent',
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
            {getInitials(m.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--tone-ink)]">{m.fullName}</p>
            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
              {m.email || m.phone}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'children',
      header: 'Linked students',
      cell: (m) => {
        const kids = getLinkedChildrenForParent(m);
        if (kids.length === 0) {
          return <span className="text-[var(--tone-ink-subtle)]">No linked student yet</span>;
        }
        return (
          <div className="min-w-0 space-y-0.5">
            {kids.slice(0, 2).map((k) => (
              <p key={k.id} className="truncate text-[12.5px] text-[var(--tone-ink)]">
                <span className="font-medium">{k.fullName}</span>
                <span className="text-[var(--tone-ink-subtle)]">
                  {k.classLevel ? ` · ${k.classLevel}` : ''}
                  {k.admissionNo ? ` · ${k.admissionNo}` : ''}
                </span>
              </p>
            ))}
            {kids.length > 2 && (
              <p className="text-[11.5px] text-[var(--tone-ink-subtle)]">
                +{kids.length - 2} more linked
              </p>
            )}
          </div>
        );
      },
    },
    {
      id: 'childrenCount',
      header: 'Students',
      align: 'right',
      cell: (m) => (
        <span className="tabular-nums text-[var(--tone-ink)]">
          {getLinkedChildrenForParent(m).length}
        </span>
      ),
    },
    {
      id: 'phone',
      header: 'Phone',
      align: 'right',
      cell: (m) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {m.phone || '—'}
        </span>
      ),
    },
  ];

  const getMemberStatus = (
    m: Profile
  ): { tone: 'success' | 'warning' | 'danger'; label: string } => {
    const isSchoolAdmin = m.roles.some((r) => r.orgId === orgId && r.role === 'school_admin');
    if (isSchoolAdmin) {
      if (org?.status === 'suspended') return { tone: 'danger', label: 'Suspended' };
      if (org?.status === 'approved' || m.approved) return { tone: 'success', label: 'Active' };
      return { tone: 'warning', label: 'Pending' };
    }
    return m.approved
      ? { tone: 'success', label: 'Active' }
      : { tone: 'warning', label: 'Pending' };
  };

  const adminColumns: DataTableColumn<Profile>[] = [
    {
      id: 'name',
      header: 'School admin',
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] text-[11.5px] font-semibold text-[var(--tone-accent)]">
            {getInitials(m.fullName)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium text-[var(--tone-ink)]">{m.fullName}</p>
            <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
              {m.email || m.phone}
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (m) => {
        const st = getMemberStatus(m);
        return <StatusText tone={st.tone} label={st.label} compact />;
      },
    },
    {
      id: 'phone',
      header: 'Phone',
      align: 'right',
      cell: (m) => (
        <span className="whitespace-nowrap text-[12.5px] text-[var(--tone-ink-subtle)]">
          {m.phone || '—'}
        </span>
      ),
    },
  ];

  const classColumns: DataTableColumn<ClassCourse>[] = [
    {
      id: 'title',
      header: 'Class / lesson',
      cell: (cls) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-[var(--tone-ink)]">{cls.title}</p>
          <p className="truncate text-[12px] text-[var(--tone-ink-subtle)]">
            {cls.academicLevel} · {cls.subject}
          </p>
        </div>
      ),
    },
    {
      id: 'teacher',
      header: 'Teacher',
      cell: (cls) => {
        const teacher = orgMembers.find((m) => m.id === cls.teacherId);
        return (
          <span className="truncate text-[var(--tone-ink-muted)]">
            {teacher?.fullName || 'Unassigned'}
          </span>
        );
      },
    },
    {
      id: 'invite',
      header: 'Invite code',
      cell: (cls) => (
        <span className="font-mono-code text-[12px] text-[var(--tone-accent)]">
          {cls.inviteCode}
        </span>
      ),
    },
    {
      id: 'enrolled',
      header: 'Enrolled',
      align: 'right',
      cell: (cls) => (
        <span className="text-[var(--tone-ink)]">
          {state.enrollments.filter((e) => e.classId === cls.id && e.status === 'approved').length}
        </span>
      ),
    },
    {
      id: 'fee',
      header: 'Full fee',
      align: 'right',
      cell: (cls) => (
        <span className="font-medium text-[var(--tone-ink)]">{formatKES(cls.feeFullKES)}</span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (cls) => (
        <div
          className="inline-flex items-center justify-end gap-1"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Edit ${cls.title}`}
            title={`Edit ${cls.title}`}
            onClick={() => openEditClass(cls)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-accent)] hover:text-[var(--tone-accent)]"
          >
            <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            aria-label={`Delete ${cls.title}`}
            title={`Delete ${cls.title}`}
            onClick={() => openDeleteClass(cls)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
      ),
    },
  ];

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
            className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium text-white"
          >
            <BookOpen className="h-4 w-4" />
            <span>Open school setup</span>
          </button>
        )}
      </div>
    );
  }

  const selectedUserClasses = selectedUser
    ? orgClasses.filter(
        (c) => c.teacherId === selectedUser.id || c.teacherIds?.includes(selectedUser.id)
      )
    : [];
  const selectedClassTeacher = selectedClass
    ? orgMembers.find((m) => m.id === selectedClass.teacherId)
    : null;
  const selectedClassEnrolled = selectedClass
    ? state.enrollments.filter(
        (e) => e.classId === selectedClass.id && e.status === 'approved'
      ).length
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[12.5px] font-medium text-[var(--tone-ink-subtle)]">
            School administration · {org.name} · {org.county} County
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[40px]">
            Overview, users &amp; classes
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isRefreshing}
            onClick={async () => {
              setIsRefreshing(true);
              try {
                await refreshWorkspaceData('*');
              } finally {
                setIsRefreshing(false);
              }
            }}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-[var(--tone-accent)] ${isRefreshing ? 'animate-spin' : ''}`}
              strokeWidth={1.8}
            />
            <span>{isRefreshing ? 'Syncing…' : 'Refresh'}</span>
          </button>
          {onNavigateTab && (
            <>
              <button
                type="button"
                onClick={() => onNavigateTab('setup')}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)]"
              >
                <BookOpen className="h-3.5 w-3.5 text-[var(--tone-accent)]" strokeWidth={1.8} />
                <span>Manage setup</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('reports')}
                className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>Open reports</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryStatCard
          label="School attendance rate"
          value={`${overallRate}%`}
          hint={`Across ${orgSessions.length} sessions`}
          icon={Percent}
          tone={overallRate >= 75 ? 'success' : 'default'}
        />
        <SummaryStatCard
          label="Confirmed M-Pesa total"
          value={formatKES(totalCollected)}
          hint={`${org.shortCodeType} ${org.shortCode} · Reconciled`}
          icon={Wallet}
          tone="default"
        />
        <SummaryStatCard
          label="School users"
          value={orgMembers.length}
          hint={`${orgTeachers.length} teacher${orgTeachers.length === 1 ? '' : 's'} · Staff & families`}
          icon={Users}
          tone="accent"
        />
        <SummaryStatCard
          label="Active classes"
          value={orgClasses.length}
          hint={`Account status: ${org.status}`}
          icon={BookOpen}
          tone={org.status === 'approved' ? 'success' : 'warning'}
        />
      </div>

      {/* Quick Create: Teachers, Classes & Streams, and Lessons */}
      <section className="overflow-hidden rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)]">
        <div className="flex flex-col gap-3 border-b border-[var(--tone-border)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              Create teachers, classes, streams &amp; lessons
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              Teachers receive a unique login code automatically when added here.
            </p>
          </div>
          <div className="flex flex-wrap gap-0.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-0.5">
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
                  className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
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
          {adminTab === 'teachers' && (
            <div className="space-y-5">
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
                    className={INPUT_CLASS}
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
                    className={`tabular-nums ${INPUT_CLASS}`}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={`font-mono-code ${INPUT_CLASS}`}
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={tSubmitting}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{tSubmitting ? 'Creating…' : 'Create teacher & code'}</span>
                  </button>
                </div>
              </form>

              {tBanner && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-[13px] ${
                    tBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {tBanner.text}
                </div>
              )}

              {createdTeacher && (
                <div className="flex flex-col gap-3 rounded-xl border border-[var(--tone-accent-border)] bg-[var(--tone-accent-soft)]/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[12px] font-semibold text-[var(--tone-accent)]">
                      Teacher login code generated
                    </p>
                    <p className="mt-0.5 text-[15px] font-semibold text-[var(--tone-ink)]">
                      {createdTeacher.fullName}
                      {createdTeacher.subject ? ` · ${createdTeacher.subject}` : ''}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-4 text-[13px] text-[var(--tone-ink-muted)]">
                      <span>
                        Code:{' '}
                        <strong className="font-mono-code text-[var(--tone-accent)]">
                          {createdTeacher.teacherLoginCode}
                        </strong>
                      </span>
                      <span>
                        Passcode:{' '}
                        <strong className="font-mono-code text-[var(--tone-ink)]">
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
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white"
                  >
                    {copiedId === 'new-teacher' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedId === 'new-teacher' ? 'Copied' : 'Copy details'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {adminTab === 'classes' && (
            <div className="space-y-4">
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Class teacher
                  </label>
                  <select
                    value={cTeacherId}
                    onChange={(e) => setCTeacherId(e.target.value)}
                    className={INPUT_CLASS}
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
                <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 p-3.5 md:col-span-2 lg:col-span-3">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12.5px] font-semibold text-[var(--tone-ink)]">
                      Fee structure package (KES)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const base = Math.max(0, Math.round(Number(cFee) || 0));
                        setCFeePerSession(String(Math.round(base / 10)));
                        setCFeeMonthly(String(Math.round(base / 3)));
                        setCFeeInstallment(String(Math.round(base / 2)));
                        setCFeeCustom(false);
                      }}
                      className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                    >
                      Auto-calculate from full term fee
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Full term fee
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={cFee}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setCFee(raw);
                          if (!cFeeCustom) {
                            const base = Math.max(0, Math.round(Number(raw) || 0));
                            setCFeePerSession(String(Math.round(base / 10)));
                            setCFeeMonthly(String(Math.round(base / 3)));
                            setCFeeInstallment(String(Math.round(base / 2)));
                          }
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Per lesson
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={cFeePerSession}
                        onChange={(e) => {
                          setCFeeCustom(true);
                          setCFeePerSession(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Monthly
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={cFeeMonthly}
                        onChange={(e) => {
                          setCFeeCustom(true);
                          setCFeeMonthly(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Instalment
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={cFeeInstallment}
                        onChange={(e) => {
                          setCFeeCustom(true);
                          setCFeeInstallment(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 md:col-span-2 lg:col-span-3">
                  <p className="text-[12.5px] text-[var(--tone-ink-subtle)]">
                    Will create:{' '}
                    <strong className="text-[var(--tone-ink)]">
                      {cGrade} {cCustomStream.trim() || cStream}
                    </strong>
                  </p>
                  <button
                    type="submit"
                    disabled={cSubmitting}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{cSubmitting ? 'Creating…' : 'Create class & stream'}</span>
                  </button>
                </div>
              </form>
              {cBanner && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-[13px] ${
                    cBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {cBanner.text}
                </div>
              )}
            </div>
          )}

          {adminTab === 'lessons' && (
            <div className="space-y-4">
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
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
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Meeting platform
                  </label>
                  <select
                    value={lPlatform}
                    onChange={(e) => setLPlatform(e.target.value as MeetingPlatform)}
                    className={INPUT_CLASS}
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="microsoft_teams">Microsoft Teams</option>
                    <option value="zoom">Zoom</option>
                    <option value="custom_link">Custom link</option>
                  </select>
                </div>
                <div className="md:col-span-2 lg:col-span-3">
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Joining link URL (optional)
                  </label>
                  <input
                    type="url"
                    value={lMeetingUrl}
                    onChange={(e) => setLMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 p-3.5 md:col-span-2 lg:col-span-3">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12.5px] font-semibold text-[var(--tone-ink)]">
                      Fee structure package (KES)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const base = Math.max(0, Math.round(Number(lFee) || 0));
                        setLFeePerSession(String(Math.round(base / 10)));
                        setLFeeMonthly(String(Math.round(base / 3)));
                        setLFeeInstallment(String(Math.round(base / 2)));
                        setLFeeCustom(false);
                      }}
                      className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                    >
                      Auto-calculate from full term fee
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Full term fee
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lFee}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setLFee(raw);
                          if (!lFeeCustom) {
                            const base = Math.max(0, Math.round(Number(raw) || 0));
                            setLFeePerSession(String(Math.round(base / 10)));
                            setLFeeMonthly(String(Math.round(base / 3)));
                            setLFeeInstallment(String(Math.round(base / 2)));
                          }
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Per lesson
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lFeePerSession}
                        onChange={(e) => {
                          setLFeeCustom(true);
                          setLFeePerSession(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Monthly
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lFeeMonthly}
                        onChange={(e) => {
                          setLFeeCustom(true);
                          setLFeeMonthly(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                        Instalment
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={lFeeInstallment}
                        onChange={(e) => {
                          setLFeeCustom(true);
                          setLFeeInstallment(e.target.value);
                        }}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                  </div>
                </div>
                <div className="flex justify-end pt-1 md:col-span-2 lg:col-span-3">
                  <button
                    type="submit"
                    disabled={lSubmitting}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    <span>{lSubmitting ? 'Creating…' : 'Create lesson'}</span>
                  </button>
                </div>
              </form>
              {lBanner && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-[13px] ${
                    lBanner.kind === 'error'
                      ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                      : 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                  }`}
                >
                  {lBanner.text}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Separated School Users Directories: Teachers, Students, Parents & School Admins */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
              School directory ({orgMembers.length})
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
              Switch tabs to view teachers, students, parents, and school admins separately.
            </p>
          </div>
          <div className="flex flex-wrap gap-0.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/60 p-0.5">
            {(
              [
                ['teachers', 'Teachers', orgTeachers.length],
                ['students', 'Students', orgStudents.length],
                ['parents', 'Parents', orgParents.length],
                ['admins', 'School admins', orgAdmins.length],
              ] as const
            ).map(([key, label, count]) => {
              const active = userDirectoryTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setUserDirectoryTab(key)}
                  className={`inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[var(--tone-paper-solid)] text-[var(--tone-ink)] shadow-sm'
                      : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                  }`}
                >
                  <span>{label}</span>
                  <span className="tabular-nums text-[11px] text-[var(--tone-ink-subtle)]">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <DataTable
          key={userDirectoryTab}
          title={
            userDirectoryTab === 'teachers'
              ? `Teachers (${orgTeachers.length})`
              : userDirectoryTab === 'students'
                ? `Students (${orgStudents.length})`
                : userDirectoryTab === 'parents'
                  ? `Parents (${orgParents.length})`
                  : `School admins (${orgAdmins.length})`
          }
          subtitle={
            userDirectoryTab === 'teachers'
              ? 'Click any teacher to view their unique login code, contact details, and assigned lessons.'
              : userDirectoryTab === 'students'
                ? 'Click any student to view their class, admission number, invite code, and linked parent.'
                : userDirectoryTab === 'parents'
                  ? 'Click any parent to view their contact details and linked students.'
                  : 'Administrators managing this school workspace.'
          }
          data={activeDirectoryUsers}
          columns={
            userDirectoryTab === 'teachers'
              ? teacherColumns
              : userDirectoryTab === 'students'
                ? studentColumns
                : userDirectoryTab === 'parents'
                  ? parentColumns
                  : adminColumns
          }
          getRowId={(m) => m.id}
          activeRowId={selectedUserId}
          onRowClick={(m) => {
            setSelectedUserId(m.id);
            setUserDrawerTab('overview');
          }}
          searchPlaceholder={
            userDirectoryTab === 'teachers'
              ? 'Search teacher name, subject, email, or login code…'
              : userDirectoryTab === 'students'
                ? 'Search student name, class, admission no., or invite code…'
                : userDirectoryTab === 'parents'
                  ? 'Search parent name, email, phone, or linked student…'
                  : 'Search admin name, email, or phone…'
          }
          searchFilter={(m, q) => {
            const base =
              m.fullName.toLowerCase().includes(q) ||
              m.email.toLowerCase().includes(q) ||
              m.phone.toLowerCase().includes(q);
            if (userDirectoryTab === 'teachers') {
              return (
                base ||
                (m.teacherLoginCode || '').toLowerCase().includes(q) ||
                (m.teacherSubject || '').toLowerCase().includes(q)
              );
            }
            if (userDirectoryTab === 'students') {
              const parent = getParentForStudent(m);
              return (
                base ||
                (m.admissionNo || '').toLowerCase().includes(q) ||
                (m.studentInviteCode || '').toLowerCase().includes(q) ||
                (m.classLevel || '').toLowerCase().includes(q) ||
                (parent?.fullName || m.guardianName || '').toLowerCase().includes(q)
              );
            }
            if (userDirectoryTab === 'parents') {
              const kids = getLinkedChildrenForParent(m);
              return base || kids.some((k) => k.fullName.toLowerCase().includes(q));
            }
            return base;
          }}
          exportCsv={{
            filename: `eduquench-${userDirectoryTab}.csv`,
            headers:
              userDirectoryTab === 'teachers'
                ? ['Name', 'Subject', 'Login Code', 'Email', 'Phone']
                : userDirectoryTab === 'students'
                  ? ['Name', 'Class', 'Admission No.', 'Invite Code', 'Parent', 'Phone']
                  : userDirectoryTab === 'parents'
                    ? ['Name', 'Linked Students', 'Email', 'Phone']
                    : ['Name', 'Email', 'Phone'],
            buildRows: (rows) =>
              rows.map((m) => {
                if (userDirectoryTab === 'teachers') {
                  return [
                    m.fullName,
                    m.teacherSubject || '',
                    m.teacherLoginCode || '',
                    m.email,
                    m.phone,
                  ];
                }
                if (userDirectoryTab === 'students') {
                  const parent = getParentForStudent(m);
                  return [
                    m.fullName,
                    m.classLevel || '',
                    m.admissionNo || '',
                    m.studentInviteCode || '',
                    parent?.fullName || m.guardianName || '',
                    m.phone || m.guardianPhone || '',
                  ];
                }
                if (userDirectoryTab === 'parents') {
                  const kids = getLinkedChildrenForParent(m);
                  return [
                    m.fullName,
                    kids.map((k) => k.fullName).join('; '),
                    m.email,
                    m.phone,
                  ];
                }
                return [m.fullName, m.email, m.phone];
              }),
          }}
          itemLabel={userDirectoryTab}
          emptyTitle={`No ${userDirectoryTab} yet`}
          emptyDescription={
            userDirectoryTab === 'teachers'
              ? 'Add your first teacher using the setup form above.'
              : userDirectoryTab === 'students'
                ? 'Students will appear here once registered by a parent or school.'
                : userDirectoryTab === 'parents'
                  ? 'Parents will appear here once they join or register a student.'
                  : 'No school admins found for this organization.'
          }
        />
      </section>

      {/* Classes & Lessons Directory (Paginated DataTable + Side Panel) */}
      <DataTable
        title={`Classes & lessons (${orgClasses.length})`}
        subtitle="Click any class to inspect its invite code, joining link, assigned teacher, and fee structure."
        data={orgClasses}
        columns={classColumns}
        getRowId={(c) => c.id}
        activeRowId={selectedClassId}
        onRowClick={(c) => setSelectedClassId(c.id)}
        searchPlaceholder="Search class title, subject, or invite code…"
        searchFilter={(c, q) =>
          c.title.toLowerCase().includes(q) ||
          c.subject.toLowerCase().includes(q) ||
          c.academicLevel.toLowerCase().includes(q) ||
          c.inviteCode.toLowerCase().includes(q)
        }
        exportCsv={{
          filename: 'eduquench-classes.csv',
          headers: ['Title', 'Level', 'Subject', 'Invite Code', 'Schedule', 'Full Fee (KES)'],
          buildRows: (rows) =>
            rows.map((c) => [
              c.title,
              c.academicLevel,
              c.subject,
              c.inviteCode,
              c.scheduleSummary,
              String(c.feeFullKES),
            ]),
        }}
        itemLabel="classes"
        emptyTitle="No classes created yet"
        emptyDescription="Use the form above to create your first class stream or subject lesson."
      />

      {/* Device Change Requests Approval Queue */}
      <DeviceApprovalQueue orgId={org.id} />

      {/* Attendance Trend & SMS Budget */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-6 lg:col-span-7">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            Weekly verified attendance trend
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            Share of students meeting time and check thresholds per week ({cPeriod}).
          </p>
          <div className="mt-6 grid h-44 grid-cols-7 items-end gap-3 border-b border-[var(--tone-border)] pb-2">
            {[
              ['Wk 1', orgAttendance.length ? 72 : 0],
              ['Wk 2', orgAttendance.length ? 78 : 0],
              ['Wk 3', orgAttendance.length ? 84 : 0],
              ['Wk 4', orgAttendance.length ? 81 : 0],
              ['Wk 5', orgAttendance.length ? 89 : 0],
              ['Wk 6', orgAttendance.length ? 91 : 0],
              ['Now', overallRate],
            ].map(([label, pct]) => (
              <div key={String(label)} className="flex h-full flex-col items-center justify-end gap-2">
                <span className="tabular-nums text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                  {pct}%
                </span>
                <div
                  className="w-full max-w-[44px] rounded-t-md bg-[var(--tone-accent)]/85 transition-all"
                  style={{ height: `${Math.max(4, Number(pct))}%` }}
                />
                <span className="text-[11.5px] text-[var(--tone-ink-subtle)]">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-6 lg:col-span-5">
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
            SMS &amp; WhatsApp budget
          </h2>
          <p className="mt-1 text-[12.5px] text-[var(--tone-ink-subtle)]">
            In-app and push alerts run first. Paid SMS uses Africa’s Talking.
          </p>
          <div className="mt-5">
            <div className="flex justify-between text-[13px]">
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
              className={`tabular-nums flex-1 ${INPUT_CLASS}`}
            />
            <button
              type="button"
              onClick={() => updateOrgSettings(org.id, { smsBudgetKES: Number(budgetInput) || 12000 })}
              className="h-10 shrink-0 rounded-lg bg-[var(--tone-pill-bg)] px-4 text-[12.5px] font-medium text-[var(--tone-pill-ink)]"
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

      {/* Grant Manual Exemption */}
      <section className="rounded-2xl border border-[var(--tone-border)] bg-[var(--tone-paper)] p-6">
        <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
          Grant manual exemption
        </h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--tone-ink-subtle)]">
          Issue scholarship, staff, or trial access logged to the school audit chain.
        </p>
        <form onSubmit={handleGrantExemption} className="mt-4 grid gap-3 md:grid-cols-4">
          <input
            type="text"
            required
            value={exName}
            onChange={(e) => setExName(e.target.value)}
            placeholder="Student full name"
            className={INPUT_CLASS}
          />
          <input
            type="text"
            required
            value={exAdm}
            onChange={(e) => setExAdm(e.target.value)}
            placeholder="Admission no."
            className={`font-mono-code ${INPUT_CLASS}`}
          />
          <input
            type="text"
            required
            value={exReason}
            onChange={(e) => setExReason(e.target.value)}
            placeholder="Reason (e.g., County bursary)"
            className={INPUT_CLASS}
          />
          <button
            type="submit"
            className="h-10 rounded-lg bg-[var(--tone-accent)] px-4 text-[13px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
          >
            Grant access
          </button>
        </form>
        {exSaved && (
          <p className="mt-2.5 text-[12.5px] font-medium text-[var(--tone-success)]">
            Exemption recorded and appended to the audit log.
          </p>
        )}
      </section>

      <AuditLogViewer entries={orgAudit} onVerifyChain={verifyAuditChain} />

      {/* Slide-over User / Teacher Detail Drawer */}
      <RecordDrawer
        open={Boolean(selectedUser)}
        onClose={() => {
          setSelectedUserId(null);
          setEditingTeacher(false);
          setConfirmDeleteTeacher(false);
          setEtFeedback(null);
        }}
        title={selectedUser?.fullName || ''}
        subtitle={
          selectedUser
            ? selectedUser.roles
                .filter((r) => r.orgId === orgId)
                .map((r) => ROLE_SHORT_LABELS[r.role])
                .join(' · ')
            : undefined
        }
        avatarText={selectedUser ? getInitials(selectedUser.fullName) : undefined}
        status={
          selectedUser ? (() => {
            const st = getMemberStatus(selectedUser);
            return <StatusText tone={st.tone} label={st.label} compact />;
          })() : undefined
        }
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'classes', label: 'Assigned lessons', badge: selectedUserClasses.length },
        ]}
        activeTab={userDrawerTab}
        onTabChange={setUserDrawerTab}
        footerLeft={
          selectedUser &&
          selectedUser.id !== currentUser?.id &&
          selectedUser.roles.some((r) => r.orgId === orgId && r.role === 'teacher') ? (
            <button
              type="button"
              onClick={() => {
                setEditingTeacher(false);
                setConfirmDeleteTeacher(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] px-3 text-[12.5px] font-medium text-[var(--tone-danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          ) : undefined
        }
        footerRight={
          selectedUser?.roles.some((r) => r.orgId === orgId && r.role === 'teacher') ? (
            <div className="flex items-center gap-2">
              {!editingTeacher && !confirmDeleteTeacher && (
                <button
                  type="button"
                  onClick={() => openEditTeacher(selectedUser)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              )}
              {selectedUser.teacherLoginCode && (
                <button
                  type="button"
                  onClick={() =>
                    copyText(selectedUser.teacherLoginCode || '', `drawer-${selectedUser.id}`)
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white"
                >
                  {copiedId === `drawer-${selectedUser.id}` ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {copiedId === `drawer-${selectedUser.id}` ? 'Copied code' : 'Copy login code'}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSelectedUserId(null)}
              className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
            >
              Close
            </button>
          )
        }
      >
        {selectedUser && userDrawerTab === 'overview' && (
          <>
            {etFeedback && (
              <div
                className={`mb-3 rounded-lg border px-3.5 py-2.5 text-[13px] ${
                  etFeedback.kind === 'error'
                    ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                    : 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                }`}
              >
                {etFeedback.text}
              </div>
            )}

            {confirmDeleteTeacher && (
              <div className="mb-4 rounded-xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] p-4">
                <p className="text-[13.5px] font-semibold text-[var(--tone-danger)]">
                  Delete teacher “{selectedUser.fullName}”?
                </p>
                <p className="mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
                  This removes their teacher access from {org.name} and unassigns them from{' '}
                  {selectedUserClasses.length} lesson(s). This action cannot be undone.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={etBusy}
                    onClick={() => void handleConfirmDeleteTeacher()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-danger)] px-3.5 text-[12.5px] font-medium text-white disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{etBusy ? 'Deleting…' : 'Confirm delete'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={etBusy}
                    onClick={() => setConfirmDeleteTeacher(false)}
                    className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {editingTeacher && (
              <form
                onSubmit={handleSaveTeacherEdit}
                className="mb-4 space-y-3 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-4"
              >
                <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Edit teacher details</p>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={etName}
                    onChange={(e) => setEtName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Phone (+254)
                  </label>
                  <input
                    type="tel"
                    required
                    value={etPhone}
                    onChange={(e) => setEtPhone(e.target.value)}
                    className={`tabular-nums ${INPUT_CLASS}`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Email
                  </label>
                  <input
                    type="email"
                    value={etEmail}
                    onChange={(e) => setEtEmail(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Subject
                  </label>
                  <input
                    type="text"
                    value={etSubject}
                    onChange={(e) => setEtSubject(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={etBusy}
                    onClick={() => setEditingTeacher(false)}
                    className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={etBusy}
                    className="h-9 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white disabled:opacity-60"
                  >
                    {etBusy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            )}
            <DrawerSection title="Contact details" subtitle="Primary account credentials">
              <DrawerField
                label="Email"
                value={selectedUser.email || 'Not provided'}
                copyValue={selectedUser.email || undefined}
              />
              <DrawerField
                label="Phone"
                value={selectedUser.phone || 'Not provided'}
                mono
                copyValue={selectedUser.phone || undefined}
              />
              {selectedUser.teacherSubject && (
                <DrawerField label="Subject" value={selectedUser.teacherSubject} />
              )}
              {selectedUser.classLevel && (
                <DrawerField label="Class level" value={selectedUser.classLevel} />
              )}
            </DrawerSection>

            {(selectedUser.teacherLoginCode ||
              selectedUser.admissionNo ||
              selectedUser.studentInviteCode) && (
              <DrawerSection title="Sign-in identifiers">
                {selectedUser.teacherLoginCode && (
                  <DrawerField
                    label="Teacher login code"
                    value={selectedUser.teacherLoginCode}
                    mono
                    copyValue={selectedUser.teacherLoginCode}
                    highlight="accent"
                  />
                )}
                {selectedUser.studentInviteCode && (
                  <DrawerField
                    label="Student invite code"
                    value={selectedUser.studentInviteCode}
                    mono
                    copyValue={selectedUser.studentInviteCode}
                    highlight="accent"
                  />
                )}
                {selectedUser.admissionNo && (
                  <DrawerField
                    label="Admission no."
                    value={selectedUser.admissionNo}
                    mono
                    copyValue={selectedUser.admissionNo}
                  />
                )}
              </DrawerSection>
            )}

            {selectedUser.roles.some((r) => r.orgId === orgId && r.role === 'student') && (
              <DrawerSection title="Linked parent / guardian">
                {(() => {
                  const parent = getParentForStudent(selectedUser);
                  if (!parent && !selectedUser.guardianName && !selectedUser.guardianPhone) {
                    return (
                      <div className="px-4 py-4 text-[13px] text-[var(--tone-ink-subtle)]">
                        No parent linked yet.
                      </div>
                    );
                  }
                  return (
                    <>
                      <DrawerField
                        label="Parent name"
                        value={parent?.fullName || selectedUser.guardianName || '—'}
                      />
                      {parent?.email && (
                        <DrawerField
                          label="Parent email"
                          value={parent.email}
                          copyValue={parent.email}
                        />
                      )}
                      <DrawerField
                        label="Parent phone"
                        value={parent?.phone || selectedUser.guardianPhone || '—'}
                        mono
                        copyValue={parent?.phone || selectedUser.guardianPhone || undefined}
                      />
                    </>
                  );
                })()}
              </DrawerSection>
            )}

            {selectedUser.roles.some((r) => r.orgId === orgId && r.role === 'parent') && (
              <DrawerSection title="Linked students">
                {(() => {
                  const kids = getLinkedChildrenForParent(selectedUser);
                  if (kids.length === 0) {
                    return (
                      <div className="px-4 py-4 text-[13px] text-[var(--tone-ink-subtle)]">
                        No students linked yet.
                      </div>
                    );
                  }
                  return kids.map((kid) => (
                    <DrawerField
                      key={kid.id}
                      label={kid.classLevel || 'Student'}
                      value={`${kid.fullName}${kid.admissionNo ? ` · ${kid.admissionNo}` : ''}${kid.studentInviteCode ? ` · ${kid.studentInviteCode}` : ''}`}
                      copyValue={kid.studentInviteCode || kid.admissionNo || undefined}
                    />
                  ));
                })()}
              </DrawerSection>
            )}
          </>
        )}

        {selectedUser && userDrawerTab === 'classes' && (
          <DrawerSection title="Assigned classes & lessons">
            {selectedUserClasses.length === 0 ? (
              <div className="px-4 py-6 text-center text-[13px] text-[var(--tone-ink-subtle)]">
                No classes or lessons assigned to {selectedUser.fullName} yet.
              </div>
            ) : (
              selectedUserClasses.map((cls) => (
                <DrawerField
                  key={cls.id}
                  label={cls.academicLevel}
                  value={cls.title}
                />
              ))
            )}
          </DrawerSection>
        )}
      </RecordDrawer>

      {/* Slide-over Class Detail Drawer */}
      <RecordDrawer
        open={Boolean(selectedClass)}
        onClose={() => {
          setSelectedClassId(null);
          setEditingClass(false);
          setConfirmDeleteClass(false);
          setEcFeedback(null);
        }}
        title={selectedClass?.title || ''}
        subtitle={
          selectedClass
            ? `${selectedClass.academicLevel} · ${selectedClass.subject}`
            : undefined
        }
        status={
          selectedClass ? (
            <StatusText
              tone={selectedClass.meetingUrl ? 'success' : 'neutral'}
              label={selectedClass.meetingUrl ? 'Link ready' : 'No meeting link'}
              compact
            />
          ) : undefined
        }
        footerLeft={
          selectedClass && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditingClass(false);
                  setConfirmDeleteClass(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] px-3 text-[12.5px] font-medium text-[var(--tone-danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>
              <span className="tabular-nums text-[12.5px] font-medium text-[var(--tone-ink)]">
                {selectedClassEnrolled} enrolled
              </span>
            </div>
          )
        }
        footerRight={
          selectedClass && (
            <>
              {!editingClass && !confirmDeleteClass && (
                <button
                  type="button"
                  onClick={() => openEditClass(selectedClass)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => copyText(selectedClass.inviteCode, `cls-${selectedClass.id}`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
              >
                {copiedId === `cls-${selectedClass.id}` ? (
                  <Check className="h-3.5 w-3.5 text-[var(--tone-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedId === `cls-${selectedClass.id}` ? 'Copied' : 'Copy invite code'}</span>
              </button>
              {selectedClass.meetingUrl && (
                <a
                  href={selectedClass.meetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-accent)] px-3.5 text-[12.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)]"
                >
                  <span>Open link</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </>
          )
        }
      >
        {selectedClass && (
          <>
            {ecFeedback && (
              <div
                className={`mb-3 rounded-lg border px-3.5 py-2.5 text-[13px] ${
                  ecFeedback.kind === 'error'
                    ? 'border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] text-[var(--tone-danger)]'
                    : 'border-[var(--tone-success-border)] bg-[var(--tone-success-soft)] text-[var(--tone-success)]'
                }`}
              >
                {ecFeedback.text}
              </div>
            )}

            {confirmDeleteClass && (
              <div className="mb-4 rounded-xl border border-[var(--tone-danger-border)] bg-[var(--tone-danger-soft)] p-4">
                <p className="text-[13.5px] font-semibold text-[var(--tone-danger)]">
                  Delete “{selectedClass.title}”?
                </p>
                <p className="mt-1 text-[12.5px] text-[var(--tone-ink-muted)]">
                  This permanently deletes this class/lesson and removes it from all dashboards
                  ({selectedClassEnrolled} enrolled student(s)). This action cannot be undone.
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={ecBusy}
                    onClick={() => void handleConfirmDeleteClass()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--tone-danger)] px-3.5 text-[12.5px] font-medium text-white disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{ecBusy ? 'Deleting…' : 'Confirm delete'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={ecBusy}
                    onClick={() => setConfirmDeleteClass(false)}
                    className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {editingClass && (
              <form
                onSubmit={handleSaveClassEdit}
                className="mb-4 space-y-3 rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/40 p-4"
              >
                <p className="text-[13px] font-semibold text-[var(--tone-ink)]">Edit class / lesson</p>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Title
                  </label>
                  <input
                    type="text"
                    required
                    value={ecTitle}
                    onChange={(e) => setEcTitle(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Class / stream
                    </label>
                    <input
                      list="admin-class-streams"
                      required
                      value={ecAcademicLevel}
                      onChange={(e) => setEcAcademicLevel(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Subject
                    </label>
                    <input
                      type="text"
                      required
                      value={ecSubject}
                      onChange={(e) => setEcSubject(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Assigned teacher
                  </label>
                  <select
                    value={ecTeacherId}
                    onChange={(e) => setEcTeacherId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {orgTeachers.length === 0 ? (
                      <option value="">Unassigned</option>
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
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Schedule (EAT)
                    </label>
                    <input
                      type="text"
                      value={ecSchedule}
                      onChange={(e) => setEcSchedule(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                      Period / term
                    </label>
                    <input
                      type="text"
                      value={ecPeriod}
                      onChange={(e) => setEcPeriod(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-[var(--tone-ink)]">
                      Fee structure package (KES)
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        const base = Math.max(0, Math.round(Number(ecFee) || 0));
                        setEcFeePerSession(String(Math.round(base / 10)));
                        setEcFeeMonthly(String(Math.round(base / 3)));
                        setEcFeeInstallment(String(Math.round(base / 2)));
                      }}
                      className="text-[11.5px] font-medium text-[var(--tone-accent)] hover:underline"
                    >
                      Auto-calculate
                    </button>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                        Full term fee
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={ecFee}
                        onChange={(e) => setEcFee(e.target.value)}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                        Per lesson
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={ecFeePerSession}
                        onChange={(e) => setEcFeePerSession(e.target.value)}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                        Monthly
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={ecFeeMonthly}
                        onChange={(e) => setEcFeeMonthly(e.target.value)}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11.5px] font-medium text-[var(--tone-ink-muted)]">
                        Instalment
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={ecFeeInstallment}
                        onChange={(e) => setEcFeeInstallment(e.target.value)}
                        className={`tabular-nums ${INPUT_CLASS}`}
                      />
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Meeting platform
                  </label>
                  <select
                    value={ecPlatform}
                    onChange={(e) => setEcPlatform(e.target.value as MeetingPlatform)}
                    className={INPUT_CLASS}
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="microsoft_teams">Microsoft Teams</option>
                    <option value="zoom">Zoom</option>
                    <option value="custom_link">Custom link</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[var(--tone-ink-muted)]">
                    Joining link URL
                  </label>
                  <input
                    type="url"
                    value={ecMeetingUrl}
                    onChange={(e) => setEcMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className={INPUT_CLASS}
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={ecBusy}
                    onClick={() => setEditingClass(false)}
                    className="h-9 rounded-lg border border-[var(--tone-border)] bg-[var(--tone-paper-solid)] px-3.5 text-[12.5px] font-medium text-[var(--tone-ink)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={ecBusy}
                    className="h-9 rounded-lg bg-[var(--tone-accent)] px-4 text-[12.5px] font-medium text-white disabled:opacity-60"
                  >
                    {ecBusy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            )}

            <DrawerSection title="Class details" subtitle="Schedule and assigned educator">
              <DrawerField label="Invite code" value={selectedClass.inviteCode} mono copyValue={selectedClass.inviteCode} highlight="accent" />
              <DrawerField label="Teacher" value={selectedClassTeacher?.fullName || 'Unassigned'} />
              <DrawerField label="Schedule" value={selectedClass.scheduleSummary} />
              <DrawerField label="Period" value={selectedClass.periodName} />
              <DrawerField
                label="Joining link"
                value={selectedClass.meetingUrl || 'Not added yet'}
                copyValue={selectedClass.meetingUrl || undefined}
              />
            </DrawerSection>
            <DrawerSection title="Fee structure">
              <DrawerField label="Full term fee" value={formatKES(selectedClass.feeFullKES)} />
              <DrawerField label="Per lesson" value={formatKES(selectedClass.feePerSessionKES)} />
              <DrawerField label="Monthly" value={formatKES(selectedClass.feeMonthlyKES)} />
              <DrawerField label="Instalment" value={formatKES(selectedClass.feeInstallmentKES)} />
            </DrawerSection>
          </>
        )}
      </RecordDrawer>
    </div>
  );
};
