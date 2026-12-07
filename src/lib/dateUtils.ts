import type { AppLanguage, CalendarEvent, FirstDayOfWeek, TimeFormat } from '../types/study';

export const CKB_MONTHS_LONG = [
  'کانوونی دووەم',
  'شوبات',
  'ئازار',
  'نیسان',
  'ئایار',
  'حوزەیران',
  'تەمووز',
  'ئاب',
  'ئەیلوول',
  'تشرینی یەکەم',
  'تشرینی دووەم',
  'کانوونی یەکەم',
];

export const CKB_MONTHS_SHORT = [
  'کان٢',
  'شوب',
  'ئازا',
  'نیس',
  'ئای',
  'حوز',
  'تەم',
  'ئاب',
  'ئەی',
  'تش١',
  'تش٢',
  'کان١',
];

export const CKB_WEEKDAYS_LONG = [
  'یەکشەممە',
  'دووشەممە',
  'سێشەممە',
  'چوارشەممە',
  'پێنجشەممە',
  'هەینی',
  'شەممە',
];

export const CKB_WEEKDAYS_SHORT = ['یەک', 'دوو', 'سێ', 'چوا', 'پێن', 'هەی', 'شەم'];

export const AR_MONTHS_LONG = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export const AR_MONTHS_SHORT = [
  'ينا',
  'فبر',
  'مار',
  'أبر',
  'ماي',
  'يون',
  'يول',
  'أغس',
  'سبت',
  'أكت',
  'نوف',
  'ديس',
];

export const AR_WEEKDAYS_LONG = [
  'الأحد',
  'الإثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
];

export const AR_WEEKDAYS_SHORT = ['أحد', 'إثن', 'ثلا', 'أرب', 'خمي', 'جمع', 'سبت'];

export function toLocalDateStr(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function addDays(dateStr: string, days: number): string {
  const dt = parseLocalDate(dateStr);
  dt.setDate(dt.getDate() + days);
  return toLocalDateStr(dt);
}

export function diffDays(fromDateStr: string, toDateStr: string): number {
  const from = parseLocalDate(fromDateStr);
  const to = parseLocalDate(toDateStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / msPerDay);
}

export function getWeekRange(
  referenceDateStr: string,
  firstDayOfWeek: FirstDayOfWeek = 'monday'
): { start: string; end: string; dates: string[] } {
  const dt = parseLocalDate(referenceDateStr);
  const dayOfWeek = dt.getDay(); // 0 = Sun, 1 = Mon, ...
  const offset =
    firstDayOfWeek === 'monday' ? (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) : -dayOfWeek;
  const startDt = new Date(dt);
  startDt.setDate(dt.getDate() + offset);
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(startDt);
    cur.setDate(startDt.getDate() + i);
    dates.push(toLocalDateStr(cur));
  }
  return {
    start: dates[0],
    end: dates[6],
    dates,
  };
}

export function getLocalizedWeekdayShort(dayIndex: number, language: AppLanguage = 'en'): string {
  const idx = ((dayIndex % 7) + 7) % 7;
  if (language === 'ckb') return CKB_WEEKDAYS_SHORT[idx];
  if (language === 'ar') return AR_WEEKDAYS_SHORT[idx];
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][idx];
}

export function getLocalizedMonthName(
  monthIndex: number,
  language: AppLanguage = 'en',
  style: 'long' | 'short' = 'long'
): string {
  const idx = ((monthIndex % 12) + 12) % 12;
  if (language === 'ckb') return style === 'short' ? CKB_MONTHS_SHORT[idx] : CKB_MONTHS_LONG[idx];
  if (language === 'ar') return style === 'short' ? AR_MONTHS_SHORT[idx] : AR_MONTHS_LONG[idx];
  const dt = new Date(2026, idx, 15, 12, 0, 0, 0);
  return dt.toLocaleDateString('en-US', { month: style });
}

export function formatShortDate(dateStr: string, language: AppLanguage = 'en'): string {
  if (!dateStr) {
    return language === 'ckb' ? 'بێ بەروار' : language === 'ar' ? 'بدون تاريخ' : 'No date';
  }
  const dt = parseLocalDate(dateStr);
  if (language === 'ckb') {
    return `${dt.getDate()}ی ${CKB_MONTHS_SHORT[dt.getMonth()]}`;
  }
  if (language === 'ar') {
    return `${dt.getDate()} ${AR_MONTHS_SHORT[dt.getMonth()]}`;
  }
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatLongDate(dateStr: string, language: AppLanguage = 'en'): string {
  if (!dateStr) {
    return language === 'ckb' ? 'بێ بەروار' : language === 'ar' ? 'بدون تاريخ' : 'No date';
  }
  const dt = parseLocalDate(dateStr);
  if (language === 'ckb') {
    return `${CKB_WEEKDAYS_LONG[dt.getDay()]}، ${dt.getDate()}ی ${CKB_MONTHS_LONG[dt.getMonth()]} ${dt.getFullYear()}`;
  }
  if (language === 'ar') {
    return `${AR_WEEKDAYS_LONG[dt.getDay()]}، ${dt.getDate()} ${AR_MONTHS_LONG[dt.getMonth()]} ${dt.getFullYear()}`;
  }
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatMonthYear(date: Date, language: AppLanguage = 'en'): string {
  if (language === 'ckb') {
    return `${CKB_MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
  }
  if (language === 'ar') {
    return `${AR_MONTHS_LONG[date.getMonth()]} ${date.getFullYear()}`;
  }
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function formatTimeDisplay(
  timeStr: string,
  format: TimeFormat = '24h',
  language: AppLanguage = 'en'
): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return timeStr;
  if (format === '24h') {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const suffix =
    language === 'ckb'
      ? h >= 12
        ? 'د.ن'
        : 'پ.ن'
      : language === 'ar'
        ? h >= 12
          ? 'م'
          : 'ص'
        : h >= 12
          ? 'PM'
          : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatMinutesCompact(totalMinutes: number, language: AppLanguage = 'en'): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  if (language === 'ckb') {
    if (mins < 60) return `${mins} خ`;
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${h} ک` : `${h} ک ${rem} خ`;
  }
  if (language === 'ar') {
    if (mins < 60) return `${mins} د`;
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem === 0 ? `${h} س` : `${h} س ${rem} د`;
  }
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${h}h` : `${h}h ${rem}m`;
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

export interface ExpandedCalendarOccurrence {
  occurrenceKey: string;
  event: CalendarEvent;
  date: string;
  isRecurringInstance: boolean;
}

/**
 * Expands calendar events into a given [rangeStart, rangeEnd] inclusive date window
 * without ever duplicating occurrences on the same date, supporting daily, weekly,
 * biweekly, monthly, and custom weekday/interval recurrence plus excludedDates.
 */
export function expandRecurringEvents(
  events: CalendarEvent[],
  rangeStart: string,
  rangeEnd: string
): ExpandedCalendarOccurrence[] {
  const out: ExpandedCalendarOccurrence[] = [];
  const seenKeys = new Set<string>();

  for (const event of events) {
    if (!event.date) continue;
    const excluded = new Set(event.excludedDates || []);

    const pushDate = (cursor: string) => {
      if (cursor < rangeStart || cursor > rangeEnd) return;
      if (excluded.has(cursor)) return;
      const key = `${event.id}_${cursor}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        out.push({
          occurrenceKey: key,
          event,
          date: cursor,
          isRecurringInstance: cursor !== event.date,
        });
      }
    };

    const hardLimit =
      event.recurrenceUntil && event.recurrenceUntil < rangeEnd
        ? event.recurrenceUntil
        : rangeEnd;

    if (event.date > hardLimit) continue;

    if (event.recurrence === 'none') {
      pushDate(event.date);
      continue;
    }

    if (event.recurrence === 'monthly') {
      let monthOffset = 0;
      let guard = 0;
      while (guard < 240) {
        guard += 1;
        const candidate = addMonthsToDateStr(event.date, monthOffset);
        if (candidate > hardLimit) break;
        pushDate(candidate);
        monthOffset += 1;
      }
      continue;
    }

    if (event.recurrence === 'custom') {
      const intervalWeeks = Math.max(1, Math.min(52, Math.round(event.recurrenceInterval || 1)));
      const baseDate = parseLocalDate(event.date);
      const weekdays =
        event.recurrenceWeekdays && event.recurrenceWeekdays.length > 0
          ? new Set(event.recurrenceWeekdays)
          : new Set([baseDate.getDay()]);
      const baseSunday = addDays(event.date, -baseDate.getDay());
      const startCursor = rangeStart > event.date ? rangeStart : event.date;
      let weekOffset = 0;
      if (startCursor > event.date) {
        const daysSinceBaseSun = diffDays(baseSunday, startCursor);
        weekOffset = Math.max(
          0,
          Math.floor(daysSinceBaseSun / (7 * intervalWeeks)) * intervalWeeks
        );
      }

      let guard = 0;
      while (guard < 400) {
        guard += 1;
        const weekStart = addDays(baseSunday, weekOffset * 7);
        if (weekStart > hardLimit) break;
        for (let dow = 0; dow < 7; dow++) {
          if (!weekdays.has(dow)) continue;
          const candidate = addDays(weekStart, dow);
          if (candidate < event.date || candidate > hardLimit) continue;
          pushDate(candidate);
        }
        weekOffset += intervalWeeks;
      }
      continue;
    }

    const stepDays =
      event.recurrence === 'daily' ? 1 : event.recurrence === 'weekly' ? 7 : 14;

    let cursor = event.date;
    if (cursor < rangeStart) {
      const gap = diffDays(cursor, rangeStart);
      const jumps = Math.floor(gap / stepDays);
      if (jumps > 0) {
        cursor = addDays(cursor, jumps * stepDays);
      }
      while (cursor < rangeStart) {
        cursor = addDays(cursor, stepDays);
      }
    }

    let safety = 0;
    while (cursor <= hardLimit && safety < 500) {
      safety += 1;
      pushDate(cursor);
      cursor = addDays(cursor, stepDays);
    }
  }

  return out.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.event.startTime || '99:99').localeCompare(b.event.startTime || '99:99');
  });
}
