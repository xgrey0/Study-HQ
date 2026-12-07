import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  AuthError,
  SlidingWindowRateLimiter,
  authenticateRequest,
  type VerifiedUserContext,
} from '../server/auth.ts';
import type { WorkspaceCollectionName, WorkspaceStore } from '../server/firestoreUserClient.ts';
import type { AIProvider } from '../server/ai/provider.ts';
import {
  buildAcademicAgentSystemInstruction,
  createStudyToolExecutor,
  type AgentSessionAccumulator,
} from '../server/ai/tools.ts';
import { executeConfirmedProposals } from '../server/ai/executor.ts';
import { createStudyHqServerApp } from '../server.ts';
import type {
  CalendarEvent,
  Course,
  Exam,
  ExamTopic,
  FocusSession,
  Task,
  UserCalendar,
  UserPreferences,
} from '../src/types/study.ts';

function createInMemoryStore(uid: string): WorkspaceStore & {
  createdOps: Array<{ col: string; id: string; fields: Record<string, unknown> }>;
  updatedOps: Array<{ col: string; id: string; fields: Record<string, unknown> }>;
  prefsUpdatedOps: Array<Record<string, unknown>>;
} {
  const prefs: UserPreferences = {
    ownerId: uid,
    themeMode: 'dark',
    accentColor: 'amber',
    timeFormat: '24h',
    firstDayOfWeek: 'monday',
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    weeklyStudyTargetMinutes: 600,
    activeSemesterId: 'sem_1',
    compactDensity: false,
    calendarStartHour: 8,
    calendarEndHour: 20,
    defaultCalendarView: 'week',
  };

  const db: Record<WorkspaceCollectionName, Array<{ id: string; ownerId: string } & Record<string, unknown>>> = {
    calendars: [
      {
        id: 'cal_uni',
        ownerId: uid,
        name: 'University Classes',
        description: '',
        color: 'blue',
        visible: true,
        isDefault: true,
      } satisfies UserCalendar,
      {
        id: 'cal_study',
        ownerId: uid,
        name: 'Study Sessions',
        description: '',
        color: 'violet',
        visible: true,
        isDefault: false,
      } satisfies UserCalendar,
    ],
    semesters: [
      {
        id: 'sem_1',
        ownerId: uid,
        name: 'Fall 2026',
        academicYear: '2026-2027',
        startDate: '2026-09-01',
        endDate: '2026-12-20',
        status: 'active',
      },
    ],
    courses: [
      {
        id: 'crs_cs201',
        ownerId: uid,
        semesterId: 'sem_1',
        name: 'Algorithms & Data Structures',
        code: 'CS 201',
        instructor: 'Dr. Patel',
        credits: 4,
        description: '',
        color: 'blue',
        status: 'active',
        targetGrade: 'A',
        manualProgressOverride: 0,
        useManualProgress: false,
        assessments: [],
        materials: [],
      } satisfies Course,
    ],
    tasks: [
      {
        id: 'tsk_1',
        ownerId: uid,
        title: 'Finish Graph Traversal Problem Set',
        description: '',
        courseId: 'crs_cs201',
        examId: '',
        examTopicId: '',
        category: 'assignment',
        dueDate: '2026-12-10',
        dueTime: '17:00',
        priority: 'high',
        status: 'in_progress',
        estimatedMinutes: 90,
        actualMinutes: 25,
        energyRequired: 'high',
        subtasks: [],
        tags: [],
        recurrence: 'none',
        referenceLink: '',
        notes: '',
        completedAt: '',
        sourcePlanKey: '',
      } satisfies Task,
      {
        id: 'tsk_other',
        ownerId: 'someone_else',
        title: 'Private Other User Task',
        description: '',
        courseId: '',
        examId: '',
        examTopicId: '',
        category: 'assignment',
        dueDate: '2026-12-10',
        dueTime: '',
        priority: 'low',
        status: 'not_started',
        estimatedMinutes: 30,
        actualMinutes: 0,
        energyRequired: 'low',
        subtasks: [],
        tags: [],
        recurrence: 'none',
        referenceLink: '',
        notes: '',
        completedAt: '',
        sourcePlanKey: '',
      } satisfies Task,
    ],
    events: [
      {
        id: 'evt_class_1',
        ownerId: uid,
        title: 'CS 201 Lecture',
        date: '2026-12-07',
        startTime: '10:00',
        endTime: '11:30',
        eventType: 'class',
        calendarId: 'cal_uni',
        courseId: 'crs_cs201',
        location: 'Room 302',
        notes: '',
        recurrence: 'weekly',
        recurrenceUntil: '2026-12-30',
      } satisfies CalendarEvent,
      {
        id: 'evt_study_1',
        ownerId: uid,
        title: 'Self Study Block',
        date: '2026-12-08',
        startTime: '14:00',
        endTime: '15:00',
        eventType: 'study_session',
        calendarId: 'cal_study',
        courseId: 'crs_cs201',
        location: 'Library',
        notes: '',
        recurrence: 'none',
        recurrenceUntil: '',
      } satisfies CalendarEvent,
    ],
    exams: [
      {
        id: 'ex_mid',
        ownerId: uid,
        name: 'CS 201 Final Exam',
        courseId: 'crs_cs201',
        date: '2026-12-15',
        time: '09:00',
        examType: 'final',
        totalMarks: 100,
        targetMarks: 90,
        notes: '',
        status: 'upcoming',
      } satisfies Exam,
    ],
    examTopics: [
      {
        id: 'tp_1',
        ownerId: uid,
        examId: 'ex_mid',
        courseId: 'crs_cs201',
        name: 'Dynamic Programming',
        description: '',
        status: 'needs_review',
        difficulty: 'hard',
        estimatedMinutes: 60,
        actualMinutes: 20,
        notes: '',
      } satisfies ExamTopic,
    ],
    revisionItems: [],
    focusSessions: [
      {
        id: 'fs_1',
        ownerId: uid,
        startTime: '2026-12-07T08:00:00Z',
        endTime: '2026-12-07T09:00:00Z',
        localDate: '2026-12-07',
        durationMinutes: 60,
        courseId: 'crs_cs201',
        taskId: 'tsk_1',
        examTopicId: '',
        sessionType: 'focus',
        notes: '',
      } satisfies FocusSession,
    ],
    notes: [],
  };

  const createdOps: Array<{ col: string; id: string; fields: Record<string, unknown> }> = [];
  const updatedOps: Array<{ col: string; id: string; fields: Record<string, unknown> }> = [];
  const prefsUpdatedOps: Array<Record<string, unknown>> = [];

  return {
    createdOps,
    updatedOps,
    prefsUpdatedOps,
    async getPreferences() {
      return prefs;
    },
    async updatePreferences(patch) {
      Object.assign(prefs, patch);
      prefsUpdatedOps.push(patch);
    },
    async listCollection<T extends { id: string; ownerId: string }>(col: WorkspaceCollectionName) {
      return db[col].filter((row) => row.ownerId === uid) as unknown as T[];
    },
    async getDocument<T extends { id: string; ownerId: string }>(
      col: WorkspaceCollectionName,
      docId: string
    ) {
      const found = db[col].find((row) => row.id === docId);
      if (!found || found.ownerId !== uid) return null;
      return found as unknown as T;
    },
    async createDocument(col, docId, fields) {
      const row = { ...fields, id: docId, ownerId: uid };
      db[col].push(row);
      createdOps.push({ col, id: docId, fields: row });
    },
    async updateDocument(col, docId, fields) {
      const row = db[col].find((r) => r.id === docId && r.ownerId === uid);
      if (!row) throw new Error('Not found');
      Object.assign(row, fields);
      updatedOps.push({ col, id: docId, fields });
    },
  };
}

test('authenticateRequest requires Bearer token and verified email', async () => {
  await assert.rejects(
    () => authenticateRequest({ headers: {} }),
    (err: unknown) => err instanceof AuthError && err.status === 401
  );

  await assert.rejects(
    () =>
      authenticateRequest(
        { headers: { authorization: 'Bearer tok_unverified' } },
        async () => ({ uid: 'u1', email: 'a@b.com', email_verified: false })
      ),
    (err: unknown) => err instanceof AuthError && err.status === 403
  );

  const verified = await authenticateRequest(
    { headers: { authorization: 'Bearer tok_ok' } },
    async () => ({ uid: 'student_1', email: 'student@uni.edu', email_verified: true })
  );
  assert.equal(verified.uid, 'student_1');
});

test('SlidingWindowRateLimiter enforces per-user threshold cleanly', () => {
  const limiter = new SlidingWindowRateLimiter(2, 10_000);
  assert.equal(limiter.check('u1', 1000).allowed, true);
  assert.equal(limiter.check('u1', 2000).allowed, true);
  const blocked = limiter.check('u1', 3000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
  assert.equal(limiter.check('u2', 3000).allowed, true);
});

test('Read-only tools return real data and detect recurring class conflicts without mutating storage', async () => {
  const store = createInMemoryStore('student_1');
  const accumulator: AgentSessionAccumulator = { toolTraces: [], proposals: [] };
  const exec = createStudyToolExecutor({
    store,
    clientTime: { localDate: '2026-12-07', localTime: '09:00', timeZone: 'UTC' },
    accumulator,
  });

  const stats = await exec({ name: 'get_study_statistics', args: {} });
  assert.equal(stats.minutesToday, 60);
  assert.equal(stats.openTasksCount, 1);
  assert.equal((stats.upcomingExams as unknown[]).length, 1);

  // Next Monday 2026-12-14 repeats the weekly CS 201 Lecture 10:00-11:30
  const conflictRes = await exec({
    name: 'check_calendar_conflicts',
    args: { date: '2026-12-14', startTime: '10:30', endTime: '11:30' },
  });
  assert.equal(conflictRes.hasConflicts, true);
  const conflicts = conflictRes.conflicts as Array<{ title: string; isProtectedFixedEvent: boolean }>;
  assert.equal(conflicts[0].title, 'CS 201 Lecture');
  assert.equal(conflicts[0].isProtectedFixedEvent, true);

  // Available windows on 2026-12-08 must avoid Study Block 14:00-15:00
  const freeRes = await exec({
    name: 'get_available_study_time',
    args: { startDate: '2026-12-08', endDate: '2026-12-08', minSlotMinutes: 45 },
  });
  const slots = freeRes.slots as Array<{ startTime: string; endTime: string }>;
  assert.ok(slots.length >= 2);
  assert.ok(
    slots.every((s) => !(s.startTime < '15:00' && s.endTime > '14:00')),
    'No available window should overlap 14:00-15:00 event'
  );

  assert.equal(store.createdOps.length, 0);
  assert.equal(store.updatedOps.length, 0);
});

test('Action tools only create editable proposals and protect fixed class events from silent changes', async () => {
  const store = createInMemoryStore('student_1');
  const accumulator: AgentSessionAccumulator = { toolTraces: [], proposals: [] };
  const exec = createStudyToolExecutor({
    store,
    clientTime: { localDate: '2026-12-07', localTime: '09:00', timeZone: 'UTC' },
    accumulator,
  });

  // Attempt to reschedule fixed class without explicit flag -> blocked
  const blockedMove = await exec({
    name: 'reschedule_calendar_event',
    args: {
      eventId: 'evt_class_1',
      date: '2026-12-08',
      startTime: '16:00',
      endTime: '17:30',
    },
  });
  assert.equal(blockedMove.proposed, false);
  assert.equal(blockedMove.protectedEvent, true);
  assert.equal(accumulator.proposals.length, 0);

  // Flexible study session reschedule -> creates pending proposal, zero DB writes
  const flexMove = await exec({
    name: 'reschedule_calendar_event',
    args: {
      eventId: 'evt_study_1',
      date: '2026-12-08',
      startTime: '16:00',
      endTime: '17:00',
    },
  });
  assert.equal(flexMove.proposed, true);
  assert.equal(accumulator.proposals.length, 1);

  // Conflict-free study plan avoids 2026-12-07 10:00-11:30 class and 2026-12-08 14:00-15:00 block
  const planRes = await exec({
    name: 'create_study_plan',
    args: {
      goalSummary: 'Final Exam DP Review',
      startDate: '2026-12-08',
      endDate: '2026-12-10',
      courseId: 'crs_cs201',
      sessionDurationMinutes: 60,
      maxSessionsPerDay: 2,
      totalSessions: 3,
      focusTopicTitles: ['DP Memoization', 'DP Tabulation', 'Graph Review'],
    },
  });
  assert.equal(planRes.proposed, true);
  assert.equal(accumulator.proposals.length, 2);

  // Verify zero DB mutations occurred during chat tool phase
  assert.equal(store.createdOps.length, 0);
  assert.equal(store.updatedOps.length, 0);
});

test('executeConfirmedProposals applies verified edits and reports partial failures honestly', async () => {
  const store = createInMemoryStore('student_1');
  const user: VerifiedUserContext = { uid: 'student_1', email: 's@uni.edu', idToken: 'tok' };

  const results = await executeConfirmedProposals({
    user,
    store,
    proposals: [
      {
        id: 'p1',
        kind: 'create_task',
        title: 'Create task: Practice DP',
        summary: '',
        payload: {
          title: 'Practice DP Problems',
          courseId: 'crs_cs201',
          dueDate: '2026-12-12',
          priority: 'high',
          estimatedMinutes: 60,
        },
        status: 'pending',
      },
      {
        id: 'p2',
        kind: 'update_task',
        title: 'Update unauthorized task',
        summary: '',
        payload: {
          taskId: 'tsk_other',
          title: 'Hijacked',
        },
        status: 'pending',
      },
    ],
  });

  assert.equal(results.length, 2);
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, false);
  assert.match(results[1].message, /not found|not owned/i);
  assert.equal(store.createdOps.length, 1);
  assert.equal(store.createdOps[0].fields.ownerId, 'student_1');
});

test('Express /api/ai/* routes enforce auth and run chat -> proposal -> confirm flow cleanly', async () => {
  process.env.STUDY_HQ_SKIP_VITE = '1';
  const store = createInMemoryStore('student_1');

  const fakeProvider: AIProvider = {
    id: 'gemini',
    model: 'gemini-4-hydrogen',
    async runConversationTurn(input) {
      await input.toolExecutor({ name: 'get_study_statistics', args: {} });
      await input.toolExecutor({
        name: 'create_task',
        args: { title: 'Review Dijkstra Shortest Path', courseId: 'crs_cs201', dueDate: '2026-12-12' },
      });
      return {
        text: 'I checked your stats and prepared a task proposal for your approval.',
        model: 'gemini-4-hydrogen',
        provider: 'gemini',
      };
    },
  };

  const app = await createStudyHqServerApp({
    tokenVerifier: async (tok) => {
      if (tok === 'valid_tok') {
        return { uid: 'student_1', email: 's@uni.edu', email_verified: true };
      }
      throw new Error('Invalid token');
    },
    createStore: () => store,
    provider: fakeProvider,
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));

  try {
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${base}/api/ai/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as { configured: boolean; model: string };
    assert.equal(healthJson.model, 'gemini-4-hydrogen');

    const unauthRes = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] }),
    });
    assert.equal(unauthRes.status, 401);

    const chatRes = await fetch(`${base}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_tok',
      },
      body: JSON.stringify({
        messages: [{ role: 'user', content: 'Add a task to review Dijkstra' }],
        clientTime: { localDate: '2026-12-07', localTime: '09:00', timeZone: 'UTC' },
      }),
    });
    assert.equal(chatRes.status, 200);
    const chatJson = (await chatRes.json()) as {
      reply: string;
      toolTraces: Array<{ name: string }>;
      proposals: Array<{ id: string; kind: string; payload: Record<string, unknown> }>;
    };
    assert.equal(chatJson.toolTraces.length, 2);
    assert.equal(chatJson.proposals.length, 1);
    assert.equal(store.createdOps.length, 0);

    const execRes = await fetch(`${base}/api/ai/execute`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer valid_tok',
      },
      body: JSON.stringify({ actions: chatJson.proposals }),
    });
    assert.equal(execRes.status, 200);
    const execJson = (await execRes.json()) as { results: Array<{ ok: boolean }> };
    assert.equal(execJson.results[0].ok, true);
    assert.equal(store.createdOps.length, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('System instruction enforces confirmation, grounding, and fixed-event protection', () => {
  const prompt = buildAcademicAgentSystemInstruction({
    localDate: '2026-12-07',
    localTime: '09:30',
    timeZone: 'America/New_York',
  });
  assert.match(prompt, /2026-12-07/);
  assert.match(prompt, /Protected Fixed Events/i);
  assert.match(prompt, /Confirm & Apply/i);
});
