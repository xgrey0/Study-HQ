import React, { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { COURSE_COLOR_HEX, CourseLabel, EmptyState } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import { calculateCourseProgress, calculateExamMetrics } from '../../lib/academics';
import {
  computeAnalyticsSummary,
  computeDailyStudyMinutes,
  computeStudyTimeByCourse,
  computeWeeklyCompletions,
} from '../../lib/analytics';
import { addDays, formatMinutesCompact, toLocalDateStr } from '../../lib/dateUtils';
import type { CourseColor } from '../../types/study';

type DateRangePreset = '7d' | '14d' | '30d' | 'all';

export const AnalyticsPage: React.FC = () => {
  const { workspace, setActiveNav } = useWorkspace();
  const todayStr = toLocalDateStr(new Date());
  const firstDayOfWeek = workspace.preferences.firstDayOfWeek;

  const [rangePreset, setRangePreset] = useState<DateRangePreset>('14d');

  const { rangeStart, chartDays } = useMemo(() => {
    if (rangePreset === '7d') return { rangeStart: addDays(todayStr, -6), chartDays: 7 };
    if (rangePreset === '14d') return { rangeStart: addDays(todayStr, -13), chartDays: 14 };
    if (rangePreset === '30d') return { rangeStart: addDays(todayStr, -29), chartDays: 30 };
    return { rangeStart: undefined, chartDays: 14 };
  }, [rangePreset, todayStr]);

  const summary = useMemo(
    () =>
      computeAnalyticsSummary({
        tasks: workspace.tasks,
        exams: workspace.exams,
        examTopics: workspace.examTopics,
        revisionItems: workspace.revisionItems,
        focusSessions: workspace.focusSessions,
        todayStr,
        firstDayOfWeek,
        rangeStart,
        rangeEnd: todayStr,
      }),
    [
      workspace.tasks,
      workspace.exams,
      workspace.examTopics,
      workspace.revisionItems,
      workspace.focusSessions,
      todayStr,
      firstDayOfWeek,
      rangeStart,
    ]
  );

  const dailyStudy = useMemo(
    () => computeDailyStudyMinutes(workspace.focusSessions, todayStr, chartDays),
    [workspace.focusSessions, todayStr, chartDays]
  );

  const studyByCourse = useMemo(
    () =>
      computeStudyTimeByCourse(
        workspace.focusSessions,
        workspace.courses,
        rangeStart,
        todayStr
      ),
    [workspace.focusSessions, workspace.courses, rangeStart, todayStr]
  );

  const weeklyCompletions = useMemo(
    () => computeWeeklyCompletions(workspace.tasks, todayStr, 6, firstDayOfWeek),
    [workspace.tasks, todayStr, firstDayOfWeek]
  );

  const examConfidenceList = useMemo(
    () =>
      workspace.exams.map((exam) => {
        const topics = workspace.examTopics.filter((tp) => tp.examId === exam.id);
        return {
          exam,
          metrics: calculateExamMetrics(exam, topics, todayStr),
        };
      }),
    [workspace.exams, workspace.examTopics, todayStr]
  );

  const courseOverview = useMemo(
    () =>
      workspace.courses.map((course) => {
        const cTasks = workspace.tasks.filter((t) => t.courseId === course.id);
        const cTopics = workspace.examTopics.filter((tp) => tp.courseId === course.id);
        return {
          course,
          breakdown: calculateCourseProgress(course, cTasks, cTopics),
        };
      }),
    [workspace.courses, workspace.tasks, workspace.examTopics]
  );

  const maxDailyMins = Math.max(30, ...dailyStudy.map((d) => d.minutes));
  const maxWeeklyTasks = Math.max(4, ...weeklyCompletions.map((w) => w.completedCount));
  const totalCourseStudyMins = studyByCourse.reduce((sum, s) => sum + s.minutes, 0);

  const hasAnyData =
    workspace.focusSessions.length > 0 ||
    workspace.tasks.length > 0 ||
    workspace.exams.length > 0 ||
    workspace.revisionItems.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
            Calculated strictly from your logged tasks, focus sessions, exams, and revisions
          </p>
          <h2 className="font-editorial text-2xl font-semibold">Progress &amp; Analytics</h2>
        </div>

        <div
          className="inline-flex rounded-xl border p-1 self-start"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          role="group"
          aria-label="Analytics Date Range"
        >
          {(
            [
              { id: '7d', label: '7D' },
              { id: '14d', label: '14D' },
              { id: '30d', label: '30D' },
              { id: 'all', label: 'All' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRangePreset(opt.id)}
              className="min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer"
              style={{
                backgroundColor: rangePreset === opt.id ? 'var(--accent-soft)' : 'transparent',
                color: rangePreset === opt.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {!hasAnyData ? (
        <EmptyState
          icon={<BarChart3 className="w-5 h-5" />}
          title="No study metrics recorded yet"
          description="Complete tasks, log a Focus Room session, or review revision cards to see real trends here."
          actionLabel="Open Focus Room"
          onAction={() => setActiveNav('focus')}
        />
      ) : (
        <>
          {/* Summary KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Focus Time ({rangePreset.toUpperCase()})
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {formatMinutesCompact(summary.totalStudyMinutes)}
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                {summary.totalSessions} completed sessions
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Tasks Completed
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {summary.completedTasksTotal}
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                {summary.overdueTasksNow} currently overdue
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Next 7d Workload
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {formatMinutesCompact(summary.upcoming7DayEstimatedMinutes)}
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                Estimated open task time
              </div>
            </div>

            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
                Revision &amp; Exams
              </div>
              <div className="font-mono text-2xl font-semibold tabular-nums">
                {summary.examConfidenceAvgPercent}%
              </div>
              <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                {summary.revisionReviewsCompletedThisWeek} recall reviews this week
              </div>
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Daily Study Minutes Bar Chart */}
            <div
              className="rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-editorial text-lg font-semibold">
                  Study Minutes by Day ({chartDays}d)
                </h3>
                <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Max {maxDailyMins}m
                </span>
              </div>

              {dailyStudy.every((d) => d.minutes === 0) ? (
                <p className="text-sm py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
                  No focus sessions logged in this {chartDays}-day window.
                </p>
              ) : (
                <div className="space-y-2">
                  <div className="h-44 flex items-end gap-1.5 pt-4">
                    {dailyStudy.map((point) => {
                      const heightPct = Math.round((point.minutes / maxDailyMins) * 100);
                      return (
                        <div
                          key={point.date}
                          className="flex-1 flex flex-col items-center justify-end h-full min-w-0"
                          title={`${point.date}: ${point.minutes} minutes`}
                        >
                          <div
                            className="w-full rounded-t-md transition-all"
                            style={{
                              height: point.minutes > 0 ? `${Math.max(8, heightPct)}%` : '2px',
                              backgroundColor:
                                point.minutes > 0 ? 'var(--accent-primary)' : 'var(--border-subtle)',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    <span>{dailyStudy[0]?.label}</span>
                    <span>{dailyStudy[Math.floor(dailyStudy.length / 2)]?.label}</span>
                    <span>{dailyStudy[dailyStudy.length - 1]?.label}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Tasks Completed by Week */}
            <div
              className="rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-editorial text-lg font-semibold">
                  Tasks Completed by Week
                </h3>
                <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Last 6 weeks
                </span>
              </div>

              {weeklyCompletions.every((w) => w.completedCount === 0) ? (
                <p className="text-sm py-10 text-center" style={{ color: 'var(--text-secondary)' }}>
                  Complete tasks to populate weekly throughput.
                </p>
              ) : (
                <div className="space-y-3">
                  {weeklyCompletions.map((wk) => {
                    const widthPct = Math.round((wk.completedCount / maxWeeklyTasks) * 100);
                    return (
                      <div key={wk.weekStart} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
                            Week of {wk.label}
                          </span>
                          <span className="font-mono font-semibold tabular-nums">
                            {wk.completedCount}
                          </span>
                        </div>
                        <div
                          className="h-2.5 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-elevated)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${widthPct}%`,
                              backgroundColor: 'var(--status-success)',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Study Time by Course & Exam Readiness */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div
              className="rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <h3 className="font-editorial text-lg font-semibold mb-4">Study Time by Course</h3>
              {studyByCourse.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
                  No focus sessions logged in this period.
                </p>
              ) : (
                <div className="space-y-3">
                  {studyByCourse.map((slice) => {
                    const share =
                      totalCourseStudyMins > 0
                        ? Math.round((slice.minutes / totalCourseStudyMins) * 100)
                        : 0;
                    const hex =
                      COURSE_COLOR_HEX[slice.color as CourseColor] || COURSE_COLOR_HEX.amber;
                    return (
                      <div key={slice.courseId} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <CourseLabel
                            code={slice.courseCode}
                            name={slice.courseName}
                            color={(slice.color as CourseColor) || 'amber'}
                          />
                          <span className="font-mono tabular-nums">
                            {formatMinutesCompact(slice.minutes)} ({share}%)
                          </span>
                        </div>
                        <div
                          className="h-2 rounded-full overflow-hidden"
                          style={{ backgroundColor: 'var(--bg-elevated)' }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${share}%`, backgroundColor: hex }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div
              className="rounded-2xl border p-5"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <h3 className="font-editorial text-lg font-semibold mb-4">Exam Syllabus Confidence</h3>
              {examConfidenceList.length === 0 ? (
                <p className="text-sm py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
                  No exams added yet.
                </p>
              ) : (
                <div className="space-y-3.5">
                  {examConfidenceList.map(({ exam, metrics }) => (
                    <div key={exam.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-medium truncate">{exam.name}</span>
                        <span className="font-mono tabular-nums shrink-0" style={{ color: 'var(--text-secondary)' }}>
                          {metrics.confidentPercent}% confident · {metrics.coveredPercent}% covered
                        </span>
                      </div>
                      <div
                        className="h-2 rounded-full overflow-hidden flex"
                        style={{ backgroundColor: 'var(--bg-elevated)' }}
                      >
                        <div
                          className="h-full"
                          style={{
                            width: `${metrics.confidentPercent}%`,
                            backgroundColor: 'var(--status-success)',
                          }}
                        />
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.max(0, metrics.coveredPercent - metrics.confidentPercent)}%`,
                            backgroundColor: 'var(--accent-primary)',
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Course Progress Table */}
          <div
            className="rounded-2xl border p-5"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="font-editorial text-lg font-semibold mb-4">Course Progress Breakdown</h3>
            {courseOverview.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                No courses in workspace.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}>
                      <th className="pb-2.5 font-medium">Course</th>
                      <th className="pb-2.5 font-medium">Tasks</th>
                      <th className="pb-2.5 font-medium">Materials</th>
                      <th className="pb-2.5 font-medium">Topics Confident</th>
                      <th className="pb-2.5 font-medium text-right">Overall</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
                    {courseOverview.map(({ course, breakdown }) => (
                      <tr key={course.id} style={{ borderColor: 'var(--border-subtle)' }}>
                        <td className="py-3 pr-3">
                          <CourseLabel code={course.code} name={course.name} color={course.color} />
                        </td>
                        <td className="py-3 pr-3 font-mono tabular-nums">
                          {breakdown.tasksCompleted}/{breakdown.tasksTotal}
                        </td>
                        <td className="py-3 pr-3 font-mono tabular-nums">
                          {breakdown.materialsCompleted}/{breakdown.materialsTotal}
                        </td>
                        <td className="py-3 pr-3 font-mono tabular-nums">
                          {breakdown.topicsConfident}/{breakdown.topicsTotal}
                        </td>
                        <td className="py-3 text-right font-mono font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                          {breakdown.percent}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
