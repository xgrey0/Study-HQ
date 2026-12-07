import type {
  Course,
  EnergyLevel,
  Exam,
  ExamTopic,
  Task,
} from '../types/study';
import { addDays, diffDays } from './dateUtils';

export interface CourseProgressBreakdown {
  percent: number;
  isManualOverride: boolean;
  tasksCompleted: number;
  tasksTotal: number;
  materialsCompleted: number;
  materialsTotal: number;
  topicsConfident: number;
  topicsTotal: number;
}

export function calculateCourseProgress(
  course: Course,
  courseTasks: Task[],
  courseTopics: ExamTopic[]
): CourseProgressBreakdown {
  const tasksTotal = courseTasks.length;
  const tasksCompleted = courseTasks.filter((t) => t.status === 'completed').length;
  const materialsTotal = course.materials.length;
  const materialsCompleted = course.materials.filter((m) => m.completed).length;
  const topicsTotal = courseTopics.length;
  const topicsConfident = courseTopics.filter((t) => t.status === 'confident').length;

  if (course.useManualProgress) {
    return {
      percent: Math.min(100, Math.max(0, Math.round(course.manualProgressOverride))),
      isManualOverride: true,
      tasksCompleted,
      tasksTotal,
      materialsCompleted,
      materialsTotal,
      topicsConfident,
      topicsTotal,
    };
  }

  let earnedPoints = 0;
  let possiblePoints = 0;

  if (tasksTotal > 0) {
    possiblePoints += tasksTotal;
    earnedPoints += tasksCompleted;
  }
  if (materialsTotal > 0) {
    possiblePoints += materialsTotal;
    earnedPoints += materialsCompleted;
  }
  if (topicsTotal > 0) {
    possiblePoints += topicsTotal;
    for (const topic of courseTopics) {
      if (topic.status === 'confident') earnedPoints += 1;
      else if (topic.status === 'needs_review') earnedPoints += 0.6;
      else if (topic.status === 'learning') earnedPoints += 0.35;
    }
  }

  const percent = possiblePoints === 0 ? 0 : Math.round((earnedPoints / possiblePoints) * 100);

  return {
    percent: Math.min(100, Math.max(0, percent)),
    isManualOverride: false,
    tasksCompleted,
    tasksTotal,
    materialsCompleted,
    materialsTotal,
    topicsConfident,
    topicsTotal,
  };
}

export interface GradeSummary {
  currentWeightedPercent: number | null;
  gradedWeightPercent: number;
  totalConfiguredWeightPercent: number;
  gradedCount: number;
  totalAssessments: number;
  isComplete: boolean;
}

/**
 * Calculates weighted course average strictly from assessments that have earned marks.
 * Missing marks (null) are NEVER treated as zero.
 */
export function calculateWeightedGrade(course: Course): GradeSummary {
  const totalAssessments = course.assessments.length;
  let totalConfiguredWeightPercent = 0;
  let gradedWeightPercent = 0;
  let weightedSum = 0;
  let gradedCount = 0;

  for (const item of course.assessments) {
    const weight = Math.max(0, item.weightPercent || 0);
    totalConfiguredWeightPercent += weight;

    if (item.earnedMarks !== null && item.maxMarks > 0 && weight > 0) {
      const ratio = Math.max(0, item.earnedMarks / item.maxMarks);
      weightedSum += ratio * weight;
      gradedWeightPercent += weight;
      gradedCount += 1;
    }
  }

  const currentWeightedPercent =
    gradedWeightPercent > 0
      ? Number(((weightedSum / gradedWeightPercent) * 100).toFixed(1))
      : null;

  return {
    currentWeightedPercent,
    gradedWeightPercent: Number(gradedWeightPercent.toFixed(1)),
    totalConfiguredWeightPercent: Number(totalConfiguredWeightPercent.toFixed(1)),
    gradedCount,
    totalAssessments,
    isComplete:
      totalAssessments > 0 &&
      gradedCount === totalAssessments &&
      totalConfiguredWeightPercent > 0,
  };
}

export interface ExamMetrics {
  isPast: boolean;
  daysRemaining: number;
  totalTopics: number;
  notStartedCount: number;
  learningCount: number;
  needsReviewCount: number;
  confidentCount: number;
  coveredPercent: number;
  confidentPercent: number;
  estimatedRemainingMinutes: number;
}

export function calculateExamMetrics(
  exam: Exam,
  topics: ExamTopic[],
  todayStr: string
): ExamMetrics {
  const rawDiff = diffDays(todayStr, exam.date);
  const isPast = rawDiff < 0;
  const daysRemaining = isPast ? 0 : rawDiff;

  const totalTopics = topics.length;
  let notStartedCount = 0;
  let learningCount = 0;
  let needsReviewCount = 0;
  let confidentCount = 0;
  let estimatedRemainingMinutes = 0;

  for (const topic of topics) {
    if (topic.status === 'not_started') {
      notStartedCount += 1;
      estimatedRemainingMinutes += Math.max(0, topic.estimatedMinutes - topic.actualMinutes);
    } else if (topic.status === 'learning') {
      learningCount += 1;
      estimatedRemainingMinutes += Math.max(
        10,
        Math.round(topic.estimatedMinutes * 0.7) - topic.actualMinutes
      );
    } else if (topic.status === 'needs_review') {
      needsReviewCount += 1;
      estimatedRemainingMinutes += Math.max(10, Math.round(topic.estimatedMinutes * 0.45));
    } else {
      confidentCount += 1;
    }
  }

  const coveredCount = learningCount + needsReviewCount + confidentCount;
  const coveredPercent = totalTopics === 0 ? 0 : Math.round((coveredCount / totalTopics) * 100);
  const confidentPercent = totalTopics === 0 ? 0 : Math.round((confidentCount / totalTopics) * 100);

  return {
    isPast,
    daysRemaining,
    totalTopics,
    notStartedCount,
    learningCount,
    needsReviewCount,
    confidentCount,
    coveredPercent,
    confidentPercent,
    estimatedRemainingMinutes: Math.max(0, estimatedRemainingMinutes),
  };
}

export interface DraftPrepPlanItem {
  id: string;
  sourcePlanKey: string;
  topicId: string;
  title: string;
  dueDate: string;
  estimatedMinutes: number;
  priority: 'low' | 'medium' | 'high';
  energyRequired: EnergyLevel;
  alreadyExists: boolean;
}

/**
 * Generates an editable draft exam preparation schedule across available days
 * without exceeding daily study capacity (accounting for existing open tasks).
 */
export function generateExamPrepPlan(params: {
  exam: Exam;
  topics: ExamTopic[];
  existingTasks: Task[];
  todayStr: string;
  dailyCapacityMinutes: number;
}): { items: DraftPrepPlanItem[]; unscheduledCount: number } {
  const { exam, topics, existingTasks, todayStr, dailyCapacityMinutes } = params;
  const capacity = Math.max(30, dailyCapacityMinutes);
  const lastPrepDay = exam.date > todayStr ? addDays(exam.date, -1) : exam.date;
  const totalDays = Math.max(1, Math.min(45, diffDays(todayStr, lastPrepDay) + 1));

  // Track already-booked minutes per date from open tasks
  const bookedByDate = new Map<string, number>();
  const existingByPlanKey = new Map<string, Task>();
  for (const task of existingTasks) {
    if (task.sourcePlanKey) {
      existingByPlanKey.set(task.sourcePlanKey, task);
    }
    if (task.status !== 'completed' && task.dueDate) {
      bookedByDate.set(
        task.dueDate,
        (bookedByDate.get(task.dueDate) || 0) + (task.estimatedMinutes || 30)
      );
    }
  }

  // Prioritize needs_review and not_started hard topics first
  const remainingTopics = topics
    .filter((t) => t.status !== 'confident')
    .sort((a, b) => {
      const rank = { not_started: 0, needs_review: 1, learning: 2, confident: 3 };
      if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
      const diffRank = { hard: 0, medium: 1, easy: 2 };
      return diffRank[a.difficulty] - diffRank[b.difficulty];
    });

  const items: DraftPrepPlanItem[] = [];
  let unscheduledCount = 0;

  for (const topic of remainingTopics) {
    const duration = Math.max(15, Math.min(180, topic.estimatedMinutes || 45));
    const sourcePlanKey = `exam_${exam.id}_topic_${topic.id}`;
    const existingMatch = existingByPlanKey.get(sourcePlanKey);

    if (existingMatch) {
      items.push({
        id: `draft_${topic.id}`,
        sourcePlanKey,
        topicId: topic.id,
        title: existingMatch.title,
        dueDate: existingMatch.dueDate || todayStr,
        estimatedMinutes: existingMatch.estimatedMinutes || duration,
        priority: existingMatch.priority,
        energyRequired: existingMatch.energyRequired,
        alreadyExists: true,
      });
      continue;
    }

    let assignedDate = '';

    for (let offset = 0; offset < totalDays; offset++) {
      const candidate = addDays(todayStr, offset);
      if (candidate > lastPrepDay) break;
      const used = bookedByDate.get(candidate) || 0;
      if (used + duration <= capacity) {
        assignedDate = candidate;
        bookedByDate.set(candidate, used + duration);
        break;
      }
    }

    if (!assignedDate) {
      unscheduledCount += 1;
      continue;
    }

    items.push({
      id: `draft_${topic.id}`,
      sourcePlanKey,
      topicId: topic.id,
      title: `Prep: ${topic.name}`,
      dueDate: assignedDate,
      estimatedMinutes: duration,
      priority: topic.difficulty === 'hard' || topic.status === 'needs_review' ? 'high' : 'medium',
      energyRequired: topic.difficulty === 'hard' ? 'high' : topic.difficulty === 'medium' ? 'medium' : 'low',
      alreadyExists: false,
    });
  }

  return { items, unscheduledCount };
}

export function isTaskOverdue(task: Task, todayStr: string): boolean {
  return task.status !== 'completed' && Boolean(task.dueDate) && task.dueDate < todayStr;
}

export function scoreTaskUrgency(task: Task, todayStr: string): number {
  if (task.status === 'completed') return -1000;
  let score = 0;

  if (isTaskOverdue(task, todayStr)) {
    const daysLate = diffDays(task.dueDate, todayStr);
    score += 200 + Math.min(100, daysLate * 15);
  } else if (task.dueDate) {
    const daysLeft = diffDays(todayStr, task.dueDate);
    if (daysLeft === 0) score += 160;
    else if (daysLeft === 1) score += 130;
    else if (daysLeft <= 3) score += 100;
    else if (daysLeft <= 7) score += 60;
    else score += Math.max(10, 40 - daysLeft);
  } else {
    score += 15;
  }

  if (task.priority === 'high') score += 45;
  else if (task.priority === 'medium') score += 25;
  else score += 10;

  if (task.status === 'in_progress') score += 20;

  return score;
}

export interface TaskRecommendation {
  task: Task;
  score: number;
  reasons: string[];
}

const ENERGY_VALUE: Record<EnergyLevel, number> = {
  low: 1,
  medium: 2,
  high: 3,
};

/**
 * Transparent rule-based Smart Task Selection matching available time,
 * current energy level, preferred course, and deadline urgency.
 */
export function recommendTasks(
  tasks: Task[],
  options: {
    availableMinutes: number;
    energyLevel: EnergyLevel;
    preferredCourseId?: string;
    todayStr: string;
  }
): TaskRecommendation[] {
  const { availableMinutes, energyLevel, preferredCourseId, todayStr } = options;
  const openTasks = tasks.filter((t) => t.status !== 'completed');

  const scored: TaskRecommendation[] = [];

  for (const task of openTasks) {
    const est = Math.max(5, task.estimatedMinutes || 30);
    // Exclude tasks significantly longer than available time unless it's a close fit (+10m buffer)
    if (est > availableMinutes + 10) continue;

    // Exclude high-energy tasks when user explicitly selected low energy
    if (ENERGY_VALUE[task.energyRequired] > ENERGY_VALUE[energyLevel] && energyLevel === 'low') {
      continue;
    }

    let score = scoreTaskUrgency(task, todayStr);
    const reasons: string[] = [];

    if (isTaskOverdue(task, todayStr)) {
      reasons.push('Overdue deadline');
    } else if (task.dueDate === todayStr) {
      reasons.push('Due today');
    } else if (task.dueDate && diffDays(todayStr, task.dueDate) <= 3) {
      reasons.push(`Due in ${diffDays(todayStr, task.dueDate)}d`);
    }

    if (est <= availableMinutes) {
      score += 30;
      reasons.push(`Fits ${availableMinutes}m window (${est}m)`);
    }

    if (task.energyRequired === energyLevel) {
      score += 25;
      reasons.push(`${energyLevel} energy match`);
    } else if (ENERGY_VALUE[task.energyRequired] <= ENERGY_VALUE[energyLevel]) {
      score += 12;
      reasons.push('Manageable energy demand');
    }

    if (preferredCourseId && task.courseId === preferredCourseId) {
      score += 35;
      reasons.push('Preferred course');
    }

    if (task.priority === 'high') {
      reasons.push('High priority');
    }

    scored.push({
      task,
      score,
      reasons: reasons.slice(0, 3),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 6);
}

export interface WeeklyPlanDraftItem {
  id: string;
  taskId: string;
  title: string;
  courseId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
}

/**
 * Generates an editable weekly study plan using variable per-day availability
 * (never assuming the same number of hours every day).
 */
export function generateWeeklyPlan(params: {
  tasks: Task[];
  weekDates: string[]; // 7 YYYY-MM-DD dates
  dailyAvailabilityMinutes: number[]; // length 7 matching weekDates
  todayStr: string;
}): { items: WeeklyPlanDraftItem[]; unscheduledCount: number } {
  const { tasks, weekDates, dailyAvailabilityMinutes, todayStr } = params;
  const openTasks = tasks
    .filter((t) => t.status !== 'completed')
    .sort((a, b) => scoreTaskUrgency(b, todayStr) - scoreTaskUrgency(a, todayStr));

  const remaining = weekDates.map((_, idx) => Math.max(0, dailyAvailabilityMinutes[idx] || 0));
  const cursorHour = weekDates.map(() => 9); // Start suggested blocks at 09:00 local

  const items: WeeklyPlanDraftItem[] = [];
  let unscheduledCount = 0;

  for (const task of openTasks) {
    const duration = Math.max(15, Math.min(180, task.estimatedMinutes || 45));
    let placed = false;

    for (let i = 0; i < weekDates.length; i++) {
      if (remaining[i] >= duration) {
        const startMins = cursorHour[i] * 60;
        const endMins = startMins + duration;
        const formatHM = (total: number) =>
          `${String(Math.min(23, Math.floor(total / 60))).padStart(2, '0')}:${String(
            total % 60
          ).padStart(2, '0')}`;

        items.push({
          id: `wplan_${task.id}_${weekDates[i]}`,
          taskId: task.id,
          title: task.title,
          courseId: task.courseId,
          date: weekDates[i],
          startTime: formatHM(startMins),
          endTime: formatHM(endMins),
          durationMinutes: duration,
        });

        remaining[i] -= duration;
        cursorHour[i] = Math.min(21, Math.ceil((endMins + 15) / 60));
        placed = true;
        break;
      }
    }

    if (!placed) {
      unscheduledCount += 1;
    }
  }

  return { items, unscheduledCount };
}
