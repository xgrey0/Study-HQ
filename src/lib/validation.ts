/**
 * Validation constants synchronized with firebase-blueprint.json and firestore.rules.
 */
export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_PATTERN = /^\d{2}:\d{2}$/;
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export const FIELD_LIMITS = {
  id: 128,
  semesterName: 100,
  academicYear: 40,
  courseName: 140,
  courseCode: 32,
  instructor: 120,
  courseDescription: 1500,
  targetGrade: 20,
  taskTitle: 200,
  taskDescription: 3000,
  taskNotes: 2000,
  referenceLink: 500,
  calendarName: 80,
  calendarDescription: 400,
  eventTitle: 160,
  eventLocation: 300,
  eventNotes: 2000,
  examName: 160,
  examNotes: 3000,
  topicName: 180,
  topicDescription: 1500,
  topicNotes: 3000,
  revisionTitle: 180,
  revisionPrompt: 2000,
  revisionNotes: 4000,
  sessionNotes: 1500,
  noteTitle: 180,
  noteContent: 20000,
  reflectionText: 3000,
  assistantName: 40,
  maxTags: 20,
  maxSubtasks: 30,
  maxLinks: 30,
  maxAssessments: 50,
  maxMaterials: 80,
  maxExcludedDates: 120,
} as const;

export function sanitizeId(id: string): string {
  const cleaned = id.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, FIELD_LIMITS.id);
  return cleaned.length > 0 ? cleaned : `rec_${Date.now()}`;
}

export function generateRecordId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 12);
  return sanitizeId(`${prefix}_${Date.now().toString(36)}_${randomPart}`);
}

export function clampString(value: string | undefined | null, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function isValidDateInput(value: string): boolean {
  if (!value) return true;
  if (!DATE_PATTERN.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function isValidTimeInput(value: string): boolean {
  if (!value) return true;
  if (!TIME_PATTERN.test(value)) return false;
  const [h, m] = value.split(':').map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function isValidSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeHexColor(value: string | undefined | null): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!HEX_COLOR_PATTERN.test(trimmed)) return '';
  return trimmed.toUpperCase();
}

export function sanitizeStringList(items: string[], maxItems: number, maxItemLen = 120): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = clampString(raw, maxItemLen);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeAssistantName(value: unknown, fallback = 'Zade'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, FIELD_LIMITS.assistantName);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function sanitizeLanguage(value: unknown, fallback: 'en' | 'ar' | 'ckb' = 'en'): 'en' | 'ar' | 'ckb' {
  if (value === 'ar' || value === 'ckb' || value === 'en') return value;
  return fallback;
}
