import type {
  CalendarEvent,
  CalendarEventType,
  Exam,
  ExamTopic,
  FocusSession,
  Task,
  UserCalendar,
  UserPreferences,
} from '../../src/types/study.ts';

export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^\d{2}:\d{2}$/;
export const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

export const PROTECTED_FIXED_EVENT_TYPES: ReadonlySet<CalendarEventType> = new Set([
  'class',
  'exam',
  'deadline',
  'personal',
]);

export function isProtectedFixedEvent(event: Pick<CalendarEvent, 'eventType'>): boolean {
  return PROTECTED_FIXED_EVENT_TYPES.has(event.eventType);
}

export function isValidDateStr(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTimeStr(value: string): boolean {
  if (!TIME_PATTERN.test(value)) return false;
  const [h, m] = value.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function toDateStr(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDaysStr(dateStr: string, days: number): string {
  const dt = parseDateStr(dateStr);
  dt.setDate(dt.getDate() + days);
  return toDateStr(dt);
}

export function diffDaysStr(fromDateStr: string, toDateStrVal: string): number {
  const from = parseDateStr(fromDateStr);
  const to = parseDateStr(toDateStrVal);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function addMonthsStr(dateStr: string, months: number): string {
  const base = parseDateStr(dateStr);
  const origDay = base.getDate();
  const targetMonthIndex = base.getMonth() + months;
  const targetYear = base.getFullYear() + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(origDay, daysInTargetMonth);
  return toDateStr(new Date(targetYear, normalizedMonth, clampedDay, 12, 0, 0, 0));
}

export function timeToMinutes(hhmm: string): number {
  if (!hhmm || !hhmm.includes(':')) return 0;
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(1440, h * 60 + m));
}

export function minutesToTime(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMins)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeRecId(id: string): string {
  const cleaned = id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `ai_${Date.now()}`;
}

export function newAiRecordId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return sanitizeRecId(`${prefix}_${Date.now().toString(36)}_${rand}`);
}

export interface ExpandedEventSegment {
  eventId: string;
  event: CalendarEvent;
  occurrenceDate: string;
  displayDate: string;
  isAllDay: boolean;
  startMinutes: number;
  endMinutes: number;
  startTimeLabel: string;
  endTimeLabel: string;
}

function expandOccurrenceDates(
  event: CalendarEvent,
  searchStart: string,
  searchEnd: string
): string[] {
  if (!event.date) return [];
  const excluded = new Set(event.excludedDates || []);
  const hardLimit =
    event.recurrenceUntil && event.recurrenceUntil < searchEnd ? event.recurrenceUntil : searchEnd;
  if (event.date > hardLimit) return [];

  const out: string[] = [];
  const seen = new Set<string>();
  const push = (d: string) => {
    if (d < searchStart || d > hardLimit) return;
    if (excluded.has(d) || seen.has(d)) return;
    seen.add(d);
    out.push(d);
  };

  if (event.recurrence === 'none') {
    push(event.date);
    return out;
  }

  if (
    event.recurrence === 'daily' ||
    event.recurrence === 'weekly' ||
    event.recurrence === 'biweekly'
  ) {
    const stepDays =
      event.recurrence === 'daily' ? 1 : event.recurrence === 'weekly' ? 7 : 14;
    let cursor = event.date;
    if (cursor < searchStart) {
      const gap = diffDaysStr(cursor, searchStart);
      const jumps = Math.floor(gap / stepDays);
      if (jumps > 0) cursor = addDaysStr(cursor, jumps * stepDays);
      while (cursor < searchStart) cursor = addDaysStr(cursor, stepDays);
    }
    let guard = 0;
    while (cursor <= hardLimit && guard < 500) {
      guard += 1;
      push(cursor);
      cursor = addDaysStr(cursor, stepDays);
    }
    return out;
  }

  if (event.recurrence === 'monthly') {
    let offset = 0;
    let guard = 0;
    while (guard < 240) {
      guard += 1;
      const candidate = addMonthsStr(event.date, offset);
      if (candidate > hardLimit) break;
      push(candidate);
      offset += 1;
    }
    return out;
  }

  // custom repeat
  const intervalWeeks = clampNum(event.recurrenceInterval, 1, 52, 1);
  const baseDate = parseDateStr(event.date);
  const weekdays =
    event.recurrenceWeekdays && event.recurrenceWeekdays.length > 0
      ? new Set(event.recurrenceWeekdays)
      : new Set([baseDate.getDay()]);
  const baseSunday = addDaysStr(event.date, -baseDate.getDay());
  const startCursor = searchStart > event.date ? searchStart : event.date;
  let weekOffset = 0;
  if (startCursor > event.date) {
    const daysSinceSun = diffDaysStr(baseSunday, startCursor);
    weekOffset = Math.max(0, Math.floor(daysSinceSun / (7 * intervalWeeks)) * intervalWeeks);
  }
  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const weekStart = addDaysStr(baseSunday, weekOffset * 7);
    if (weekStart > hardLimit) break;
    for (let dow = 0; dow < 7; dow++) {
      if (!weekdays.has(dow)) continue;
      const d = addDaysStr(weekStart, dow);
      if (d < event.date) continue;
      if (d > hardLimit) break;
      push(d);
    }
    weekOffset += intervalWeeks;
  }
  return out;
}

export function expandEventsForWindow(
  events: CalendarEvent[],
  rangeStart: string,
  rangeEnd: string
): ExpandedEventSegment[] {
  const segments: ExpandedEventSegment[] = [];
  const lookbackStart = addDaysStr(rangeStart, -7);

  for (const event of events) {
    if (!event.date) continue;
    const isAllDay = Boolean(event.allDay) || (!event.startTime && !event.endTime);
    const startMins = isAllDay ? 0 : timeToMinutes(event.startTime || '09:00');
    const rawEndMins = isAllDay
      ? 1440
      : event.endTime
        ? timeToMinutes(event.endTime)
        : Math.min(1440, startMins + 60);

    let spanDays = 0;
    if (event.endDate && event.endDate > event.date) {
      spanDays = Math.min(14, diffDaysStr(event.date, event.endDate));
    } else if (!isAllDay && event.endTime && rawEndMins <= startMins) {
      spanDays = 1;
    }

    const occDates = expandOccurrenceDates(event, lookbackStart, rangeEnd);
    for (const occDate of occDates) {
      for (let dOffset = 0; dOffset <= spanDays; dOffset++) {
        const displayDate = addDaysStr(occDate, dOffset);
        if (displayDate < rangeStart || displayDate > rangeEnd) continue;
        if (isAllDay) {
          segments.push({
            eventId: event.id,
            event,
            occurrenceDate: occDate,
            displayDate,
            isAllDay: true,
            startMinutes: 0,
            endMinutes: 1440,
            startTimeLabel: 'All Day',
            endTimeLabel: 'All Day',
          });
          continue;
        }
        const segStart = dOffset === 0 ? startMins : 0;
        const segEnd =
          dOffset < spanDays
            ? 1440
            : Math.max(segStart + 15, rawEndMins === 0 && spanDays > 0 ? 1440 : rawEndMins);
        segments.push({
          eventId: event.id,
          event,
          occurrenceDate: occDate,
          displayDate,
          isAllDay: false,
          startMinutes: segStart,
          endMinutes: Math.min(1440, Math.max(segStart + 15, segEnd)),
          startTimeLabel: dOffset === 0 ? event.startTime : '00:00',
          endTimeLabel: dOffset < spanDays ? '24:00' : event.endTime || minutesToTime(segEnd),
        });
      }
    }
  }

  return segments.sort((a, b) => {
    if (a.displayDate !== b.displayDate) return a.displayDate.localeCompare(b.displayDate);
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return a.startMinutes - b.startMinutes;
  });
}

export interface ConflictDetail {
  eventId: string;
  title: string;
  eventType: CalendarEventType;
  date: string;
  startTime: string;
  endTime: string;
  isAllDay: boolean;
  isProtectedFixedEvent: boolean;
}

export function findCalendarConflicts(params: {
  events: CalendarEvent[];
  date: string;
  startTime: string;
  endTime: string;
  ignoreEventId?: string;
}): ConflictDetail[] {
  const { events, date, startTime, endTime, ignoreEventId } = params;
  const startMins = timeToMinutes(startTime);
  const endMins = timeToMinutes(endTime);
  if (endMins <= startMins) return [];

  const segments = expandEventsForWindow(events, date, date);
  const conflicts: ConflictDetail[] = [];

  for (const seg of segments) {
    if (ignoreEventId && seg.eventId === ignoreEventId) continue;
    if (seg.isAllDay) {
      conflicts.push({
        eventId: seg.eventId,
        title: seg.event.title,
        eventType: seg.event.eventType,
        date: seg.displayDate,
        startTime: 'All Day',
        endTime: 'All Day',
        isAllDay: true,
        isProtectedFixedEvent: isProtectedFixedEvent(seg.event),
      });
      continue;
    }
    if (seg.startMinutes < endMins && seg.endMinutes > startMins) {
      conflicts.push({
        eventId: seg.eventId,
        title: seg.event.title,
        eventType: seg.event.eventType,
        date: seg.displayDate,
        startTime: seg.startTimeLabel,
        endTime: seg.endTimeLabel,
        isAllDay: false,
        isProtectedFixedEvent: isProtectedFixedEvent(seg.event),
      });
    }
  }

  return conflicts;
}

export interface FreeWindowSlot {
  date: string;
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}

export function computeAvailableStudyWindows(params: {
  events: CalendarEvent[];
  startDate: string;
  endDate: string;
  startHour: number;
  endHour: number;
  minSlotMinutes?: number;
  bufferMinutes?: number;
  earliestTimeOnStartDateMinutes?: number;
}): FreeWindowSlot[] {
  const {
    events,
    startDate,
    endDate,
    startHour,
    endHour,
    minSlotMinutes = 30,
    bufferMinutes = 10,
    earliestTimeOnStartDateMinutes,
  } = params;

  const dayStartMin = Math.max(0, Math.min(22, startHour)) * 60;
  const dayEndMin = Math.max(dayStartMin + 60, Math.min(24, endHour) * 60);
  const segments = expandEventsForWindow(events, startDate, endDate);
  const totalDays = Math.min(21, Math.max(1, diffDaysStr(startDate, endDate) + 1));

  const slots: FreeWindowSlot[] = [];

  for (let i = 0; i < totalDays; i++) {
    const d = addDaysStr(startDate, i);
    if (d > endDate) break;

    const effectiveStart =
      i === 0 && typeof earliestTimeOnStartDateMinutes === 'number'
        ? Math.max(dayStartMin, Math.ceil(earliestTimeOnStartDateMinutes / 15) * 15)
        : dayStartMin;

    if (effectiveStart + minSlotMinutes > dayEndMin) continue;

    const timedBusy = segments
      .filter((s) => s.displayDate === d && !s.isAllDay)
      .map((s) => ({
        start: Math.max(effectiveStart, s.startMinutes - bufferMinutes),
        end: Math.min(dayEndMin, s.endMinutes + bufferMinutes),
      }))
      .filter((b) => b.end > b.start)
      .sort((a, b) => a.start - b.start);

    // Merge overlapping busy intervals
    const merged: Array<{ start: number; end: number }> = [];
    for (const b of timedBusy) {
      if (merged.length === 0 || b.start > merged[merged.length - 1].end) {
        merged.push({ ...b });
      } else {
        merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, b.end);
      }
    }

    let cursor = effectiveStart;
    for (const busy of merged) {
      if (busy.start - cursor >= minSlotMinutes) {
        slots.push({
          date: d,
          startTime: minutesToTime(cursor),
          endTime: minutesToTime(busy.start),
          startMinutes: cursor,
          endMinutes: busy.start,
          durationMinutes: busy.start - cursor,
        });
      }
      cursor = Math.max(cursor, busy.end);
    }

    if (dayEndMin - cursor >= minSlotMinutes) {
      slots.push({
        date: d,
        startTime: minutesToTime(cursor),
        endTime: minutesToTime(dayEndMin),
        startMinutes: cursor,
        endMinutes: dayEndMin,
        durationMinutes: dayEndMin - cursor,
      });
    }
  }

  return slots;
}

export function resolveStudyCalendarId(
  calendars: UserCalendar[],
  requestedId?: string
): string {
  if (requestedId && calendars.some((c) => c.id === requestedId)) {
    return requestedId;
  }
  const studyCal = calendars.find((c) =>
    `${c.id} ${c.name}`.toLowerCase().includes('study')
  );
  if (studyCal) return studyCal.id;
  const defCal = calendars.find((c) => c.isDefault);
  return defCal ? defCal.id : calendars[0]?.id || '';
}

export function computeUserStudyStatsSummary(params: {
  tasks: Task[];
  exams: Exam[];
  examTopics: ExamTopic[];
  focusSessions: FocusSession[];
  preferences: Partial<UserPreferences>;
  todayStr: string;
}) {
  const { tasks, exams, examTopics, focusSessions, preferences, todayStr } = params;
  const firstDay = preferences.firstDayOfWeek === 'sunday' ? 'sunday' : 'monday';
  const dt = parseDateStr(todayStr);
  const dow = dt.getDay();
  const offset = firstDay === 'monday' ? (dow === 0 ? -6 : 1 - dow) : -dow;
  const weekStart = addDaysStr(todayStr, offset);
  const weekEnd = addDaysStr(weekStart, 6);

  const studySessions = focusSessions.filter(
    (s) => s.sessionType === 'focus' || s.sessionType === 'custom'
  );
  const minutesToday = studySessions
    .filter((s) => s.localDate === todayStr)
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
  const minutesThisWeek = studySessions
    .filter((s) => s.localDate >= weekStart && s.localDate <= weekEnd)
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);
  const last7Start = addDaysStr(todayStr, -6);
  const minutesLast7Days = studySessions
    .filter((s) => s.localDate >= last7Start && s.localDate <= todayStr)
    .reduce((sum, s) => sum + (s.durationMinutes || 0), 0);

  const studyDates = new Set(studySessions.map((s) => s.localDate));
  let streakDays = 0;
  let cursor = studyDates.has(todayStr) ? todayStr : addDaysStr(todayStr, -1);
  while (studyDates.has(cursor) && streakDays < 365) {
    streakDays += 1;
    cursor = addDaysStr(cursor, -1);
  }

  const openTasks = tasks.filter((t) => t.status !== 'completed');
  const overdueTasks = openTasks.filter((t) => Boolean(t.dueDate) && t.dueDate < todayStr);
  const completedTasks = tasks.filter((t) => t.status === 'completed');

  const upcomingExams = exams
    .filter((e) => e.status === 'upcoming' && e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((exam) => {
      const topics = examTopics.filter((tp) => tp.examId === exam.id);
      const confidentCount = topics.filter((tp) => tp.status === 'confident').length;
      const coveredCount = topics.filter((tp) => tp.status !== 'not_started').length;
      return {
        id: exam.id,
        name: exam.name,
        courseId: exam.courseId,
        date: exam.date,
        time: exam.time,
        daysRemaining: Math.max(0, diffDaysStr(todayStr, exam.date)),
        totalTopics: topics.length,
        confidentTopics: confidentCount,
        coveredTopics: coveredCount,
        readinessPercent:
          topics.length > 0 ? Math.round((confidentCount / topics.length) * 100) : 0,
      };
    });

  const weeklyTargetMinutes = preferences.weeklyStudyTargetMinutes || 900;

  return {
    todayStr,
    weekStart,
    weekEnd,
    minutesToday,
    minutesThisWeek,
    minutesLast7Days,
    weeklyTargetMinutes,
    weeklyTargetPercent: Math.min(
      100,
      Math.round((minutesThisWeek / Math.max(60, weeklyTargetMinutes)) * 100)
    ),
    streakDays,
    totalFocusSessions: studySessions.length,
    openTasksCount: openTasks.length,
    overdueTasksCount: overdueTasks.length,
    completedTasksCount: completedTasks.length,
    upcomingExams,
  };
}
