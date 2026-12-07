import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  BookOpen,
  Edit3,
  GraduationCap,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
  ModalDialog,
  ProgressRing,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  calculateCourseProgress,
  calculateWeightedGrade,
} from '../../lib/academics';
import { formatMinutesCompact, formatShortDate } from '../../lib/dateUtils';
import { generateRecordId } from '../../lib/validation';
import type { Course, CourseAssessment, CourseMaterial, Semester } from '../../types/study';
import { CourseFormModal } from './CourseFormModal';
import { TaskFormModal } from '../tasks/TaskFormModal';

type CourseTab =
  | 'overview'
  | 'tasks'
  | 'materials'
  | 'exams'
  | 'notes'
  | 'revision'
  | 'sessions'
  | 'grades';

export const CoursesPage: React.FC = () => {
  const {
    workspace,
    selectedCourseId,
    setSelectedCourseId,
    setSelectedExamId,
    setActiveNav,
    saveSemester,
    saveCourse,
    deleteCourse,
    updatePreferences,
    notify,
  } = useWorkspace();

  const activeSemesterId =
    workspace.preferences.activeSemesterId ||
    workspace.semesters.find((s) => s.status === 'active')?.id ||
    workspace.semesters[0]?.id ||
    '';

  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [semesterModalOpen, setSemesterModalOpen] = useState(false);
  const [semName, setSemName] = useState('');
  const [semYear, setSemYear] = useState('2026-2027');
  const [semStart, setSemStart] = useState('2026-09-01');
  const [semEnd, setSemEnd] = useState('2026-12-20');
  const [semError, setSemError] = useState('');

  const [activeTab, setActiveTab] = useState<CourseTab>('overview');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [deleteCourseTarget, setDeleteCourseTarget] = useState<Course | null>(null);

  // Course detail inline form states
  const [newMaterialTitle, setNewMaterialTitle] = useState('');
  const [newMaterialKind, setNewMaterialKind] = useState<CourseMaterial['kind']>('reading');
  const [newAssessName, setNewAssessName] = useState('');
  const [newAssessEarned, setNewAssessEarned] = useState('');
  const [newAssessMax, setNewAssessMax] = useState('100');
  const [newAssessWeight, setNewAssessWeight] = useState('20');

  const selectedCourse = useMemo(
    () => workspace.courses.find((c) => c.id === selectedCourseId) || null,
    [workspace.courses, selectedCourseId]
  );

  const visibleCourses = useMemo(() => {
    if (!activeSemesterId) return workspace.courses;
    return workspace.courses.filter((c) => c.semesterId === activeSemesterId);
  }, [workspace.courses, activeSemesterId]);

  const handleCreateSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!semName.trim()) {
      setSemError('Semester name is required.');
      return;
    }
    const newSem: Semester = {
      id: generateRecordId('sem'),
      ownerId: '',
      name: semName.trim(),
      academicYear: semYear.trim() || '2026-2027',
      startDate: semStart,
      endDate: semEnd,
      status: 'active',
    };
    await saveSemester(newSem, true);
    await updatePreferences({ activeSemesterId: newSem.id });
    setSemesterModalOpen(false);
    setSemName('');
    notify('success', `Created semester "${newSem.name}".`);
  };

  if (selectedCourse) {
    const courseTasks = workspace.tasks.filter((t) => t.courseId === selectedCourse.id);
    const courseExams = workspace.exams.filter((ex) => ex.courseId === selectedCourse.id);
    const courseTopics = workspace.examTopics.filter((tp) => tp.courseId === selectedCourse.id);
    const courseNotes = workspace.notes.filter((n) => n.courseId === selectedCourse.id);
    const courseRevisions = workspace.revisionItems.filter((r) => r.courseId === selectedCourse.id);
    const courseSessions = workspace.focusSessions.filter(
      (s) => s.courseId === selectedCourse.id && (s.sessionType === 'focus' || s.sessionType === 'custom')
    );

    const progress = calculateCourseProgress(selectedCourse, courseTasks, courseTopics);
    const grade = calculateWeightedGrade(selectedCourse);
    const totalStudyMins = courseSessions.reduce((sum, s) => sum + s.durationMinutes, 0);

    const tabs: { id: CourseTab; label: string }[] = [
      { id: 'overview', label: 'Overview' },
      { id: 'tasks', label: `Tasks (${courseTasks.length})` },
      { id: 'materials', label: `Materials (${selectedCourse.materials.length})` },
      { id: 'exams', label: `Exams (${courseExams.length})` },
      { id: 'notes', label: `Notes (${courseNotes.length})` },
      { id: 'revision', label: `Revision (${courseRevisions.length})` },
      { id: 'sessions', label: `Sessions (${courseSessions.length})` },
      { id: 'grades', label: `Grades (${selectedCourse.assessments.length})` },
    ];

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedCourseId(null)}
            className="min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Courses</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingCourse(selectedCourse);
                setCourseModalOpen(true);
              }}
              className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Course</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteCourseTarget(selectedCourse)}
              className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--status-danger)',
              }}
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete</span>
            </button>
          </div>
        </div>

        {/* Course Header Card */}
        <section
          className="rounded-2xl border p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="space-y-1.5 min-w-0">
            <CourseLabel code={selectedCourse.code} color={selectedCourse.color} />
            <h2 className="font-editorial text-2xl font-semibold">{selectedCourse.name}</h2>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              {selectedCourse.instructor || 'Instructor unset'} · {selectedCourse.credits} credits · Target grade {selectedCourse.targetGrade || '—'}
            </p>
            {selectedCourse.description ? (
              <p className="text-sm pt-1 max-w-2xl" style={{ color: 'var(--text-secondary)' }}>
                {selectedCourse.description}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <ProgressRing percent={progress.percent} size={68} strokeWidth={6} />
            <div className="text-xs space-y-1" style={{ color: 'var(--text-secondary)' }}>
              <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {progress.isManualOverride ? 'Manual Override' : 'Calculated Progress'}
              </div>
              <div className="font-mono tabular-nums">
                {formatMinutesCompact(totalStudyMins)} logged
              </div>
              <div className="font-mono tabular-nums">
                Grade: {grade.currentWeightedPercent !== null ? `${grade.currentWeightedPercent}%` : 'N/A'}
              </div>
            </div>
          </div>
        </section>

        {/* Course Tabs */}
        <div
          className="flex items-center gap-1 p-1 rounded-xl border overflow-x-auto"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          role="tablist"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className="px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: activeTab === tab.id ? 'var(--bg-elevated)' : 'transparent',
                color: activeTab === tab.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Panels */}
        {activeTab === 'overview' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <h3 className="font-editorial text-lg font-semibold">Progress Breakdown</h3>
              <ul className="space-y-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
                <li className="flex justify-between">
                  <span>Tasks completed</span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {progress.tasksCompleted}/{progress.tasksTotal}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Materials covered</span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {progress.materialsCompleted}/{progress.materialsTotal}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Exam topics confident</span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-primary)' }}>
                    {progress.topicsConfident}/{progress.topicsTotal}
                  </span>
                </li>
              </ul>

              <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={selectedCourse.useManualProgress}
                    onChange={(e) =>
                      void saveCourse(
                        { ...selectedCourse, useManualProgress: e.target.checked },
                        false
                      )
                    }
                  />
                  <span>Use manual progress override instead of calculated formula</span>
                </label>
                {selectedCourse.useManualProgress ? (
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={selectedCourse.manualProgressOverride}
                      onChange={(e) =>
                        void saveCourse(
                          {
                            ...selectedCourse,
                            manualProgressOverride: Number(e.target.value),
                          },
                          false
                        )
                      }
                      className="flex-1"
                    />
                    <span className="text-xs font-mono tabular-nums">
                      {selectedCourse.manualProgressOverride}%
                    </span>
                  </div>
                ) : null}
              </div>
            </div>

            <div
              className="rounded-2xl border p-5 space-y-3"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg font-semibold">Open Tasks</h3>
                <button
                  type="button"
                  onClick={() => setTaskModalOpen(true)}
                  className="text-xs font-semibold cursor-pointer"
                  style={{ color: 'var(--accent-primary)' }}
                >
                  + Add Task
                </button>
              </div>
              {courseTasks.filter((t) => t.status !== 'completed').length === 0 ? (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  No open tasks for {selectedCourse.code}.
                </p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {courseTasks
                    .filter((t) => t.status !== 'completed')
                    .slice(0, 5)
                    .map((t) => (
                      <li key={t.id} className="flex justify-between gap-2">
                        <span className="truncate">{t.title}</span>
                        <span className="text-xs font-mono shrink-0" style={{ color: 'var(--text-secondary)' }}>
                          {t.dueDate ? formatShortDate(t.dueDate) : 'No due'}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        ) : null}

        {activeTab === 'tasks' ? (
          <div
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">Course Tasks</h3>
              <button
                type="button"
                onClick={() => setTaskModalOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground)',
                }}
              >
                + Add Course Task
              </button>
            </div>
            {courseTasks.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No tasks linked to this course yet.
              </p>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                {courseTasks.map((t) => (
                  <li key={t.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                    <span className={t.status === 'completed' ? 'line-through opacity-60' : ''}>
                      {t.title}
                    </span>
                    <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                      {t.dueDate ? formatShortDate(t.dueDate) : 'Unscheduled'} · {t.status.replace('_', ' ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {activeTab === 'materials' ? (
          <div
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="font-editorial text-lg font-semibold">Lecture Materials &amp; Readings</h3>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newMaterialTitle}
                onChange={(e) => setNewMaterialTitle(e.target.value)}
                placeholder="e.g., Week 6 Slides — Virtual Memory"
                className="flex-1 min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <select
                value={newMaterialKind}
                onChange={(e) => setNewMaterialKind(e.target.value as CourseMaterial['kind'])}
                className="min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="reading">Reading</option>
                <option value="lecture">Lecture</option>
                <option value="slides">Slides</option>
                <option value="repo">Repository</option>
                <option value="other">Other</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  if (!newMaterialTitle.trim()) return;
                  const nextMaterials: CourseMaterial[] = [
                    ...selectedCourse.materials,
                    {
                      id: generateRecordId('mat'),
                      title: newMaterialTitle.trim(),
                      kind: newMaterialKind,
                      url: '',
                      completed: false,
                    },
                  ];
                  void saveCourse({ ...selectedCourse, materials: nextMaterials }, false);
                  setNewMaterialTitle('');
                }}
                className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground)',
                }}
              >
                Add Material
              </button>
            </div>

            {selectedCourse.materials.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No materials tracked yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {selectedCourse.materials.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl border text-sm"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                      <input
                        type="checkbox"
                        checked={m.completed}
                        onChange={() => {
                          const nextMaterials = selectedCourse.materials.map((item) =>
                            item.id === m.id ? { ...item, completed: !item.completed } : item
                          );
                          void saveCourse({ ...selectedCourse, materials: nextMaterials }, false);
                        }}
                      />
                      <span className={m.completed ? 'line-through opacity-60 truncate' : 'truncate'}>
                        {m.title}
                      </span>
                      <span className="text-xs capitalize" style={{ color: 'var(--text-muted)' }}>
                        · {m.kind}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMaterials = selectedCourse.materials.filter((item) => item.id !== m.id);
                        void saveCourse({ ...selectedCourse, materials: nextMaterials }, false);
                      }}
                      aria-label={`Remove ${m.title}`}
                      className="p-1.5 cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {activeTab === 'exams' ? (
          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="font-editorial text-lg font-semibold">Exams</h3>
            {courseExams.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No exams linked to {selectedCourse.code}. Create one in Exam Center.
              </p>
            ) : (
              <div className="space-y-2.5">
                {courseExams.map((ex) => (
                  <div
                    key={ex.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl border"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div>
                      <div className="text-sm font-semibold">{ex.name}</div>
                      <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                        {formatShortDate(ex.date)} · {ex.examType}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExamId(ex.id);
                        setActiveNav('exams');
                      }}
                      className="min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      Open Workspace
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {activeTab === 'notes' ? (
          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">Course Notes</h3>
              <button
                type="button"
                onClick={() => setActiveNav('notes')}
                className="text-xs font-semibold cursor-pointer"
                style={{ color: 'var(--accent-primary)' }}
              >
                Open Knowledge Vault
              </button>
            </div>
            {courseNotes.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No notes associated with this course yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {courseNotes.map((n) => (
                  <li key={n.id} className="p-3 rounded-xl border text-sm" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <div className="font-medium">{n.title}</div>
                    <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                      {n.content}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {activeTab === 'revision' ? (
          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">Spaced Repetition Topics</h3>
              <button
                type="button"
                onClick={() => setActiveNav('revision')}
                className="text-xs font-semibold cursor-pointer"
                style={{ color: 'var(--accent-primary)' }}
              >
                Open Revision Engine
              </button>
            </div>
            {courseRevisions.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No revision cards linked to this course.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {courseRevisions.map((r) => (
                  <li key={r.id} className="flex justify-between p-3 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <span>{r.title}</span>
                    <span className="text-xs font-mono" style={{ color: 'var(--text-secondary)' }}>
                      Next: {formatShortDate(r.nextReviewDate)} · {r.confidenceRating}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {activeTab === 'sessions' ? (
          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="font-editorial text-lg font-semibold">Study Sessions ({formatMinutesCompact(totalStudyMins)})</h3>
            {courseSessions.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No completed focus sessions logged for this course yet.
              </p>
            ) : (
              <ul className="space-y-2 text-sm">
                {courseSessions.map((s) => (
                  <li key={s.id} className="flex justify-between p-3 rounded-xl border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                    <span>{s.notes || 'Focused study block'}</span>
                    <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                      {formatShortDate(s.localDate)} · {s.durationMinutes}m
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {activeTab === 'grades' ? (
          <div
            className="rounded-2xl border p-5 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-editorial text-lg font-semibold">Weighted Grade Ledger</h3>
                <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Ungraded assessments are excluded from the current weighted average rather than counted as zero.
                </p>
              </div>
              <div className="text-right">
                <div className="text-xl font-mono font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                  {grade.currentWeightedPercent !== null ? `${grade.currentWeightedPercent}%` : '—'}
                </div>
                <div className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                  {grade.gradedWeightPercent}% graded of {grade.totalConfiguredWeightPercent}% total weight
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input
                type="text"
                value={newAssessName}
                onChange={(e) => setNewAssessName(e.target.value)}
                placeholder="Assessment name"
                className="col-span-2 min-h-[44px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
              <input
                type="number"
                step="0.1"
                value={newAssessEarned}
                onChange={(e) => setNewAssessEarned(e.target.value)}
                placeholder="Earned (blank=pending)"
                className="min-h-[44px] px-3 rounded-xl border text-sm font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
              <input
                type="number"
                step="0.1"
                value={newAssessMax}
                onChange={(e) => setNewAssessMax(e.target.value)}
                placeholder="Max"
                className="min-h-[44px] px-3 rounded-xl border text-sm font-mono"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
              <div className="flex gap-2 col-span-2 sm:col-span-1">
                <input
                  type="number"
                  step="0.5"
                  value={newAssessWeight}
                  onChange={(e) => setNewAssessWeight(e.target.value)}
                  placeholder="Wt %"
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm font-mono"
                  style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newAssessName.trim()) return;
                    const maxVal = Math.max(1, Number(newAssessMax) || 100);
                    const weightVal = Math.max(0, Number(newAssessWeight) || 0);
                    const earnedVal = newAssessEarned.trim() === '' ? null : Number(newAssessEarned);
                    const nextAssess: CourseAssessment[] = [
                      ...selectedCourse.assessments,
                      {
                        id: generateRecordId('assess'),
                        name: newAssessName.trim(),
                        earnedMarks: earnedVal,
                        maxMarks: maxVal,
                        weightPercent: weightVal,
                      },
                    ];
                    void saveCourse({ ...selectedCourse, assessments: nextAssess }, false);
                    setNewAssessName('');
                    setNewAssessEarned('');
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold shrink-0 cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
                >
                  Add
                </button>
              </div>
            </div>

            {selectedCourse.assessments.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="text-xs border-b" style={{ color: 'var(--text-muted)', borderColor: 'var(--border-subtle)' }}>
                      <th className="py-2 pr-3 font-medium">Assessment</th>
                      <th className="py-2 px-3 font-medium text-right">Score</th>
                      <th className="py-2 px-3 font-medium text-right">Weight</th>
                      <th className="py-2 pl-3 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {selectedCourse.assessments.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 pr-3 font-medium">{a.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {a.earnedMarks !== null ? `${a.earnedMarks}/${a.maxMarks}` : 'Pending'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {a.weightPercent}%
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              const next = selectedCourse.assessments.filter((x) => x.id !== a.id);
                              void saveCourse({ ...selectedCourse, assessments: next }, false);
                            }}
                            aria-label={`Delete assessment ${a.name}`}
                            className="p-1.5 cursor-pointer"
                            style={{ color: 'var(--status-danger)' }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        ) : null}

        <CourseFormModal
          open={courseModalOpen}
          initialCourse={editingCourse}
          defaultSemesterId={activeSemesterId}
          onClose={() => {
            setCourseModalOpen(false);
            setEditingCourse(null);
          }}
        />
        <TaskFormModal
          open={taskModalOpen}
          initialTask={null}
          defaultCourseId={selectedCourse.id}
          onClose={() => setTaskModalOpen(false)}
        />
        <ConfirmDialog
          open={Boolean(deleteCourseTarget)}
          title="Delete Course"
          message={`Delete "${deleteCourseTarget?.name || ''}"? Tasks and notes linked to it will remain unlinked.`}
          onCancel={() => setDeleteCourseTarget(null)}
          onConfirm={async () => {
            if (!deleteCourseTarget) return;
            const id = deleteCourseTarget.id;
            setDeleteCourseTarget(null);
            setSelectedCourseId(null);
            await deleteCourse(id);
            notify('success', 'Course deleted.');
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Semester Switcher & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {workspace.semesters.length > 0 ? (
            <select
              aria-label="Active semester"
              value={activeSemesterId}
              onChange={(e) => void updatePreferences({ activeSemesterId: e.target.value })}
              className="min-h-[44px] px-3.5 rounded-xl border text-sm font-medium"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {workspace.semesters.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.academicYear}) {s.status === 'archived' ? '— Archived' : ''}
                </option>
              ))}
            </select>
          ) : null}

          <button
            type="button"
            onClick={() => setSemesterModalOpen(true)}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>New Semester</span>
          </button>

          {activeSemesterId ? (
            <button
              type="button"
              onClick={() => {
                const sem = workspace.semesters.find((s) => s.id === activeSemesterId);
                if (!sem) return;
                const nextStatus = sem.status === 'active' ? 'archived' : 'active';
                void saveSemester({ ...sem, status: nextStatus }, false);
                notify('info', `Semester marked ${nextStatus}.`);
              }}
              className="min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>
                {workspace.semesters.find((s) => s.id === activeSemesterId)?.status === 'archived'
                  ? 'Unarchive'
                  : 'Archive'}
              </span>
            </button>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => {
            if (workspace.semesters.length === 0) {
              setSemesterModalOpen(true);
              notify('info', 'Create a semester first before adding your first course.');
              return;
            }
            setEditingCourse(null);
            setCourseModalOpen(true);
          }}
          className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-primary)',
            color: 'var(--accent-foreground)',
          }}
        >
          <Plus className="w-4 h-4" />
          <span>Add Course</span>
        </button>
      </div>

      {/* Course Grid */}
      {visibleCourses.length === 0 ? (
        <EmptyState
          icon={<GraduationCap className="w-5 h-5" />}
          title="No courses in this semester"
          description="Add your university courses to organize tasks, syllabus checklists, grades, and study sessions."
          actionLabel={workspace.semesters.length === 0 ? 'Create First Semester' : 'Add First Course'}
          onAction={() => {
            if (workspace.semesters.length === 0) setSemesterModalOpen(true);
            else {
              setEditingCourse(null);
              setCourseModalOpen(true);
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visibleCourses.map((course) => {
            const cTasks = workspace.tasks.filter((t) => t.courseId === course.id);
            const cTopics = workspace.examTopics.filter((tp) => tp.courseId === course.id);
            const progress = calculateCourseProgress(course, cTasks, cTopics);
            const grade = calculateWeightedGrade(course);
            const openCount = cTasks.filter((t) => t.status !== 'completed').length;

            return (
              <div
                key={course.id}
                className="rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-colors"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CourseLabel code={course.code} color={course.color} />
                    <h3 className="font-editorial text-lg font-semibold mt-1.5 leading-snug">
                      {course.name}
                    </h3>
                    <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                      {course.instructor || 'Instructor unset'} · {course.credits} credits
                    </p>
                  </div>
                  <ProgressRing percent={progress.percent} size={52} strokeWidth={5} />
                </div>

                <div className="flex items-center justify-between pt-3 border-t text-xs" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                  <span className="font-mono tabular-nums">
                    {openCount} open · {grade.currentWeightedPercent !== null ? `${grade.currentWeightedPercent}% avg` : 'No grades'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('overview');
                      setSelectedCourseId(course.id);
                    }}
                    className="font-semibold cursor-pointer inline-flex items-center gap-1"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Open</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CourseFormModal
        open={courseModalOpen}
        initialCourse={editingCourse}
        defaultSemesterId={activeSemesterId}
        onClose={() => {
          setCourseModalOpen(false);
          setEditingCourse(null);
        }}
      />

      <ModalDialog
        open={semesterModalOpen}
        onClose={() => setSemesterModalOpen(false)}
        title="New Academic Semester"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateSemester} className="space-y-4">
          <div>
            <label htmlFor="sem-name" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Semester Name *
            </label>
            <input
              id="sem-name"
              type="text"
              value={semName}
              onChange={(e) => setSemName(e.target.value)}
              placeholder="Spring Semester"
              className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <label htmlFor="sem-year" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              Academic Year
            </label>
            <input
              id="sem-year"
              type="text"
              value={semYear}
              onChange={(e) => setSemYear(e.target.value)}
              placeholder="2026-2027"
              className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sem-start" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                Start Date
              </label>
              <input
                id="sem-start"
                type="date"
                value={semStart}
                onChange={(e) => setSemStart(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>
            <div>
              <label htmlFor="sem-end" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
                End Date
              </label>
              <input
                id="sem-end"
                type="date"
                value={semEnd}
                onChange={(e) => setSemEnd(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
          {semError ? (
            <p className="text-xs" style={{ color: 'var(--status-danger)' }}>
              {semError}
            </p>
          ) : null}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setSemesterModalOpen(false)}
              className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
            >
              Create Semester
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
};
