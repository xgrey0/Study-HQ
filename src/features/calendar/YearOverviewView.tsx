import React, { useMemo } from 'react';
import {
  addDays,
  getWeekRange,
  toLocalDateStr,
} from '../../lib/dateUtils';
import type { FirstDayOfWeek } from '../../types/study';

interface YearOverviewViewProps {
  year: number;
  selectedDate: string;
  todayStr: string;
  firstDayOfWeek: FirstDayOfWeek;
  countsByDate: Map<string, number>;
  onSelectDate: (date: string) => void;
  onSelectMonth: (monthFirstDate: string) => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const YearOverviewView: React.FC<YearOverviewViewProps> = ({
  year,
  selectedDate,
  todayStr,
  firstDayOfWeek,
  countsByDate,
  onSelectDate,
  onSelectMonth,
}) => {
  const weekdayInitials =
    firstDayOfWeek === 'monday'
      ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
      : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const months = useMemo(() => {
    return MONTH_NAMES.map((name, monthIndex) => {
      const first = new Date(year, monthIndex, 1, 12, 0, 0);
      const firstStr = toLocalDateStr(first);
      const gridStart = getWeekRange(firstStr, firstDayOfWeek).start;
      const days: string[] = [];
      for (let i = 0; i < 42; i++) {
        days.push(addDays(gridStart, i));
      }
      const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
      return {
        name,
        monthIndex,
        firstStr,
        monthPrefix,
        days,
      };
    });
  }, [year, firstDayOfWeek]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
      {months.map((m) => (
        <section
          key={m.monthPrefix}
          className="rounded-2xl border p-3.5 space-y-2"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor:
              todayStr.startsWith(m.monthPrefix)
                ? 'var(--border-strong)'
                : 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onSelectMonth(m.firstStr)}
              className="font-editorial text-sm font-semibold hover:underline cursor-pointer"
              style={{
                color: todayStr.startsWith(m.monthPrefix)
                  ? 'var(--accent-primary)'
                  : 'var(--text-primary)',
              }}
            >
              {m.name}
            </button>
            <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {year}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {weekdayInitials.map((w, idx) => (
              <span
                key={`${w}_${idx}`}
                className="text-[10px] font-medium py-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                {w}
              </span>
            ))}

            {m.days.map((d) => {
              const inMonth = d.startsWith(m.monthPrefix);
              const isToday = d === todayStr;
              const isSelected = d === selectedDate;
              const count = countsByDate.get(d) || 0;

              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  aria-label={`${d}, ${count} items`}
                  className="relative h-7 rounded-md text-[11px] font-mono tabular-nums flex flex-col items-center justify-center cursor-pointer transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--accent-primary)'
                      : isToday
                        ? 'var(--accent-soft)'
                        : count > 0 && inMonth
                          ? 'var(--bg-elevated)'
                          : 'transparent',
                    color: isSelected
                      ? 'var(--accent-foreground)'
                      : isToday
                        ? 'var(--accent-primary)'
                        : 'var(--text-primary)',
                    opacity: inMonth ? 1 : 0.25,
                    fontWeight: isToday || isSelected ? 600 : 400,
                  }}
                >
                  <span>{Number(d.slice(8, 10))}</span>
                  {count > 0 && inMonth ? (
                    <span
                      className="w-1 h-1 rounded-full absolute bottom-0.5"
                      style={{
                        backgroundColor: isSelected
                          ? 'var(--accent-foreground)'
                          : 'var(--accent-primary)',
                      }}
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};
