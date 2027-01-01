import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Archive,
  BookOpen,
  CalendarClock,
  Link2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { useEduquench } from '../../store/useEduquenchStore';
import { classSetupSchema } from '../../lib/schemas/setup';
import { formatKES } from '../../lib/verification';
import { iosSpringSheet } from '../../lib/motion';
import { InviteLinkModal } from './InviteLinkModal';
import type { ClassCourse, MeetingPlatform } from '../../types/eduquench';

interface ClassSetupScreenProps {
  onSelectClassSessions: (classId: string) => void;
  onSelectClassApprovals: (classId: string) => void;
  onOpenInvitePreview: (token: string) => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

const LEVEL_OPTIONS = [
  'Grade 7',
  'Grade 8',
  'Grade 9',
  'Grade 10',
  'Grade 11',
  'Grade 12',
  'Form 1',
  'Form 2',
  'Form 3',
  'Form 4',
];

const PLATFORM_LABELS: Record<MeetingPlatform, string> = {
  google_meet: 'Google Meet',
  microsoft_teams: 'Microsoft Teams',
  zoom: 'Zoom',
  custom_link: 'Pasted link',
};

type ClassFieldErrors = Partial<
  Record<
    | 'title'
    | 'subject'
    | 'academicLevel'
    | 'programName'
    | 'periodName'
    | 'teacherIds'
    | 'meetingUrl'
    | 'feeFullKES'
    | 'feePerSessionKES'
    | 'feeMonthlyKES'
    | 'feeInstallmentKES',
    string
  >
>;

function mapIssues(issues: { path: PropertyKey[]; message: string }[]): ClassFieldErrors {
  const errs: ClassFieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? '') as keyof ClassFieldErrors;
    if (key && !errs[key]) errs[key] = issue.message;
  }
  return errs;
}

export const ClassSetupScreen: React.FC<ClassSetupScreenProps> = ({
  onSelectClassSessions,
  onSelectClassApprovals,
  onOpenInvitePreview,
  onNotify,
}) => {
  const { state, session, currentUser, createClass, updateClass, archiveClass, restoreClass } =
    useEduquench();

  const isAdmin =
    session?.activeRole === 'school_admin' || session?.activeRole === 'system_admin';
  const activeOrg =
    state.organizations.find((o) => o.id === session?.activeOrgId) ?? state.organizations[0];

  const availableTeachers = useMemo(() => {
    const orgId = activeOrg?.id;
    return state.profiles.filter((p) =>
      p.roles.some(
        (r) =>
          (!orgId || r.orgId === orgId) &&
          (r.role === 'teacher' || r.role === 'assistant' || r.role === 'school_admin')
      )
    );
  }, [activeOrg?.id, state.profiles]);

  const [filterTab, setFilterTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingClass, setEditingClass] = useState<ClassCourse | null>(null);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Mathematics');
  const [academicLevel, setAcademicLevel] = useState('Grade 9');
  const [programName, setProgramName] = useState('');
  const [periodName, setPeriodName] = useState('Term 1, 2027');
  const [classType, setClassType] = useState<ClassCourse['type']>('weekly');
  const [teacherIds, setTeacherIds] = useState<string[]>([]);
  const [meetingPlatform, setMeetingPlatform] = useState<MeetingPlatform>('google_meet');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [feeFullKES, setFeeFullKES] = useState('2400');
  const [feePerSessionKES, setFeePerSessionKES] = useState('240');
  const [feeMonthlyKES, setFeeMonthlyKES] = useState('800');
  const [feeInstallmentKES, setFeeInstallmentKES] = useState('1200');
  const [feeCustom, setFeeCustom] = useState(false);
  const [scheduleSummary, setScheduleSummary] = useState('');
  const [errors, setErrors] = useState<ClassFieldErrors>({});
  const [saving, setSaving] = useState(false);

  const [archiveTarget, setArchiveTarget] = useState<ClassCourse | null>(null);
  const [inviteTarget, setInviteTarget] = useState<ClassCourse | null>(null);

  useEffect(() => {
    if (!modalOpen && !archiveTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalOpen(false);
        setArchiveTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [archiveTarget, modalOpen]);

  // Scope classes strictly by org and role (Teachers see ONLY assigned classes)
  const visibleClasses = useMemo(() => {
    if (!activeOrg) return [];
    return state.classes.filter((cls) => {
      if (cls.orgId !== activeOrg.id) return false;
      const isArchived = Boolean(cls.archivedAt);
      if (filterTab === 'active' ? isArchived : !isArchived) return false;

      if (!isAdmin && currentUser) {
        const assigned =
          cls.teacherId === currentUser.id ||
          cls.assistantId === currentUser.id ||
          (cls.teacherIds ?? []).includes(currentUser.id);
        if (!assigned) return false;
      }

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${cls.title} ${cls.subject} ${cls.academicLevel} ${cls.programName} ${cls.inviteCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeOrg, currentUser, filterTab, isAdmin, search, state.classes]);

  const openCreateModal = () => {
    setEditingClass(null);
    setTitle('');
    setSubject('Mathematics');
    setAcademicLevel('Grade 9');
    setProgramName('');
    setPeriodName('Term 1, 2027');
    setClassType('weekly');
    setTeacherIds(availableTeachers.slice(0, 1).map((t) => t.id));
    setMeetingPlatform('google_meet');
    setMeetingUrl('');
    setFeeFullKES('2400');
    setFeePerSessionKES('240');
    setFeeMonthlyKES('800');
    setFeeInstallmentKES('1200');
    setFeeCustom(false);
    setScheduleSummary('');
    setErrors({});
    setModalOpen(true);
  };

  const openEditModal = (cls: ClassCourse) => {
    setEditingClass(cls);
    setTitle(cls.title);
    setSubject(cls.subject || '');
    setAcademicLevel(cls.academicLevel || 'Grade 9');
    setProgramName(cls.programName || '');
    setPeriodName(cls.periodName || 'Term 1, 2027');
    setClassType(cls.type);
    setTeacherIds(
      cls.teacherIds && cls.teacherIds.length > 0
        ? cls.teacherIds
        : cls.teacherId
          ? [cls.teacherId]
          : []
    );
    setMeetingPlatform(cls.meetingPlatform);
    setMeetingUrl(cls.meetingUrl || '');
    setFeeFullKES(String(cls.feeFullKES ?? 0));
    setFeePerSessionKES(String(cls.feePerSessionKES ?? 0));
    setFeeMonthlyKES(String(cls.feeMonthlyKES ?? 0));
    setFeeInstallmentKES(String(cls.feeInstallmentKES ?? 0));
    setFeeCustom(true);
    setScheduleSummary(cls.scheduleSummary || '');
    setErrors({});
    setModalOpen(true);
  };

  const toggleTeacher = (id: string) => {
    setTeacherIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});

    const parsed = classSetupSchema.safeParse({
      title,
      subject,
      academicLevel,
      programName,
      periodName,
      type: classType,
      teacherIds,
      meetingPlatform,
      meetingUrl,
      feeFullKES: Number(feeFullKES || 0),
      feePerSessionKES: Number(feePerSessionKES || 0),
      feeMonthlyKES: Number(feeMonthlyKES || 0),
      feeInstallmentKES: Number(feeInstallmentKES || 0),
      scheduleSummary,
    });

    if (!parsed.success) {
      setErrors(mapIssues(parsed.error.issues));
      return;
    }

    setSaving(true);
    const res = editingClass
      ? await updateClass(editingClass.id, parsed.data)
      : await createClass(parsed.data);
    setSaving(false);

    if (res.ok) {
      setModalOpen(false);
      onNotify('success', res.message);
    } else {
      onNotify('error', res.message);
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    const res = await archiveClass(archiveTarget.id);
    setArchiveTarget(null);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const handleRestore = async (cls: ClassCourse) => {
    const res = await restoreClass(cls.id);
    onNotify(res.ok ? 'success' : 'error', res.message);
  };

  const teacherNameList = (cls: ClassCourse): string => {
    const ids = cls.teacherIds?.length ? cls.teacherIds : [cls.teacherId];
    const names = ids
      .map((id) => state.profiles.find((p) => p.id === id)?.fullName)
      .filter((n): n is string => Boolean(n));
    return names.length > 0 ? names.join(', ') : 'Unassigned';
  };

  const sessionCount = (classId: string) =>
    state.sessions.filter((s) => s.classId === classId && s.status !== 'cancelled').length;

  const pendingApprovalsCount = (classId: string) =>
    state.enrollments.filter((e) => e.classId === classId && e.status === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[13px] font-medium text-[var(--tone-ink-subtle)]">
            {activeOrg?.name || 'School'} · {isAdmin ? 'All classes' : 'Assigned classes only'}
          </p>
          <h1 className="font-greeting mt-1 text-[34px] leading-tight text-[var(--tone-ink)] sm:text-[42px]">
            Classes &amp; teacher assignments
          </h1>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-[var(--tone-accent)] px-5 text-[13.5px] font-medium whitespace-nowrap text-[var(--tone-ink-on-accent)] transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)] sm:self-auto"
          >
            <Plus className="h-4 w-4" strokeWidth={1.9} />
            <span>Create class</span>
          </button>
        )}
      </div>

      {/* Filter & search toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          className="inline-flex items-center gap-1 self-start rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper-muted)] p-1"
          role="tablist"
          aria-label="Class status filter"
        >
          {(['active', 'archived'] as const).map((tab) => {
            const active = filterTab === tab;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterTab(tab)}
                className={`rounded-full px-4 py-1.5 text-[13px] font-medium capitalize transition-colors ${
                  active
                    ? 'bg-[var(--tone-pill-bg)] text-[var(--tone-pill-ink)]'
                    : 'text-[var(--tone-ink-muted)] hover:text-[var(--tone-ink)]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <label className="relative block w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tone-ink-subtle)]"
            strokeWidth={1.7}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search class, subject, or code…"
            className="h-10 w-full rounded-full border border-[var(--tone-border)] bg-[var(--tone-paper)] pl-9 pr-4 text-base text-[var(--tone-ink)] placeholder:text-[var(--tone-ink-subtle)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[13.5px]"
          />
        </label>
      </div>

      {/* Class list or empty state */}
      {visibleClasses.length === 0 ? (
        <section className="tone-paper flex flex-col items-center px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--tone-accent-soft)] text-[var(--tone-accent)]">
            <BookOpen className="h-6 w-6" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 text-[19px] font-semibold text-[var(--tone-ink)]">
            {filterTab === 'archived'
              ? 'No archived classes'
              : search.trim()
                ? 'No matching classes'
                : 'No classes yet – Create your first class'}
          </h2>
          <p className="mt-1.5 max-w-md text-[14px] text-[var(--tone-ink-muted)]">
            {filterTab === 'archived'
              ? 'Classes archived by School Admins will stay preserved here along with their attendance records.'
              : isAdmin
                ? 'Set up a class with a subject, grade level, and assigned teacher before scheduling live sessions.'
                : 'Once your School Admin assigns you to a class, it will appear here so you can schedule lessons.'}
          </p>
          {filterTab === 'active' && !search.trim() && isAdmin && (
            <button
              type="button"
              onClick={openCreateModal}
              className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-[var(--tone-accent)] px-6 text-[14px] font-medium text-white"
            >
              <Plus className="h-4 w-4" strokeWidth={1.9} />
              <span>Create your first class</span>
            </button>
          )}
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleClasses.map((cls) => (
            <article
              key={cls.id}
              className="tone-paper flex flex-col justify-between p-5 sm:p-6"
            >
              <div>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                      {cls.academicLevel} · {cls.subject}
                      {cls.archivedAt ? ' · Archived' : ''}
                    </p>
                    <h2 className="mt-0.5 text-[18px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]">
                      {cls.title}
                    </h2>
                  </div>
                  <span className="font-mono-code shrink-0 text-[12px] text-[var(--tone-ink-subtle)]">
                    {cls.inviteCode}
                  </span>
                </div>

                {cls.programName && (
                  <p className="mt-1.5 text-[13px] text-[var(--tone-ink-muted)]">
                    {cls.programName} · {cls.periodName}
                  </p>
                )}

                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[var(--tone-border)] pt-4 text-[13px]">
                  <div>
                    <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Teacher(s)</dt>
                    <dd className="font-medium text-[var(--tone-ink)]">{teacherNameList(cls)}</dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Platform</dt>
                    <dd className="font-medium text-[var(--tone-ink)]">
                      {PLATFORM_LABELS[cls.meetingPlatform]}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Scheduled lessons</dt>
                    <dd className="tabular-nums font-medium text-[var(--tone-ink)]">
                      {sessionCount(cls.id)} active
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[12px] text-[var(--tone-ink-subtle)]">Full course fee</dt>
                    <dd className="tabular-nums font-medium text-[var(--tone-ink)]">
                      {cls.feeFullKES > 0 ? formatKES(cls.feeFullKES) : 'Free'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[var(--tone-border)] pt-4">
                <button
                  type="button"
                  onClick={() => onSelectClassSessions(cls.id)}
                  className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[var(--tone-accent)] px-4 text-[13px] font-medium whitespace-nowrap text-white transition-colors hover:bg-[var(--tone-accent-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]"
                >
                  <CalendarClock className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>Sessions</span>
                </button>

                {!cls.archivedAt && (
                  <>
                    <button
                      type="button"
                      onClick={() => setInviteTarget(cls)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-accent-border)] bg-[var(--tone-accent-wash)] px-3.5 text-[13px] font-medium whitespace-nowrap text-[var(--tone-accent)] transition-colors hover:border-[var(--tone-accent)]"
                    >
                      <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                      <span>Generate Invitation Link</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onSelectClassApprovals(cls.id)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[13px] font-medium whitespace-nowrap text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)]"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-[var(--tone-accent)]" strokeWidth={1.7} />
                      <span>Approvals</span>
                      {pendingApprovalsCount(cls.id) > 0 && (
                        <span className="tabular-nums rounded-full bg-[var(--tone-warning-soft)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--tone-warning)]">
                          {pendingApprovalsCount(cls.id)}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(cls)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-border-strong)]"
                    >
                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.7} />
                      <span>Edit</span>
                    </button>
                  </>
                )}

                {isAdmin && !cls.archivedAt && (
                  <button
                    type="button"
                    onClick={() => setArchiveTarget(cls)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[13px] font-medium text-[var(--tone-ink-muted)] hover:border-[var(--tone-danger)] hover:text-[var(--tone-danger)]"
                  >
                    <Archive className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Archive</span>
                  </button>
                )}

                {isAdmin && cls.archivedAt && (
                  <button
                    type="button"
                    onClick={() => void handleRestore(cls)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--tone-border)] px-3.5 text-[13px] font-medium text-[var(--tone-ink)] hover:border-[var(--tone-accent)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.7} />
                    <span>Restore</span>
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Class Dialog */}
      <AnimatePresence>
        {modalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="class-modal-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.form
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => void handleSubmit(e)}
              noValidate
              className="tone-paper max-h-[calc(100dvh-2rem)] w-full max-w-xl overflow-y-auto p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[12.5px] font-medium text-[var(--tone-accent)]">
                    {activeOrg?.name}
                  </p>
                  <h2
                    id="class-modal-title"
                    className="mt-0.5 text-[21px] font-semibold tracking-[-0.015em] text-[var(--tone-ink)]"
                  >
                    {editingClass ? 'Edit class' : 'Create a class'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label="Close modal"
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--tone-ink-subtle)] hover:bg-[var(--tone-paper-muted)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-5 grid gap-3.5 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Class name
                  </span>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Grade 9 East"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {errors.title && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {errors.title}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Subject
                  </span>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Mathematics"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {errors.subject && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {errors.subject}
                    </span>
                  )}
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Academic level / grade
                  </span>
                  <select
                    value={academicLevel}
                    onChange={(e) => setAcademicLevel(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    {LEVEL_OPTIONS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Programme <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="text"
                    value={programName}
                    onChange={(e) => setProgramName(e.target.value)}
                    placeholder="e.g. Grade 9 Revision Programme"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Academic period
                  </span>
                  <input
                    type="text"
                    value={periodName}
                    onChange={(e) => setPeriodName(e.target.value)}
                    placeholder="Term 1, 2027"
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                </label>

                <label className="block">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Meeting platform
                  </span>
                  <select
                    value={meetingPlatform}
                    onChange={(e) => setMeetingPlatform(e.target.value as MeetingPlatform)}
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="microsoft_teams">Microsoft Teams</option>
                    <option value="zoom">Zoom</option>
                    <option value="custom_link">Pasted link</option>
                  </select>
                </label>

                <div className="rounded-xl border border-[var(--tone-border)] bg-[var(--tone-paper-muted)]/35 p-4 sm:col-span-2">
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-[var(--tone-ink)]">
                      Fee structure package (KES)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const base = Math.max(0, Math.round(Number(feeFullKES) || 0));
                        setFeePerSessionKES(String(Math.round(base / 10)));
                        setFeeMonthlyKES(String(Math.round(base / 3)));
                        setFeeInstallmentKES(String(Math.round(base / 2)));
                        setFeeCustom(false);
                      }}
                      className="text-[12px] font-medium text-[var(--tone-accent)] hover:underline"
                    >
                      Auto-calculate from full term fee
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Full term fee (KES)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={feeFullKES}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setFeeFullKES(raw);
                          if (!feeCustom) {
                            const base = Math.max(0, Math.round(Number(raw) || 0));
                            setFeePerSessionKES(String(Math.round(base / 10)));
                            setFeeMonthlyKES(String(Math.round(base / 3)));
                            setFeeInstallmentKES(String(Math.round(base / 2)));
                          }
                        }}
                        className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                      />
                      {errors.feeFullKES && (
                        <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                          {errors.feeFullKES}
                        </span>
                      )}
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Per lesson (KES)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={feePerSessionKES}
                        onChange={(e) => {
                          setFeeCustom(true);
                          setFeePerSessionKES(e.target.value);
                        }}
                        className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                      />
                      {errors.feePerSessionKES && (
                        <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                          {errors.feePerSessionKES}
                        </span>
                      )}
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Monthly (KES)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={feeMonthlyKES}
                        onChange={(e) => {
                          setFeeCustom(true);
                          setFeeMonthlyKES(e.target.value);
                        }}
                        className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                      />
                      {errors.feeMonthlyKES && (
                        <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                          {errors.feeMonthlyKES}
                        </span>
                      )}
                    </label>

                    <label className="block">
                      <span className="mb-1.5 block text-[12.5px] font-medium text-[var(--tone-ink-muted)]">
                        Instalment (KES)
                      </span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={feeInstallmentKES}
                        onChange={(e) => {
                          setFeeCustom(true);
                          setFeeInstallmentKES(e.target.value);
                        }}
                        className="tabular-nums h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                      />
                      {errors.feeInstallmentKES && (
                        <span className="mt-1 block text-[12px] text-[var(--tone-danger)]">
                          {errors.feeInstallmentKES}
                        </span>
                      )}
                    </label>
                  </div>
                </div>

                <label className="block sm:col-span-2">
                  <span className="mb-1.5 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Default meeting link <span className="font-normal text-[var(--tone-ink-subtle)]">(optional)</span>
                  </span>
                  <input
                    type="url"
                    value={meetingUrl}
                    onChange={(e) => setMeetingUrl(e.target.value)}
                    placeholder="https://meet.google.com/..."
                    className="h-11 w-full rounded-xl border border-[var(--tone-border-strong)] bg-[var(--tone-canvas)] px-3.5 text-base text-[var(--tone-ink)] focus-visible:border-[var(--tone-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tone-accent)]/25 sm:text-[14px]"
                  />
                  {errors.meetingUrl && (
                    <span className="mt-1 block text-[12.5px] text-[var(--tone-danger)]">
                      {errors.meetingUrl}
                    </span>
                  )}
                </label>

                <div className="sm:col-span-2">
                  <span className="mb-2 block text-[13px] font-medium text-[var(--tone-ink)]">
                    Assign teacher(s)
                  </span>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {availableTeachers.map((teacher) => {
                      const checked = teacherIds.includes(teacher.id);
                      return (
                        <label
                          key={teacher.id}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-[13.5px] transition-colors ${
                            checked
                              ? 'border-[var(--tone-accent)] bg-[var(--tone-accent-wash)] text-[var(--tone-ink)]'
                              : 'border-[var(--tone-border)] text-[var(--tone-ink-muted)] hover:border-[var(--tone-border-strong)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleTeacher(teacher.id)}
                            className="h-4 w-4 accent-[var(--tone-accent)]"
                          />
                          <span className="min-w-0 truncate font-medium">{teacher.fullName}</span>
                        </label>
                      );
                    })}
                  </div>
                  {errors.teacherIds && (
                    <span className="mt-1.5 block text-[12.5px] text-[var(--tone-danger)]">
                      {errors.teacherIds}
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 rounded-full bg-[var(--tone-accent)] px-6 text-[13.5px] font-medium text-white hover:bg-[var(--tone-accent-hover)] disabled:opacity-60"
                >
                  {saving ? 'Saving…' : editingClass ? 'Save changes' : 'Create class'}
                </button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Archive confirmation dialog */}
      <AnimatePresence>
        {archiveTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setArchiveTarget(null)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="archive-class-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={iosSpringSheet}
              onClick={(e) => e.stopPropagation()}
              className="tone-paper w-full max-w-md p-6"
            >
              <h2
                id="archive-class-title"
                className="text-[19px] font-semibold text-[var(--tone-ink)]"
              >
                Archive “{archiveTarget.title}”?
              </h2>
              <p className="mt-2 text-[14px] leading-[1.55] text-[var(--tone-ink-muted)]">
                Archived classes are hidden from active schedules, while all past attendance,
                payments, and audit records stay preserved. You can restore this class anytime.
              </p>
              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setArchiveTarget(null)}
                  className="h-10 rounded-full border border-[var(--tone-border)] px-5 text-[13.5px] font-medium text-[var(--tone-ink-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void confirmArchive()}
                  className="h-10 rounded-full bg-[var(--tone-danger)] px-5 text-[13.5px] font-medium text-white"
                >
                  Archive class
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Generate Invitation Link Dialog */}
      <InviteLinkModal
        classItem={inviteTarget}
        onClose={() => setInviteTarget(null)}
        onOpenPreview={(token) => {
          setInviteTarget(null);
          onOpenInvitePreview(token);
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
