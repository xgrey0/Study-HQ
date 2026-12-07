import type {
  ActionExecutionResult,
  ProposedActionItem,
  ProposedSessionDraft,
} from '../../src/types/ai.ts';
import type {
  CalendarEvent,
  CalendarEventType,
  CalendarViewMode,
  Course,
  EnergyLevel,
  PriorityLevel,
  Task,
  TaskCategory,
  TaskStatus,
  UserCalendar,
} from '../../src/types/study.ts';
import type { VerifiedUserContext } from '../auth.ts';
import type { WorkspaceStore } from '../firestoreUserClient.ts';
import {
  clampNum,
  clampStr,
  isProtectedFixedEvent,
  isValidDateStr,
  isValidTimeStr,
  newAiRecordId,
  resolveStudyCalendarId,
  timeToMinutes,
} from './academicLogic.ts';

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

function normalizeTaskDoc(
  uid: string,
  payload: Record<string, unknown>,
  validCourses: Set<string>
): Record<string, unknown> {
  const title = clampStr(payload.title, 200);
  if (!title) throw new Error('Task title is required.');

  const dueDate = clampStr(payload.dueDate, 10);
  if (dueDate && !isValidDateStr(dueDate)) throw new Error('Invalid task dueDate format.');

  const dueTime = clampStr(payload.dueTime, 5);
  if (dueTime && !isValidTimeStr(dueTime)) throw new Error('Invalid task dueTime format.');

  const rawCourseId = clampStr(payload.courseId, 128);
  const courseId = rawCourseId && validCourses.has(rawCourseId) ? rawCourseId : '';

  const category = VALID_TASK_CATEGORIES.has(payload.category as TaskCategory)
    ? (payload.category as TaskCategory)
    : 'assignment';
  const priority = VALID_PRIORITIES.has(payload.priority as PriorityLevel)
    ? (payload.priority as PriorityLevel)
    : 'medium';
  const status = VALID_STATUSES.has(payload.status as TaskStatus)
    ? (payload.status as TaskStatus)
    : 'not_started';
  const energyRequired = VALID_ENERGY.has(payload.energyRequired as EnergyLevel)
    ? (payload.energyRequired as EnergyLevel)
    : 'medium';

  return {
    ownerId: uid,
    title,
    description: clampStr(payload.description, 3000),
    courseId,
    examId: '',
    examTopicId: '',
    category,
    dueDate,
    dueTime,
    priority,
    status,
    estimatedMinutes: clampNum(payload.estimatedMinutes, 0, 1440, 45),
    actualMinutes: 0,
    energyRequired,
    subtasks: [],
    tags: [],
    recurrence: 'none',
    referenceLink: '',
    notes: clampStr(payload.notes, 2000),
    completedAt: status === 'completed' ? new Date().toISOString() : '',
    sourcePlanKey: '',
  };
}

function normalizeEventDoc(
  uid: string,
  payload: Record<string, unknown>,
  calendars: UserCalendar[],
  validCourses: Set<string>
): Record<string, unknown> {
  const title = clampStr(payload.title, 160);
  if (!title) throw new Error('Event title is required.');

  const date = clampStr(payload.date, 10);
  if (!isValidDateStr(date)) throw new Error('Event date must be YYYY-MM-DD.');

  const startTime = clampStr(payload.startTime, 5);
  const endTime = clampStr(payload.endTime, 5);
  const allDay = Boolean(payload.allDay) || (!startTime && !endTime);

  if (!allDay) {
    if (!isValidTimeStr(startTime) || !isValidTimeStr(endTime)) {
      throw new Error('Start and end times must be HH:MM.');
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      throw new Error('Event end time must be after start time.');
    }
  }

  const eventType = VALID_EVENT_TYPES.has(payload.eventType as CalendarEventType)
    ? (payload.eventType as CalendarEventType)
    : 'study_session';
  const rawCourseId = clampStr(payload.courseId, 128);
  const courseId = rawCourseId && validCourses.has(rawCourseId) ? rawCourseId : '';
  const calendarId = resolveStudyCalendarId(calendars, clampStr(payload.calendarId, 128));

  return {
    ownerId: uid,
    title,
    date,
    endDate: '',
    startTime: allDay ? '' : startTime,
    endTime: allDay ? '' : endTime,
    allDay,
    eventType,
    calendarId,
    color: '',
    courseId,
    linkedTaskId: clampStr(payload.linkedTaskId, 128),
    location: clampStr(payload.location, 300),
    notes: clampStr(payload.notes, 2000),
    reminderMinutes: 15,
    recurrence: 'none',
    recurrenceUntil: '',
    recurrenceInterval: 1,
    recurrenceWeekdays: [],
    excludedDates: [],
  };
}

export async function executeConfirmedProposals(params: {
  user: VerifiedUserContext;
  store: WorkspaceStore;
  proposals: ProposedActionItem[];
}): Promise<ActionExecutionResult[]> {
  const { user, store, proposals } = params;
  const [courses, calendars] = await Promise.all([
    store.listCollection<Course>('courses', 250),
    store.listCollection<UserCalendar>('calendars', 100),
  ]);
  const validCourseIds = new Set(courses.map((c) => c.id));

  const results: ActionExecutionResult[] = [];

  for (const proposal of proposals.slice(0, 12)) {
    const payload = proposal.payload || {};

    try {
      switch (proposal.kind) {
        case 'create_task': {
          const docId = newAiRecordId('tsk');
          const taskFields = normalizeTaskDoc(user.uid, payload, validCourseIds);
          await store.createDocument('tasks', docId, taskFields);
          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: String(taskFields.title),
            ok: true,
            message: `Created task "${String(taskFields.title)}".`,
            createdIds: [docId],
          });
          break;
        }

        case 'update_task': {
          const taskId = clampStr(payload.taskId, 128);
          if (!taskId) throw new Error('Missing taskId.');
          const existing = await store.getDocument<Task>('tasks', taskId);
          if (!existing || existing.ownerId !== user.uid) {
            throw new Error('Task not found or not owned by your account.');
          }
          const nextDueDate =
            typeof payload.dueDate === 'string'
              ? clampStr(payload.dueDate, 10)
              : existing.dueDate;
          if (nextDueDate && !isValidDateStr(nextDueDate)) {
            throw new Error('Invalid dueDate.');
          }
          const nextDueTime =
            typeof payload.dueTime === 'string'
              ? clampStr(payload.dueTime, 5)
              : existing.dueTime;
          if (nextDueTime && !isValidTimeStr(nextDueTime)) {
            throw new Error('Invalid dueTime.');
          }
          const nextStatus = VALID_STATUSES.has(payload.status as TaskStatus)
            ? (payload.status as TaskStatus)
            : existing.status;

          const updatedFields: Record<string, unknown> = {
            title: clampStr(payload.title, 200) || existing.title,
            description:
              typeof payload.description === 'string'
                ? clampStr(payload.description, 3000)
                : existing.description,
            courseId:
              typeof payload.courseId === 'string' && validCourseIds.has(payload.courseId)
                ? payload.courseId
                : existing.courseId,
            examId: existing.examId,
            examTopicId: existing.examTopicId,
            category: VALID_TASK_CATEGORIES.has(payload.category as TaskCategory)
              ? payload.category
              : existing.category,
            dueDate: nextDueDate,
            dueTime: nextDueTime,
            priority: VALID_PRIORITIES.has(payload.priority as PriorityLevel)
              ? payload.priority
              : existing.priority,
            status: nextStatus,
            estimatedMinutes:
              payload.estimatedMinutes !== undefined
                ? clampNum(payload.estimatedMinutes, 0, 1440, existing.estimatedMinutes)
                : existing.estimatedMinutes,
            actualMinutes: existing.actualMinutes,
            energyRequired: VALID_ENERGY.has(payload.energyRequired as EnergyLevel)
              ? payload.energyRequired
              : existing.energyRequired,
            subtasks: existing.subtasks || [],
            tags: existing.tags || [],
            recurrence: existing.recurrence,
            referenceLink: existing.referenceLink,
            notes:
              typeof payload.notes === 'string' ? clampStr(payload.notes, 2000) : existing.notes,
            completedAt:
              nextStatus === 'completed'
                ? existing.completedAt || new Date().toISOString()
                : '',
            sourcePlanKey: existing.sourcePlanKey || '',
          };

          await store.updateDocument('tasks', existing.id, updatedFields);
          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: String(updatedFields.title),
            ok: true,
            message: `Updated task "${String(updatedFields.title)}".`,
            updatedIds: [existing.id],
          });
          break;
        }

        case 'mark_task_completed': {
          const taskId = clampStr(payload.taskId, 128);
          const existing = await store.getDocument<Task>('tasks', taskId);
          if (!existing || existing.ownerId !== user.uid) {
            throw new Error('Task not found or not owned by your account.');
          }
          const completed = payload.completed !== false;
          await store.updateDocument('tasks', existing.id, {
            status: completed ? 'completed' : 'in_progress',
            completedAt: completed ? new Date().toISOString() : '',
          });
          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: existing.title,
            ok: true,
            message: completed
              ? `Marked "${existing.title}" as completed.`
              : `Reopened "${existing.title}".`,
            updatedIds: [existing.id],
          });
          break;
        }

        case 'create_calendar_event': {
          const docId = newAiRecordId('evt');
          const eventFields = normalizeEventDoc(user.uid, payload, calendars, validCourseIds);
          await store.createDocument('events', docId, eventFields);
          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: String(eventFields.title),
            ok: true,
            message: `Added "${String(eventFields.title)}" to calendar (${String(eventFields.date)} ${String(eventFields.startTime)}–${String(eventFields.endTime)}).`,
            createdIds: [docId],
          });
          break;
        }

        case 'update_calendar_event':
        case 'reschedule_calendar_event': {
          const eventId = clampStr(payload.eventId, 128);
          const existing = await store.getDocument<CalendarEvent>('events', eventId);
          if (!existing || existing.ownerId !== user.uid) {
            throw new Error('Calendar event not found or not owned by your account.');
          }
          if (isProtectedFixedEvent(existing) && payload.allowModifyProtectedEvent !== true) {
            throw new Error(
              `"${existing.title}" is a protected ${existing.eventType} event and cannot be modified without explicit confirmation.`
            );
          }
          const nextDate =
            typeof payload.date === 'string' && payload.date
              ? clampStr(payload.date, 10)
              : existing.date;
          if (!isValidDateStr(nextDate)) throw new Error('Invalid event date.');

          const nextStart =
            typeof payload.startTime === 'string' && payload.startTime
              ? clampStr(payload.startTime, 5)
              : existing.startTime;
          const nextEnd =
            typeof payload.endTime === 'string' && payload.endTime
              ? clampStr(payload.endTime, 5)
              : existing.endTime;

          if (!existing.allDay) {
            if (!isValidTimeStr(nextStart) || !isValidTimeStr(nextEnd)) {
              throw new Error('Invalid HH:MM time.');
            }
            if (timeToMinutes(nextEnd) <= timeToMinutes(nextStart)) {
              throw new Error('Event endTime must be after startTime.');
            }
          }

          if (proposal.kind === 'reschedule_calendar_event') {
            await store.updateDocument('events', existing.id, {
              date: nextDate,
              endDate: '',
              startTime: nextStart,
              endTime: nextEnd,
              allDay: Boolean(existing.allDay),
            });
          } else {
            await store.updateDocument('events', existing.id, {
              title: clampStr(payload.title, 160) || existing.title,
              date: nextDate,
              endDate: existing.endDate || '',
              startTime: nextStart,
              endTime: nextEnd,
              allDay: Boolean(existing.allDay),
              eventType: existing.eventType,
              calendarId: existing.calendarId || '',
              color: existing.color || '',
              courseId: existing.courseId || '',
              linkedTaskId: existing.linkedTaskId || '',
              location:
                typeof payload.location === 'string'
                  ? clampStr(payload.location, 300)
                  : existing.location,
              notes:
                typeof payload.notes === 'string'
                  ? clampStr(payload.notes, 2000)
                  : existing.notes,
              reminderMinutes: existing.reminderMinutes ?? 15,
              recurrence: existing.recurrence,
              recurrenceUntil: existing.recurrenceUntil || '',
              recurrenceInterval: existing.recurrenceInterval ?? 1,
              recurrenceWeekdays: existing.recurrenceWeekdays || [],
              excludedDates: existing.excludedDates || [],
            });
          }

          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: existing.title,
            ok: true,
            message: `Updated "${existing.title}" on ${nextDate} (${nextStart}–${nextEnd}).`,
            updatedIds: [existing.id],
          });
          break;
        }

        case 'create_study_plan':
        case 'create_multiple_study_sessions': {
          const rawSessions = Array.isArray(payload.sessions)
            ? (payload.sessions as ProposedSessionDraft[])
            : [];
          const selected = rawSessions.filter((s) => s && s.included !== false);
          if (selected.length === 0) {
            throw new Error('No sessions were selected to schedule.');
          }

          const createdIds: string[] = [];
          const errors: string[] = [];

          for (const sess of selected.slice(0, 15)) {
            try {
              const docId = newAiRecordId('evt');
              const eventFields = normalizeEventDoc(
                user.uid,
                {
                  title: sess.title,
                  date: sess.date,
                  startTime: sess.startTime,
                  endTime: sess.endTime,
                  eventType: sess.eventType || 'study_session',
                  calendarId: sess.calendarId,
                  courseId: sess.courseId,
                  linkedTaskId: sess.linkedTaskId,
                  location: sess.location,
                  notes: sess.notes,
                },
                calendars,
                validCourseIds
              );
              await store.createDocument('events', docId, eventFields);
              createdIds.push(docId);
            } catch (err) {
              errors.push(
                `${sess.title || 'Session'}: ${err instanceof Error ? err.message : String(err)}`
              );
            }
          }

          if (createdIds.length === 0) {
            throw new Error(errors.join('; ') || 'Failed to schedule any study sessions.');
          }

          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: proposal.title,
            ok: errors.length === 0,
            message:
              errors.length === 0
                ? `Scheduled ${createdIds.length} study session${createdIds.length === 1 ? '' : 's'} on your calendar.`
                : `Scheduled ${createdIds.length} session(s), but ${errors.length} failed: ${errors.join('; ')}`,
            createdIds,
          });
          break;
        }

        case 'update_study_preferences': {
          const patch: Record<string, unknown> = {};
          if (payload.focusMinutes !== undefined) {
            patch.focusMinutes = clampNum(payload.focusMinutes, 5, 180, 25);
          }
          if (payload.shortBreakMinutes !== undefined) {
            patch.shortBreakMinutes = clampNum(payload.shortBreakMinutes, 1, 60, 5);
          }
          if (payload.longBreakMinutes !== undefined) {
            patch.longBreakMinutes = clampNum(payload.longBreakMinutes, 5, 90, 15);
          }
          if (payload.weeklyStudyTargetMinutes !== undefined) {
            patch.weeklyStudyTargetMinutes = clampNum(
              payload.weeklyStudyTargetMinutes,
              60,
              6000,
              900
            );
          }
          if (payload.calendarStartHour !== undefined) {
            patch.calendarStartHour = clampNum(payload.calendarStartHour, 0, 22, 7);
          }
          if (payload.calendarEndHour !== undefined) {
            patch.calendarEndHour = clampNum(payload.calendarEndHour, 1, 24, 22);
          }
          if (
            typeof payload.defaultCalendarView === 'string' &&
            VALID_CAL_VIEWS.has(payload.defaultCalendarView as CalendarViewMode)
          ) {
            patch.defaultCalendarView = payload.defaultCalendarView;
          }
          if (payload.defaultReminderMinutes !== undefined) {
            patch.defaultReminderMinutes = clampNum(payload.defaultReminderMinutes, -1, 1440, 15);
          }

          if (Object.keys(patch).length === 0) {
            throw new Error('No valid preferences fields to update.');
          }
          await store.updatePreferences(patch);
          results.push({
            proposalId: proposal.id,
            kind: proposal.kind,
            title: proposal.title,
            ok: true,
            message: 'Updated your Study HQ preferences.',
          });
          break;
        }

        default:
          throw new Error(`Unsupported action kind "${String(proposal.kind)}".`);
      }
    } catch (err) {
      results.push({
        proposalId: proposal.id,
        kind: proposal.kind,
        title: proposal.title,
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return results;
}
