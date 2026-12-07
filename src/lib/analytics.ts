import type {
  Course,
  Exam,
  ExamTopic,
  FocusSession,
  RevisionItem,
  Task,
} from '../types/study';
import { addDays, diffDays, getWeekRange } from './dateUtils';
import { calculateExamMetrics, isTaskOverdue } from './academics';

export interface DashboardSummaryStats {
  openTasksCount: number;
  overdueTasksCount: number;
  nextExam: Exam | null;
  nextExamDaysRemaining: number | null;
  upcomingDeadlinesCount: number;
  confidentTopicsCount: number;
  totalTopicsCount: number;
  studyMinutesToday: number;
  studyMinutesThisWeek: number;
  studyStreakDays: number;
  overallCourseProgress: number;
}

export function computeDashboardStats(params: {
  courses: Course[];
  tasks: Task[];
  exams: Exam[];
  examTopics: ExamTopic[];
  focusSessions: FocusSession[];
  todayStr: string;
  firstDayOfWeek: 'sunday' | 'monday';
  courseProgressValues: number[];
}): DashboardSummaryStats {
  const {
    tasks,
    exams,
    examTopics,
    focusSessions,
    todayStr,
    firstDayOfWeek,
    courseProgressValues,
  } = params;

  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const overdueTasks = openTasks.filter((t) => isTaskOverdue(t, todayStr));

  const nextWeekEnd = addDays(todayStr, 7);
  const upcomingDeadlinesCount = openTasks.filter(
    (t) => t.dueDate && t.dueDate >= todayStr && t.dueDate <= nextWeekEnd
  ).length;

  const upcomingExams = exams
    .filter((e) => e.status === 'upcoming' && e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));
  const nextExam = upcomingExams[0] || null;
  const nextExamDaysRemaining = nextExam ? diffDays(todayStr, nextExam.date) : null;

  const totalTopicsCount = examTopics.length;
  const confidentTopicsCount = examTopics.filter((t) => t.status === 'confident').length;

  const studySessionsOnly = focusSessions.filter(
    (s) => s.sessionType === 'focus' || s.sessionType === 'custom'
  );

  const studyMinutesToday = studySessionsOnly
    .filter((s) => s.localDate === todayStr)
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  const week = getWeekRange(todayStr, firstDayOfWeek);
  const studyMinutesThisWeek = studySessionsOnly
    .filter((s) => s.localDate >= week.start && s.localDate <= week.end)
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  // Compute consecutive study streak up to today (or yesterday if not studied yet today)
  const studyDates = new Set(studySessionsOnly.map((s) => s.localDate));
  let studyStreakDays = 0;
  let cursor = studyDates.has(todayStr) ? todayStr : addDays(todayStr, -1);
  while (studyDates.has(cursor) && studyStreakDays < 365) {
    studyStreakDays += 1;
    cursor = addDays(cursor, -1);
  }

  const overallCourseProgress =
    courseProgressValues.length === 0
      ? 0
      : Math.round(
          courseProgressValues.reduce((sum, val) => sum + val, 0) /
            courseProgressValues.length
        );

  return {
    openTasksCount: openTasks.length,
    overdueTasksCount: overdueTasks.length,
    nextExam,
    nextExamDaysRemaining,
    upcomingDeadlinesCount,
    confidentTopicsCount,
    totalTopicsCount,
    studyMinutesToday,
    studyMinutesThisWeek,
    studyStreakDays,
    overallCourseProgress,
  };
}

export interface DailyStudyPoint {
  date: string;
  label: string;
  minutes: number;
}

export function computeDailyStudyMinutes(
  sessions: FocusSession[],
  todayStr: string,
  days = 14
): DailyStudyPoint[] {
  const studyOnly = sessions.filter(
    (s) => s.sessionType === 'focus' || s.sessionType === 'custom'
  );
  const byDate = new Map<string, number>();
  for (const s of studyOnly) {
    if (s.localDate) {
      byDate.set(s.localDate, (byDate.get(s.localDate) || 0) + s.durationMinutes);
    }
  }

  const points: DailyStudyPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(todayStr, -i);
    points.push({
      date,
      label: date.slice(5), // MM-DD
      minutes: byDate.get(date) || 0,
    });
  }
  return points;
}

export interface CourseStudySlice {
  courseId: string;
  courseName: string;
  courseCode: string;
  color: string;
  minutes: number;
}

export function computeStudyTimeByCourse(
  sessions: FocusSession[],
  courses: Course[],
  startDate?: string,
  endDate?: string
): CourseStudySlice[] {
  const courseMap = new Map(courses.map((c) => [c.id, c]));
  const totals = new Map<string, number>();

  for (const s of sessions) {
    if (s.sessionType !== 'focus' && s.sessionType !== 'custom') continue;
    if (startDate && s.localDate < startDate) continue;
    if (endDate && s.localDate > endDate) continue;
    const key = s.courseId || 'unassigned';
    totals.set(key, (totals.get(key) || 0) + s.durationMinutes);
  }

  const slices: CourseStudySlice[] = [];
  for (const [courseId, minutes] of totals.entries()) {
    const course = courseMap.get(courseId);
    slices.push({
      courseId,
      courseName: course ? course.name : 'General Study',
      courseCode: course ? course.code : 'GEN',
      color: course ? course.color : 'amber',
      minutes,
    });
  }

  return slices.sort((a, b) => b.minutes - a.minutes);
}

export interface WeeklyTaskCompletionPoint {
  weekStart: string;
  label: string;
  completedCount: number;
}

export function computeWeeklyCompletions(
  tasks: Task[],
  todayStr: string,
  weeks = 6,
  firstDayOfWeek: 'sunday' | 'monday' = 'monday'
): WeeklyTaskCompletionPoint[] {
  const currentWeek = getWeekRange(todayStr, firstDayOfWeek);
  const points: WeeklyTaskCompletionPoint[] = [];

  for (let w = weeks - 1; w >= 0; w--) {
    const weekStart = addDays(currentWeek.start, -w * 7);
    const weekEnd = addDays(weekStart, 6);
    const completedCount = tasks.filter((t) => {
      if (t.status !== 'completed' || !t.completedAt) return false;
      const localDay = t.completedAt.slice(0, 10);
      return localDay >= weekStart && localDay <= weekEnd;
    }).length;
    points.push({
      weekStart,
      label: weekStart.slice(5),
      completedCount,
    });
  }

  return points;
}

export interface AnalyticsSummary {
  totalStudyMinutes: number;
  totalSessions: number;
  completedTasksTotal: number;
  overdueTasksNow: number;
  upcoming7DayEstimatedMinutes: number;
  revisionTotal: number;
  revisionReviewsCompletedThisWeek: number;
  examConfidenceAvgPercent: number;
}

export function computeAnalyticsSummary(params: {
  tasks: Task[];
  exams: Exam[];
  examTopics: ExamTopic[];
  revisionItems: RevisionItem[];
  focusSessions: FocusSession[];
  todayStr: string;
  firstDayOfWeek: 'sunday' | 'monday';
  rangeStart?: string;
  rangeEnd?: string;
}): AnalyticsSummary {
  const {
    tasks,
    exams,
    examTopics,
    revisionItems,
    focusSessions,
    todayStr,
    firstDayOfWeek,
    rangeStart,
    rangeEnd,
  } = params;

  const filteredSessions = focusSessions.filter((s) => {
    if (s.sessionType !== 'focus' && s.sessionType !== 'custom') return false;
    if (rangeStart && s.localDate < rangeStart) return false;
    if (rangeEnd && s.localDate > rangeEnd) return false;
    return true;
  });

  const totalStudyMinutes = filteredSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const completedTasksTotal = tasks.filter((t) => {
    if (t.status !== 'completed') return false;
    if (rangeStart && t.completedAt && t.completedAt.slice(0, 10) < rangeStart) return false;
    if (rangeEnd && t.completedAt && t.completedAt.slice(0, 10) > rangeEnd) return false;
    return true;
  }).length;

  const overdueTasksNow = tasks.filter((t) => isTaskOverdue(t, todayStr)).length;
  const next7 = addDays(todayStr, 7);
  const upcoming7DayEstimatedMinutes = tasks
    .filter((t) => t.status !== 'completed' && t.dueDate >= todayStr && t.dueDate <= next7)
    .reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);

  const week = getWeekRange(todayStr, firstDayOfWeek);
  const revisionReviewsCompletedThisWeek = revisionItems.reduce((sum, item) => {
    const countThisWeek = item.history.filter(
      (h) => h.date >= week.start && h.date <= week.end
    ).length;
    return sum + countThisWeek;
  }, 0);

  const examPercents = exams.map((exam) => {
    const topics = examTopics.filter((t) => t.examId === exam.id);
    return calculateExamMetrics(exam, topics, todayStr).confidentPercent;
  });
  const examConfidenceAvgPercent =
    examPercents.length === 0
      ? 0
      : Math.round(examPercents.reduce((a, b) => a + b, 0) / examPercents.length);

  return {
    totalStudyMinutes,
    totalSessions: filteredSessions.length,
    completedTasksTotal,
    overdueTasksNow,
    upcoming7DayEstimatedMinutes,
    revisionTotal: revisionItems.length,
    revisionReviewsCompletedThisWeek,
    examConfidenceAvgPercent,
  };
}

export type AnalyticsPeriod = 'today' | 'last_7_days' | 'monthly' | 'yearly';

export interface AnalyticsChartBucket {
  key: string;
  label: string;
  fullLabel: string;
  studyMinutes: number;
  sessionCount: number;
  completedTasksCount: number;
  isCurrent: boolean;
}

export interface PeriodAnalyticsReport {
  period: AnalyticsPeriod;
  periodLabel: string;
  rangeStart: string;
  rangeEnd: string;
  totalStudyMinutes: number;
  previousStudyMinutes: number;
  studyMinutesDelta: number;
  completedSessionsCount: number;
  completedTasksCount: number;
  previousCompletedTasksCount: number;
  goalTargetMinutes: number;
  goalProgressPercent: number;
  overdueTasksCount: number;
  buckets: AnalyticsChartBucket[];
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computePeriodAnalytics(params: {
  period: AnalyticsPeriod;
  focusSessions: FocusSession[];
  tasks: Task[];
  todayStr: string;
  weeklyStudyTargetMinutes: number;
}): PeriodAnalyticsReport {
  const { period, focusSessions, tasks, todayStr, weeklyStudyTargetMinutes } = params;
  const studySessions = focusSessions.filter(
    (s) => s.sessionType === 'focus' || s.sessionType === 'custom'
  );
  const weeklyTarget = Math.max(60, weeklyStudyTargetMinutes || 900);
  const dailyTarget = Math.round(weeklyTarget / 7);

  const overdueTasksCount = tasks.filter((t) => isTaskOverdue(t, todayStr)).length;
  const completedTaskDate = (t: Task): string => {
    if (t.status !== 'completed') return '';
    if (t.completedAt) {
      const parsed = new Date(t.completedAt);
      if (!Number.isNaN(parsed.getTime())) {
        const y = parsed.getFullYear();
        const m = String(parsed.getMonth() + 1).padStart(2, '0');
        const d = String(parsed.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
      return t.completedAt.slice(0, 10);
    }
    return t.dueDate || '';
  };

  let rangeStart = todayStr;
  const rangeEnd = todayStr;
  let prevStart = todayStr;
  let prevEnd = todayStr;
  let periodLabel = 'Today';
  let goalTargetMinutes = dailyTarget;
  const buckets: AnalyticsChartBucket[] = [];

  if (period === 'today') {
    periodLabel = 'Today';
    rangeStart = todayStr;
    prevStart = addDays(todayStr, -1);
    prevEnd = prevStart;
    goalTargetMinutes = dailyTarget;

    // Group into 6 meaningful 4-hour blocks across the day so bars are clean & readable
    const blocks = [
      { key: 'h0', label: '12a', fullLabel: '12:00 AM – 4:00 AM', minH: 0, maxH: 3 },
      { key: 'h4', label: '4a', fullLabel: '4:00 AM – 8:00 AM', minH: 4, maxH: 7 },
      { key: 'h8', label: '8a', fullLabel: '8:00 AM – 12:00 PM', minH: 8, maxH: 11 },
      { key: 'h12', label: '12p', fullLabel: '12:00 PM – 4:00 PM', minH: 12, maxH: 15 },
      { key: 'h16', label: '4p', fullLabel: '4:00 PM – 8:00 PM', minH: 16, maxH: 19 },
      { key: 'h20', label: '8p', fullLabel: '8:00 PM – 12:00 AM', minH: 20, maxH: 23 },
    ];
    const nowHour = new Date().getHours();
    const todaySessions = studySessions.filter((s) => s.localDate === todayStr);
    const todayCompletedTasks = tasks.filter((t) => completedTaskDate(t) === todayStr);

    for (const blk of blocks) {
      let mins = 0;
      let sessCount = 0;
      for (const s of todaySessions) {
        const dt = new Date(s.endTime || s.startTime);
        const hr = Number.isNaN(dt.getTime()) ? 12 : dt.getHours();
        if (hr >= blk.minH && hr <= blk.maxH) {
          mins += s.durationMinutes;
          sessCount += 1;
        }
      }
      let taskCount = 0;
      for (const t of todayCompletedTasks) {
        const dt = t.completedAt ? new Date(t.completedAt) : null;
        const hr = dt && !Number.isNaN(dt.getTime()) ? dt.getHours() : 12;
        if (hr >= blk.minH && hr <= blk.maxH) taskCount += 1;
      }
      buckets.push({
        key: blk.key,
        label: blk.label,
        fullLabel: blk.fullLabel,
        studyMinutes: mins,
        sessionCount: sessCount,
        completedTasksCount: taskCount,
        isCurrent: nowHour >= blk.minH && nowHour <= blk.maxH,
      });
    }
  } else if (period === 'last_7_days') {
    periodLabel = 'Last 7 Days';
    rangeStart = addDays(todayStr, -6);
    prevStart = addDays(todayStr, -13);
    prevEnd = addDays(todayStr, -7);
    goalTargetMinutes = weeklyTarget;

    for (let i = 6; i >= 0; i--) {
      const d = addDays(todayStr, -i);
      const [y, m, dayNum] = d.split('-').map(Number);
      const dt = new Date(y, m - 1, dayNum, 12, 0, 0, 0);
      const daySessions = studySessions.filter((s) => s.localDate === d);
      const mins = daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const completedTasksCount = tasks.filter((t) => completedTaskDate(t) === d).length;
      buckets.push({
        key: d,
        label: dt.toLocaleDateString(undefined, { weekday: 'short' }),
        fullLabel: dt.toLocaleDateString(undefined, {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        studyMinutes: mins,
        sessionCount: daySessions.length,
        completedTasksCount,
        isCurrent: d === todayStr,
      });
    }
  } else if (period === 'monthly') {
    const [year, month] = todayStr.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const monthPrefix = todayStr.slice(0, 7);
    rangeStart = `${monthPrefix}-01`;
    const lastMonthDate = new Date(year, month - 2, 1, 12, 0, 0, 0);
    const prevY = lastMonthDate.getFullYear();
    const prevM = lastMonthDate.getMonth() + 1;
    const prevDays = new Date(prevY, prevM, 0).getDate();
    prevStart = `${prevY}-${String(prevM).padStart(2, '0')}-01`;
    prevEnd = `${prevY}-${String(prevM).padStart(2, '0')}-${String(prevDays).padStart(2, '0')}`;
    periodLabel = `${MONTH_SHORT[month - 1]} ${year}`;
    goalTargetMinutes = Math.round((weeklyTarget / 7) * daysInMonth);

    for (let day = 1; day <= daysInMonth; day++) {
      const d = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      const daySessions = studySessions.filter((s) => s.localDate === d);
      const mins = daySessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const completedTasksCount = tasks.filter((t) => completedTaskDate(t) === d).length;
      buckets.push({
        key: d,
        label: String(day),
        fullLabel: `${MONTH_SHORT[month - 1]} ${day}, ${year}`,
        studyMinutes: mins,
        sessionCount: daySessions.length,
        completedTasksCount,
        isCurrent: d === todayStr,
      });
    }
  } else {
    const year = Number(todayStr.slice(0, 4));
    const currentMonthIdx = Number(todayStr.slice(5, 7)) - 1;
    rangeStart = `${year}-01-01`;
    prevStart = `${year - 1}-01-01`;
    prevEnd = `${year - 1}-12-31`;
    periodLabel = `${year}`;
    goalTargetMinutes = Math.round(weeklyTarget * 52);

    for (let m = 0; m < 12; m++) {
      const mPrefix = `${year}-${String(m + 1).padStart(2, '0')}`;
      const monthSessions = studySessions.filter((s) => s.localDate.startsWith(mPrefix));
      const mins = monthSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
      const completedTasksCount = tasks.filter((t) =>
        completedTaskDate(t).startsWith(mPrefix)
      ).length;
      buckets.push({
        key: mPrefix,
        label: MONTH_SHORT[m],
        fullLabel: `${MONTH_SHORT[m]} ${year}`,
        studyMinutes: mins,
        sessionCount: monthSessions.length,
        completedTasksCount,
        isCurrent: m === currentMonthIdx,
      });
    }
  }

  const effectiveRangeEnd =
    period === 'monthly'
      ? `${todayStr.slice(0, 7)}-${String(
          new Date(Number(todayStr.slice(0, 4)), Number(todayStr.slice(5, 7)), 0).getDate()
        ).padStart(2, '0')}`
      : period === 'yearly'
        ? `${todayStr.slice(0, 4)}-12-31`
        : rangeEnd;

  const periodSessions = studySessions.filter(
    (s) => s.localDate >= rangeStart && s.localDate <= effectiveRangeEnd
  );
  const totalStudyMinutes = periodSessions.reduce((sum, s) => sum + s.durationMinutes, 0);
  const completedSessionsCount = periodSessions.length;

  const previousStudyMinutes = studySessions
    .filter((s) => s.localDate >= prevStart && s.localDate <= prevEnd)
    .reduce((sum, s) => sum + s.durationMinutes, 0);

  const completedTasksCount = tasks.filter((t) => {
    const d = completedTaskDate(t);
    return Boolean(d) && d >= rangeStart && d <= effectiveRangeEnd;
  }).length;

  const previousCompletedTasksCount = tasks.filter((t) => {
    const d = completedTaskDate(t);
    return Boolean(d) && d >= prevStart && d <= prevEnd;
  }).length;

  const goalProgressPercent =
    goalTargetMinutes > 0
      ? Math.min(100, Math.round((totalStudyMinutes / goalTargetMinutes) * 100))
      : 0;

  return {
    period,
    periodLabel,
    rangeStart,
    rangeEnd: effectiveRangeEnd,
    totalStudyMinutes,
    previousStudyMinutes,
    studyMinutesDelta: totalStudyMinutes - previousStudyMinutes,
    completedSessionsCount,
    completedTasksCount,
    previousCompletedTasksCount,
    goalTargetMinutes,
    goalProgressPercent,
    overdueTasksCount,
    buckets,
  };
}
