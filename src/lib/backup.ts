import {
  DEFAULT_ASSISTANT_NAME,
  type AppLanguage,
  type CalendarColor,
  type CalendarViewMode,
  type FocusTimerKind,
  type StudyHQBackup,
  type StudyWorkspaceData,
  type UserCalendar,
  type UserPreferences,
} from '../types/study';
import {
  FIELD_LIMITS,
  clampNumber,
  clampString,
  isValidDateInput,
  isValidTimeInput,
  sanitizeAssistantName,
  sanitizeHexColor,
  sanitizeId,
  sanitizeLanguage,
  sanitizeStringList,
} from './validation';

export const SUPPORTED_BACKUP_VERSION = '1.1.0';
const ACCEPTED_BACKUP_VERSIONS = new Set(['1.0.0', '1.1.0']);

export const DEFAULT_PREFERENCES: Omit<UserPreferences, 'ownerId' | 'createdAt' | 'updatedAt'> = {
  themeMode: 'dark',
  accentColor: 'amber',
  timeFormat: '24h',
  firstDayOfWeek: 'monday',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  weeklyStudyTargetMinutes: 900, // 15 hours
  activeSemesterId: '',
  compactDensity: false,
  defaultCalendarView: 'week',
  calendarStartHour: 7,
  calendarEndHour: 22,
  pomodoroCyclesBeforeLongBreak: 4,
  pomodoroAutoTransition: false,
  defaultReminderMinutes: 15,
  browserNotificationsEnabled: false,
  assistantName: DEFAULT_ASSISTANT_NAME,
  language: 'en' as AppLanguage,
};

const VALID_CALENDAR_COLORS: CalendarColor[] = [
  'amber',
  'violet',
  'teal',
  'sage',
  'blue',
  'rose',
  'orange',
  'slate',
];

const VALID_CALENDAR_VIEWS: CalendarViewMode[] = ['day', 'week', 'month', 'year', 'agenda'];

export function buildBackupPayload(workspace: StudyWorkspaceData): StudyHQBackup {
  const { ownerId: _o, createdAt: _c, updatedAt: _u, ...cleanPrefs } = workspace.preferences;
  return {
    app: 'Study HQ',
    version: SUPPORTED_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      preferences: cleanPrefs,
      calendars: workspace.calendars,
      semesters: workspace.semesters,
      courses: workspace.courses,
      tasks: workspace.tasks,
      events: workspace.events,
      exams: workspace.exams,
      examTopics: workspace.examTopics,
      revisionItems: workspace.revisionItems,
      focusSessions: workspace.focusSessions,
      notes: workspace.notes,
      weeklyReflections: workspace.weeklyReflections,
    },
  };
}

export interface BackupValidationResult {
  ok: boolean;
  error?: string;
  preview?: {
    version: string;
    exportedAt: string;
    counts: {
      calendars: number;
      semesters: number;
      courses: number;
      tasks: number;
      events: number;
      exams: number;
      examTopics: number;
      revisionItems: number;
      focusSessions: number;
      notes: number;
      weeklyReflections: number;
    };
  };
  sanitizedData?: StudyHQBackup['data'];
}

export function validateAndParseBackup(rawJson: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'The selected file is not valid JSON.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Backup root must be a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'Study HQ') {
    return { ok: false, error: 'Unrecognized backup file (missing Study HQ header).' };
  }
  if (typeof obj.version !== 'string' || !ACCEPTED_BACKUP_VERSIONS.has(obj.version)) {
    return {
      ok: false,
      error: `Unsupported backup version "${String(obj.version || 'unknown')}". Supported versions: 1.0.0, ${SUPPORTED_BACKUP_VERSION}.`,
    };
  }
  if (!obj.data || typeof obj.data !== 'object') {
    return { ok: false, error: 'Backup is missing the "data" payload.' };
  }

  const d = obj.data as Record<string, unknown>;
  const requiredArrays = [
    'semesters',
    'courses',
    'tasks',
    'events',
    'exams',
    'examTopics',
    'revisionItems',
    'focusSessions',
    'notes',
    'weeklyReflections',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(d[key])) {
      return { ok: false, error: `Backup data is missing array "${key}".` };
    }
  }

  const rawPrefs = (d.preferences && typeof d.preferences === 'object'
    ? d.preferences
    : {}) as Record<string, unknown>;

  const themeMode =
    rawPrefs.themeMode === 'light' || rawPrefs.themeMode === 'system'
      ? rawPrefs.themeMode
      : 'dark';
  const accentColor =
    rawPrefs.accentColor === 'violet' ||
    rawPrefs.accentColor === 'teal' ||
    rawPrefs.accentColor === 'sage'
      ? rawPrefs.accentColor
      : 'amber';
  const timeFormat = rawPrefs.timeFormat === '12h' ? '12h' : '24h';
  const firstDayOfWeek = rawPrefs.firstDayOfWeek === 'sunday' ? 'sunday' : 'monday';
  const defaultCalendarView = VALID_CALENDAR_VIEWS.includes(
    String(rawPrefs.defaultCalendarView) as CalendarViewMode
  )
    ? (String(rawPrefs.defaultCalendarView) as CalendarViewMode)
    : 'week';

  const startHour = clampNumber(rawPrefs.calendarStartHour, 0, 22, 7);
  const endHour = Math.max(startHour + 1, clampNumber(rawPrefs.calendarEndHour, 1, 24, 22));

  const preferences: StudyHQBackup['data']['preferences'] = {
    themeMode,
    accentColor,
    timeFormat,
    firstDayOfWeek,
    focusMinutes: clampNumber(rawPrefs.focusMinutes, 5, 180, 25),
    shortBreakMinutes: clampNumber(rawPrefs.shortBreakMinutes, 1, 60, 5),
    longBreakMinutes: clampNumber(rawPrefs.longBreakMinutes, 5, 90, 15),
    weeklyStudyTargetMinutes: clampNumber(rawPrefs.weeklyStudyTargetMinutes, 60, 6000, 900),
    activeSemesterId:
      typeof rawPrefs.activeSemesterId === 'string' && rawPrefs.activeSemesterId
        ? sanitizeId(rawPrefs.activeSemesterId)
        : '',
    compactDensity: Boolean(rawPrefs.compactDensity),
    defaultCalendarView,
    calendarStartHour: startHour,
    calendarEndHour: endHour,
    pomodoroCyclesBeforeLongBreak: clampNumber(rawPrefs.pomodoroCyclesBeforeLongBreak, 1, 12, 4),
    pomodoroAutoTransition: Boolean(rawPrefs.pomodoroAutoTransition),
    defaultReminderMinutes: clampNumber(rawPrefs.defaultReminderMinutes, -1, 1440, 15),
    browserNotificationsEnabled: Boolean(rawPrefs.browserNotificationsEnabled),
    assistantName: sanitizeAssistantName(rawPrefs.assistantName, DEFAULT_ASSISTANT_NAME),
    language: sanitizeLanguage(rawPrefs.language),
  };

  const calendars: UserCalendar[] = Array.isArray(d.calendars)
    ? (d.calendars as Record<string, unknown>[])
        .filter((c) => typeof c.name === 'string' && c.name.trim().length > 0)
        .map((c) => ({
          id: sanitizeId(String(c.id || '')),
          ownerId: '',
          name: clampString(String(c.name), FIELD_LIMITS.calendarName) || 'Calendar',
          description: clampString(String(c.description || ''), FIELD_LIMITS.calendarDescription),
          color: VALID_CALENDAR_COLORS.includes(String(c.color) as CalendarColor)
            ? (String(c.color) as CalendarColor)
            : 'amber',
          customColor: sanitizeHexColor(typeof c.customColor === 'string' ? c.customColor : ''),
          colorStyle: c.colorStyle === 'bold' ? ('bold' as const) : ('tinted' as const),
          visible: c.visible !== false,
          isDefault: Boolean(c.isDefault),
        }))
    : [];

  const semesters = (d.semesters as Record<string, unknown>[]).map((s) => ({
    id: sanitizeId(String(s.id || '')),
    ownerId: '',
    name: clampString(String(s.name || 'Untitled Semester'), FIELD_LIMITS.semesterName) || 'Untitled Semester',
    academicYear: clampString(String(s.academicYear || '2026-2027'), FIELD_LIMITS.academicYear) || '2026-2027',
    startDate: isValidDateInput(String(s.startDate || '')) && s.startDate ? String(s.startDate) : '2026-09-01',
    endDate: isValidDateInput(String(s.endDate || '')) && s.endDate ? String(s.endDate) : '2026-12-20',
    status: s.status === 'archived' ? ('archived' as const) : ('active' as const),
  }));

  const semesterIds = new Set(semesters.map((s) => s.id));

  const courses = (d.courses as Record<string, unknown>[])
    .filter((c) => typeof c.name === 'string' && c.name.trim().length > 0)
    .map((c) => {
      const semId = sanitizeId(String(c.semesterId || semesters[0]?.id || 'sem_default'));
      return {
        id: sanitizeId(String(c.id || '')),
        ownerId: '',
        semesterId: semesterIds.has(semId) ? semId : semesters[0]?.id || semId,
        name: clampString(String(c.name), FIELD_LIMITS.courseName),
        code: clampString(String(c.code || 'COURSE'), FIELD_LIMITS.courseCode) || 'COURSE',
        instructor: clampString(String(c.instructor || ''), FIELD_LIMITS.instructor),
        credits: clampNumber(c.credits, 0, 30, 3),
        description: clampString(String(c.description || ''), FIELD_LIMITS.courseDescription),
        color: (['amber', 'violet', 'teal', 'sage', 'blue', 'rose'].includes(String(c.color))
          ? String(c.color)
          : 'amber') as StudyWorkspaceData['courses'][number]['color'],
        status: (['active', 'completed', 'dropped'].includes(String(c.status))
          ? String(c.status)
          : 'active') as StudyWorkspaceData['courses'][number]['status'],
        targetGrade: clampString(String(c.targetGrade || ''), FIELD_LIMITS.targetGrade),
        manualProgressOverride: clampNumber(c.manualProgressOverride, 0, 100, 0),
        useManualProgress: Boolean(c.useManualProgress),
        assessments: Array.isArray(c.assessments) ? c.assessments.slice(0, FIELD_LIMITS.maxAssessments) : [],
        materials: Array.isArray(c.materials) ? c.materials.slice(0, FIELD_LIMITS.maxMaterials) : [],
      };
    });

  const courseIds = new Set(courses.map((c) => c.id));

  const tasks = (d.tasks as Record<string, unknown>[])
    .filter((t) => typeof t.title === 'string' && t.title.trim().length > 0)
    .map((t) => {
      const cId = typeof t.courseId === 'string' && t.courseId ? sanitizeId(t.courseId) : '';
      return {
        id: sanitizeId(String(t.id || '')),
        ownerId: '',
        title: clampString(String(t.title), FIELD_LIMITS.taskTitle),
        description: clampString(String(t.description || ''), FIELD_LIMITS.taskDescription),
        courseId: cId && courseIds.has(cId) ? cId : '',
        examId: typeof t.examId === 'string' && t.examId ? sanitizeId(t.examId) : '',
        examTopicId: typeof t.examTopicId === 'string' && t.examTopicId ? sanitizeId(t.examTopicId) : '',
        category: (['assignment', 'reading', 'lab', 'project', 'revision', 'exam_prep', 'admin'].includes(String(t.category))
          ? String(t.category)
          : 'assignment') as StudyWorkspaceData['tasks'][number]['category'],
        dueDate: isValidDateInput(String(t.dueDate || '')) ? String(t.dueDate || '') : '',
        dueTime: isValidTimeInput(String(t.dueTime || '')) ? String(t.dueTime || '') : '',
        priority: (['low', 'medium', 'high'].includes(String(t.priority))
          ? String(t.priority)
          : 'medium') as StudyWorkspaceData['tasks'][number]['priority'],
        status: (['not_started', 'in_progress', 'completed'].includes(String(t.status))
          ? String(t.status)
          : 'not_started') as StudyWorkspaceData['tasks'][number]['status'],
        estimatedMinutes: clampNumber(t.estimatedMinutes, 0, 1440, 30),
        actualMinutes: clampNumber(t.actualMinutes, 0, 10000, 0),
        energyRequired: (['low', 'medium', 'high'].includes(String(t.energyRequired))
          ? String(t.energyRequired)
          : 'medium') as StudyWorkspaceData['tasks'][number]['energyRequired'],
        subtasks: Array.isArray(t.subtasks) ? t.subtasks.slice(0, FIELD_LIMITS.maxSubtasks) : [],
        tags: Array.isArray(t.tags) ? sanitizeStringList(t.tags.map(String), FIELD_LIMITS.maxTags, 40) : [],
        recurrence: (['none', 'daily', 'weekly', 'biweekly'].includes(String(t.recurrence))
          ? String(t.recurrence)
          : 'none') as StudyWorkspaceData['tasks'][number]['recurrence'],
        referenceLink: clampString(String(t.referenceLink || ''), FIELD_LIMITS.referenceLink),
        notes: clampString(String(t.notes || ''), FIELD_LIMITS.taskNotes),
        completedAt: clampString(String(t.completedAt || ''), 40),
        sourcePlanKey: clampString(String(t.sourcePlanKey || ''), 128),
      };
    });

  const events = (d.events as Record<string, unknown>[])
    .filter((e) => typeof e.title === 'string' && e.title.trim().length > 0 && isValidDateInput(String(e.date || '')) && e.date)
    .map((e) => {
      const cId = typeof e.courseId === 'string' && e.courseId ? sanitizeId(e.courseId) : '';
      const calId = typeof e.calendarId === 'string' && e.calendarId ? sanitizeId(e.calendarId) : '';
      const linkedTaskId = typeof e.linkedTaskId === 'string' && e.linkedTaskId ? sanitizeId(e.linkedTaskId) : '';
      const rawColor = String(e.color || '');
      const color: CalendarColor | '' = VALID_CALENDAR_COLORS.includes(rawColor as CalendarColor)
        ? (rawColor as CalendarColor)
        : '';
      const weekdays = Array.isArray(e.recurrenceWeekdays)
        ? e.recurrenceWeekdays
            .map(Number)
            .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
            .slice(0, 7)
        : [];
      const excludedDates = Array.isArray(e.excludedDates)
        ? e.excludedDates
            .map(String)
            .filter((dt) => Boolean(dt) && isValidDateInput(dt))
            .slice(0, FIELD_LIMITS.maxExcludedDates)
        : [];
      return {
        id: sanitizeId(String(e.id || '')),
        ownerId: '',
        title: clampString(String(e.title), FIELD_LIMITS.eventTitle),
        date: String(e.date),
        endDate: isValidDateInput(String(e.endDate || '')) ? String(e.endDate || '') : '',
        startTime: isValidTimeInput(String(e.startTime || '')) ? String(e.startTime || '') : '',
        endTime: isValidTimeInput(String(e.endTime || '')) ? String(e.endTime || '') : '',
        allDay: Boolean(e.allDay),
        eventType: (['class', 'exam', 'deadline', 'study_session', 'personal', 'other'].includes(String(e.eventType))
          ? String(e.eventType)
          : 'other') as StudyWorkspaceData['events'][number]['eventType'],
        calendarId: calId,
        color,
        courseId: cId && courseIds.has(cId) ? cId : '',
        linkedTaskId,
        location: clampString(String(e.location || ''), FIELD_LIMITS.eventLocation),
        notes: clampString(String(e.notes || ''), FIELD_LIMITS.eventNotes),
        reminderMinutes: clampNumber(e.reminderMinutes, -1, 1440, 15),
        recurrence: (['none', 'daily', 'weekly', 'biweekly', 'monthly', 'custom'].includes(String(e.recurrence))
          ? String(e.recurrence)
          : 'none') as StudyWorkspaceData['events'][number]['recurrence'],
        recurrenceUntil: isValidDateInput(String(e.recurrenceUntil || '')) ? String(e.recurrenceUntil || '') : '',
        recurrenceInterval: clampNumber(e.recurrenceInterval, 1, 52, 1),
        recurrenceWeekdays: weekdays,
        excludedDates,
      };
    });

  const exams = (d.exams as Record<string, unknown>[])
    .filter((ex) => typeof ex.name === 'string' && ex.name.trim().length > 0 && isValidDateInput(String(ex.date || '')) && ex.date)
    .map((ex) => {
      const cId = sanitizeId(String(ex.courseId || ''));
      if (!courseIds.has(cId)) return null;
      return {
        id: sanitizeId(String(ex.id || '')),
        ownerId: '',
        name: clampString(String(ex.name), FIELD_LIMITS.examName),
        courseId: cId,
        date: String(ex.date),
        time: isValidTimeInput(String(ex.time || '')) ? String(ex.time || '') : '',
        examType: (['midterm', 'final', 'quiz', 'practical', 'oral', 'other'].includes(String(ex.examType))
          ? String(ex.examType)
          : 'midterm') as StudyWorkspaceData['exams'][number]['examType'],
        totalMarks: clampNumber(ex.totalMarks, 0, 1000, 100),
        targetMarks: clampNumber(ex.targetMarks, 0, 1000, 85),
        notes: clampString(String(ex.notes || ''), FIELD_LIMITS.examNotes),
        status: (['upcoming', 'completed', 'missed'].includes(String(ex.status))
          ? String(ex.status)
          : 'upcoming') as StudyWorkspaceData['exams'][number]['status'],
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const examIds = new Set(exams.map((ex) => ex.id));

  const examTopics = (d.examTopics as Record<string, unknown>[])
    .filter((tp) => typeof tp.name === 'string' && tp.name.trim().length > 0)
    .map((tp) => {
      const eId = sanitizeId(String(tp.examId || ''));
      const cId = sanitizeId(String(tp.courseId || ''));
      if (!examIds.has(eId) || !courseIds.has(cId)) return null;
      return {
        id: sanitizeId(String(tp.id || '')),
        ownerId: '',
        examId: eId,
        courseId: cId,
        name: clampString(String(tp.name), FIELD_LIMITS.topicName),
        description: clampString(String(tp.description || ''), FIELD_LIMITS.topicDescription),
        status: (['not_started', 'learning', 'needs_review', 'confident'].includes(String(tp.status))
          ? String(tp.status)
          : 'not_started') as StudyWorkspaceData['examTopics'][number]['status'],
        difficulty: (['easy', 'medium', 'hard'].includes(String(tp.difficulty))
          ? String(tp.difficulty)
          : 'medium') as StudyWorkspaceData['examTopics'][number]['difficulty'],
        estimatedMinutes: clampNumber(tp.estimatedMinutes, 0, 1440, 45),
        actualMinutes: clampNumber(tp.actualMinutes, 0, 10000, 0),
        notes: clampString(String(tp.notes || ''), FIELD_LIMITS.topicNotes),
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const revisionItems = (d.revisionItems as Record<string, unknown>[])
    .filter((r) => typeof r.title === 'string' && r.title.trim().length > 0 && isValidDateInput(String(r.nextReviewDate || '')) && r.nextReviewDate)
    .map((r) => {
      const cId = sanitizeId(String(r.courseId || ''));
      if (!courseIds.has(cId)) return null;
      return {
        id: sanitizeId(String(r.id || '')),
        ownerId: '',
        title: clampString(String(r.title), FIELD_LIMITS.revisionTitle),
        prompt: clampString(String(r.prompt || ''), FIELD_LIMITS.revisionPrompt),
        answerNotes: clampString(String(r.answerNotes || ''), FIELD_LIMITS.revisionNotes),
        courseId: cId,
        examId: typeof r.examId === 'string' && r.examId ? sanitizeId(r.examId) : '',
        examTopicId: typeof r.examTopicId === 'string' && r.examTopicId ? sanitizeId(r.examTopicId) : '',
        lastReviewedDate: isValidDateInput(String(r.lastReviewedDate || '')) ? String(r.lastReviewedDate || '') : '',
        nextReviewDate: String(r.nextReviewDate),
        reviewCount: clampNumber(r.reviewCount, 0, 10000, 0),
        intervalDays: clampNumber(r.intervalDays, 0, 3650, 0),
        easeFactor: clampNumber(r.easeFactor, 1.3, 4.0, 2.5),
        difficultCount: clampNumber(r.difficultCount, 0, 10000, 0),
        confidenceRating: (['learning', 'familiar', 'confident'].includes(String(r.confidenceRating))
          ? String(r.confidenceRating)
          : 'learning') as StudyWorkspaceData['revisionItems'][number]['confidenceRating'],
        history: Array.isArray(r.history) ? r.history.slice(-100) : [],
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  const focusSessions = (d.focusSessions as Record<string, unknown>[])
    .filter((fs) => isValidDateInput(String(fs.localDate || '')) && fs.localDate && Number(fs.durationMinutes) >= 1)
    .map((fs) => {
      const cId = typeof fs.courseId === 'string' && fs.courseId ? sanitizeId(fs.courseId) : '';
      const rawTimerMode = String(fs.timerMode || '');
      const timerMode: FocusTimerKind | undefined = ['pomodoro', 'countdown', 'stopwatch'].includes(rawTimerMode)
        ? (rawTimerMode as FocusTimerKind)
        : undefined;
      return {
        id: sanitizeId(String(fs.id || '')),
        ownerId: '',
        startTime: clampString(String(fs.startTime || new Date().toISOString()), 40),
        endTime: clampString(String(fs.endTime || new Date().toISOString()), 40),
        localDate: String(fs.localDate),
        durationMinutes: clampNumber(fs.durationMinutes, 1, 600, 25),
        courseId: cId && courseIds.has(cId) ? cId : '',
        taskId: typeof fs.taskId === 'string' && fs.taskId ? sanitizeId(fs.taskId) : '',
        examTopicId: typeof fs.examTopicId === 'string' && fs.examTopicId ? sanitizeId(fs.examTopicId) : '',
        sessionType: (['focus', 'short_break', 'long_break', 'custom'].includes(String(fs.sessionType))
          ? String(fs.sessionType)
          : 'focus') as StudyWorkspaceData['focusSessions'][number]['sessionType'],
        ...(timerMode ? { timerMode } : {}),
        notes: clampString(String(fs.notes || ''), FIELD_LIMITS.sessionNotes),
      };
    });

  const notes = (d.notes as Record<string, unknown>[])
    .filter((n) => typeof n.title === 'string' && n.title.trim().length > 0)
    .map((n) => {
      const cId = typeof n.courseId === 'string' && n.courseId ? sanitizeId(n.courseId) : '';
      return {
        id: sanitizeId(String(n.id || '')),
        ownerId: '',
        title: clampString(String(n.title), FIELD_LIMITS.noteTitle),
        content: clampString(String(n.content || ''), FIELD_LIMITS.noteContent),
        courseId: cId && courseIds.has(cId) ? cId : '',
        examTopicId: typeof n.examTopicId === 'string' && n.examTopicId ? sanitizeId(n.examTopicId) : '',
        linkedTaskIds: Array.isArray(n.linkedTaskIds)
          ? sanitizeStringList(n.linkedTaskIds.map(String), FIELD_LIMITS.maxLinks, 128)
          : [],
        linkedRevisionIds: Array.isArray(n.linkedRevisionIds)
          ? sanitizeStringList(n.linkedRevisionIds.map(String), FIELD_LIMITS.maxLinks, 128)
          : [],
        tags: Array.isArray(n.tags)
          ? sanitizeStringList(n.tags.map(String), FIELD_LIMITS.maxTags, 40)
          : [],
        referenceUrls: Array.isArray(n.referenceUrls)
          ? sanitizeStringList(n.referenceUrls.map(String), FIELD_LIMITS.maxTags, 300)
          : [],
      };
    });

  const weeklyReflections = (d.weeklyReflections as Record<string, unknown>[])
    .filter((w) => isValidDateInput(String(w.weekStart || '')) && w.weekStart)
    .map((w) => ({
      id: sanitizeId(String(w.id || '')),
      ownerId: '',
      weekStart: String(w.weekStart),
      wentWell: clampString(String(w.wentWell || ''), FIELD_LIMITS.reflectionText),
      wasDifficult: clampString(String(w.wasDifficult || ''), FIELD_LIMITS.reflectionText),
      changeNextWeek: clampString(String(w.changeNextWeek || ''), FIELD_LIMITS.reflectionText),
    }));

  const sanitizedData: StudyHQBackup['data'] = {
    preferences,
    calendars,
    semesters,
    courses,
    tasks,
    events,
    exams,
    examTopics,
    revisionItems,
    focusSessions,
    notes,
    weeklyReflections,
  };

  return {
    ok: true,
    preview: {
      version: String(obj.version),
      exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : '',
      counts: {
        calendars: calendars.length,
        semesters: semesters.length,
        courses: courses.length,
        tasks: tasks.length,
        events: events.length,
        exams: exams.length,
        examTopics: examTopics.length,
        revisionItems: revisionItems.length,
        focusSessions: focusSessions.length,
        notes: notes.length,
        weeklyReflections: weeklyReflections.length,
      },
    },
    sanitizedData,
  };
}

/**
 * Merges imported records into an existing workspace using explicit ID deduplication
 * (existing IDs are updated with imported data; non-colliding IDs are appended).
 */
export function mergeWorkspaceData(
  current: StudyWorkspaceData,
  incoming: StudyHQBackup['data'],
  mode: 'replace' | 'merge',
  ownerId: string
): StudyWorkspaceData {
  const mergeById = <T extends { id: string; ownerId: string }>(
    existingList: T[],
    importedList: T[]
  ): T[] => {
    if (mode === 'replace') {
      return importedList.map((item) => ({ ...item, ownerId }));
    }
    const map = new Map<string, T>();
    for (const item of existingList) {
      map.set(item.id, item);
    }
    for (const item of importedList) {
      map.set(item.id, { ...item, ownerId });
    }
    return Array.from(map.values());
  };

  return {
    preferences: {
      ...DEFAULT_PREFERENCES,
      ...incoming.preferences,
      ownerId,
    },
    calendars: mergeById(current.calendars, incoming.calendars || []),
    semesters: mergeById(current.semesters, incoming.semesters),
    courses: mergeById(current.courses, incoming.courses),
    tasks: mergeById(current.tasks, incoming.tasks),
    events: mergeById(current.events, incoming.events),
    exams: mergeById(current.exams, incoming.exams),
    examTopics: mergeById(current.examTopics, incoming.examTopics),
    revisionItems: mergeById(current.revisionItems, incoming.revisionItems),
    focusSessions: mergeById(current.focusSessions, incoming.focusSessions),
    notes: mergeById(current.notes, incoming.notes),
    weeklyReflections: mergeById(current.weeklyReflections, incoming.weeklyReflections),
  };
}
