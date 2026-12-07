import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAnalyticsSummary,
  computeDailyStudyMinutes,
  computeDashboardStats,
  computePeriodAnalytics,
  computeStudyTimeByCourse,
  computeWeeklyCompletions,
} from '../src/lib/analytics';
import type { Course, Exam, ExamTopic, FocusSession, RevisionItem, Task } from '../src/types/study';

const sampleCourse: Course = {
  id: 'c1',
  ownerId: 'u1',
  semesterId: 'sem1',
  name: 'Algorithms',
  code: 'CS 301',
  instructor: '',
  credits: 4,
  description: '',
  color: 'amber',
  status: 'active',
  targetGrade: 'A',
  manualProgressOverride: 0,
  useManualProgress: false,
  assessments: [],
  materials: [],
};

const sampleTasks: Task[] = [
  {
    id: 't1',
    ownerId: 'u1',
    title: 'Overdue lab',
    description: '',
    courseId: 'c1',
    examId: '',
    examTopicId: '',
    category: 'lab',
    dueDate: '2026-12-02',
    dueTime: '',
    priority: 'high',
    status: 'not_started',
    estimatedMinutes: 60,
    actualMinutes: 0,
    energyRequired: 'high',
    subtasks: [],
    tags: [],
    recurrence: 'none',
    referenceLink: '',
    notes: '',
    completedAt: '',
    sourcePlanKey: '',
  },
  {
    id: 't2',
    ownerId: 'u1',
    title: 'Done reading',
    description: '',
    courseId: 'c1',
    examId: '',
    examTopicId: '',
    category: 'reading',
    dueDate: '2026-12-03',
    dueTime: '',
    priority: 'low',
    status: 'completed',
    estimatedMinutes: 20,
    actualMinutes: 20,
    energyRequired: 'low',
    subtasks: [],
    tags: [],
    recurrence: 'none',
    referenceLink: '',
    notes: '',
    completedAt: '2026-12-04T10:00:00.000Z',
    sourcePlanKey: '',
  },
];

const sampleExams: Exam[] = [
  {
    id: 'e1',
    ownerId: 'u1',
    name: 'Final Exam',
    courseId: 'c1',
    date: '2026-12-10',
    time: '09:00',
    examType: 'final',
    totalMarks: 100,
    targetMarks: 90,
    notes: '',
    status: 'upcoming',
  },
];

const sampleTopics: ExamTopic[] = [
  {
    id: 'tp1',
    ownerId: 'u1',
    examId: 'e1',
    courseId: 'c1',
    name: 'DP',
    description: '',
    status: 'confident',
    difficulty: 'hard',
    estimatedMinutes: 60,
    actualMinutes: 60,
    notes: '',
  },
];

const sampleSessions: FocusSession[] = [
  {
    id: 'fs1',
    ownerId: 'u1',
    startTime: '2026-12-04T09:00:00.000Z',
    endTime: '2026-12-04T09:45:00.000Z',
    localDate: '2026-12-04',
    durationMinutes: 45,
    courseId: 'c1',
    taskId: 't1',
    examTopicId: '',
    sessionType: 'focus',
    notes: '',
  },
  {
    id: 'fs2',
    ownerId: 'u1',
    startTime: '2026-12-03T09:00:00.000Z',
    endTime: '2026-12-03T09:30:00.000Z',
    localDate: '2026-12-03',
    durationMinutes: 30,
    courseId: 'c1',
    taskId: '',
    examTopicId: '',
    sessionType: 'custom',
    notes: '',
  },
  {
    id: 'fs3',
    ownerId: 'u1',
    startTime: '2026-12-04T09:45:00.000Z',
    endTime: '2026-12-04T09:50:00.000Z',
    localDate: '2026-12-04',
    durationMinutes: 5,
    courseId: 'c1',
    taskId: '',
    examTopicId: '',
    sessionType: 'short_break',
    notes: '',
  },
];

const sampleRevisions: RevisionItem[] = [
  {
    id: 'r1',
    ownerId: 'u1',
    title: 'Master Theorem',
    prompt: 'State all 3 cases',
    answerNotes: '...',
    courseId: 'c1',
    examId: 'e1',
    examTopicId: 'tp1',
    lastReviewedDate: '2026-12-04',
    nextReviewDate: '2026-12-10',
    reviewCount: 2,
    intervalDays: 6,
    easeFactor: 2.5,
    difficultCount: 0,
    confidenceRating: 'familiar',
    history: [{ date: '2026-12-04', rating: 'good', intervalDays: 6, easeFactor: 2.5 }],
  },
];

test('computeDashboardStats counts only focus/custom study minutes and streak accurately', () => {
  const stats = computeDashboardStats({
    courses: [sampleCourse],
    tasks: sampleTasks,
    exams: sampleExams,
    examTopics: sampleTopics,
    focusSessions: sampleSessions,
    todayStr: '2026-12-04',
    firstDayOfWeek: 'monday',
    courseProgressValues: [50],
  });

  assert.equal(stats.openTasksCount, 1);
  assert.equal(stats.overdueTasksCount, 1);
  assert.equal(stats.nextExam?.id, 'e1');
  assert.equal(stats.nextExamDaysRemaining, 6);
  assert.equal(stats.studyMinutesToday, 45);
  assert.equal(stats.studyMinutesThisWeek, 75);
  assert.equal(stats.studyStreakDays, 2);
  assert.equal(stats.overallCourseProgress, 50);
});

test('computeDailyStudyMinutes, computeStudyTimeByCourse, computeWeeklyCompletions, and summary compute real totals', () => {
  const daily = computeDailyStudyMinutes(sampleSessions, '2026-12-04', 7);
  assert.equal(daily.length, 7);
  assert.equal(daily[daily.length - 1].minutes, 45);

  const byCourse = computeStudyTimeByCourse(sampleSessions, [sampleCourse]);
  assert.equal(byCourse.length, 1);
  assert.equal(byCourse[0].minutes, 75);

  const weekly = computeWeeklyCompletions(sampleTasks, '2026-12-04', 4, 'monday');
  assert.equal(weekly[weekly.length - 1].completedCount, 1);

  const summary = computeAnalyticsSummary({
    tasks: sampleTasks,
    exams: sampleExams,
    examTopics: sampleTopics,
    revisionItems: sampleRevisions,
    focusSessions: sampleSessions,
    todayStr: '2026-12-04',
    firstDayOfWeek: 'monday',
  });
  assert.equal(summary.totalStudyMinutes, 75);
  assert.equal(summary.totalSessions, 2);
  assert.equal(summary.completedTasksTotal, 1);
  assert.equal(summary.revisionReviewsCompletedThisWeek, 1);
  assert.equal(summary.examConfidenceAvgPercent, 100);
});

test('computePeriodAnalytics computes Today, Last 7 days, Monthly, and Yearly totals excluding break sessions', () => {
  const todayReport = computePeriodAnalytics({
    period: 'today',
    focusSessions: sampleSessions,
    tasks: sampleTasks,
    todayStr: '2026-12-04',
    weeklyStudyTargetMinutes: 700,
  });
  assert.equal(todayReport.totalStudyMinutes, 45);
  assert.equal(todayReport.completedSessionsCount, 1);
  assert.equal(todayReport.completedTasksCount, 1);
  assert.equal(todayReport.buckets.length, 6);

  const weekReport = computePeriodAnalytics({
    period: 'last_7_days',
    focusSessions: sampleSessions,
    tasks: sampleTasks,
    todayStr: '2026-12-04',
    weeklyStudyTargetMinutes: 700,
  });
  assert.equal(weekReport.totalStudyMinutes, 75);
  assert.equal(weekReport.completedSessionsCount, 2);
  assert.equal(weekReport.buckets.length, 7);

  const monthReport = computePeriodAnalytics({
    period: 'monthly',
    focusSessions: sampleSessions,
    tasks: sampleTasks,
    todayStr: '2026-12-04',
    weeklyStudyTargetMinutes: 700,
  });
  assert.equal(monthReport.buckets.length, 31);
  assert.equal(monthReport.totalStudyMinutes, 75);

  const yearReport = computePeriodAnalytics({
    period: 'yearly',
    focusSessions: sampleSessions,
    tasks: sampleTasks,
    todayStr: '2026-12-04',
    weeklyStudyTargetMinutes: 700,
  });
  assert.equal(yearReport.buckets.length, 12);
  assert.equal(yearReport.buckets[11].studyMinutes, 75);
});
