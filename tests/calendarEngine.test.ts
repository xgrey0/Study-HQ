import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOverlappingColumns,
  createDefaultCalendars,
  expandEventsForRange,
  findDueEventReminders,
  getContrastTextColor,
  isEventCalendarVisible,
  resolveCalendarVisuals,
  resolveEventCalendarId,
  resolveEventVisuals,
} from '../src/lib/calendarEngine';
import { expandRecurringEvents } from '../src/lib/dateUtils';
import { sanitizeHexColor } from '../src/lib/validation';
import type { CalendarEvent, UserCalendar } from '../src/types/study';

test('createDefaultCalendars generates deterministic per-user calendars and resolves legacy events', () => {
  const cals = createDefaultCalendars('user_abc_123');
  assert.equal(cals.length, 5);
  assert.ok(cals.every((c) => c.id.includes('user_abc_123') && c.visible));
  assert.equal(cals.filter((c) => c.isDefault).length, 1);

  const legacyClass: CalendarEvent = {
    id: 'e_leg_1',
    ownerId: 'user_abc_123',
    title: 'Algorithms Lecture',
    date: '2026-12-07',
    startTime: '09:00',
    endTime: '10:30',
    eventType: 'class',
    courseId: '',
    location: '',
    notes: '',
    recurrence: 'none',
    recurrenceUntil: '',
  };

  const resolvedId = resolveEventCalendarId(legacyClass, cals);
  assert.equal(resolvedId, cals[0].id);
  assert.equal(isEventCalendarVisible(legacyClass, cals), true);

  const hiddenCals = cals.map((c, idx) => (idx === 0 ? { ...c, visible: false } : c));
  assert.equal(isEventCalendarVisible(legacyClass, hiddenCals), false);
});

test('expandRecurringEvents supports monthly clamping, custom weekdays, and excludedDates', () => {
  const monthlyEvt: CalendarEvent = {
    id: 'm1',
    ownerId: 'u1',
    title: 'Month-end Billing / Review',
    date: '2026-01-31',
    startTime: '10:00',
    endTime: '11:00',
    eventType: 'personal',
    courseId: '',
    location: '',
    notes: '',
    recurrence: 'monthly',
    recurrenceUntil: '2026-04-30',
    excludedDates: ['2026-02-28'],
  };

  const monthlyOccs = expandRecurringEvents([monthlyEvt], '2026-01-01', '2026-04-30');
  assert.deepEqual(
    monthlyOccs.map((o) => o.date),
    ['2026-01-31', '2026-03-31', '2026-04-30']
  );

  // Custom repeat: Mon (1) and Wed (3) starting Mon Dec 7 2026
  const customEvt: CalendarEvent = {
    id: 'cust1',
    ownerId: 'u1',
    title: 'CS Lab',
    date: '2026-12-07',
    startTime: '14:00',
    endTime: '15:00',
    eventType: 'class',
    courseId: '',
    location: '',
    notes: '',
    recurrence: 'custom',
    recurrenceInterval: 1,
    recurrenceWeekdays: [1, 3],
    recurrenceUntil: '2026-12-16',
  };

  const customOccs = expandRecurringEvents([customEvt], '2026-12-07', '2026-12-20');
  assert.deepEqual(
    customOccs.map((o) => o.date),
    ['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16']
  );
});

test('expandEventsForRange splits cross-midnight events cleanly across both days', () => {
  const lateSession: CalendarEvent = {
    id: 'night1',
    ownerId: 'u1',
    title: 'Overnight Hackathon Sprint',
    date: '2026-12-07',
    startTime: '22:00',
    endTime: '02:00',
    eventType: 'study_session',
    courseId: '',
    location: '',
    notes: '',
    recurrence: 'none',
    recurrenceUntil: '',
  };

  const segments = expandEventsForRange([lateSession], '2026-12-07', '2026-12-08');
  assert.equal(segments.length, 2);
  assert.equal(segments[0].displayDate, '2026-12-07');
  assert.equal(segments[0].startMinutes, 22 * 60);
  assert.equal(segments[0].endMinutes, 24 * 60);
  assert.equal(segments[0].isCrossMidnightContinuation, false);

  assert.equal(segments[1].displayDate, '2026-12-08');
  assert.equal(segments[1].startMinutes, 0);
  assert.equal(segments[1].endMinutes, 2 * 60);
  assert.equal(segments[1].isCrossMidnightContinuation, true);
});

test('computeOverlappingColumns assigns side-by-side columns only to colliding clusters', () => {
  const layout = computeOverlappingColumns([
    { id: 'a', startMinutes: 600, endMinutes: 690 }, // 10:00 - 11:30
    { id: 'b', startMinutes: 645, endMinutes: 735 }, // 10:45 - 12:15 (overlaps a)
    { id: 'c', startMinutes: 840, endMinutes: 900 }, // 14:00 - 15:00 (isolated)
  ]);

  const byId = new Map(layout.map((x) => [x.item.id, x]));
  assert.equal(byId.get('a')?.totalColumns, 2);
  assert.equal(byId.get('b')?.totalColumns, 2);
  assert.notEqual(byId.get('a')?.column, byId.get('b')?.column);
  assert.equal(byId.get('c')?.totalColumns, 1);
  assert.equal(byId.get('c')?.column, 0);
});

test('findDueEventReminders triggers within configured reminder window for visible calendars', () => {
  const cals = createDefaultCalendars('u1');
  const now = new Date(2026, 11, 7, 9, 50, 0, 0).getTime();
  const evt: CalendarEvent = {
    id: 'rem1',
    ownerId: 'u1',
    title: 'CS 301 Quiz',
    date: '2026-12-07',
    startTime: '10:00',
    endTime: '10:30',
    eventType: 'exam',
    calendarId: cals[2].id,
    courseId: '',
    location: '',
    notes: '',
    reminderMinutes: 15,
    recurrence: 'none',
    recurrenceUntil: '',
  };

  const alerts = findDueEventReminders([evt], cals, now, 15);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].minutesUntilStart, 10);
});

test('resolveCalendarVisuals & resolveEventVisuals support custom hex colors and tinted vs bold styles', () => {
  assert.equal(sanitizeHexColor('#3b82f6'), '#3B82F6');
  assert.equal(sanitizeHexColor('not-a-color'), '');
  assert.equal(getContrastTextColor('#1E3A8A'), '#FFFFFF');
  assert.equal(getContrastTextColor('#FACC15'), '#181510');

  const boldCustomCal: UserCalendar = {
    id: 'cal_custom_bold',
    ownerId: 'u1',
    name: 'Research Lab',
    description: '',
    color: 'blue',
    customColor: '#1E3A8A',
    colorStyle: 'bold',
    visible: true,
    isDefault: false,
  };

  const calVis = resolveCalendarVisuals(boldCustomCal);
  assert.equal(calVis.solid, '#1E3A8A');
  assert.equal(calVis.background, '#1E3A8A');
  assert.equal(calVis.text, '#FFFFFF');

  const evt: CalendarEvent = {
    id: 'ev_custom',
    ownerId: 'u1',
    title: 'Lab Meeting',
    date: '2026-12-07',
    startTime: '14:00',
    endTime: '15:00',
    eventType: 'class',
    calendarId: boldCustomCal.id,
    courseId: '',
    location: '',
    notes: '',
    recurrence: 'none',
    recurrenceUntil: '',
  };

  const evtVis = resolveEventVisuals(evt, [boldCustomCal]);
  assert.equal(evtVis.background, '#1E3A8A');
  assert.equal(evtVis.text, '#FFFFFF');
  assert.equal(evtVis.style, 'bold');

  const tintedCal: UserCalendar = { ...boldCustomCal, colorStyle: 'tinted' };
  const tintedVis = resolveEventVisuals(evt, [tintedCal]);
  assert.equal(tintedVis.style, 'tinted');
  assert.equal(tintedVis.background, 'rgba(30, 58, 138, 0.16)');
  assert.equal(tintedVis.text, 'var(--text-primary)');
});
