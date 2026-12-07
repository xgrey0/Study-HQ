import type {
  CalendarColor,
  CalendarColorStyle,
  CalendarEvent,
  CalendarEventType,
  UserCalendar,
} from '../types/study';
import { addDays, diffDays, parseLocalDate, toLocalDateStr } from './dateUtils';
import { clampNumber, sanitizeHexColor, sanitizeId } from './validation';

export const CALENDAR_COLOR_PALETTE: Record<
  CalendarColor,
  { label: string; solid: string; soft: string }
> = {
  amber: { label: 'Amber', solid: '#E8B45D', soft: 'rgba(232, 180, 93, 0.16)' },
  blue: { label: 'Slate Blue', solid: '#6EA3D2', soft: 'rgba(110, 163, 210, 0.16)' },
  violet: { label: 'Violet', solid: '#A58FD4', soft: 'rgba(165, 143, 212, 0.16)' },
  sage: { label: 'Sage', solid: '#72B38B', soft: 'rgba(114, 179, 139, 0.16)' },
  teal: { label: 'Teal', solid: '#5DBBB2', soft: 'rgba(93, 187, 178, 0.16)' },
  rose: { label: 'Crimson Rose', solid: '#DF756E', soft: 'rgba(223, 117, 110, 0.16)' },
  orange: { label: 'Terracotta', solid: '#D98A4E', soft: 'rgba(217, 138, 78, 0.16)' },
  slate: { label: 'Graphite', solid: '#918E85', soft: 'rgba(145, 142, 133, 0.16)' },
};

export interface ResolvedCalendarVisuals {
  solid: string;
  soft: string;
  style: CalendarColorStyle;
  background: string;
  border: string;
  text: string;
  subtext: string;
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = sanitizeHexColor(hex);
  if (!clean) return `rgba(232, 180, 93, ${alpha})`;
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getContrastTextColor(hex: string): string {
  const clean = sanitizeHexColor(hex);
  if (!clean) return '#FFFFFF';
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const luminance = 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
  return luminance > 0.44 ? '#181510' : '#FFFFFF';
}

export function buildVisualsFromSolid(
  solidHex: string,
  colorStyle: CalendarColorStyle = 'tinted'
): ResolvedCalendarVisuals {
  const solid = sanitizeHexColor(solidHex) || CALENDAR_COLOR_PALETTE.amber.solid;
  const soft = hexToRgba(solid, 0.16);
  const style: CalendarColorStyle = colorStyle === 'bold' ? 'bold' : 'tinted';
  const boldText = getContrastTextColor(solid);
  const boldSubtext =
    boldText === '#FFFFFF' ? 'rgba(255, 255, 255, 0.86)' : 'rgba(24, 21, 16, 0.78)';
  return {
    solid,
    soft,
    style,
    background: style === 'bold' ? solid : soft,
    border: solid,
    text: style === 'bold' ? boldText : 'var(--text-primary)',
    subtext: style === 'bold' ? boldSubtext : 'var(--text-secondary)',
  };
}

export function resolveCalendarVisuals(
  calendar?: Pick<UserCalendar, 'color' | 'customColor' | 'colorStyle'> | null,
  fallbackColor: CalendarColor = 'amber'
): ResolvedCalendarVisuals {
  const presetKey =
    calendar?.color && calendar.color in CALENDAR_COLOR_PALETTE ? calendar.color : fallbackColor;
  const customHex = sanitizeHexColor(calendar?.customColor);
  const solid = customHex || CALENDAR_COLOR_PALETTE[presetKey].solid;
  const style: CalendarColorStyle = calendar?.colorStyle === 'bold' ? 'bold' : 'tinted';
  return buildVisualsFromSolid(solid, style);
}

export function createDefaultCalendars(ownerId: string): UserCalendar[] {
  const prefix = ownerId ? sanitizeId(ownerId).slice(0, 48) : 'demo';
  return [
    {
      id: sanitizeId(`cal_${prefix}_university`),
      ownerId,
      name: 'University Classes',
      description: 'Lectures, labs, tutorials, and office hours.',
      color: 'blue',
      customColor: '',
      colorStyle: 'tinted',
      visible: true,
      isDefault: true,
    },
    {
      id: sanitizeId(`cal_${prefix}_study`),
      ownerId,
      name: 'Study Sessions',
      description: 'Focused study blocks and revision plans.',
      color: 'violet',
      customColor: '',
      colorStyle: 'tinted',
      visible: true,
      isDefault: false,
    },
    {
      id: sanitizeId(`cal_${prefix}_exams`),
      ownerId,
      name: 'Exams & Deadlines',
      description: 'Midterms, finals, quizzes, and submission cutoffs.',
      color: 'rose',
      customColor: '',
      colorStyle: 'tinted',
      visible: true,
      isDefault: false,
    },
    {
      id: sanitizeId(`cal_${prefix}_personal`),
      ownerId,
      name: 'Personal',
      description: 'Appointments, fitness, and personal commitments.',
      color: 'sage',
      customColor: '',
      colorStyle: 'tinted',
      visible: true,
      isDefault: false,
    },
    {
      id: sanitizeId(`cal_${prefix}_routines`),
      ownerId,
      name: 'Routines',
      description: 'Recurring weekly habits and review rituals.',
      color: 'amber',
      customColor: '',
      colorStyle: 'tinted',
      visible: true,
      isDefault: false,
    },
  ];
}

export function resolveEventCalendarId(
  event: Pick<CalendarEvent, 'calendarId' | 'eventType'>,
  calendars: UserCalendar[]
): string {
  if (event.calendarId && calendars.some((c) => c.id === event.calendarId)) {
    return event.calendarId;
  }
  if (calendars.length === 0) return '';

  const typeKeywords: Record<CalendarEventType, string[]> = {
    class: ['university', 'class', 'lecture'],
    study_session: ['study', 'focus'],
    exam: ['exam', 'test'],
    deadline: ['exam', 'deadline'],
    personal: ['personal'],
    other: ['routine', 'personal'],
  };

  const keywords = typeKeywords[event.eventType] || [];
  const matched = calendars.find((c) => {
    const lower = `${c.id} ${c.name}`.toLowerCase();
    return keywords.some((kw) => lower.includes(kw));
  });
  if (matched) return matched.id;

  const def = calendars.find((c) => c.isDefault);
  return def ? def.id : calendars[0].id;
}

export function resolveEventColor(
  event: CalendarEvent,
  calendars: UserCalendar[]
): CalendarColor {
  if (event.color && event.color in CALENDAR_COLOR_PALETTE) {
    return event.color;
  }
  const calId = resolveEventCalendarId(event, calendars);
  const cal = calendars.find((c) => c.id === calId);
  if (cal) return cal.color;

  const fallbackByType: Record<CalendarEventType, CalendarColor> = {
    class: 'blue',
    exam: 'rose',
    deadline: 'amber',
    study_session: 'violet',
    personal: 'sage',
    other: 'slate',
  };
  return fallbackByType[event.eventType] || 'amber';
}

export function resolveEventVisuals(
  event: CalendarEvent,
  calendars: UserCalendar[]
): ResolvedCalendarVisuals {
  const calId = resolveEventCalendarId(event, calendars);
  const cal = calendars.find((c) => c.id === calId);
  const style: CalendarColorStyle = cal?.colorStyle === 'bold' ? 'bold' : 'tinted';

  if (event.color && event.color in CALENDAR_COLOR_PALETTE) {
    return buildVisualsFromSolid(CALENDAR_COLOR_PALETTE[event.color].solid, style);
  }
  if (cal) {
    return resolveCalendarVisuals(cal);
  }
  const fallbackColor = resolveEventColor(event, calendars);
  return buildVisualsFromSolid(CALENDAR_COLOR_PALETTE[fallbackColor].solid, 'tinted');
}

export function isEventCalendarVisible(
  event: Pick<CalendarEvent, 'calendarId' | 'eventType'>,
  calendars: UserCalendar[]
): boolean {
  if (calendars.length === 0) return true;
  const calId = resolveEventCalendarId(event, calendars);
  const cal = calendars.find((c) => c.id === calId);
  return cal ? cal.visible : true;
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

export function addMonthsToDateStr(dateStr: string, months: number): string {
  const base = parseLocalDate(dateStr);
  const origDay = base.getDate();
  const targetMonthIndex = base.getMonth() + months;
  const targetYear = base.getFullYear() + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const daysInTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(origDay, daysInTargetMonth);
  return toLocalDateStr(new Date(targetYear, normalizedMonth, clampedDay, 12, 0, 0, 0));
}

export interface ExpandedCalendarSegment {
  segmentKey: string;
  occurrenceDate: string; // Start date of this event occurrence (YYYY-MM-DD)
  displayDate: string; // Day cell / column date where this segment appears
  event: CalendarEvent;
  isAllDay: boolean;
  isRecurringInstance: boolean;
  isCrossMidnightContinuation: boolean;
  startMinutes: number; // 0..1440 within displayDate
  endMinutes: number; // 0..1440 within displayDate
  startTimeLabel: string;
  endTimeLabel: string;
}

/**
 * Generates occurrence start dates for an event within [searchStart, searchEnd].
 */
export function expandEventOccurrenceDates(
  event: CalendarEvent,
  searchStart: string,
  searchEnd: string
): Array<{ date: string; isRecurringInstance: boolean }> {
  if (!event.date) return [];
  const excluded = new Set(event.excludedDates || []);
  const hardLimit =
    event.recurrenceUntil && event.recurrenceUntil < searchEnd
      ? event.recurrenceUntil
      : searchEnd;

  if (event.date > hardLimit) return [];

  const results: Array<{ date: string; isRecurringInstance: boolean }> = [];
  const seen = new Set<string>();

  const pushIfIncluded = (d: string) => {
    if (d < searchStart || d > hardLimit) return;
    if (excluded.has(d) || seen.has(d)) return;
    seen.add(d);
    results.push({ date: d, isRecurringInstance: d !== event.date });
  };

  if (event.recurrence === 'none') {
    pushIfIncluded(event.date);
    return results;
  }

  if (event.recurrence === 'daily' || event.recurrence === 'weekly' || event.recurrence === 'biweekly') {
    const stepDays =
      event.recurrence === 'daily' ? 1 : event.recurrence === 'weekly' ? 7 : 14;
    let cursor = event.date;
    if (cursor < searchStart) {
      const gap = diffDays(cursor, searchStart);
      const jumps = Math.floor(gap / stepDays);
      if (jumps > 0) cursor = addDays(cursor, jumps * stepDays);
      while (cursor < searchStart) cursor = addDays(cursor, stepDays);
    }
    let guard = 0;
    while (cursor <= hardLimit && guard < 500) {
      guard += 1;
      pushIfIncluded(cursor);
      cursor = addDays(cursor, stepDays);
    }
    return results;
  }

  if (event.recurrence === 'monthly') {
    let offset = 0;
    let guard = 0;
    while (guard < 240) {
      guard += 1;
      const candidate = addMonthsToDateStr(event.date, offset);
      if (candidate > hardLimit) break;
      pushIfIncluded(candidate);
      offset += 1;
    }
    return results;
  }

  // Custom repeat: every `interval` weeks on specific weekdays (0=Sun..6=Sat)
  const intervalWeeks = clampNumber(event.recurrenceInterval, 1, 52, 1);
  const baseDate = parseLocalDate(event.date);
  const weekdays =
    event.recurrenceWeekdays && event.recurrenceWeekdays.length > 0
      ? new Set(event.recurrenceWeekdays)
      : new Set([baseDate.getDay()]);

  // Find Sunday of the base event week
  const baseSunday = addDays(event.date, -baseDate.getDay());
  const startCursor = searchStart > event.date ? searchStart : event.date;
  let weekOffset = 0;
  if (startCursor > event.date) {
    const daysSinceBaseSun = diffDays(baseSunday, startCursor);
    weekOffset = Math.max(0, Math.floor(daysSinceBaseSun / (7 * intervalWeeks)) * intervalWeeks);
  }

  let guard = 0;
  while (guard < 400) {
    guard += 1;
    const weekStart = addDays(baseSunday, weekOffset * 7);
    if (weekStart > hardLimit) break;
    for (let dow = 0; dow < 7; dow++) {
      if (!weekdays.has(dow)) continue;
      const d = addDays(weekStart, dow);
      if (d < event.date) continue;
      if (d > hardLimit) break;
      pushIfIncluded(d);
    }
    weekOffset += intervalWeeks;
  }

  return results;
}

/**
 * Expands calendar events into day-level segments for [rangeStart, rangeEnd],
 * handling all-day events, multi-day spans, and cross-midnight events cleanly.
 */
export function expandEventsForRange(
  events: CalendarEvent[],
  rangeStart: string,
  rangeEnd: string
): ExpandedCalendarSegment[] {
  const segments: ExpandedCalendarSegment[] = [];
  // Look back up to 7 days before rangeStart so multi-day or cross-midnight events appear inside the window
  const lookbackStart = addDays(rangeStart, -7);

  for (const event of events) {
    if (!event.date) continue;
    const isAllDay = Boolean(event.allDay) || (!event.startTime && !event.endTime);
    const startMins = isAllDay ? 0 : timeToMinutes(event.startTime || '09:00');
    const rawEndMins = isAllDay
      ? 1440
      : event.endTime
        ? timeToMinutes(event.endTime)
        : Math.min(1440, startMins + 60);

    // Determine day span for this single occurrence
    let spanDays = 0;
    if (event.endDate && event.endDate > event.date) {
      spanDays = Math.min(14, diffDays(event.date, event.endDate));
    } else if (!isAllDay && event.endTime && rawEndMins <= startMins) {
      // Crosses midnight into next day (e.g. 22:00 -> 01:30)
      spanDays = 1;
    }

    const occurrences = expandEventOccurrenceDates(event, lookbackStart, rangeEnd);

    for (const occ of occurrences) {
      for (let dOffset = 0; dOffset <= spanDays; dOffset++) {
        const displayDate = addDays(occ.date, dOffset);
        if (displayDate < rangeStart || displayDate > rangeEnd) continue;

        if (isAllDay) {
          segments.push({
            segmentKey: `${event.id}_${occ.date}_${displayDate}`,
            occurrenceDate: occ.date,
            displayDate,
            event,
            isAllDay: true,
            isRecurringInstance: occ.isRecurringInstance,
            isCrossMidnightContinuation: dOffset > 0,
            startMinutes: 0,
            endMinutes: 1440,
            startTimeLabel: '',
            endTimeLabel: '',
          });
          continue;
        }

        const segStart = dOffset === 0 ? startMins : 0;
        const segEnd =
          dOffset < spanDays
            ? 1440
            : Math.max(segStart + 15, rawEndMins === 0 && spanDays > 0 ? 1440 : rawEndMins);

        segments.push({
          segmentKey: `${event.id}_${occ.date}_${displayDate}`,
          occurrenceDate: occ.date,
          displayDate,
          event,
          isAllDay: false,
          isRecurringInstance: occ.isRecurringInstance,
          isCrossMidnightContinuation: dOffset > 0,
          startMinutes: segStart,
          endMinutes: Math.min(1440, Math.max(segStart + 15, segEnd)),
          startTimeLabel: dOffset === 0 ? event.startTime : '00:00',
          endTimeLabel:
            dOffset < spanDays ? '24:00' : event.endTime || minutesToTime(segEnd),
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

export interface PositionedSegment<T extends { startMinutes: number; endMinutes: number }> {
  item: T;
  column: number;
  totalColumns: number;
}

/**
 * Computes non-overlapping horizontal columns for overlapping events on a single day,
 * matching Google Calendar's cluster column layout.
 */
export function computeOverlappingColumns<
  T extends { startMinutes: number; endMinutes: number }
>(items: T[]): Array<PositionedSegment<T>> {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    return b.endMinutes - b.startMinutes - (a.endMinutes - a.startMinutes);
  });

  // Group into connected overlapping clusters
  const clusters: T[][] = [];
  let currentCluster: T[] = [];
  let clusterEnd = -1;

  for (const seg of sorted) {
    if (currentCluster.length === 0 || seg.startMinutes < clusterEnd) {
      currentCluster.push(seg);
      clusterEnd = Math.max(clusterEnd, seg.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [seg];
      clusterEnd = seg.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: Array<PositionedSegment<T>> = [];

  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{ item: T; column: number }> = [];

    for (const seg of cluster) {
      let colIndex = colEnds.findIndex((endMin) => endMin <= seg.startMinutes);
      if (colIndex === -1) {
        colIndex = colEnds.length;
        colEnds.push(seg.endMinutes);
      } else {
        colEnds[colIndex] = seg.endMinutes;
      }
      assigned.push({ item: seg, column: colIndex });
    }

    const totalColumns = Math.max(1, colEnds.length);
    for (const entry of assigned) {
      positioned.push({
        item: entry.item,
        column: entry.column,
        totalColumns,
      });
    }
  }

  return positioned;
}

export interface DueReminderAlert {
  alertKey: string;
  event: CalendarEvent;
  occurrenceDate: string;
  startsAtMs: number;
  minutesUntilStart: number;
}

export function findDueEventReminders(
  events: CalendarEvent[],
  calendars: UserCalendar[],
  nowMs: number,
  defaultReminderMinutes = 15
): DueReminderAlert[] {
  const nowDate = new Date(nowMs);
  const todayStr = toLocalDateStr(nowDate);
  const tomorrowStr = addDays(todayStr, 1);

  const visibleEvents = events.filter((ev) => isEventCalendarVisible(ev, calendars));
  const segments = expandEventsForRange(visibleEvents, todayStr, tomorrowStr).filter(
    (seg) => !seg.isCrossMidnightContinuation && !seg.isAllDay && seg.event.startTime
  );

  const alerts: DueReminderAlert[] = [];
  for (const seg of segments) {
    const leadMins =
      typeof seg.event.reminderMinutes === 'number'
        ? seg.event.reminderMinutes
        : defaultReminderMinutes;
    if (leadMins < 0) continue;

    const [y, m, d] = seg.occurrenceDate.split('-').map(Number);
    const [hh, mm] = seg.event.startTime.split(':').map(Number);
    const startDt = new Date(y, m - 1, d, hh, mm, 0, 0);
    const startsAtMs = startDt.getTime();
    const diffMinutes = Math.round((startsAtMs - nowMs) / 60000);

    // Trigger when within [0, leadMins] minutes before start (or up to 2 mins past start)
    if (diffMinutes <= leadMins && diffMinutes >= -2) {
      alerts.push({
        alertKey: `${seg.event.id}_${seg.occurrenceDate}_${leadMins}`,
        event: seg.event,
        occurrenceDate: seg.occurrenceDate,
        startsAtMs,
        minutesUntilStart: Math.max(0, diffMinutes),
      });
    }
  }

  return alerts.sort((a, b) => a.startsAtMs - b.startsAtMs);
}
