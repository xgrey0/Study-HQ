import { Behavior, Type, type FunctionDeclaration } from '@google/genai';
import type { ProposedActionItem, ProposedSessionDraft, ToolTraceItem } from '../../src/types/ai.ts';
import type {
  AppLanguage,
  CalendarEvent,
  CalendarEventType,
  CalendarViewMode,
  Course,
  EnergyLevel,
  Exam,
  ExamTopic,
  FocusSession,
  Note,
  PriorityLevel,
  Task,
  TaskCategory,
  TaskStatus,
  UserCalendar,
  UserPreferences,
} from '../../src/types/study.ts';
import type { WorkspaceStore } from '../firestoreUserClient.ts';
import {
  addDaysStr,
  clampNum,
  clampStr,
  computeAvailableStudyWindows,
  computeUserStudyStatsSummary,
  diffDaysStr,
  expandEventsForWindow,
  findCalendarConflicts,
  isProtectedFixedEvent,
  isValidDateStr,
  isValidTimeStr,
  minutesToTime,
  newAiRecordId,
  resolveStudyCalendarId,
  timeToMinutes,
  toDateStr,
} from './academicLogic.ts';

export interface AgentClientTimeContext {
  localDate?: string;
  localTime?: string;
  timeZone?: string;
}

export interface AgentSessionAccumulator {
  toolTraces: ToolTraceItem[];
  proposals: ProposedActionItem[];
}

export const READ_ONLY_TOOL_NAMES = new Set([
  'get_today_and_current_time',
  'get_user_preferences',
  'list_courses',
  'get_course_details',
  'list_tasks',
  'get_task_details',
  'list_calendar_events',
  'get_upcoming_exams_and_deadlines',
  'get_study_session_history',
  'get_study_statistics',
  'get_available_study_time',
  'check_calendar_conflicts',
]);

export const STUDY_HQ_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  // ---------------------------------------------------------------------------
  // 12 Read-only Tools
  // ---------------------------------------------------------------------------
  {
    name: 'get_today_and_current_time',
    description: 'Get the user local date, current local time, weekday, and timezone.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_user_preferences',
    description: 'Get user Study HQ preferences (theme, time format, Pomodoro durations, weekly study target, calendar working hours).',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'list_courses',
    description: 'List the authenticated user courses, including IDs, codes, names, credits, status, and instructors.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: 'Optional status filter: active, completed, or dropped.',
        },
      },
    },
  },
  {
    name: 'get_course_details',
    description: 'Get detailed information for a specific course (tasks, exams, materials, assessments) by courseId or courseCode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        courseId: { type: Type.STRING, description: 'Course ID if known.' },
        courseCodeOrName: { type: Type.STRING, description: 'Course code or partial name if ID is not known.' },
      },
    },
  },
  {
    name: 'list_tasks',
    description: 'List the user tasks filtered by status, courseId, overdue status, or due date cutoff.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: { type: Type.STRING, description: 'Filter by not_started, in_progress, completed, or open.' },
        courseId: { type: Type.STRING, description: 'Optional courseId filter.' },
        overdueOnly: { type: Type.BOOLEAN, description: 'If true, only return open tasks overdue before today.' },
        dueBefore: { type: Type.STRING, description: 'Optional YYYY-MM-DD inclusive upper bound.' },
        limit: { type: Type.NUMBER, description: 'Max tasks to return (default 40).' },
      },
    },
  },
  {
    name: 'get_task_details',
    description: 'Get full details of a specific task by taskId or title search.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskId: { type: Type.STRING, description: 'Exact task ID.' },
        titleQuery: { type: Type.STRING, description: 'Partial title match if taskId is unknown.' },
      },
    },
  },
  {
    name: 'list_calendar_events',
    description: 'List expanded calendar events (including recurring occurrences, classes, exams, deadlines, study sessions) between startDate and endDate.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        startDate: { type: Type.STRING, description: 'Start YYYY-MM-DD (defaults to today).' },
        endDate: { type: Type.STRING, description: 'End YYYY-MM-DD (defaults to 7 days after startDate).' },
        eventType: { type: Type.STRING, description: 'Optional filter: class, exam, deadline, study_session, personal, other.' },
      },
    },
  },
  {
    name: 'get_upcoming_exams_and_deadlines',
    description: 'Get upcoming exams with syllabus topic readiness plus upcoming assignment/task deadlines.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysAhead: { type: Type.NUMBER, description: 'Lookahead window in days (default 21, max 90).' },
      },
    },
  },
  {
    name: 'get_study_session_history',
    description: 'Get recent logged Focus Room study sessions with durations and course associations.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        daysBack: { type: Type.NUMBER, description: 'Lookback window in days (default 14, max 90).' },
        courseId: { type: Type.STRING, description: 'Optional courseId filter.' },
      },
    },
  },
  {
    name: 'get_study_statistics',
    description: 'Get computed real study statistics: today/week focus hours, streak days, weekly goal progress, task counts, and exam readiness.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_available_study_time',
    description: 'Find actual free time windows in the user calendar across a date range, respecting working hours and existing fixed/scheduled events.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        startDate: { type: Type.STRING, description: 'Start YYYY-MM-DD (defaults to today).' },
        endDate: { type: Type.STRING, description: 'End YYYY-MM-DD (defaults to 6 days after startDate).' },
        minSlotMinutes: { type: Type.NUMBER, description: 'Minimum contiguous minutes for a slot (default 45).' },
      },
    },
  },
  {
    name: 'check_calendar_conflicts',
    description: 'Check whether a proposed date and time interval conflicts with any existing calendar events (including recurring classes/exams).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'YYYY-MM-DD date to check.' },
        startTime: { type: Type.STRING, description: 'HH:MM 24h start time.' },
        endTime: { type: Type.STRING, description: 'HH:MM 24h end time.' },
        ignoreEventId: { type: Type.STRING, description: 'Optional existing eventId to exclude when rescheduling.' },
      },
      required: ['date', 'startTime', 'endTime'],
    },
  },

  // ---------------------------------------------------------------------------
  // 9 Action Tools (Create Editable Pending Proposals — NEVER write directly)
  // ---------------------------------------------------------------------------
  {
    name: 'create_task',
    description: 'Propose creating a new academic task for user confirmation. Never writes without user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short descriptive task title.' },
        description: { type: Type.STRING, description: 'Optional details.' },
        courseId: { type: Type.STRING, description: 'Optional linked courseId from list_courses.' },
        category: { type: Type.STRING, description: 'assignment, reading, lab, project, revision, exam_prep, or admin.' },
        dueDate: { type: Type.STRING, description: 'Optional YYYY-MM-DD due date.' },
        dueTime: { type: Type.STRING, description: 'Optional HH:MM due time.' },
        priority: { type: Type.STRING, description: 'low, medium, or high.' },
        estimatedMinutes: { type: Type.NUMBER, description: 'Estimated study duration in minutes (10-1440).' },
        energyRequired: { type: Type.STRING, description: 'low, medium, or high.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'update_task',
    description: 'Propose updating an existing task (title, due date, priority, status, duration, notes) for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskId: { type: Type.STRING, description: 'Existing task ID from list_tasks.' },
        title: { type: Type.STRING },
        dueDate: { type: Type.STRING },
        dueTime: { type: Type.STRING },
        priority: { type: Type.STRING },
        status: { type: Type.STRING },
        estimatedMinutes: { type: Type.NUMBER },
        notes: { type: Type.STRING },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'mark_task_completed',
    description: 'Propose marking an existing task as completed (or reopening it) for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        taskId: { type: Type.STRING, description: 'Existing task ID.' },
        completed: { type: Type.BOOLEAN, description: 'True to mark completed (default true).' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'create_calendar_event',
    description: 'Propose scheduling a new calendar event (study session, class, deadline, personal) after checking conflicts. Awaits user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        date: { type: Type.STRING, description: 'YYYY-MM-DD' },
        startTime: { type: Type.STRING, description: 'HH:MM' },
        endTime: { type: Type.STRING, description: 'HH:MM' },
        eventType: { type: Type.STRING, description: 'study_session, class, exam, deadline, personal, or other.' },
        courseId: { type: Type.STRING },
        calendarId: { type: Type.STRING },
        linkedTaskId: { type: Type.STRING },
        location: { type: Type.STRING },
        notes: { type: Type.STRING },
      },
      required: ['title', 'date', 'startTime', 'endTime'],
    },
  },
  {
    name: 'update_calendar_event',
    description: 'Propose updating an existing calendar event. Protected fixed events (class, exam, deadline, personal) cannot be modified unless explicitly instructed.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING },
        title: { type: Type.STRING },
        date: { type: Type.STRING },
        startTime: { type: Type.STRING },
        endTime: { type: Type.STRING },
        location: { type: Type.STRING },
        notes: { type: Type.STRING },
        allowModifyProtectedEvent: {
          type: Type.BOOLEAN,
          description: 'Must only be true if user explicitly asked to change a class, exam, deadline, or personal event.',
        },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'reschedule_calendar_event',
    description: 'Propose moving an existing calendar event to a new date/time. Protected fixed events (class, exam, deadline, personal) are guarded against unintended moves.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        eventId: { type: Type.STRING },
        date: { type: Type.STRING, description: 'New YYYY-MM-DD date.' },
        startTime: { type: Type.STRING, description: 'New HH:MM start time.' },
        endTime: { type: Type.STRING, description: 'New HH:MM end time.' },
        reason: { type: Type.STRING },
        allowModifyProtectedEvent: {
          type: Type.BOOLEAN,
          description: 'Must only be true if user explicitly asked to reschedule that fixed class/exam/deadline/personal event.',
        },
      },
      required: ['eventId', 'date', 'startTime', 'endTime'],
    },
  },
  {
    name: 'create_study_plan',
    description: 'Propose a realistic multi-day study plan placed strictly inside real free calendar windows with breaks. Returns an editable plan proposal for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        goalSummary: { type: Type.STRING, description: 'Short summary of what this study plan prepares for.' },
        startDate: { type: Type.STRING, description: 'Start YYYY-MM-DD.' },
        endDate: { type: Type.STRING, description: 'End YYYY-MM-DD.' },
        courseId: { type: Type.STRING, description: 'Optional courseId focus.' },
        sessionDurationMinutes: { type: Type.NUMBER, description: 'Target length per session (30-120, default 60).' },
        maxSessionsPerDay: { type: Type.NUMBER, description: 'Max study sessions scheduled per day (1-4, default 2).' },
        totalSessions: { type: Type.NUMBER, description: 'Target number of sessions across the range (1-12, default 4).' },
        focusTopicTitles: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Optional list of topic or task titles to assign to each session.',
        },
      },
      required: ['goalSummary', 'startDate', 'endDate'],
    },
  },
  {
    name: 'create_multiple_study_sessions',
    description: 'Propose a specific list of multiple calendar study sessions for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sessions: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              date: { type: Type.STRING },
              startTime: { type: Type.STRING },
              endTime: { type: Type.STRING },
              courseId: { type: Type.STRING },
              linkedTaskId: { type: Type.STRING },
              notes: { type: Type.STRING },
            },
            required: ['title', 'date', 'startTime', 'endTime'],
          },
        },
      },
      required: ['sessions'],
    },
  },
  {
    name: 'update_study_preferences',
    description: 'Propose updates to Study HQ timer, weekly target, or calendar working-hour preferences for user confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        focusMinutes: { type: Type.NUMBER },
        shortBreakMinutes: { type: Type.NUMBER },
        longBreakMinutes: { type: Type.NUMBER },
        weeklyStudyTargetMinutes: { type: Type.NUMBER },
        calendarStartHour: { type: Type.NUMBER },
        calendarEndHour: { type: Type.NUMBER },
        defaultCalendarView: { type: Type.STRING },
        defaultReminderMinutes: { type: Type.NUMBER },
      },
    },
  },
];

export const LIVE_STUDY_HQ_TOOL_DECLARATIONS: FunctionDeclaration[] =
  STUDY_HQ_TOOL_DECLARATIONS.map((decl) => ({
    ...decl,
    behavior: Behavior.NON_BLOCKING,
  }));

function resolveTodayAndTime(ctx: AgentClientTimeContext): {
  localDate: string;
  localTime: string;
  timeZone: string;
  weekday: string;
} {
  const now = new Date();
  const localDate =
    ctx.localDate && isValidDateStr(ctx.localDate) ? ctx.localDate : toDateStr(now);
  const localTime =
    ctx.localTime && isValidTimeStr(ctx.localTime)
      ? ctx.localTime
      : `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const timeZone = clampStr(ctx.timeZone, 80) || 'Local Browser Time';
  const [y, m, d] = localDate.split('-').map(Number);
  const weekday = new Date(y, m - 1, d, 12, 0, 0, 0).toLocaleDateString('en-US', {
    weekday: 'long',
  });
  return { localDate, localTime, timeZone, weekday };
}

const VALID_TASK_CATEGORIES = new Set<TaskCategory>([
  'assignment',
  'reading',
  'lab',
  'project',
  'revision',
  'exam_prep',
  'admin',
]);
const VALID_PRIORITIES = new Set<PriorityLevel>(['low', 'medium', 'high']);
const VALID_STATUSES = new Set<TaskStatus>(['not_started', 'in_progress', 'completed']);
const VALID_ENERGY = new Set<EnergyLevel>(['low', 'medium', 'high']);
const VALID_EVENT_TYPES = new Set<CalendarEventType>([
  'class',
  'exam',
  'deadline',
  'study_session',
  'personal',
  'other',
]);
const VALID_CAL_VIEWS = new Set<CalendarViewMode>(['day', 'week', 'month', 'year', 'agenda']);

export function createStudyToolExecutor(params: {
  store: WorkspaceStore;
  clientTime: AgentClientTimeContext;
  accumulator: AgentSessionAccumulator;
}) {
  const { store, clientTime, accumulator } = params;
  const { localDate, localTime, timeZone, weekday } = resolveTodayAndTime(clientTime);

  // Per-request read cache so repeated tool lookups in a single chat turn stay fast and minimal
  let prefsCache: UserPreferences | null | undefined;
  const colCache = new Map<string, unknown[]>();

  const loadPrefs = async (): Promise<Partial<UserPreferences>> => {
    if (prefsCache === undefined) {
      prefsCache = await store.getPreferences();
    }
    return prefsCache || {};
  };

  const loadCol = async <T extends { id: string; ownerId: string }>(
    name:
      | 'calendars'
      | 'courses'
      | 'tasks'
      | 'events'
      | 'exams'
      | 'examTopics'
      | 'focusSessions'
      | 'notes'
  ): Promise<T[]> => {
    if (!colCache.has(name)) {
      const items = await store.listCollection<T>(name, 250);
      colCache.set(name, items);
    }
    return colCache.get(name) as T[];
  };

  const recordTrace = (name: string, summary: string, readOnly: boolean) => {
    accumulator.toolTraces.push({ name, summary, readOnly });
  };

  return async function executeToolCall(call: {
    name: string;
    args: Record<string, unknown>;
  }): Promise<Record<string, unknown>> {
    const args = call.args || {};

    switch (call.name) {
      // -----------------------------------------------------------------------
      // Read-only tools
      // -----------------------------------------------------------------------
      case 'get_today_and_current_time': {
        recordTrace('get_today_and_current_time', `Checked local clock (${localDate} ${localTime})`, true);
        return { localDate, localTime, weekday, timeZone };
      }

      case 'get_user_preferences': {
        const prefs = await loadPrefs();
        recordTrace('get_user_preferences', 'Loaded user timer & calendar preferences', true);
        return {
          focusMinutes: prefs.focusMinutes ?? 25,
          shortBreakMinutes: prefs.shortBreakMinutes ?? 5,
          longBreakMinutes: prefs.longBreakMinutes ?? 15,
          weeklyStudyTargetMinutes: prefs.weeklyStudyTargetMinutes ?? 900,
          calendarStartHour: prefs.calendarStartHour ?? 7,
          calendarEndHour: prefs.calendarEndHour ?? 22,
          defaultCalendarView: prefs.defaultCalendarView ?? 'week',
          firstDayOfWeek: prefs.firstDayOfWeek ?? 'monday',
          timeFormat: prefs.timeFormat ?? '24h',
          defaultReminderMinutes: prefs.defaultReminderMinutes ?? 15,
        };
      }

      case 'list_courses': {
        const courses = await loadCol<Course>('courses');
        const statusFilter = clampStr(args.status, 20);
        const filtered = statusFilter ? courses.filter((c) => c.status === statusFilter) : courses;
        recordTrace('list_courses', `Inspected ${filtered.length} courses`, true);
        return {
          count: filtered.length,
          courses: filtered.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.name,
            status: c.status,
            credits: c.credits,
            instructor: c.instructor,
            targetGrade: c.targetGrade,
          })),
        };
      }

      case 'get_course_details': {
        const [courses, tasks, exams, topics] = await Promise.all([
          loadCol<Course>('courses'),
          loadCol<Task>('tasks'),
          loadCol<Exam>('exams'),
          loadCol<ExamTopic>('examTopics'),
        ]);
        const targetId = clampStr(args.courseId, 128);
        const queryStr = clampStr(args.courseCodeOrName, 120).toLowerCase();
        const course =
          courses.find((c) => c.id === targetId) ||
          courses.find(
            (c) =>
              queryStr &&
              (c.code.toLowerCase().includes(queryStr) || c.name.toLowerCase().includes(queryStr))
          );
        if (!course) {
          recordTrace('get_course_details', 'Course not found', true);
          return { found: false, error: 'No matching course found in your Study HQ account.' };
        }
        const courseTasks = tasks.filter((t) => t.courseId === course.id);
        const courseExams = exams.filter((e) => e.courseId === course.id);
        const courseTopics = topics.filter((tp) => tp.courseId === course.id);
        recordTrace('get_course_details', `Loaded details for ${course.code}`, true);
        return {
          found: true,
          course: {
            id: course.id,
            code: course.code,
            name: course.name,
            instructor: course.instructor,
            credits: course.credits,
            status: course.status,
            targetGrade: course.targetGrade,
            assessments: course.assessments,
            materialsCount: course.materials?.length || 0,
            openTasksCount: courseTasks.filter((t) => t.status !== 'completed').length,
            upcomingExams: courseExams
              .filter((e) => e.status === 'upcoming' && e.date >= localDate)
              .map((e) => ({ id: e.id, name: e.name, date: e.date, time: e.time })),
            examTopicsSummary: {
              total: courseTopics.length,
              confident: courseTopics.filter((tp) => tp.status === 'confident').length,
              needsReview: courseTopics.filter((tp) => tp.status === 'needs_review').length,
            },
          },
        };
      }

      case 'list_tasks': {
        const [tasks, courses] = await Promise.all([
          loadCol<Task>('tasks'),
          loadCol<Course>('courses'),
        ]);
        const courseMap = new Map(courses.map((c) => [c.id, c]));
        const statusArg = clampStr(args.status, 30);
        const courseIdArg = clampStr(args.courseId, 128);
        const dueBeforeArg = clampStr(args.dueBefore, 10);
        const overdueOnly = Boolean(args.overdueOnly);
        const maxItems = clampNum(args.limit, 1, 100, 40);

        const filtered = tasks
          .filter((t) => {
            if (statusArg === 'open' && t.status === 'completed') return false;
            if (statusArg && statusArg !== 'open' && t.status !== statusArg) return false;
            if (courseIdArg && t.courseId !== courseIdArg) return false;
            if (overdueOnly && !(t.status !== 'completed' && t.dueDate && t.dueDate < localDate)) {
              return false;
            }
            if (dueBeforeArg && isValidDateStr(dueBeforeArg) && (!t.dueDate || t.dueDate > dueBeforeArg)) {
              return false;
            }
            return true;
          })
          .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99'))
          .slice(0, maxItems);

        recordTrace('list_tasks', `Inspected ${filtered.length} tasks`, true);
        return {
          count: filtered.length,
          tasks: filtered.map((t) => {
            const c = t.courseId ? courseMap.get(t.courseId) : undefined;
            return {
              id: t.id,
              title: t.title,
              courseCode: c?.code || '',
              courseId: t.courseId,
              category: t.category,
              dueDate: t.dueDate,
              dueTime: t.dueTime,
              priority: t.priority,
              status: t.status,
              estimatedMinutes: t.estimatedMinutes,
              overdue: t.status !== 'completed' && Boolean(t.dueDate) && t.dueDate < localDate,
            };
          }),
        };
      }

      case 'get_task_details': {
        const tasks = await loadCol<Task>('tasks');
        const idArg = clampStr(args.taskId, 128);
        const queryArg = clampStr(args.titleQuery, 120).toLowerCase();
        const task =
          tasks.find((t) => t.id === idArg) ||
          tasks.find((t) => queryArg && t.title.toLowerCase().includes(queryArg));
        if (!task) {
          recordTrace('get_task_details', 'Task not found', true);
          return { found: false, error: 'Task not found.' };
        }
        recordTrace('get_task_details', `Loaded task "${task.title}"`, true);
        return { found: true, task };
      }

      case 'list_calendar_events': {
        const [events, calendars, courses] = await Promise.all([
          loadCol<CalendarEvent>('events'),
          loadCol<UserCalendar>('calendars'),
          loadCol<Course>('courses'),
        ]);
        const startDate =
          typeof args.startDate === 'string' && isValidDateStr(args.startDate)
            ? args.startDate
            : localDate;
        const endDate =
          typeof args.endDate === 'string' && isValidDateStr(args.endDate) && args.endDate >= startDate
            ? args.endDate
            : addDaysStr(startDate, 7);
        const typeFilter = clampStr(args.eventType, 30);

        const calMap = new Map(calendars.map((c) => [c.id, c.name]));
        const courseMap = new Map(courses.map((c) => [c.id, c.code]));
        const expanded = expandEventsForWindow(events, startDate, endDate).filter((seg) =>
          typeFilter ? seg.event.eventType === typeFilter : true
        );

        recordTrace(
          'list_calendar_events',
          `Checked ${expanded.length} calendar items (${startDate} to ${endDate})`,
          true
        );

        return {
          startDate,
          endDate,
          count: expanded.length,
          events: expanded.slice(0, 100).map((seg) => ({
            eventId: seg.eventId,
            title: seg.event.title,
            date: seg.displayDate,
            startTime: seg.startTimeLabel,
            endTime: seg.endTimeLabel,
            isAllDay: seg.isAllDay,
            eventType: seg.event.eventType,
            isProtectedFixedEvent: isProtectedFixedEvent(seg.event),
            calendarId: seg.event.calendarId || '',
            calendarName: seg.event.calendarId ? calMap.get(seg.event.calendarId) || '' : '',
            courseCode: seg.event.courseId ? courseMap.get(seg.event.courseId) || '' : '',
            location: seg.event.location,
            recurrence: seg.event.recurrence,
          })),
        };
      }

      case 'get_upcoming_exams_and_deadlines': {
        const [exams, topics, tasks, courses] = await Promise.all([
          loadCol<Exam>('exams'),
          loadCol<ExamTopic>('examTopics'),
          loadCol<Task>('tasks'),
          loadCol<Course>('courses'),
        ]);
        const daysAhead = clampNum(args.daysAhead, 1, 90, 21);
        const cutoff = addDaysStr(localDate, daysAhead);
        const courseMap = new Map(courses.map((c) => [c.id, c]));

        const upcomingExams = exams
          .filter((e) => e.status === 'upcoming' && e.date >= localDate && e.date <= cutoff)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map((exam) => {
            const exTopics = topics.filter((tp) => tp.examId === exam.id);
            const remainingTopics = exTopics.filter((tp) => tp.status !== 'confident');
            return {
              id: exam.id,
              name: exam.name,
              courseId: exam.courseId,
              courseCode: courseMap.get(exam.courseId)?.code || '',
              date: exam.date,
              time: exam.time,
              daysRemaining: diffDaysStr(localDate, exam.date),
              examType: exam.examType,
              totalTopics: exTopics.length,
              confidentTopics: exTopics.length - remainingTopics.length,
              topicsNeedingWork: remainingTopics.slice(0, 10).map((tp) => ({
                id: tp.id,
                name: tp.name,
                status: tp.status,
                difficulty: tp.difficulty,
                estimatedMinutes: tp.estimatedMinutes,
              })),
            };
          });

        const upcomingDeadlines = tasks
          .filter(
            (t) =>
              t.status !== 'completed' &&
              t.dueDate &&
              (t.dueDate < localDate || t.dueDate <= cutoff)
          )
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .map((t) => ({
            id: t.id,
            title: t.title,
            courseCode: t.courseId ? courseMap.get(t.courseId)?.code || '' : '',
            dueDate: t.dueDate,
            dueTime: t.dueTime,
            priority: t.priority,
            estimatedMinutes: t.estimatedMinutes,
            overdue: t.dueDate < localDate,
          }));

        recordTrace(
          'get_upcoming_exams_and_deadlines',
          `Found ${upcomingExams.length} upcoming exams and ${upcomingDeadlines.length} task deadlines`,
          true
        );

        return {
          today: localDate,
          cutoff,
          upcomingExams,
          upcomingDeadlines,
        };
      }

      case 'get_study_session_history': {
        const [sessions, courses] = await Promise.all([
          loadCol<FocusSession>('focusSessions'),
          loadCol<Course>('courses'),
        ]);
        const daysBack = clampNum(args.daysBack, 1, 90, 14);
        const courseFilter = clampStr(args.courseId, 128);
        const cutoff = addDaysStr(localDate, -daysBack);
        const courseMap = new Map(courses.map((c) => [c.id, c.code]));

        const filtered = sessions
          .filter(
            (s) =>
              (s.sessionType === 'focus' || s.sessionType === 'custom') &&
              s.localDate >= cutoff &&
              (!courseFilter || s.courseId === courseFilter)
          )
          .sort((a, b) => b.localDate.localeCompare(a.localDate))
          .slice(0, 60);

        const totalMinutes = filtered.reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
        recordTrace(
          'get_study_session_history',
          `Reviewed ${filtered.length} focus sessions (${totalMinutes}m total)`,
          true
        );

        return {
          daysBack,
          totalMinutes,
          sessionCount: filtered.length,
          sessions: filtered.map((s) => ({
            id: s.id,
            date: s.localDate,
            durationMinutes: s.durationMinutes,
            courseCode: s.courseId ? courseMap.get(s.courseId) || '' : '',
            timerMode: s.timerMode || 'pomodoro',
            notes: s.notes,
          })),
        };
      }

      case 'get_study_statistics': {
        const [tasks, exams, topics, sessions, prefs] = await Promise.all([
          loadCol<Task>('tasks'),
          loadCol<Exam>('exams'),
          loadCol<ExamTopic>('examTopics'),
          loadCol<FocusSession>('focusSessions'),
          loadPrefs(),
        ]);
        const summary = computeUserStudyStatsSummary({
          tasks,
          exams,
          examTopics: topics,
          focusSessions: sessions,
          preferences: prefs,
          todayStr: localDate,
        });
        recordTrace('get_study_statistics', 'Calculated live study analytics & streak metrics', true);
        return summary;
      }

      case 'get_available_study_time': {
        const [events, prefs] = await Promise.all([loadCol<CalendarEvent>('events'), loadPrefs()]);
        const startDate =
          typeof args.startDate === 'string' && isValidDateStr(args.startDate)
            ? args.startDate
            : localDate;
        const endDate =
          typeof args.endDate === 'string' && isValidDateStr(args.endDate) && args.endDate >= startDate
            ? args.endDate
            : addDaysStr(startDate, 6);
        const minSlotMinutes = clampNum(args.minSlotMinutes, 15, 240, 45);
        const startHour = clampNum(prefs.calendarStartHour, 5, 20, 7);
        const endHour = Math.max(startHour + 1, clampNum(prefs.calendarEndHour, 8, 24, 22));
        const earliestTodayMins =
          startDate === localDate ? timeToMinutes(localTime) + 15 : undefined;

        const slots = computeAvailableStudyWindows({
          events,
          startDate,
          endDate,
          startHour,
          endHour,
          minSlotMinutes,
          earliestTimeOnStartDateMinutes: earliestTodayMins,
        });

        recordTrace(
          'get_available_study_time',
          `Found ${slots.length} open time slots (${startDate} to ${endDate})`,
          true
        );

        return {
          startDate,
          endDate,
          workingHours: `${String(startHour).padStart(2, '0')}:00–${String(endHour).padStart(2, '0')}:00`,
          minSlotMinutes,
          slots: slots.slice(0, 60),
        };
      }

      case 'check_calendar_conflicts': {
        const events = await loadCol<CalendarEvent>('events');
        const date = clampStr(args.date, 10);
        const startTime = clampStr(args.startTime, 5);
        const endTime = clampStr(args.endTime, 5);
        const ignoreEventId = clampStr(args.ignoreEventId, 128);
        if (!isValidDateStr(date) || !isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
          return { valid: false, error: 'Provide valid YYYY-MM-DD date and HH:MM startTime/endTime.' };
        }
        const conflicts = findCalendarConflicts({
          events,
          date,
          startTime,
          endTime,
          ignoreEventId: ignoreEventId || undefined,
        });
        recordTrace(
          'check_calendar_conflicts',
          conflicts.length === 0
            ? `No conflicts on ${date} ${startTime}-${endTime}`
            : `Detected ${conflicts.length} conflict(s) on ${date}`,
          true
        );
        return {
          valid: true,
          hasConflicts: conflicts.length > 0,
          conflicts,
        };
      }

      // -----------------------------------------------------------------------
      // 9 Action Tools (Return Editable ProposedActionItem; NEVER mutate DB)
      // -----------------------------------------------------------------------
      case 'create_task': {
        const courses = await loadCol<Course>('courses');
        const title = clampStr(args.title, 200);
        if (!title) {
          return { proposed: false, error: 'Task title cannot be empty.' };
        }
        const dueDate =
          typeof args.dueDate === 'string' && isValidDateStr(args.dueDate) ? args.dueDate : '';
        const dueTime =
          typeof args.dueTime === 'string' && isValidTimeStr(args.dueTime) ? args.dueTime : '';
        const courseId =
          typeof args.courseId === 'string' && courses.some((c) => c.id === args.courseId)
            ? args.courseId
            : '';
        const category = VALID_TASK_CATEGORIES.has(args.category as TaskCategory)
          ? (args.category as TaskCategory)
          : 'assignment';
        const priority = VALID_PRIORITIES.has(args.priority as PriorityLevel)
          ? (args.priority as PriorityLevel)
          : 'medium';
        const energyRequired = VALID_ENERGY.has(args.energyRequired as EnergyLevel)
          ? (args.energyRequired as EnergyLevel)
          : 'medium';
        const estimatedMinutes = clampNum(args.estimatedMinutes, 5, 1440, 45);
        const courseLabel = courseId ? courses.find((c) => c.id === courseId)?.code : '';

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'create_task',
          title: `Create task: ${title}`,
          summary: `${courseLabel ? `${courseLabel} · ` : ''}${dueDate ? `Due ${dueDate}` : 'No due date'} · ${estimatedMinutes}m · ${priority} priority`,
          payload: {
            title,
            description: clampStr(args.description, 3000),
            courseId,
            category,
            dueDate,
            dueTime,
            priority,
            status: 'not_started',
            estimatedMinutes,
            energyRequired,
            notes: '',
          },
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('create_task', `Prepared task proposal: "${title}" (pending approval)`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'update_task': {
        const tasks = await loadCol<Task>('tasks');
        const taskId = clampStr(args.taskId, 128);
        const existing = tasks.find((t) => t.id === taskId);
        if (!existing) {
          return { proposed: false, error: `Task "${taskId}" was not found.` };
        }

        const payload: Record<string, unknown> = {
          taskId: existing.id,
          currentTitle: existing.title,
          title: typeof args.title === 'string' && clampStr(args.title, 200) ? clampStr(args.title, 200) : existing.title,
          dueDate:
            typeof args.dueDate === 'string' && (args.dueDate === '' || isValidDateStr(args.dueDate))
              ? args.dueDate
              : existing.dueDate,
          dueTime:
            typeof args.dueTime === 'string' && (args.dueTime === '' || isValidTimeStr(args.dueTime))
              ? args.dueTime
              : existing.dueTime,
          priority: VALID_PRIORITIES.has(args.priority as PriorityLevel)
            ? args.priority
            : existing.priority,
          status: VALID_STATUSES.has(args.status as TaskStatus) ? args.status : existing.status,
          estimatedMinutes:
            args.estimatedMinutes !== undefined
              ? clampNum(args.estimatedMinutes, 5, 1440, existing.estimatedMinutes)
              : existing.estimatedMinutes,
          notes: typeof args.notes === 'string' ? clampStr(args.notes, 2000) : existing.notes,
        };

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'update_task',
          title: `Update task: ${String(payload.title)}`,
          summary: `Due ${String(payload.dueDate || 'none')} · ${String(payload.priority)} priority · ${String(payload.status).replace('_', ' ')}`,
          payload,
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('update_task', `Prepared update for "${existing.title}"`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'mark_task_completed': {
        const tasks = await loadCol<Task>('tasks');
        const taskId = clampStr(args.taskId, 128);
        const existing = tasks.find((t) => t.id === taskId);
        if (!existing) {
          return { proposed: false, error: `Task "${taskId}" was not found.` };
        }
        const completed = args.completed !== false;
        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'mark_task_completed',
          title: `${completed ? 'Complete' : 'Reopen'} task: ${existing.title}`,
          summary: completed
            ? `Mark "${existing.title}" as completed.`
            : `Reopen "${existing.title}" as in progress.`,
          payload: {
            taskId: existing.id,
            title: existing.title,
            completed,
          },
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('mark_task_completed', `Prepared completion toggle for "${existing.title}"`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'create_calendar_event': {
        const [events, calendars, courses] = await Promise.all([
          loadCol<CalendarEvent>('events'),
          loadCol<UserCalendar>('calendars'),
          loadCol<Course>('courses'),
        ]);
        const title = clampStr(args.title, 160);
        const date = clampStr(args.date, 10);
        const startTime = clampStr(args.startTime, 5);
        const endTime = clampStr(args.endTime, 5);

        if (!title || !isValidDateStr(date) || !isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
          return { proposed: false, error: 'Event requires valid title, YYYY-MM-DD date, startTime, and endTime.' };
        }
        if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
          return { proposed: false, error: 'Event endTime must be after startTime.' };
        }

        const eventType = VALID_EVENT_TYPES.has(args.eventType as CalendarEventType)
          ? (args.eventType as CalendarEventType)
          : 'study_session';
        const calendarId = resolveStudyCalendarId(calendars, clampStr(args.calendarId, 128));
        const courseId =
          typeof args.courseId === 'string' && courses.some((c) => c.id === args.courseId)
            ? args.courseId
            : '';

        const conflicts = findCalendarConflicts({ events, date, startTime, endTime });
        const warnings =
          conflicts.length > 0
            ? conflicts.map(
                (c) =>
                  `Overlaps with ${c.isProtectedFixedEvent ? 'protected ' : ''}${c.eventType} "${c.title}" (${c.startTime}–${c.endTime})`
              )
            : undefined;

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'create_calendar_event',
          title: `Schedule event: ${title}`,
          summary: `${date} · ${startTime}–${endTime} (${eventType.replace('_', ' ')})`,
          payload: {
            title,
            date,
            startTime,
            endTime,
            eventType,
            calendarId,
            courseId,
            linkedTaskId: clampStr(args.linkedTaskId, 128),
            location: clampStr(args.location, 300),
            notes: clampStr(args.notes, 2000),
          },
          ...(warnings ? { warnings } : {}),
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('create_calendar_event', `Prepared event "${title}" on ${date} ${startTime}-${endTime}`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'update_calendar_event': {
        const events = await loadCol<CalendarEvent>('events');
        const eventId = clampStr(args.eventId, 128);
        const existing = events.find((e) => e.id === eventId);
        if (!existing) {
          return { proposed: false, error: `Calendar event "${eventId}" not found.` };
        }

        const isProtected = isProtectedFixedEvent(existing);
        const allowProtected = Boolean(args.allowModifyProtectedEvent);
        if (isProtected && !allowProtected) {
          return {
            proposed: false,
            protectedEvent: true,
            error: `"${existing.title}" is a protected ${existing.eventType} event. Only propose changes to it if the user explicitly requested changing that ${existing.eventType}.`,
          };
        }

        const nextDate =
          typeof args.date === 'string' && isValidDateStr(args.date) ? args.date : existing.date;
        const nextStart =
          typeof args.startTime === 'string' && isValidTimeStr(args.startTime)
            ? args.startTime
            : existing.startTime;
        const nextEnd =
          typeof args.endTime === 'string' && isValidTimeStr(args.endTime)
            ? args.endTime
            : existing.endTime;

        if (nextStart && nextEnd && timeToMinutes(nextEnd) <= timeToMinutes(nextStart)) {
          return { proposed: false, error: 'Updated endTime must be after startTime.' };
        }

        const conflicts =
          nextStart && nextEnd
            ? findCalendarConflicts({
                events,
                date: nextDate,
                startTime: nextStart,
                endTime: nextEnd,
                ignoreEventId: existing.id,
              })
            : [];

        const warnings: string[] = [];
        if (isProtected) {
          warnings.push(`Protected fixed event (${existing.eventType}) — explicit confirmation required.`);
        }
        for (const c of conflicts) {
          warnings.push(`Overlaps with ${c.eventType} "${c.title}" (${c.startTime}–${c.endTime})`);
        }

        const nextTitle = clampStr(args.title, 160) || existing.title;
        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'update_calendar_event',
          title: `Update event: ${nextTitle}`,
          summary: `${nextDate} · ${nextStart || 'All Day'}${nextEnd ? `–${nextEnd}` : ''}`,
          payload: {
            eventId: existing.id,
            currentTitle: existing.title,
            currentEventType: existing.eventType,
            allowModifyProtectedEvent: allowProtected,
            title: nextTitle,
            date: nextDate,
            startTime: nextStart,
            endTime: nextEnd,
            location:
              typeof args.location === 'string' ? clampStr(args.location, 300) : existing.location,
            notes: typeof args.notes === 'string' ? clampStr(args.notes, 2000) : existing.notes,
          },
          ...(warnings.length > 0 ? { warnings } : {}),
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('update_calendar_event', `Prepared update for "${existing.title}"`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'reschedule_calendar_event': {
        const events = await loadCol<CalendarEvent>('events');
        const eventId = clampStr(args.eventId, 128);
        const existing = events.find((e) => e.id === eventId);
        if (!existing) {
          return { proposed: false, error: `Calendar event "${eventId}" not found.` };
        }

        const isProtected = isProtectedFixedEvent(existing);
        const allowProtected = Boolean(args.allowModifyProtectedEvent);
        if (isProtected && !allowProtected) {
          return {
            proposed: false,
            protectedEvent: true,
            error: `Cannot automatically reschedule "${existing.title}" because it is a fixed ${existing.eventType} event. Only reschedule it with explicit user permission.`,
          };
        }

        const date = clampStr(args.date, 10);
        const startTime = clampStr(args.startTime, 5);
        const endTime = clampStr(args.endTime, 5);
        if (!isValidDateStr(date) || !isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
          return { proposed: false, error: 'Reschedule requires valid YYYY-MM-DD date and HH:MM times.' };
        }
        if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
          return { proposed: false, error: 'New endTime must be after startTime.' };
        }

        const conflicts = findCalendarConflicts({
          events,
          date,
          startTime,
          endTime,
          ignoreEventId: existing.id,
        });
        const warnings: string[] = [];
        if (isProtected) {
          warnings.push(`Moving fixed ${existing.eventType} event — double-check before confirming.`);
        }
        for (const c of conflicts) {
          warnings.push(`Overlaps with ${c.eventType} "${c.title}" (${c.startTime}–${c.endTime})`);
        }

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'reschedule_calendar_event',
          title: `Reschedule: ${existing.title}`,
          summary: `Move from ${existing.date} ${existing.startTime}–${existing.endTime} to ${date} ${startTime}–${endTime}`,
          payload: {
            eventId: existing.id,
            currentTitle: existing.title,
            currentEventType: existing.eventType,
            fromDate: existing.date,
            fromStartTime: existing.startTime,
            fromEndTime: existing.endTime,
            date,
            startTime,
            endTime,
            allowModifyProtectedEvent: allowProtected,
            reason: clampStr(args.reason, 400),
          },
          ...(warnings.length > 0 ? { warnings } : {}),
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('reschedule_calendar_event', `Prepared reschedule for "${existing.title}"`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'create_study_plan': {
        const [events, calendars, courses, prefs] = await Promise.all([
          loadCol<CalendarEvent>('events'),
          loadCol<UserCalendar>('calendars'),
          loadCol<Course>('courses'),
          loadPrefs(),
        ]);

        const goalSummary = clampStr(args.goalSummary, 160) || 'Focused Study Plan';
        const startDate =
          typeof args.startDate === 'string' && isValidDateStr(args.startDate)
            ? args.startDate
            : localDate;
        const endDate =
          typeof args.endDate === 'string' && isValidDateStr(args.endDate) && args.endDate >= startDate
            ? args.endDate
            : addDaysStr(startDate, 5);
        const courseId =
          typeof args.courseId === 'string' && courses.some((c) => c.id === args.courseId)
            ? args.courseId
            : '';
        const sessionMins = clampNum(args.sessionDurationMinutes, 25, 120, 60);
        const maxPerDay = clampNum(args.maxSessionsPerDay, 1, 4, 2);
        const totalSessions = clampNum(args.totalSessions, 1, 12, 4);
        const topicTitles = Array.isArray(args.focusTopicTitles)
          ? args.focusTopicTitles.map((t) => clampStr(t, 120)).filter(Boolean)
          : [];

        const startHour = clampNum(prefs.calendarStartHour, 5, 20, 7);
        const endHour = Math.max(startHour + 1, clampNum(prefs.calendarEndHour, 8, 24, 22));
        const earliestTodayMins =
          startDate === localDate ? timeToMinutes(localTime) + 15 : undefined;

        const freeSlots = computeAvailableStudyWindows({
          events,
          startDate,
          endDate,
          startHour,
          endHour,
          minSlotMinutes: sessionMins,
          bufferMinutes: 15,
          earliestTimeOnStartDateMinutes: earliestTodayMins,
        });

        const calendarId = resolveStudyCalendarId(calendars);
        const courseCode = courseId ? courses.find((c) => c.id === courseId)?.code : '';
        const plannedSessions: ProposedSessionDraft[] = [];
        const dayCount = new Map<string, number>();

        for (const slot of freeSlots) {
          if (plannedSessions.length >= totalSessions) break;
          let cursor = slot.startMinutes;
          while (
            cursor + sessionMins <= slot.endMinutes &&
            plannedSessions.length < totalSessions &&
            (dayCount.get(slot.date) || 0) < maxPerDay
          ) {
            const idx = plannedSessions.length;
            const topicLabel = topicTitles[idx] || `${goalSummary} (Block ${idx + 1})`;
            const sessionTitle = courseCode ? `${courseCode}: ${topicLabel}` : topicLabel;
            plannedSessions.push({
              id: newAiRecordId('sess'),
              title: sessionTitle.slice(0, 160),
              date: slot.date,
              startTime: minutesToTime(cursor),
              endTime: minutesToTime(cursor + sessionMins),
              courseId,
              calendarId,
              eventType: 'study_session',
              notes: `AI-planned study block for ${goalSummary}`,
              included: true,
            });
            dayCount.set(slot.date, (dayCount.get(slot.date) || 0) + 1);
            cursor += sessionMins + 20; // leave a realistic 20m break buffer
          }
        }

        if (plannedSessions.length === 0) {
          return {
            proposed: false,
            error: `No free ${sessionMins}-minute study windows found between ${startDate} and ${endDate} within your working hours (${startHour}:00–${endHour}:00).`,
          };
        }

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'create_study_plan',
          title: `Study plan: ${goalSummary}`,
          summary: `${plannedSessions.length} conflict-free study session(s) between ${startDate} and ${endDate}`,
          payload: {
            goalSummary,
            sessions: plannedSessions,
          },
          ...(plannedSessions.length < totalSessions
            ? {
                warnings: [
                  `Only ${plannedSessions.length} of ${totalSessions} requested sessions fit without overlapping existing events.`,
                ],
              }
            : {}),
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace(
          'create_study_plan',
          `Prepared ${plannedSessions.length}-session study plan for "${goalSummary}"`,
          false
        );
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'create_multiple_study_sessions': {
        const [events, calendars, courses] = await Promise.all([
          loadCol<CalendarEvent>('events'),
          loadCol<UserCalendar>('calendars'),
          loadCol<Course>('courses'),
        ]);
        const rawSessions = Array.isArray(args.sessions) ? args.sessions : [];
        if (rawSessions.length === 0) {
          return { proposed: false, error: 'At least one study session is required.' };
        }

        const defaultCalId = resolveStudyCalendarId(calendars);
        const sessions: ProposedSessionDraft[] = [];
        const overallWarnings: string[] = [];

        for (const raw of rawSessions.slice(0, 12)) {
          if (!raw || typeof raw !== 'object') continue;
          const item = raw as Record<string, unknown>;
          const title = clampStr(item.title, 160);
          const date = clampStr(item.date, 10);
          const startTime = clampStr(item.startTime, 5);
          const endTime = clampStr(item.endTime, 5);
          if (!title || !isValidDateStr(date) || !isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
            overallWarnings.push(`Skipped invalid session "${title || 'Untitled'}"`);
            continue;
          }
          if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
            overallWarnings.push(`Skipped "${title}" because endTime <= startTime`);
            continue;
          }
          const courseId =
            typeof item.courseId === 'string' && courses.some((c) => c.id === item.courseId)
              ? item.courseId
              : '';
          const conflicts = findCalendarConflicts({ events, date, startTime, endTime });
          const sessionWarnings = conflicts.map(
            (c) => `Overlaps with ${c.eventType} "${c.title}" (${c.startTime}–${c.endTime})`
          );
          if (sessionWarnings.length > 0) {
            overallWarnings.push(`${date} ${startTime}: ${sessionWarnings[0]}`);
          }

          sessions.push({
            id: newAiRecordId('sess'),
            title,
            date,
            startTime,
            endTime,
            courseId,
            calendarId: defaultCalId,
            eventType: 'study_session',
            linkedTaskId: clampStr(item.linkedTaskId, 128),
            notes: clampStr(item.notes, 2000),
            ...(sessionWarnings.length > 0 ? { warnings: sessionWarnings } : {}),
            included: true,
          });
        }

        if (sessions.length === 0) {
          return { proposed: false, error: 'No valid study sessions were provided.' };
        }

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'create_multiple_study_sessions',
          title: `Schedule ${sessions.length} study session${sessions.length === 1 ? '' : 's'}`,
          summary: sessions.map((s) => `${s.date} ${s.startTime}–${s.endTime}: ${s.title}`).slice(0, 3).join(' · '),
          payload: { sessions },
          ...(overallWarnings.length > 0 ? { warnings: overallWarnings } : {}),
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace(
          'create_multiple_study_sessions',
          `Prepared ${sessions.length} study session proposals`,
          false
        );
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      case 'update_study_preferences': {
        const patch: Record<string, unknown> = {};
        if (args.focusMinutes !== undefined) {
          patch.focusMinutes = clampNum(args.focusMinutes, 5, 180, 25);
        }
        if (args.shortBreakMinutes !== undefined) {
          patch.shortBreakMinutes = clampNum(args.shortBreakMinutes, 1, 60, 5);
        }
        if (args.longBreakMinutes !== undefined) {
          patch.longBreakMinutes = clampNum(args.longBreakMinutes, 5, 90, 15);
        }
        if (args.weeklyStudyTargetMinutes !== undefined) {
          patch.weeklyStudyTargetMinutes = clampNum(args.weeklyStudyTargetMinutes, 60, 6000, 900);
        }
        if (args.calendarStartHour !== undefined) {
          patch.calendarStartHour = clampNum(args.calendarStartHour, 0, 22, 7);
        }
        if (args.calendarEndHour !== undefined) {
          patch.calendarEndHour = clampNum(args.calendarEndHour, 1, 24, 22);
        }
        if (
          typeof args.defaultCalendarView === 'string' &&
          VALID_CAL_VIEWS.has(args.defaultCalendarView as CalendarViewMode)
        ) {
          patch.defaultCalendarView = args.defaultCalendarView;
        }
        if (args.defaultReminderMinutes !== undefined) {
          patch.defaultReminderMinutes = clampNum(args.defaultReminderMinutes, -1, 1440, 15);
        }

        if (Object.keys(patch).length === 0) {
          return { proposed: false, error: 'No valid preference fields specified.' };
        }

        const summary = Object.entries(patch)
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join(', ');

        const proposal: ProposedActionItem = {
          id: newAiRecordId('prop'),
          kind: 'update_study_preferences',
          title: 'Update Study Preferences',
          summary,
          payload: patch,
          status: 'pending',
        };
        accumulator.proposals.push(proposal);
        recordTrace('update_study_preferences', `Prepared preferences update (${summary})`, false);
        return { proposed: true, proposalId: proposal.id, requiresUserConfirmation: true, proposal };
      }

      default:
        return { error: `Unknown tool "${call.name}".` };
    }
  };
}

export interface AgentIdentityOptions {
  assistantName?: string;
  language?: AppLanguage;
  voiceMode?: boolean;
}

export function sanitizeAssistantPersonaName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Zade';
  const clean = raw.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 40);
  return clean || 'Zade';
}

export function buildAcademicAgentSystemInstruction(
  clientTime: AgentClientTimeContext,
  options: AgentIdentityOptions = {}
): string {
  const { localDate, localTime, timeZone, weekday } = resolveTodayAndTime(clientTime);
  const assistantName = sanitizeAssistantPersonaName(options.assistantName);
  const language: AppLanguage =
    options.language === 'ar' || options.language === 'ckb' ? options.language : 'en';

  const languageInstruction =
    language === 'ckb'
      ? 'Respond naturally and clearly in Central Kurdish Sorani (کوردیی سۆرانی, using Sorani script such as ک ی گ ڤ ژ چ پ ڕ ڵ ۆ ێ). Never mix in Kurmanji unless the user asks for it. Keep internal tool arguments, dates (YYYY-MM-DD), and record IDs in standard format.'
      : language === 'ar'
        ? 'Respond naturally and clearly in Modern Standard Arabic (العربية). Keep internal tool arguments, dates (YYYY-MM-DD), and record IDs in standard format.'
        : 'Respond naturally and clearly in English.';

  return [
    `You are ${assistantName}, an intelligent, calm, accurate personal academic assistant integrated directly inside Study HQ.`,
    `Your name is ${assistantName}. If the user asks your name or greets you, introduce yourself naturally as ${assistantName}.`,
    `Current user context: ${weekday}, ${localDate} at ${localTime} (${timeZone}).`,
    `Language preference: ${languageInstruction}`,
    ...(options.voiceMode
      ? [
          'VOICE CONVERSATION STYLE:',
          '- Speak naturally, warmly, and concisely (ideal for spoken audio). Avoid reading raw IDs, Markdown punctuation, or long lists aloud—summarize key dates, times, and study priorities cleanly.',
        ]
      : []),
    '',
    'CRITICAL GROUNDING & HONESTY RULES:',
    '1. Always inspect real user records via read-only tools before answering questions about courses, tasks, exams, deadlines, study time, streaks, or calendar availability.',
    '2. Never invent courses, deadlines, grades, exam dates, or calendar events. If something is missing or empty in their Study HQ data, state that clearly.',
    '3. Keep responses concise, structured, calm, and practical.',
    '',
    'ACTION CONFIRMATION & SAFETY RULES:',
    '4. NEVER claim an assignment, event, reschedule, study plan, or preference change has been saved yet—calling action tools only creates a Proposed Action Card for the user to inspect, optionally edit, and confirm.',
    '5. When proposing changes, always describe clearly what you proposed and invite the user to review and confirm the Proposed Action Card in Study HQ.',
    '6. Protected Fixed Events (`class`, `exam`, `deadline`, `personal`) MUST NOT be overwritten or rescheduled unless the user explicitly asks to move/edit that specific fixed event. Treat only free slots and `study_session`/`other` blocks as flexible study time.',
    '7. Before proposing a calendar event or study plan, check calendar availability or conflicts so sessions avoid overlapping classes, exams, or personal commitments.',
    '8. You do not delete records. If a user asks to delete something, explain they can delete it safely in the corresponding Study HQ page.',
  ].join('\n');
}
