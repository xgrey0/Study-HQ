import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { DEFAULT_PREFERENCES } from '../lib/backup';
import { createDefaultCalendars } from '../lib/calendarEngine';
import {
  FIELD_LIMITS,
  clampNumber,
  clampString,
  isValidDateInput,
  sanitizeAssistantName,
  sanitizeHexColor,
  sanitizeId,
  sanitizeLanguage,
  sanitizeStringList,
} from '../lib/validation';
import {
  DEFAULT_ASSISTANT_NAME,
  type CalendarEvent,
  type CalendarViewMode,
  type Course,
  type Exam,
  type ExamTopic,
  type FocusSession,
  type Note,
  type RevisionItem,
  type Semester,
  type StudyWorkspaceData,
  type Task,
  type UserCalendar,
  type UserPreferences,
  type WeeklyReflection,
} from '../types/study';
import { OperationType, db, handleFirestoreError } from './firebase';

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

function stripTimestamps<T extends Record<string, unknown>>(
  docId: string,
  raw: Record<string, unknown>
): T & { id: string; createdAt?: string; updatedAt?: string } {
  return {
    ...(raw as T),
    id: docId,
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

export async function ensureUserDocuments(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid);
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'info');
  const prefsRef = doc(db, 'users', uid, 'preferences', 'settings');

  try {
    const [userSnap, privSnap, prefsSnap, calSnap] = await Promise.all([
      getDoc(userRef),
      getDoc(privateRef),
      getDoc(prefsRef),
      getDocs(query(collection(db, 'calendars'), where('ownerId', '==', uid), limit(1))),
    ]);

    if (!userSnap.exists()) {
      await setDoc(userRef, {
        ownerId: uid,
        role: 'student',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        ownerId: uid,
        email: clampString(user.email || 'user@example.com', 254),
        displayName: clampString(user.displayName || '', 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (!prefsSnap.exists()) {
      await setDoc(prefsRef, {
        ...DEFAULT_PREFERENCES,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (calSnap.empty) {
      const defaults = createDefaultCalendars(uid);
      const batch = writeBatch(db);
      for (const cal of defaults) {
        batch.set(doc(db, 'calendars', sanitizeId(cal.id)), {
          ...buildCalendarPayload(uid, cal),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export interface WorkspaceSnapshotCallbacks {
  onSectionUpdate: <K extends keyof StudyWorkspaceData>(
    key: K,
    value: StudyWorkspaceData[K]
  ) => void;
  onError: (err: Error) => void;
}

export function subscribeToWorkspace(
  uid: string,
  callbacks: WorkspaceSnapshotCallbacks
): Unsubscribe {
  const cleanUid = sanitizeId(uid);
  const unsubs: Unsubscribe[] = [];

  // Preferences doc listener
  const prefsPath = `users/${cleanUid}/preferences/settings`;
  unsubs.push(
    onSnapshot(
      doc(db, 'users', cleanUid, 'preferences', 'settings'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          callbacks.onSectionUpdate('preferences', {
            ...DEFAULT_PREFERENCES,
            ...data,
            assistantName: sanitizeAssistantName(data.assistantName, DEFAULT_ASSISTANT_NAME),
            language: sanitizeLanguage(data.language),
            ownerId: cleanUid,
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          } as UserPreferences);
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, prefsPath);
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    )
  );

  const subscribeList = <K extends Exclude<keyof StudyWorkspaceData, 'preferences'>>(
    collectionName: K,
    colPath: string,
    maxLimit = 250
  ) => {
    const q = query(
      collection(db, colPath),
      where('ownerId', '==', cleanUid),
      limit(maxLimit)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) =>
          stripTimestamps(d.id, d.data() as Record<string, unknown>)
        );
        callbacks.onSectionUpdate(collectionName, items as unknown as StudyWorkspaceData[K]);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, colPath);
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    );
    unsubs.push(unsub);
  };

  subscribeList('calendars', 'calendars', 100);
  subscribeList('semesters', 'semesters');
  subscribeList('courses', 'courses');
  subscribeList('tasks', 'tasks');
  subscribeList('events', 'events');
  subscribeList('exams', 'exams');
  subscribeList('examTopics', 'examTopics');
  subscribeList('revisionItems', 'revisionItems');
  subscribeList('focusSessions', 'focusSessions');
  subscribeList('notes', 'notes');
  subscribeList('weeklyReflections', 'weeklyReflections');

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

const VALID_CALENDAR_VIEWS: CalendarViewMode[] = ['day', 'week', 'month', 'year', 'agenda'];

export async function saveUserPreferences(
  uid: string,
  prefs: Omit<UserPreferences, 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  const cleanUid = sanitizeId(uid);
  const path = `users/${cleanUid}/preferences/settings`;
  const ref = doc(db, 'users', cleanUid, 'preferences', 'settings');
  const startHour = clampNumber(prefs.calendarStartHour, 0, 22, 7);
  const endHour = Math.max(startHour + 1, clampNumber(prefs.calendarEndHour, 1, 24, 22));
  const defaultCalendarView = VALID_CALENDAR_VIEWS.includes(
    prefs.defaultCalendarView as CalendarViewMode
  )
    ? (prefs.defaultCalendarView as CalendarViewMode)
    : 'week';

  try {
    const existing = await getDoc(ref);
    const payload = {
      ownerId: cleanUid,
      themeMode: prefs.themeMode,
      accentColor: prefs.accentColor,
      timeFormat: prefs.timeFormat,
      firstDayOfWeek: prefs.firstDayOfWeek,
      focusMinutes: clampNumber(prefs.focusMinutes, 5, 180, 25),
      shortBreakMinutes: clampNumber(prefs.shortBreakMinutes, 1, 60, 5),
      longBreakMinutes: clampNumber(prefs.longBreakMinutes, 5, 90, 15),
      weeklyStudyTargetMinutes: clampNumber(prefs.weeklyStudyTargetMinutes, 60, 6000, 900),
      activeSemesterId: prefs.activeSemesterId ? sanitizeId(prefs.activeSemesterId) : '',
      compactDensity: Boolean(prefs.compactDensity),
      defaultCalendarView,
      calendarStartHour: startHour,
      calendarEndHour: endHour,
      pomodoroCyclesBeforeLongBreak: clampNumber(
        prefs.pomodoroCyclesBeforeLongBreak,
        1,
        12,
        4
      ),
      pomodoroAutoTransition: Boolean(prefs.pomodoroAutoTransition),
      defaultReminderMinutes: clampNumber(prefs.defaultReminderMinutes, -1, 1440, 15),
      browserNotificationsEnabled: Boolean(prefs.browserNotificationsEnabled),
      assistantName: sanitizeAssistantName(prefs.assistantName, DEFAULT_ASSISTANT_NAME),
      language: sanitizeLanguage(prefs.language),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

function buildCalendarPayload(uid: string, item: UserCalendar) {
  return {
    ownerId: uid,
    name: clampString(item.name, FIELD_LIMITS.calendarName) || 'Calendar',
    description: clampString(item.description || '', FIELD_LIMITS.calendarDescription),
    color: item.color,
    customColor: sanitizeHexColor(item.customColor),
    colorStyle: item.colorStyle === 'bold' ? ('bold' as const) : ('tinted' as const),
    visible: item.visible !== false,
    isDefault: Boolean(item.isDefault),
  };
}

function buildSemesterPayload(uid: string, item: Semester) {
  return {
    ownerId: uid,
    name: clampString(item.name, FIELD_LIMITS.semesterName),
    academicYear: clampString(item.academicYear, FIELD_LIMITS.academicYear),
    startDate: item.startDate,
    endDate: item.endDate,
    status: item.status,
  };
}

function buildCoursePayload(uid: string, item: Course) {
  return {
    ownerId: uid,
    semesterId: sanitizeId(item.semesterId),
    name: clampString(item.name, FIELD_LIMITS.courseName),
    code: clampString(item.code, FIELD_LIMITS.courseCode),
    instructor: clampString(item.instructor, FIELD_LIMITS.instructor),
    credits: clampNumber(item.credits, 0, 30, 3),
    description: clampString(item.description, FIELD_LIMITS.courseDescription),
    color: item.color,
    status: item.status,
    targetGrade: clampString(item.targetGrade, FIELD_LIMITS.targetGrade),
    manualProgressOverride: clampNumber(item.manualProgressOverride, 0, 100, 0),
    useManualProgress: Boolean(item.useManualProgress),
    assessments: item.assessments.slice(0, FIELD_LIMITS.maxAssessments),
    materials: item.materials.slice(0, FIELD_LIMITS.maxMaterials),
  };
}

function buildTaskPayload(uid: string, item: Task) {
  return {
    ownerId: uid,
    title: clampString(item.title, FIELD_LIMITS.taskTitle),
    description: clampString(item.description, FIELD_LIMITS.taskDescription),
    courseId: item.courseId ? sanitizeId(item.courseId) : '',
    examId: item.examId ? sanitizeId(item.examId) : '',
    examTopicId: item.examTopicId ? sanitizeId(item.examTopicId) : '',
    category: item.category,
    dueDate: item.dueDate || '',
    dueTime: item.dueTime || '',
    priority: item.priority,
    status: item.status,
    estimatedMinutes: clampNumber(item.estimatedMinutes, 0, 1440, 30),
    actualMinutes: clampNumber(item.actualMinutes, 0, 10000, 0),
    energyRequired: item.energyRequired,
    subtasks: item.subtasks.slice(0, FIELD_LIMITS.maxSubtasks),
    tags: sanitizeStringList(item.tags, FIELD_LIMITS.maxTags, 40),
    recurrence: item.recurrence,
    referenceLink: clampString(item.referenceLink, FIELD_LIMITS.referenceLink),
    notes: clampString(item.notes, FIELD_LIMITS.taskNotes),
    completedAt: clampString(item.completedAt, 40),
    sourcePlanKey: clampString(item.sourcePlanKey, 128),
  };
}

function buildEventPayload(uid: string, item: CalendarEvent) {
  const weekdays = Array.isArray(item.recurrenceWeekdays)
    ? item.recurrenceWeekdays
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
        .slice(0, 7)
    : [];
  const excludedDates = Array.isArray(item.excludedDates)
    ? item.excludedDates
        .filter((d) => typeof d === 'string' && isValidDateInput(d) && Boolean(d))
        .slice(0, FIELD_LIMITS.maxExcludedDates)
    : [];

  return {
    ownerId: uid,
    title: clampString(item.title, FIELD_LIMITS.eventTitle),
    date: item.date,
    endDate: item.endDate && isValidDateInput(item.endDate) ? item.endDate : '',
    startTime: item.startTime || '',
    endTime: item.endTime || '',
    allDay: Boolean(item.allDay),
    eventType: item.eventType,
    calendarId: item.calendarId ? sanitizeId(item.calendarId) : '',
    color: item.color || '',
    courseId: item.courseId ? sanitizeId(item.courseId) : '',
    linkedTaskId: item.linkedTaskId ? sanitizeId(item.linkedTaskId) : '',
    location: clampString(item.location, FIELD_LIMITS.eventLocation),
    notes: clampString(item.notes, FIELD_LIMITS.eventNotes),
    reminderMinutes: clampNumber(item.reminderMinutes, -1, 1440, 15),
    recurrence: item.recurrence,
    recurrenceUntil: item.recurrenceUntil || '',
    recurrenceInterval: clampNumber(item.recurrenceInterval, 1, 52, 1),
    recurrenceWeekdays: weekdays,
    excludedDates,
  };
}

function buildExamPayload(uid: string, item: Exam) {
  return {
    ownerId: uid,
    name: clampString(item.name, FIELD_LIMITS.examName),
    courseId: sanitizeId(item.courseId),
    date: item.date,
    time: item.time || '',
    examType: item.examType,
    totalMarks: clampNumber(item.totalMarks, 0, 1000, 100),
    targetMarks: clampNumber(item.targetMarks, 0, 1000, 85),
    notes: clampString(item.notes, FIELD_LIMITS.examNotes),
    status: item.status,
  };
}

function buildExamTopicPayload(uid: string, item: ExamTopic) {
  return {
    ownerId: uid,
    examId: sanitizeId(item.examId),
    courseId: sanitizeId(item.courseId),
    name: clampString(item.name, FIELD_LIMITS.topicName),
    description: clampString(item.description, FIELD_LIMITS.topicDescription),
    status: item.status,
    difficulty: item.difficulty,
    estimatedMinutes: clampNumber(item.estimatedMinutes, 0, 1440, 45),
    actualMinutes: clampNumber(item.actualMinutes, 0, 10000, 0),
    notes: clampString(item.notes, FIELD_LIMITS.topicNotes),
  };
}

function buildRevisionPayload(uid: string, item: RevisionItem) {
  return {
    ownerId: uid,
    title: clampString(item.title, FIELD_LIMITS.revisionTitle),
    prompt: clampString(item.prompt, FIELD_LIMITS.revisionPrompt),
    answerNotes: clampString(item.answerNotes, FIELD_LIMITS.revisionNotes),
    courseId: sanitizeId(item.courseId),
    examId: item.examId ? sanitizeId(item.examId) : '',
    examTopicId: item.examTopicId ? sanitizeId(item.examTopicId) : '',
    lastReviewedDate: item.lastReviewedDate || '',
    nextReviewDate: item.nextReviewDate,
    reviewCount: clampNumber(item.reviewCount, 0, 10000, 0),
    intervalDays: clampNumber(item.intervalDays, 0, 3650, 0),
    easeFactor: clampNumber(item.easeFactor, 1.3, 4.0, 2.5),
    difficultCount: clampNumber(item.difficultCount, 0, 10000, 0),
    confidenceRating: item.confidenceRating,
    history: item.history.slice(-100),
  };
}

function buildFocusSessionPayload(uid: string, item: FocusSession) {
  return {
    ownerId: uid,
    startTime: clampString(item.startTime, 40),
    endTime: clampString(item.endTime, 40),
    localDate: item.localDate,
    durationMinutes: clampNumber(item.durationMinutes, 1, 600, 25),
    courseId: item.courseId ? sanitizeId(item.courseId) : '',
    taskId: item.taskId ? sanitizeId(item.taskId) : '',
    examTopicId: item.examTopicId ? sanitizeId(item.examTopicId) : '',
    sessionType: item.sessionType,
    ...(item.timerMode ? { timerMode: item.timerMode } : {}),
    notes: clampString(item.notes, FIELD_LIMITS.sessionNotes),
  };
}

function buildNotePayload(uid: string, item: Note) {
  return {
    ownerId: uid,
    title: clampString(item.title, FIELD_LIMITS.noteTitle),
    content: clampString(item.content, FIELD_LIMITS.noteContent),
    courseId: item.courseId ? sanitizeId(item.courseId) : '',
    examTopicId: item.examTopicId ? sanitizeId(item.examTopicId) : '',
    linkedTaskIds: sanitizeStringList(item.linkedTaskIds, FIELD_LIMITS.maxLinks, 128),
    linkedRevisionIds: sanitizeStringList(item.linkedRevisionIds, FIELD_LIMITS.maxLinks, 128),
    tags: sanitizeStringList(item.tags, FIELD_LIMITS.maxTags, 40),
    referenceUrls: sanitizeStringList(item.referenceUrls, FIELD_LIMITS.maxTags, 300),
  };
}

function buildReflectionPayload(uid: string, item: WeeklyReflection) {
  return {
    ownerId: uid,
    weekStart: item.weekStart,
    wentWell: clampString(item.wentWell, FIELD_LIMITS.reflectionText),
    wasDifficult: clampString(item.wasDifficult, FIELD_LIMITS.reflectionText),
    changeNextWeek: clampString(item.changeNextWeek, FIELD_LIMITS.reflectionText),
  };
}

async function upsertDoc(
  colName: string,
  id: string,
  payload: Record<string, unknown>,
  isNew?: boolean
): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `${colName}/${cleanId}`;
  const ref = doc(db, colName, cleanId);
  try {
    if (isNew) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

async function removeDoc(colName: string, id: string): Promise<void> {
  const cleanId = sanitizeId(id);
  const path = `${colName}/${cleanId}`;
  try {
    await deleteDoc(doc(db, colName, cleanId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export const firestoreRepo = {
  saveCalendar: (uid: string, item: UserCalendar, isNew?: boolean) =>
    upsertDoc('calendars', item.id, buildCalendarPayload(uid, item), isNew),
  deleteCalendar: (id: string) => removeDoc('calendars', id),

  async setDefaultCalendar(
    uid: string,
    targetCalendarId: string,
    calendars: UserCalendar[]
  ): Promise<void> {
    const cleanUid = sanitizeId(uid);
    const cleanTarget = sanitizeId(targetCalendarId);
    const batch = writeBatch(db);
    for (const cal of calendars) {
      const cleanCalId = sanitizeId(cal.id);
      const shouldBeDefault = cleanCalId === cleanTarget;
      if (Boolean(cal.isDefault) !== shouldBeDefault) {
        batch.update(doc(db, 'calendars', cleanCalId), {
          ...buildCalendarPayload(cleanUid, { ...cal, isDefault: shouldBeDefault }),
          updatedAt: serverTimestamp(),
        });
      }
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `calendars/${cleanTarget}`);
    }
  },

  async restoreAllCalendarsVisibility(uid: string, calendars: UserCalendar[]): Promise<void> {
    const cleanUid = sanitizeId(uid);
    const batch = writeBatch(db);
    let hasChanges = false;
    for (const cal of calendars) {
      if (!cal.visible) {
        hasChanges = true;
        batch.update(doc(db, 'calendars', sanitizeId(cal.id)), {
          ...buildCalendarPayload(cleanUid, { ...cal, visible: true }),
          updatedAt: serverTimestamp(),
        });
      }
    }
    if (!hasChanges) return;
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'calendars/restore-visibility');
    }
  },

  saveSemester: (uid: string, item: Semester, isNew?: boolean) =>
    upsertDoc('semesters', item.id, buildSemesterPayload(uid, item), isNew),
  deleteSemester: (id: string) => removeDoc('semesters', id),

  saveCourse: (uid: string, item: Course, isNew?: boolean) =>
    upsertDoc('courses', item.id, buildCoursePayload(uid, item), isNew),
  deleteCourse: (id: string) => removeDoc('courses', id),

  saveTask: (uid: string, item: Task, isNew?: boolean) =>
    upsertDoc('tasks', item.id, buildTaskPayload(uid, item), isNew),
  deleteTask: (id: string) => removeDoc('tasks', id),

  saveEvent: (uid: string, item: CalendarEvent, isNew?: boolean) =>
    upsertDoc('events', item.id, buildEventPayload(uid, item), isNew),
  deleteEvent: (id: string) => removeDoc('events', id),

  saveExam: (uid: string, item: Exam, isNew?: boolean) =>
    upsertDoc('exams', item.id, buildExamPayload(uid, item), isNew),
  deleteExam: (id: string) => removeDoc('exams', id),

  saveExamTopic: (uid: string, item: ExamTopic, isNew?: boolean) =>
    upsertDoc('examTopics', item.id, buildExamTopicPayload(uid, item), isNew),
  deleteExamTopic: (id: string) => removeDoc('examTopics', id),

  saveRevisionItem: (uid: string, item: RevisionItem, isNew?: boolean) =>
    upsertDoc('revisionItems', item.id, buildRevisionPayload(uid, item), isNew),
  deleteRevisionItem: (id: string) => removeDoc('revisionItems', id),

  saveFocusSession: (uid: string, item: FocusSession, isNew?: boolean) =>
    upsertDoc('focusSessions', item.id, buildFocusSessionPayload(uid, item), isNew),
  deleteFocusSession: (id: string) => removeDoc('focusSessions', id),

  saveNote: (uid: string, item: Note, isNew?: boolean) =>
    upsertDoc('notes', item.id, buildNotePayload(uid, item), isNew),
  deleteNote: (id: string) => removeDoc('notes', id),

  saveWeeklyReflection: (uid: string, item: WeeklyReflection, isNew?: boolean) =>
    upsertDoc('weeklyReflections', item.id, buildReflectionPayload(uid, item), isNew),

  async bulkDeleteTasks(taskIds: string[]): Promise<void> {
    const batch = writeBatch(db);
    for (const id of taskIds) {
      batch.delete(doc(db, 'tasks', sanitizeId(id)));
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'tasks/bulk');
    }
  },

  async bulkCompleteTasks(tasks: Task[], uid: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const batch = writeBatch(db);
    for (const task of tasks) {
      batch.update(doc(db, 'tasks', sanitizeId(task.id)), {
        ...buildTaskPayload(uid, { ...task, status: 'completed', completedAt: nowIso }),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, 'tasks/bulk');
    }
  },

  /**
   * Synchronizes an imported or merged workspace cleanly to Firestore using ordered batches
   * so parent docs (semesters -> courses -> exams -> topics) satisfy existsAfter() rules.
   */
  async syncWorkspaceSnapshot(
    uid: string,
    target: StudyWorkspaceData,
    previous: StudyWorkspaceData,
    mode: 'replace' | 'merge'
  ): Promise<void> {
    const cleanUid = sanitizeId(uid);
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    if (mode === 'replace') {
      const targetIds = {
        calendars: new Set(target.calendars.map((x) => x.id)),
        semesters: new Set(target.semesters.map((x) => x.id)),
        courses: new Set(target.courses.map((x) => x.id)),
        tasks: new Set(target.tasks.map((x) => x.id)),
        events: new Set(target.events.map((x) => x.id)),
        exams: new Set(target.exams.map((x) => x.id)),
        examTopics: new Set(target.examTopics.map((x) => x.id)),
        revisionItems: new Set(target.revisionItems.map((x) => x.id)),
        focusSessions: new Set(target.focusSessions.map((x) => x.id)),
        notes: new Set(target.notes.map((x) => x.id)),
        weeklyReflections: new Set(target.weeklyReflections.map((x) => x.id)),
      };
      const queueDeletes = (col: string, list: Array<{ id: string }>, keep: Set<string>) => {
        for (const row of list) {
          if (!keep.has(row.id)) {
            ops.push((b) => b.delete(doc(db, col, sanitizeId(row.id))));
          }
        }
      };
      queueDeletes('examTopics', previous.examTopics, targetIds.examTopics);
      queueDeletes('exams', previous.exams, targetIds.exams);
      queueDeletes('tasks', previous.tasks, targetIds.tasks);
      queueDeletes('events', previous.events, targetIds.events);
      queueDeletes('revisionItems', previous.revisionItems, targetIds.revisionItems);
      queueDeletes('focusSessions', previous.focusSessions, targetIds.focusSessions);
      queueDeletes('notes', previous.notes, targetIds.notes);
      queueDeletes('weeklyReflections', previous.weeklyReflections, targetIds.weeklyReflections);
      queueDeletes('courses', previous.courses, targetIds.courses);
      queueDeletes('semesters', previous.semesters, targetIds.semesters);
      queueDeletes('calendars', previous.calendars, targetIds.calendars);
    }

    const existingIdMaps = {
      calendars: new Set(previous.calendars.map((x) => x.id)),
      semesters: new Set(previous.semesters.map((x) => x.id)),
      courses: new Set(previous.courses.map((x) => x.id)),
      tasks: new Set(previous.tasks.map((x) => x.id)),
      events: new Set(previous.events.map((x) => x.id)),
      exams: new Set(previous.exams.map((x) => x.id)),
      examTopics: new Set(previous.examTopics.map((x) => x.id)),
      revisionItems: new Set(previous.revisionItems.map((x) => x.id)),
      focusSessions: new Set(previous.focusSessions.map((x) => x.id)),
      notes: new Set(previous.notes.map((x) => x.id)),
      weeklyReflections: new Set(previous.weeklyReflections.map((x) => x.id)),
    };

    const queueUpserts = <T extends { id: string }>(
      col: string,
      list: T[],
      existingIds: Set<string>,
      buildFn: (u: string, item: T) => Record<string, unknown>
    ) => {
      for (const item of list) {
        const cleanId = sanitizeId(item.id);
        const payload = buildFn(cleanUid, item);
        if (existingIds.has(cleanId)) {
          ops.push((b) => b.update(doc(db, col, cleanId), { ...payload, updatedAt: serverTimestamp() }));
        } else {
          ops.push((b) =>
            b.set(doc(db, col, cleanId), {
              ...payload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
    };

    // Order matters for existsAfter() rules when writing in batches
    queueUpserts('calendars', target.calendars, existingIdMaps.calendars, buildCalendarPayload);
    queueUpserts('semesters', target.semesters, existingIdMaps.semesters, buildSemesterPayload);
    queueUpserts('courses', target.courses, existingIdMaps.courses, buildCoursePayload);
    queueUpserts('exams', target.exams, existingIdMaps.exams, buildExamPayload);
    queueUpserts('examTopics', target.examTopics, existingIdMaps.examTopics, buildExamTopicPayload);
    queueUpserts('tasks', target.tasks, existingIdMaps.tasks, buildTaskPayload);
    queueUpserts('events', target.events, existingIdMaps.events, buildEventPayload);
    queueUpserts('revisionItems', target.revisionItems, existingIdMaps.revisionItems, buildRevisionPayload);
    queueUpserts('focusSessions', target.focusSessions, existingIdMaps.focusSessions, buildFocusSessionPayload);
    queueUpserts('notes', target.notes, existingIdMaps.notes, buildNotePayload);
    queueUpserts('weeklyReflections', target.weeklyReflections, existingIdMaps.weeklyReflections, buildReflectionPayload);

    try {
      const chunkSize = 350;
      for (let i = 0; i < ops.length; i += chunkSize) {
        const batch = writeBatch(db);
        const slice = ops.slice(i, i + chunkSize);
        for (const fn of slice) fn(batch);
        await batch.commit();
      }
      await saveUserPreferences(cleanUid, target.preferences);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'workspace/backup-restore');
    }
  },
};
