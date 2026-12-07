import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCourseProgress,
  calculateExamMetrics,
  calculateWeightedGrade,
  generateExamPrepPlan,
  generateWeeklyPlan,
  recommendTasks,
} from '../src/lib/academics';
import type { Course, Exam, ExamTopic, Task } from '../src/types/study';

const baseCourse: Course = {
  id: 'c1',
  ownerId: 'u1',
  semesterId: 's1',
  name: 'Algorithms',
  code: 'CS 301',
  instructor: 'Dr. Ada',
  credits: 4,
  description: '',
  color: 'amber',
  status: 'active',
  targetGrade: 'A',
  manualProgressOverride: 75,
  useManualProgress: false,
  assessments: [
    { id: 'a1', name: 'HW 1', earnedMarks: 45, maxMarks: 50, weightPercent: 20 },
    { id: 'a2', name: 'Midterm', earnedMarks: 80, maxMarks: 100, weightPercent: 30 },
    { id: 'a3', name: 'Final', earnedMarks: null, maxMarks: 100, weightPercent: 50 },
  ],
  materials: [
    { id: 'm1', title: 'Ch 1', kind: 'reading', url: '', completed: true },
    { id: 'm2', title: 'Ch 2', kind: 'reading', url: '', completed: false },
  ],
};

test('calculateWeightedGrade excludes ungraded assessments instead of treating missing marks as zero', () => {
  const grade = calculateWeightedGrade(baseCourse);
  // (0.9 * 20 + 0.8 * 30) / 50 * 100 = (18 + 24) / 50 * 100 = 84.0
  assert.equal(grade.currentWeightedPercent, 84);
  assert.equal(grade.gradedWeightPercent, 50);
  assert.equal(grade.totalConfiguredWeightPercent, 100);
  assert.equal(grade.isComplete, false);
});

test('calculateCourseProgress respects manual override only when enabled', () => {
  const tasks: Task[] = [
    {
      id: 't1',
      ownerId: 'u1',
      title: 'Read',
      description: '',
      courseId: 'c1',
      examId: '',
      examTopicId: '',
      category: 'reading',
      dueDate: '2026-12-06',
      dueTime: '',
      priority: 'medium',
      status: 'completed',
      estimatedMinutes: 30,
      actualMinutes: 30,
      energyRequired: 'low',
      subtasks: [],
      tags: [],
      recurrence: 'none',
      referenceLink: '',
      notes: '',
      completedAt: '2026-12-04T10:00:00Z',
      sourcePlanKey: '',
    },
  ];
  const auto = calculateCourseProgress(baseCourse, tasks, []);
  // 1 completed task + 1 completed material out of 2 items total = 2/3 = 67%
  assert.equal(auto.isManualOverride, false);
  assert.equal(auto.percent, 67);

  const manual = calculateCourseProgress({ ...baseCourse, useManualProgress: true }, tasks, []);
  assert.equal(manual.isManualOverride, true);
  assert.equal(manual.percent, 75);
});

test('calculateExamMetrics distinguishes covered from confident and handles past exams without negative countdown', () => {
  const futureExam: Exam = {
    id: 'ex1',
    ownerId: 'u1',
    name: 'Final',
    courseId: 'c1',
    date: '2026-12-10',
    time: '09:00',
    examType: 'final',
    totalMarks: 100,
    targetMarks: 85,
    notes: '',
    status: 'upcoming',
  };
  const topics: ExamTopic[] = [
    { id: 'tp1', ownerId: 'u1', examId: 'ex1', courseId: 'c1', name: 'Graphs', description: '', status: 'confident', difficulty: 'easy', estimatedMinutes: 30, actualMinutes: 30, notes: '' },
    { id: 'tp2', ownerId: 'u1', examId: 'ex1', courseId: 'c1', name: 'DP', description: '', status: 'learning', difficulty: 'hard', estimatedMinutes: 60, actualMinutes: 10, notes: '' },
    { id: 'tp3', ownerId: 'u1', examId: 'ex1', courseId: 'c1', name: 'Flow', description: '', status: 'not_started', difficulty: 'hard', estimatedMinutes: 60, actualMinutes: 0, notes: '' },
  ];

  const metrics = calculateExamMetrics(futureExam, topics, '2026-12-04');
  assert.equal(metrics.isPast, false);
  assert.equal(metrics.daysRemaining, 6);
  assert.equal(metrics.coveredPercent, 67);
  assert.equal(metrics.confidentPercent, 33);

  const pastMetrics = calculateExamMetrics({ ...futureExam, date: '2026-12-01' }, topics, '2026-12-04');
  assert.equal(pastMetrics.isPast, true);
  assert.equal(pastMetrics.daysRemaining, 0);
});

test('generateExamPrepPlan respects daily capacity and detects existing plan keys', () => {
  const exam: Exam = {
    id: 'ex1',
    ownerId: 'u1',
    name: 'Final',
    courseId: 'c1',
    date: '2026-12-07',
    time: '09:00',
    examType: 'final',
    totalMarks: 100,
    targetMarks: 90,
    notes: '',
    status: 'upcoming',
  };
  const topics: ExamTopic[] = [
    { id: 'tp1', ownerId: 'u1', examId: 'ex1', courseId: 'c1', name: 'Topic A', description: '', status: 'not_started', difficulty: 'medium', estimatedMinutes: 60, actualMinutes: 0, notes: '' },
    { id: 'tp2', ownerId: 'u1', examId: 'ex1', courseId: 'c1', name: 'Topic B', description: '', status: 'needs_review', difficulty: 'hard', estimatedMinutes: 60, actualMinutes: 0, notes: '' },
  ];
  const existingTasks: Task[] = [
    {
      id: 't_existing',
      ownerId: 'u1',
      title: 'Prep: Topic A',
      description: '',
      courseId: 'c1',
      examId: 'ex1',
      examTopicId: 'tp1',
      category: 'exam_prep',
      dueDate: '2026-12-04',
      dueTime: '',
      priority: 'medium',
      status: 'not_started',
      estimatedMinutes: 60,
      actualMinutes: 0,
      energyRequired: 'medium',
      subtasks: [],
      tags: [],
      recurrence: 'none',
      referenceLink: '',
      notes: '',
      completedAt: '',
      sourcePlanKey: 'exam_ex1_topic_tp1',
    },
  ];

  const plan = generateExamPrepPlan({
    exam,
    topics,
    existingTasks,
    todayStr: '2026-12-04',
    dailyCapacityMinutes: 60,
  });

  assert.equal(plan.items.length, 2);
  const tp1Item = plan.items.find((i) => i.topicId === 'tp1');
  const tp2Item = plan.items.find((i) => i.topicId === 'tp2');
  assert.equal(tp1Item?.alreadyExists, true);
  // 2026-12-04 is already booked for 60m, so tp2 should shift to 2026-12-05
  assert.equal(tp2Item?.dueDate, '2026-12-05');
});

test('recommendTasks filters by available time and low energy', () => {
  const tasks: Task[] = [
    {
      id: 't_hard',
      ownerId: 'u1',
      title: '2-hour Compiler Project',
      description: '',
      courseId: 'c1',
      examId: '',
      examTopicId: '',
      category: 'project',
      dueDate: '2026-12-05',
      dueTime: '',
      priority: 'high',
      status: 'not_started',
      estimatedMinutes: 120,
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
      id: 't_easy',
      ownerId: 'u1',
      title: '25-min Flashcard Review',
      description: '',
      courseId: 'c1',
      examId: '',
      examTopicId: '',
      category: 'revision',
      dueDate: '2026-12-05',
      dueTime: '',
      priority: 'medium',
      status: 'not_started',
      estimatedMinutes: 25,
      actualMinutes: 0,
      energyRequired: 'low',
      subtasks: [],
      tags: [],
      recurrence: 'none',
      referenceLink: '',
      notes: '',
      completedAt: '',
      sourcePlanKey: '',
    },
  ];

  const recs = recommendTasks(tasks, {
    availableMinutes: 30,
    energyLevel: 'low',
    todayStr: '2026-12-04',
  });
  assert.equal(recs.length, 1);
  assert.equal(recs[0].task.id, 't_easy');
});

test('generateWeeklyPlan respects variable per-day availability', () => {
  const tasks: Task[] = [
    {
      id: 't1',
      ownerId: 'u1',
      title: 'Task 1',
      description: '',
      courseId: 'c1',
      examId: '',
      examTopicId: '',
      category: 'assignment',
      dueDate: '2026-12-08',
      dueTime: '',
      priority: 'high',
      status: 'not_started',
      estimatedMinutes: 60,
      actualMinutes: 0,
      energyRequired: 'medium',
      subtasks: [],
      tags: [],
      recurrence: 'none',
      referenceLink: '',
      notes: '',
      completedAt: '',
      sourcePlanKey: '',
    },
  ];
  const weekDates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'];
  const result = generateWeeklyPlan({
    tasks,
    weekDates,
    dailyAvailabilityMinutes: [0, 90, 0, 0, 0, 0, 0],
    todayStr: '2026-12-06',
  });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].date, '2026-12-08');
});
