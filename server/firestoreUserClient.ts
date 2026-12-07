import { getFirebaseAppletConfig } from './config.ts';
import type { VerifiedUserContext } from './auth.ts';
import type {
  CalendarEvent,
  Course,
  Exam,
  ExamTopic,
  FocusSession,
  Note,
  RevisionItem,
  Semester,
  Task,
  UserCalendar,
  UserPreferences,
} from '../src/types/study.ts';

export type WorkspaceCollectionName =
  | 'calendars'
  | 'semesters'
  | 'courses'
  | 'tasks'
  | 'events'
  | 'exams'
  | 'examTopics'
  | 'revisionItems'
  | 'focusSessions'
  | 'notes';

export interface WorkspaceStore {
  getPreferences(): Promise<UserPreferences | null>;
  updatePreferences(patch: Record<string, unknown>): Promise<void>;
  listCollection<T extends { id: string; ownerId: string }>(
    collection: WorkspaceCollectionName,
    limit?: number
  ): Promise<T[]>;
  getDocument<T extends { id: string; ownerId: string }>(
    collection: WorkspaceCollectionName,
    docId: string
  ): Promise<T | null>;
  createDocument(
    collection: WorkspaceCollectionName,
    docId: string,
    fields: Record<string, unknown>
  ): Promise<void>;
  updateDocument(
    collection: WorkspaceCollectionName,
    docId: string,
    fields: Record<string, unknown>
  ): Promise<void>;
}

type FirestoreRestValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

interface FirestoreRestDocument {
  name: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

export class FirestoreAccessError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function decodeFirestoreValue(val: FirestoreRestValue): unknown {
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((item) => decodeFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function encodeFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { doubleValue: 0 };
    if (Number.isInteger(val)) return { integerValue: String(val) };
    return { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeDocument<T>(doc: FirestoreRestDocument): T & { id: string } {
  const parts = doc.name.split('/');
  const id = parts[parts.length - 1] || '';
  const obj: Record<string, unknown> = { id };
  for (const [k, v] of Object.entries(doc.fields || {})) {
    obj[k] = decodeFirestoreValue(v);
  }
  return obj as T & { id: string };
}

export function createFirestoreUserStore(user: VerifiedUserContext): WorkspaceStore {
  const cfg = getFirebaseAppletConfig();
  const baseDocPrefix = `projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId}/documents`;
  const restBaseUrl = `https://firestore.googleapis.com/v1/${baseDocPrefix}`;

  async function requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${user.idToken}`,
        ...(init.headers || {}),
      },
    });

    if (!res.ok) {
      let detail = `Firestore HTTP ${res.status}`;
      let code = 'FIRESTORE_ERROR';
      try {
        const body = (await res.json()) as { error?: { message?: string; status?: string } };
        if (body?.error?.message) detail = body.error.message;
        if (body?.error?.status) code = body.error.status;
      } catch {
        // ignore JSON parse errors
      }
      throw new FirestoreAccessError(res.status, code, detail);
    }

    return (await res.json()) as T;
  }

  return {
    async getPreferences(): Promise<UserPreferences | null> {
      const url = `${restBaseUrl}/users/${encodeURIComponent(user.uid)}/preferences/settings`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${user.idToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new FirestoreAccessError(res.status, 'FIRESTORE_READ_ERROR', `Failed to read preferences (${res.status}).`);
      }
      const doc = (await res.json()) as FirestoreRestDocument;
      const decoded = decodeDocument<UserPreferences>(doc);
      if (decoded.ownerId && decoded.ownerId !== user.uid) {
        throw new FirestoreAccessError(403, 'OWNERSHIP_MISMATCH', 'Ownership verification failed.');
      }
      return decoded;
    },

    async updatePreferences(patch: Record<string, unknown>): Promise<void> {
      const existing = await this.getPreferences();
      const docName = `${baseDocPrefix}/users/${user.uid}/preferences/settings`;
      const mergedFields: Record<string, unknown> = {
        themeMode: existing?.themeMode ?? 'dark',
        accentColor: existing?.accentColor ?? 'amber',
        timeFormat: existing?.timeFormat ?? '24h',
        firstDayOfWeek: existing?.firstDayOfWeek ?? 'monday',
        focusMinutes: existing?.focusMinutes ?? 25,
        shortBreakMinutes: existing?.shortBreakMinutes ?? 5,
        longBreakMinutes: existing?.longBreakMinutes ?? 15,
        weeklyStudyTargetMinutes: existing?.weeklyStudyTargetMinutes ?? 900,
        activeSemesterId: existing?.activeSemesterId ?? '',
        compactDensity: existing?.compactDensity ?? false,
        defaultCalendarView: existing?.defaultCalendarView ?? 'week',
        calendarStartHour: existing?.calendarStartHour ?? 7,
        calendarEndHour: existing?.calendarEndHour ?? 22,
        pomodoroCyclesBeforeLongBreak: existing?.pomodoroCyclesBeforeLongBreak ?? 4,
        pomodoroAutoTransition: existing?.pomodoroAutoTransition ?? false,
        defaultReminderMinutes: existing?.defaultReminderMinutes ?? 15,
        browserNotificationsEnabled: existing?.browserNotificationsEnabled ?? false,
        assistantName: existing?.assistantName ?? 'Zade',
        language: existing?.language ?? 'en',
        ...patch,
        ownerId: user.uid,
      };
      delete mergedFields.id;
      delete mergedFields.createdAt;
      delete mergedFields.updatedAt;

      const encodedFields: Record<string, FirestoreRestValue> = {};
      for (const [k, v] of Object.entries(mergedFields)) {
        if (v !== undefined) encodedFields[k] = encodeFirestoreValue(v);
      }

      const fieldPaths = Object.keys(encodedFields);
      const transforms = [
        { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ...(existing ? [] : [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }]),
      ];

      await requestJson(`${restBaseUrl}:commit`, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: encodedFields,
              },
              updateMask: { fieldPaths },
              currentDocument: { exists: Boolean(existing) },
              updateTransforms: transforms,
            },
          ],
        }),
      });
    },

    async listCollection<T extends { id: string; ownerId: string }>(
      collection: WorkspaceCollectionName,
      limit = 250
    ): Promise<T[]> {
      const results = await requestJson<Array<{ document?: FirestoreRestDocument }>>(
        `${restBaseUrl}:runQuery`,
        {
          method: 'POST',
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: collection }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'ownerId' },
                  op: 'EQUAL',
                  value: { stringValue: user.uid },
                },
              },
              limit,
            },
          }),
        }
      );

      const items: T[] = [];
      for (const row of results) {
        if (!row.document) continue;
        const decoded = decodeDocument<T>(row.document);
        if (decoded.ownerId === user.uid) {
          items.push(decoded);
        }
      }
      return items;
    },

    async getDocument<T extends { id: string; ownerId: string }>(
      collection: WorkspaceCollectionName,
      docId: string
    ): Promise<T | null> {
      const url = `${restBaseUrl}/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${user.idToken}` },
      });
      if (res.status === 404) return null;
      if (!res.ok) {
        throw new FirestoreAccessError(
          res.status,
          'FIRESTORE_READ_ERROR',
          `Unable to read ${collection}/${docId} (${res.status}).`
        );
      }
      const doc = (await res.json()) as FirestoreRestDocument;
      const decoded = decodeDocument<T>(doc);
      if (decoded.ownerId !== user.uid) {
        throw new FirestoreAccessError(403, 'OWNERSHIP_MISMATCH', 'You do not have access to this record.');
      }
      return decoded;
    },

    async createDocument(
      collection: WorkspaceCollectionName,
      docId: string,
      fields: Record<string, unknown>
    ): Promise<void> {
      const docName = `${baseDocPrefix}/${collection}/${docId}`;
      const cleanFields: Record<string, unknown> = { ...fields, ownerId: user.uid };
      delete cleanFields.id;
      delete cleanFields.createdAt;
      delete cleanFields.updatedAt;

      const encodedFields: Record<string, FirestoreRestValue> = {};
      for (const [k, v] of Object.entries(cleanFields)) {
        if (v !== undefined) encodedFields[k] = encodeFirestoreValue(v);
      }

      await requestJson(`${restBaseUrl}:commit`, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: encodedFields,
              },
              currentDocument: { exists: false },
              updateTransforms: [
                { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
    },

    async updateDocument(
      collection: WorkspaceCollectionName,
      docId: string,
      fields: Record<string, unknown>
    ): Promise<void> {
      const docName = `${baseDocPrefix}/${collection}/${docId}`;
      const cleanFields: Record<string, unknown> = { ...fields };
      delete cleanFields.id;
      delete cleanFields.ownerId;
      delete cleanFields.createdAt;
      delete cleanFields.updatedAt;

      const encodedFields: Record<string, FirestoreRestValue> = {};
      for (const [k, v] of Object.entries(cleanFields)) {
        if (v !== undefined) encodedFields[k] = encodeFirestoreValue(v);
      }
      const fieldPaths = Object.keys(encodedFields);
      if (fieldPaths.length === 0) return;

      await requestJson(`${restBaseUrl}:commit`, {
        method: 'POST',
        body: JSON.stringify({
          writes: [
            {
              update: {
                name: docName,
                fields: encodedFields,
              },
              updateMask: { fieldPaths },
              currentDocument: { exists: true },
              updateTransforms: [
                { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
              ],
            },
          ],
        }),
      });
    },
  };
}

export type TypedWorkspaceCollections = {
  calendars: UserCalendar;
  semesters: Semester;
  courses: Course;
  tasks: Task;
  events: CalendarEvent;
  exams: Exam;
  examTopics: ExamTopic;
  revisionItems: RevisionItem;
  focusSessions: FocusSession;
  notes: Note;
};
