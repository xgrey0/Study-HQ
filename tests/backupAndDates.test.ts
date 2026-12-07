import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBackupPayload,
  mergeWorkspaceData,
  validateAndParseBackup,
} from '../src/lib/backup';
import { createDemoWorkspace, createEmptyWorkspace } from '../src/lib/demoSeed';
import { expandRecurringEvents } from '../src/lib/dateUtils';
import type { CalendarEvent } from '../src/types/study';

test('Backup export and import round-trip validates structure and preserves counts', () => {
  const demo = createDemoWorkspace('user_123');
  const backup = buildBackupPayload(demo);
  assert.equal(backup.version, '1.1.0');
  const raw = JSON.stringify(backup);

  const parsed = validateAndParseBackup(raw);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.preview?.counts.courses, demo.courses.length);
  assert.equal(parsed.preview?.counts.tasks, demo.tasks.length);
  assert.equal(parsed.preview?.counts.exams, demo.exams.length);
  assert.equal(parsed.preview?.counts.calendars, demo.calendars.length);

  const empty = createEmptyWorkspace('user_456');
  const restored = mergeWorkspaceData(empty, parsed.sanitizedData!, 'replace', 'user_456');
  assert.equal(restored.courses.length, demo.courses.length);
  assert.equal(restored.calendars.length, demo.calendars.length);
  assert.equal(restored.courses[0].ownerId, 'user_456');
  assert.equal(restored.calendars[0].ownerId, 'user_456');
});

test('Legacy v1.0.0 backups without calendars array parse cleanly', () => {
  const demo = createDemoWorkspace('user_123');
  const backup = buildBackupPayload(demo);
  const legacy = {
    ...backup,
    version: '1.0.0',
    data: {
      ...backup.data,
      calendars: undefined,
    },
  };
  const parsed = validateAndParseBackup(JSON.stringify(legacy));
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.sanitizedData?.calendars, []);
});

test('Malformed or unsupported backup JSON is rejected safely', () => {
  assert.equal(validateAndParseBackup('{not valid json').ok, false);
  assert.equal(validateAndParseBackup(JSON.stringify({ app: 'OtherApp', version: '1.0.0' })).ok, false);
  assert.equal(validateAndParseBackup(JSON.stringify({ app: 'Study HQ', version: '9.9.9', data: {} })).ok, false);
});

test('Merge import deduplicates matching record IDs explicitly', () => {
  const current = createDemoWorkspace('u1');
  const incoming = buildBackupPayload(current).data;
  incoming.tasks[0] = { ...incoming.tasks[0], title: 'Updated Title Via Merge' };

  const merged = mergeWorkspaceData(current, incoming, 'merge', 'u1');
  assert.equal(merged.tasks.length, current.tasks.length);
  assert.equal(merged.tasks[0].title, 'Updated Title Via Merge');
});

test('expandRecurringEvents expands weekly lectures without generating duplicates', () => {
  const events: CalendarEvent[] = [
    {
      id: 'ev1',
      ownerId: 'u1',
      title: 'CS 301 Lecture',
      date: '2026-12-01',
      startTime: '10:00',
      endTime: '11:00',
      eventType: 'class',
      courseId: 'c1',
      location: 'Room 101',
      notes: '',
      recurrence: 'weekly',
      recurrenceUntil: '2026-12-22',
    },
  ];

  const occurrences = expandRecurringEvents(events, '2026-12-01', '2026-12-31');
  assert.deepEqual(
    occurrences.map((o) => o.date),
    ['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22']
  );
  assert.equal(occurrences[0].isRecurringInstance, false);
  assert.equal(occurrences[1].isRecurringInstance, true);
});

