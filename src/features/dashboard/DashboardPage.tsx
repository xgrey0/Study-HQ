import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  Clock,
  Compass,
  Edit3,
  Flame,
  GraduationCap,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { CourseLabel, EmptyState, ProgressRing } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  calculateCourseProgress,
  calculateExamMetrics,
  isTaskOverdue,
  scoreTaskUrgency,
} from '../../lib/academics';
import { computeDashboardStats } from '../../lib/analytics';
import {
  addDays,
  expandRecurringEvents,
  formatLongDate,
  formatMinutesCompact,
  formatShortDate,
  formatTimeDisplay,
  toLocalDateStr,
} from '../../lib/dateUtils';
import { isEventCalendarVisible } from '../../lib/calendarEngine';
import { classifyRevisionDue } from '../../lib/spacedRepetition';
import type { Task } from '../../types/study';
import { ExamFormModal } from '../exams/ExamFormModal';
import { TaskFormModal } from '../tasks/TaskFormModal';
import { DashboardAnalyticsCard } from './DashboardAnalyticsCard';
import { DashboardCalendarCard } from './DashboardCalendarCard';
import { DashboardFocusWidget } from './DashboardFocusWidget';

interface DashboardPageProps {
  onQuickAdd: (kind: 'task' | 'exam' | 'event' | 'course' | 'note' | 'focus') => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({ onQuickAdd }) => {
  const {
    workspace,
    saveTask,
    setActiveNav,
    setSelectedCourseId,
    setSelectedExamId,
    navigateToCalendarDate,
    setTimerConfig,
    startTimer,
    notify,
  } = useWorkspace();

  const todayStr = toLocalDateStr(new Date());
  const timeFormat = workspace.preferences.timeFormat;
  const firstDayOfWeek = workspace.preferences.firstDayOfWeek;

  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingNextExam, setEditingNextExam] = useState(false);

  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  const activeSemesterId =
    workspace.preferences.activeSemesterId ||
    workspace.semesters.find((s) => s.status === 'active')?.id ||
    workspace.semesters[0]?.id ||
    '';

  const activeCourses = useMemo(
    () =>
      workspace.courses.filter(
        (c) => (!activeSemesterId || c.semesterId === activeSemesterId) && c.status !== 'dropped'
      ),
    [workspace.courses, activeSemesterId]
  );

  const courseBreakdowns = useMemo(
    () =>
      activeCourses.map((course) => {
        const courseTasks = workspace.tasks.filter((t) => t.courseId === course.id);
        const courseTopics = workspace.examTopics.filter((tp) => tp.courseId === course.id);
        return {
          course,
          breakdown: calculateCourseProgress(course, courseTasks, courseTopics),
        };
      }),
    [activeCourses, workspace.tasks, workspace.examTopics]
  );

  const stats = useMemo(
    () =>
      computeDashboardStats({
        courses: activeCourses,
        tasks: workspace.tasks,
        exams: workspace.exams,
        examTopics: workspace.examTopics,
        focusSessions: workspace.focusSessions,
        todayStr,
        firstDayOfWeek,
        courseProgressValues: courseBreakdowns.map((c) => c.breakdown.percent),
      }),
    [
      activeCourses,
      workspace.tasks,
      workspace.exams,
      workspace.examTopics,
      workspace.focusSessions,
      todayStr,
      firstDayOfWeek,
      courseBreakdowns,
    ]
  );

  // Rank open tasks by urgency for Next Up + Today's Priorities
  const rankedOpenTasks = useMemo(() => {
    return workspace.tasks
      .filter((t) => t.status !== 'completed')
      .map((task) => ({ task, score: scoreTaskUrgency(task, todayStr) }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.task);
  }, [workspace.tasks, todayStr]);

  const nextUpTask = rankedOpenTasks[0] || null;
  const priorityTasks = rankedOpenTasks.slice(0, 5);

  const nextExamMetrics = useMemo(() => {
    if (!stats.nextExam) return null;
    const topics = workspace.examTopics.filter((tp) => tp.examId === stats.nextExam!.id);
    return calculateExamMetrics(stats.nextExam, topics, todayStr);
  }, [stats.nextExam, workspace.examTopics, todayStr]);

  const dueRevisionsCount = useMemo(
    () =>
      workspace.revisionItems.filter(
        (r) => classifyRevisionDue(r.nextReviewDate, todayStr) !== 'upcoming'
      ).length,
    [workspace.revisionItems, todayStr]
  );

  // Upcoming chronological stream (next 7 days: events, deadlines, exams)
  const upcomingItems = useMemo(() => {
    const endWindow = addDays(todayStr, 7);
    const items: Array<{
      id: string;
      date: string;
      time: string;
      kind: 'Exam' | 'Deadline' | 'Event';
      title: string;
      courseId: string;
      accent: string;
      onClick: () => void;
    }> = [];

    const visibleEvents = workspace.events.filter((ev) =>
      isEventCalendarVisible(ev, workspace.calendars)
    );
    const expandedEvents = expandRecurringEvents(visibleEvents, todayStr, endWindow);
    for (const occ of expandedEvents) {
      items.push({
        id: occ.occurrenceKey,
        date: occ.date,
        time: occ.event.startTime,
        kind: 'Event',
        title: occ.event.title,
        courseId: occ.event.courseId,
        accent: 'var(--status-info)',
        onClick: () => navigateToCalendarDate(occ.date, 'day'),
      });
    }

    for (const ex of workspace.exams) {
      if (ex.date >= todayStr && ex.date <= endWindow && ex.status === 'upcoming') {
        items.push({
          id: `up_exam_${ex.id}`,
          date: ex.date,
          time: ex.time,
          kind: 'Exam',
          title: ex.name,
          courseId: ex.courseId,
          accent: 'var(--accent-primary)',
          onClick: () => {
            setSelectedExamId(ex.id);
            setActiveNav('exams');
          },
        });
      }
    }

    for (const t of workspace.tasks) {
      if (t.status !== 'completed' && t.dueDate >= todayStr && t.dueDate <= endWindow) {
        items.push({
          id: `up_task_${t.id}`,
          date: t.dueDate,
          time: t.dueTime,
          kind: 'Deadline',
          title: t.title,
          courseId: t.courseId,
          accent: t.priority === 'high' ? 'var(--status-danger)' : 'var(--status-warning)',
          onClick: () => setActiveNav('tasks'),
        });
      }
    }

    return items
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return (a.time || '99:99').localeCompare(b.time || '99:99');
      })
      .slice(0, 7);
  }, [
    workspace.events,
    workspace.calendars,
    workspace.exams,
    workspace.tasks,
    todayStr,
    setActiveNav,
    setSelectedExamId,
    navigateToCalendarDate,
  ]);

  const handleCompleteTask = async (task: Task) => {
    await saveTask(
      {
        ...task,
        status: 'completed',
        completedAt: new Date().toISOString(),
      },
      false
    );
    notify('success', `Completed "${task.title}".`);
  };

  const handleStartFocusOnTask = (task: Task) => {
    setTimerConfig({
      mode: 'focus',
      targetMinutes: workspace.preferences.focusMinutes,
      courseId: task.courseId,
      taskId: task.id,
      examTopicId: task.examTopicId,
      notes: task.title,
    });
    startTimer();
    setActiveNav('focus');
  };

  const weeklyTarget = Math.max(60, workspace.preferences.weeklyStudyTargetMinutes || 900);
  const weeklyTargetPercent = Math.min(
    100,
    Math.round((stats.studyMinutesThisWeek / weeklyTarget) * 100)
  );

  const isBrandNewWorkspace =
    workspace.courses.length === 0 &&
    workspace.tasks.length === 0 &&
    workspace.exams.length === 0;

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            {formatLongDate(todayStr)}
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold tracking-tight">
            Academic Overview
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onQuickAdd('task')}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('focus')}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Focus Room</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('exam')}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Add Exam</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickAdd('event')}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <CalendarIcon className="w-3.5 h-3.5" />
            <span>Add Event</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveNav('assistant')}
            className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-primary)',
              color: 'var(--accent-primary)',
            }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Assistant</span>
          </button>
        </div>
      </section>

      {isBrandNewWorkspace ? (
        <EmptyState
          icon={<BookOpen className="w-5 h-5" />}
          title="Welcome to your Study HQ"
          description="Start by adding your current semester courses and tasks, or load the optional sample computer science semester under Settings."
          actionLabel="Add First Course"
          onAction={() => onQuickAdd('course')}
        />
      ) : null}

      {/* Integrated Study Analytics & Focus Timer Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7">
          <DashboardAnalyticsCard />
        </div>
        <div className="lg:col-span-5">
          <DashboardFocusWidget />
        </div>
      </section>

      {/* Next Up + Next Exam Countdown Row (directly under Study Analytics & Focus Timer) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Next Up Study Card */}
        <div
          className="lg:col-span-7 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-5"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
                <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                  Next Up
                </span>
                {nextUpTask ? (
                  <>
                    <span style={{ color: 'var(--text-muted)' }}>·</span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {isTaskOverdue(nextUpTask, todayStr)
                        ? `Overdue since ${formatShortDate(nextUpTask.dueDate)}`
                        : nextUpTask.dueDate === todayStr
                          ? 'Due today'
                          : nextUpTask.dueDate
                            ? `Due ${formatShortDate(nextUpTask.dueDate)}`
                            : 'Flexible date'}
                    </span>
                    {nextUpTask.courseId && courseMap.get(nextUpTask.courseId) ? (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>·</span>
                        <CourseLabel
                          code={courseMap.get(nextUpTask.courseId)!.code}
                          color={courseMap.get(nextUpTask.courseId)!.color}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
              </div>

              {nextUpTask ? (
                <>
                  <h3 className="font-editorial text-xl sm:text-2xl font-semibold leading-snug mb-2">
                    {nextUpTask.title}
                  </h3>
                  <p className="text-sm leading-relaxed line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                    {nextUpTask.description ||
                      `Estimated ${formatMinutesCompact(nextUpTask.estimatedMinutes || 30)} · ${nextUpTask.priority} priority · ${nextUpTask.energyRequired} energy`}
                  </p>
                </>
              ) : (
                <>
                  <h3 className="font-editorial text-xl sm:text-2xl font-semibold leading-snug mb-2">
                    All caught up on open tasks
                  </h3>
                  <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Review your due flashcards in the Revision Engine or schedule your next study block.
                  </p>
                </>
              )}
            </div>

            <div className="shrink-0 flex flex-col items-center gap-1">
              <ProgressRing
                percent={weeklyTargetPercent}
                size={68}
                strokeWidth={5}
                label="Weekly study target progress"
              />
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Weekly goal
              </span>
            </div>
          </div>

          {nextUpTask ? (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                <span>Est. {formatMinutesCompact(nextUpTask.estimatedMinutes || 30)}</span>
                {nextUpTask.subtasks.length > 0 ? (
                  <>
                    <span>·</span>
                    <span>
                      {nextUpTask.subtasks.filter((s) => s.completed).length}/{nextUpTask.subtasks.length} subtasks
                    </span>
                  </>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleStartFocusOnTask(nextUpTask)}
                  className="min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: 'var(--accent-foreground)',
                  }}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Start Focus</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCompleteTask(nextUpTask)}
                  className="min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Complete</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTask(nextUpTask);
                    setTaskModalOpen(true);
                  }}
                  aria-label={`Edit ${nextUpTask.title}`}
                  className="min-w-[44px] min-h-[44px] rounded-xl border flex items-center justify-center cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <Edit3 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => onQuickAdd('task')}
                className="min-h-[44px] px-4 rounded-xl text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground)',
                }}
              >
                Create Task
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('revision')}
                className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Open Revision ({dueRevisionsCount} due)
              </button>
            </div>
          )}
        </div>

        {/* Next Exam Countdown Card */}
        <div
          className="lg:col-span-5 rounded-2xl border p-5 sm:p-6 flex flex-col justify-between gap-4"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {stats.nextExam && nextExamMetrics ? (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs mb-2">
                    <span className="font-semibold" style={{ color: 'var(--accent-primary)' }}>
                      Exam Countdown
                    </span>
                    {courseMap.get(stats.nextExam.courseId) ? (
                      <>
                        <span style={{ color: 'var(--text-muted)' }}>·</span>
                        <CourseLabel
                          code={courseMap.get(stats.nextExam.courseId)!.code}
                          color={courseMap.get(stats.nextExam.courseId)!.color}
                        />
                      </>
                    ) : null}
                  </div>
                  <h3 className="font-editorial text-xl font-semibold leading-snug">
                    {stats.nextExam.name}
                  </h3>
                  <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {formatLongDate(stats.nextExam.date)}
                    {stats.nextExam.time ? ` · ${formatTimeDisplay(stats.nextExam.time, timeFormat)}` : ''}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <div className="font-mono text-3xl font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                    {stats.nextExamDaysRemaining}d
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    remaining
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    Covered {nextExamMetrics.coveredPercent}% · Confident {nextExamMetrics.confidentPercent}%
                  </span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {nextExamMetrics.confidentCount}/{nextExamMetrics.totalTopics} topics
                  </span>
                </div>
                <div
                  className="h-2 rounded-full overflow-hidden flex"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                >
                  <div
                    className="h-full"
                    style={{
                      width: `${nextExamMetrics.confidentPercent}%`,
                      backgroundColor: 'var(--status-success)',
                    }}
                  />
                  <div
                    className="h-full"
                    style={{
                      width: `${Math.max(0, nextExamMetrics.coveredPercent - nextExamMetrics.confidentPercent)}%`,
                      backgroundColor: 'var(--accent-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setEditingNextExam(true)}
                  className="min-h-[44px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Date</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExamId(stats.nextExam!.id);
                    setActiveNav('exams');
                  }}
                  className="min-h-[44px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent-primary)',
                  }}
                >
                  <span>Open Syllabus</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex flex-col justify-between h-full gap-4">
              <div>
                <p className="text-xs font-semibold mb-1.5" style={{ color: 'var(--accent-primary)' }}>
                  Exam Countdown
                </p>
                <h3 className="font-editorial text-xl font-semibold mb-1">No upcoming exams scheduled</h3>
                <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                  Add midterms, finals, or practicals to track topic readiness and prep capacity.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => onQuickAdd('exam')}
                  className="min-h-[44px] px-4 rounded-xl border text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Schedule Exam
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Compact Real-Data KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
        <button
          type="button"
          onClick={() => setActiveNav('tasks')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Open Tasks</span>
            <CheckCircle2 className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums">{stats.openTasksCount}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            {stats.upcomingDeadlinesCount} due in 7d
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('tasks')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Overdue</span>
            <AlertTriangle
              className="w-4 h-4"
              style={{ color: stats.overdueTasksCount > 0 ? 'var(--status-danger)' : 'var(--text-muted)' }}
            />
          </div>
          <div
            className="font-mono text-2xl font-semibold tabular-nums"
            style={{ color: stats.overdueTasksCount > 0 ? 'var(--status-danger)' : 'var(--text-primary)' }}
          >
            {stats.overdueTasksCount}
          </div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            Past local date
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('focus')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Study Week</span>
            <Clock className="w-4 h-4" style={{ color: 'var(--status-info)' }} />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums">
            {formatMinutesCompact(stats.studyMinutesThisWeek)}
          </div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            {formatMinutesCompact(stats.studyMinutesToday)} today
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('analytics')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Streak</span>
            <Flame className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums">
            {stats.studyStreakDays}d
          </div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            Consecutive focus
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('revision')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Revision Due</span>
            <RotateCcw className="w-4 h-4" style={{ color: 'var(--status-revision)' }} />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums">{dueRevisionsCount}</div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            {workspace.revisionItems.length} total cards
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('courses')}
          className="rounded-2xl border p-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: 'var(--text-secondary)' }}>
            <span>Course Mastery</span>
            <GraduationCap className="w-4 h-4" style={{ color: 'var(--status-success)' }} />
          </div>
          <div className="font-mono text-2xl font-semibold tabular-nums">
            {stats.overallCourseProgress}%
          </div>
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
            {stats.confidentTopicsCount}/{stats.totalTopicsCount} topics confident
          </div>
        </button>
      </section>

      {/* Dashboard Mini Calendar & Day Schedule */}
      <DashboardCalendarCard onQuickAddEvent={() => onQuickAdd('event')} />

      {/* Secondary Grid: Today's Priorities + Upcoming Calendar/Deadlines + Course Progress */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's Priorities */}
        <div
          className="lg:col-span-7 rounded-2xl border p-5"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-editorial text-lg font-semibold">Priority Queue</h3>
            <button
              type="button"
              onClick={() => setActiveNav('tasks')}
              className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <span>All tasks</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {priorityTasks.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
              No pending tasks in your queue.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {priorityTasks.map((task) => {
                const course = task.courseId ? courseMap.get(task.courseId) : undefined;
                const overdue = isTaskOverdue(task, todayStr);
                return (
                  <div
                    key={task.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{task.title}</div>
                      <div className="flex flex-wrap items-center gap-2 text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                        {course ? <span>·</span> : null}
                        <span style={{ color: overdue ? 'var(--status-danger)' : 'var(--text-secondary)' }}>
                          {overdue
                            ? `Overdue (${formatShortDate(task.dueDate)})`
                            : task.dueDate
                              ? formatShortDate(task.dueDate)
                              : 'No due date'}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">{task.estimatedMinutes}m</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartFocusOnTask(task)}
                        aria-label={`Focus on ${task.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCompleteTask(task)}
                        aria-label={`Complete ${task.title}`}
                        className="min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center cursor-pointer"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--status-success)',
                        }}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Upcoming 7-Day Schedule */}
        <div
          className="lg:col-span-5 rounded-2xl border p-5"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-editorial text-lg font-semibold">Next 7 Days</h3>
            <button
              type="button"
              onClick={() => setActiveNav('calendar')}
              className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              <span>Calendar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {upcomingItems.length === 0 ? (
            <p className="text-sm py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
              No classes, deadlines, or exams in the next 7 days.
            </p>
          ) : (
            <div className="space-y-2.5">
              {upcomingItems.map((item) => {
                const course = item.courseId ? courseMap.get(item.courseId) : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className="w-full text-left rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{item.title}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                        <span className="font-semibold" style={{ color: item.accent }}>
                          {item.kind}
                        </span>
                        <span>·</span>
                        <span>{item.date === todayStr ? 'Today' : formatShortDate(item.date)}</span>
                        {item.time ? (
                          <>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {formatTimeDisplay(item.time, timeFormat)}
                            </span>
                          </>
                        ) : null}
                        {course ? (
                          <>
                            <span>·</span>
                            <span className="font-mono">{course.code}</span>
                          </>
                        ) : null}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Course Progress Grid */}
      <section
        className="rounded-2xl border p-5"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-editorial text-lg font-semibold">Active Courses</h3>
          <button
            type="button"
            onClick={() => setActiveNav('courses')}
            className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--accent-primary)' }}
          >
            <span>Manage courses</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {courseBreakdowns.length === 0 ? (
          <p className="text-sm py-4" style={{ color: 'var(--text-secondary)' }}>
            No active courses in this semester yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {courseBreakdowns.map(({ course, breakdown }) => (
              <button
                key={course.id}
                type="button"
                onClick={() => {
                  setSelectedCourseId(course.id);
                  setActiveNav('courses');
                }}
                className="rounded-xl border p-4 text-left flex items-center justify-between gap-3 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="min-w-0 flex-1">
                  <CourseLabel code={course.code} color={course.color} />
                  <div className="font-medium text-sm truncate mt-1">{course.name}</div>
                  <div className="text-xs mt-1 font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {breakdown.tasksCompleted}/{breakdown.tasksTotal} tasks · {breakdown.topicsConfident}/{breakdown.topicsTotal} topics
                  </div>
                </div>
                <ProgressRing percent={breakdown.percent} size={50} strokeWidth={4} />
              </button>
            ))}
          </div>
        )}
      </section>

      <TaskFormModal
        open={taskModalOpen}
        initialTask={editingTask}
        onClose={() => setTaskModalOpen(false)}
      />

      {stats.nextExam ? (
        <ExamFormModal
          open={editingNextExam}
          initialExam={stats.nextExam}
          onClose={() => setEditingNextExam(false)}
        />
      ) : null}
    </div>
  );
};
