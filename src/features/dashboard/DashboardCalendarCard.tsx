import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  expandEventsForRange,
  isEventCalendarVisible,
  resolveEventVisuals,
} from '../../lib/calendarEngine';
import {
  addDays,
  formatShortDate,
  formatTimeDisplay,
  getWeekRange,
  parseLocalDate,
  toLocalDateStr,
} from '../../lib/dateUtils';

interface DashboardCalendarCardProps {
  onQuickAddEvent: () => void;
}

export const DashboardCalendarCard: React.FC<DashboardCalendarCardProps> = ({
  onQuickAddEvent,
}) => {
  const { workspace, navigateToCalendarDate, setSelectedExamId, setActiveNav } = useWorkspace();
  const todayStr = toLocalDateStr(new Date());
  const firstDayOfWeek = workspace.preferences.firstDayOfWeek;
  const timeFormat = workspace.preferences.timeFormat;

  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [cursorMonth, setCursorMonth] = useState(() => todayStr.slice(0, 7) + '-01');

  const { monthDates, monthTitle } = useMemo(() => {
    const dt = parseLocalDate(cursorMonth);
    const first = new Date(dt.getFullYear(), dt.getMonth(), 1, 12, 0, 0);
    const gridStart = getWeekRange(toLocalDateStr(first), firstDayOfWeek).start;
    const dates: string[] = [];
    for (let i = 0; i < 42; i++) dates.push(addDays(gridStart, i));
    return {
      monthDates: dates,
      monthTitle: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    };
  }, [cursorMonth, firstDayOfWeek]);

  const visibleEvents = useMemo(
    () => workspace.events.filter((ev) => isEventCalendarVisible(ev, workspace.calendars)),
    [workspace.events, workspace.calendars]
  );

  // Dot indicator dates across the visible mini-month
  const activeDatesSet = useMemo(() => {
    const set = new Set<string>();
    const start = monthDates[0];
    const end = monthDates[monthDates.length - 1];
    const segs = expandEventsForRange(visibleEvents, start, end);
    for (const seg of segs) set.add(seg.displayDate);
    for (const ex of workspace.exams) {
      if (ex.date >= start && ex.date <= end) set.add(ex.date);
    }
    for (const t of workspace.tasks) {
      if (t.status !== 'completed' && t.dueDate >= start && t.dueDate <= end) set.add(t.dueDate);
    }
    return set;
  }, [monthDates, visibleEvents, workspace.exams, workspace.tasks]);

  // Schedule for selectedDate
  const selectedDayItems = useMemo(() => {
    const list: Array<{
      id: string;
      time: string;
      endTime?: string;
      title: string;
      meta: string;
      color: string;
      onClick: () => void;
    }> = [];

    const segs = expandEventsForRange(visibleEvents, selectedDate, selectedDate);
    for (const seg of segs) {
      const visuals = resolveEventVisuals(seg.event, workspace.calendars);
      list.push({
        id: seg.segmentKey,
        time: seg.isAllDay ? '' : seg.startTimeLabel,
        endTime: seg.isAllDay ? '' : seg.endTimeLabel,
        title: seg.event.title,
        meta: seg.isAllDay ? 'All day' : seg.event.eventType.replace('_', ' '),
        color: visuals.solid,
        onClick: () => navigateToCalendarDate(selectedDate, 'day'),
      });
    }

    for (const ex of workspace.exams) {
      if (ex.date === selectedDate) {
        list.push({
          id: `dcal_ex_${ex.id}`,
          time: ex.time,
          title: ex.name,
          meta: `${ex.examType} exam`,
          color: 'var(--status-danger)',
          onClick: () => {
            setSelectedExamId(ex.id);
            setActiveNav('exams');
          },
        });
      }
    }

    for (const t of workspace.tasks) {
      if (t.status !== 'completed' && t.dueDate === selectedDate) {
        list.push({
          id: `dcal_t_${t.id}`,
          time: t.dueTime,
          title: t.title,
          meta: 'Task due',
          color: 'var(--status-warning)',
          onClick: () => setActiveNav('tasks'),
        });
      }
    }

    return list.sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'));
  }, [
    visibleEvents,
    selectedDate,
    workspace.calendars,
    workspace.exams,
    workspace.tasks,
    navigateToCalendarDate,
    setSelectedExamId,
    setActiveNav,
  ]);

  const shiftMonth = (dir: -1 | 1) => {
    const dt = parseLocalDate(cursorMonth);
    dt.setMonth(dt.getMonth() + dir);
    setCursorMonth(toLocalDateStr(new Date(dt.getFullYear(), dt.getMonth(), 1, 12, 0, 0)));
  };

  const weekdayInitials =
    firstDayOfWeek === 'monday'
      ? ['M', 'T', 'W', 'T', 'F', 'S', 'S']
      : ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  return (
    <section
      className="rounded-2xl border p-5 space-y-4"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarIcon className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
          <h3 className="font-editorial text-lg font-semibold">Calendar Snapshot</h3>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onQuickAddEvent}
            className="min-h-[34px] px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Event</span>
          </button>
          <button
            type="button"
            onClick={() => navigateToCalendarDate(selectedDate)}
            className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--accent-primary)' }}
          >
            <span>Open Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Compact Mini Month */}
        <div
          className="md:col-span-5 rounded-xl border p-3.5 space-y-2.5"
          style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold truncate">{monthTitle}</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedDate(todayStr);
                  setCursorMonth(todayStr.slice(0, 7) + '-01');
                }}
                className="px-2 py-1 rounded-md border text-[11px] font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--accent-primary)',
                }}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
                className="w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
                className="w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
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
            {monthDates.map((d) => {
              const inMonth = d.slice(0, 7) === cursorMonth.slice(0, 7);
              const isToday = d === todayStr;
              const isSelected = d === selectedDate;
              const hasItems = activeDatesSet.has(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => setSelectedDate(d)}
                  onDoubleClick={() => navigateToCalendarDate(d, 'day')}
                  aria-label={`Select ${d}`}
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
                    opacity: inMonth ? 1 : 0.35,
                    fontWeight: isToday || isSelected ? 600 : 400,
                  }}
                >
                  <span>{Number(d.slice(8, 10))}</span>
                  {hasItems ? (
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
        </div>

        {/* Selected Date Schedule */}
        <div className="md:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {selectedDate === todayStr ? "Today's Schedule" : `Schedule · ${formatShortDate(selectedDate)}`}
            </span>
            <button
              type="button"
              onClick={() => navigateToCalendarDate(selectedDate, 'day')}
              className="text-[11px] font-medium underline cursor-pointer"
              style={{ color: 'var(--accent-primary)' }}
            >
              View Day Grid
            </button>
          </div>

          {selectedDayItems.length === 0 ? (
            <div
              className="rounded-xl border p-5 text-center space-y-2"
              style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                No classes, sessions, or deadlines on {formatShortDate(selectedDate)}.
              </p>
              <button
                type="button"
                onClick={() => navigateToCalendarDate(selectedDate, 'day')}
                className="text-xs font-medium cursor-pointer"
                style={{ color: 'var(--accent-primary)' }}
              >
                Schedule in Calendar
              </button>
            </div>
          ) : (
            <div className="space-y-2 max-h-[245px] overflow-y-auto pr-0.5">
              {selectedDayItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="w-full text-left rounded-xl border p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div className="text-[11px] capitalize" style={{ color: 'var(--text-muted)' }}>
                        {item.meta}
                      </div>
                    </div>
                  </div>
                  {item.time ? (
                    <span
                      className="text-[11px] font-mono tabular-nums shrink-0"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatTimeDisplay(item.time, timeFormat)}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
