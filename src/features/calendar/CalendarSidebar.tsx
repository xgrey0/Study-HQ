import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import {
  expandEventsForRange,
  getContrastTextColor,
  isEventCalendarVisible,
  resolveCalendarVisuals,
} from '../../lib/calendarEngine';
import {
  addDays,
  getWeekRange,
  parseLocalDate,
  toLocalDateStr,
} from '../../lib/dateUtils';
import type { CalendarViewMode, FirstDayOfWeek, UserCalendar } from '../../types/study';
import { useWorkspace } from '../../context/WorkspaceContext';

interface CalendarSidebarProps {
  selectedDate: string;
  todayStr: string;
  firstDayOfWeek: FirstDayOfWeek;
  showTasksOverlay: boolean;
  showExamsOverlay: boolean;
  onToggleTasksOverlay: () => void;
  onToggleExamsOverlay: () => void;
  onSelectDate: (date: string) => void;
  onJumpToView: (view: CalendarViewMode) => void;
  onOpenCreateCalendar: () => void;
  onOpenEditCalendar: (cal: UserCalendar) => void;
  onDeleteCalendar: (cal: UserCalendar) => void;
}

export const CalendarSidebar: React.FC<CalendarSidebarProps> = ({
  selectedDate,
  todayStr,
  firstDayOfWeek,
  showTasksOverlay,
  showExamsOverlay,
  onToggleTasksOverlay,
  onToggleExamsOverlay,
  onSelectDate,
  onJumpToView,
  onOpenCreateCalendar,
  onOpenEditCalendar,
  onDeleteCalendar,
}) => {
  const {
    workspace,
    toggleCalendarVisibility,
    restoreAllCalendarsVisibility,
    setDefaultCalendar,
  } = useWorkspace();

  const [miniCursorMonth, setMiniCursorMonth] = useState(() => selectedDate.slice(0, 7) + '-01');

  const { miniDates, miniTitle } = useMemo(() => {
    const dt = parseLocalDate(miniCursorMonth);
    const year = dt.getFullYear();
    const month = dt.getMonth();
    const first = new Date(year, month, 1, 12, 0, 0);
    const gridStart = getWeekRange(toLocalDateStr(first), firstDayOfWeek).start;
    const dates: string[] = [];
    for (let i = 0; i < 42; i++) {
      dates.push(addDays(gridStart, i));
    }
    return {
      miniDates: dates,
      miniTitle: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    };
  }, [miniCursorMonth, firstDayOfWeek]);

  // Precompute indicator dots for dates in the visible mini-month
  const activeDotDates = useMemo(() => {
    const set = new Set<string>();
    const start = miniDates[0];
    const end = miniDates[miniDates.length - 1];
    const visibleEvents = workspace.events.filter((ev) =>
      isEventCalendarVisible(ev, workspace.calendars)
    );
    const segments = expandEventsForRange(visibleEvents, start, end);
    for (const seg of segments) set.add(seg.displayDate);
    if (showTasksOverlay) {
      for (const t of workspace.tasks) {
        if (t.dueDate && t.dueDate >= start && t.dueDate <= end) set.add(t.dueDate);
      }
    }
    if (showExamsOverlay) {
      for (const ex of workspace.exams) {
        if (ex.date && ex.date >= start && ex.date <= end) set.add(ex.date);
      }
    }
    return set;
  }, [
    miniDates,
    workspace.events,
    workspace.calendars,
    workspace.tasks,
    workspace.exams,
    showTasksOverlay,
    showExamsOverlay,
  ]);

  const shiftMiniMonth = (dir: -1 | 1) => {
    const dt = parseLocalDate(miniCursorMonth);
    dt.setMonth(dt.getMonth() + dir);
    setMiniCursorMonth(toLocalDateStr(new Date(dt.getFullYear(), dt.getMonth(), 1, 12, 0, 0)));
  };

  const weekdayInitials =
    firstDayOfWeek === 'monday'
      ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
      : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  const hasHiddenCalendars = workspace.calendars.some((c) => !c.visible);

  return (
    <div className="space-y-5">
      {/* Mini Monthly Navigator */}
      <section
        className="rounded-2xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold truncate">{miniTitle}</span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => shiftMiniMonth(-1)}
              aria-label="Previous mini calendar month"
              className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => shiftMiniMonth(1)}
              aria-label="Next mini calendar month"
              className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-0.5 text-center">
          {weekdayInitials.map((w, idx) => (
            <div
              key={`${w}_${idx}`}
              className="text-[10px] font-medium py-1"
              style={{ color: 'var(--text-muted)' }}
            >
              {w}
            </div>
          ))}
          {miniDates.map((d) => {
            const inMonth = d.slice(0, 7) === miniCursorMonth.slice(0, 7);
            const isToday = d === todayStr;
            const isSelected = d === selectedDate;
            const hasDot = activeDotDates.has(d);
            return (
              <button
                key={d}
                type="button"
                onClick={() => {
                  onSelectDate(d);
                  setMiniCursorMonth(d.slice(0, 7) + '-01');
                }}
                aria-label={`Jump to ${d}`}
                className="relative h-8 rounded-lg text-[11px] font-mono tabular-nums flex flex-col items-center justify-center cursor-pointer transition-colors"
                style={{
                  backgroundColor: isSelected
                    ? 'var(--accent-primary)'
                    : isToday
                      ? 'var(--accent-soft)'
                      : 'transparent',
                  color: isSelected
                    ? 'var(--accent-foreground)'
                    : isToday
                      ? 'var(--accent-primary)'
                      : 'var(--text-primary)',
                  opacity: inMonth ? 1 : 0.4,
                  fontWeight: isToday || isSelected ? 600 : 400,
                }}
              >
                <span>{Number(d.slice(8, 10))}</span>
                {hasDot ? (
                  <span
                    className="w-1 h-1 rounded-full absolute bottom-1"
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

        <div className="flex items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            onClick={() => {
              onSelectDate(todayStr);
              setMiniCursorMonth(todayStr.slice(0, 7) + '-01');
            }}
            className="text-xs font-medium cursor-pointer"
            style={{ color: 'var(--accent-primary)' }}
          >
            Jump to Today
          </button>
          <button
            type="button"
            onClick={() => onJumpToView('year')}
            className="text-xs font-medium cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            Year View
          </button>
        </div>
      </section>

      {/* My Calendars */}
      <section
        className="rounded-2xl border p-4 space-y-3"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--text-secondary)' }}>
            My Calendars
          </h3>
          <button
            type="button"
            onClick={onOpenCreateCalendar}
            aria-label="Create new calendar"
            className="min-h-[30px] px-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        <div className="space-y-1.5">
          {workspace.calendars.map((cal) => {
            const visuals = resolveCalendarVisuals(cal);
            const checkColor = getContrastTextColor(visuals.solid);
            return (
              <div
                key={cal.id}
                className="group flex items-center justify-between gap-2 rounded-xl px-2 py-1.5"
                style={{ backgroundColor: 'var(--bg-elevated)' }}
              >
                <button
                  type="button"
                  onClick={() => void toggleCalendarVisibility(cal.id)}
                  className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  aria-pressed={cal.visible}
                >
                  <span
                    className="w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors"
                    style={{
                      backgroundColor: cal.visible ? visuals.solid : 'transparent',
                      borderColor: visuals.solid,
                    }}
                  >
                    {cal.visible ? <Check className="w-3 h-3" style={{ color: checkColor }} /> : null}
                  </span>
                  <span
                    className="text-xs font-medium truncate"
                    style={{
                      color: cal.visible ? 'var(--text-primary)' : 'var(--text-muted)',
                      textDecoration: cal.visible ? 'none' : 'line-through',
                    }}
                  >
                    {cal.name}
                  </span>
                  {cal.isDefault ? (
                    <Star
                      className="w-3 h-3 shrink-0"
                      style={{ color: 'var(--accent-primary)' }}
                      aria-label="Default calendar"
                    />
                  ) : null}
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {!cal.isDefault ? (
                    <button
                      type="button"
                      onClick={() => void setDefaultCalendar(cal.id)}
                      title="Set as default calendar"
                      aria-label={`Set ${cal.name} as default`}
                      className="p-1 rounded-md cursor-pointer opacity-70 hover:opacity-100"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Star className="w-3 h-3" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => onOpenEditCalendar(cal)}
                    aria-label={`Edit ${cal.name}`}
                    className="p-1 rounded-md cursor-pointer opacity-70 hover:opacity-100"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Edit3 className="w-3 h-3" />
                  </button>
                  {workspace.calendars.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => onDeleteCalendar(cal)}
                      aria-label={`Delete ${cal.name}`}
                      className="p-1 rounded-md cursor-pointer opacity-70 hover:opacity-100"
                      style={{ color: 'var(--status-danger)' }}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        {hasHiddenCalendars ? (
          <button
            type="button"
            onClick={() => void restoreAllCalendarsVisibility()}
            className="w-full min-h-[34px] rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent-primary)',
              color: 'var(--accent-primary)',
            }}
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Show All Calendars</span>
          </button>
        ) : null}

        {/* Academic Deadlines Overlay Toggles */}
        <div className="pt-2 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
            Academic Overlays
          </div>
          <button
            type="button"
            onClick={onToggleTasksOverlay}
            aria-pressed={showTasksOverlay}
            className="w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <span
              className="w-4 h-4 rounded flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: showTasksOverlay ? 'var(--status-warning)' : 'transparent',
                borderColor: 'var(--status-warning)',
              }}
            >
              {showTasksOverlay ? <Check className="w-3 h-3 text-[#111110]" /> : null}
            </span>
            <span style={{ color: showTasksOverlay ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              Task Due Dates
            </span>
          </button>
          <button
            type="button"
            onClick={onToggleExamsOverlay}
            aria-pressed={showExamsOverlay}
            className="w-full flex items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <span
              className="w-4 h-4 rounded flex items-center justify-center border shrink-0"
              style={{
                backgroundColor: showExamsOverlay ? 'var(--status-danger)' : 'transparent',
                borderColor: 'var(--status-danger)',
              }}
            >
              {showExamsOverlay ? <Check className="w-3 h-3 text-[#111110]" /> : null}
            </span>
            <span style={{ color: showExamsOverlay ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              Exam Dates
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};
