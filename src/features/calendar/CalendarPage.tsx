import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Filter,
  MapPin,
  PanelLeft,
  Plus,
  Repeat,
  Trash2,
  X,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
  ModalDialog,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  expandEventsForRange,
  isEventCalendarVisible,
  resolveEventVisuals,
  type ExpandedCalendarSegment,
  type ResolvedCalendarVisuals,
} from '../../lib/calendarEngine';
import {
  addDays,
  formatLongDate,
  formatShortDate,
  formatTimeDisplay,
  getWeekRange,
  parseLocalDate,
  toLocalDateStr,
} from '../../lib/dateUtils';
import type {
  CalendarEvent,
  CalendarViewMode,
  Exam,
  Task,
  UserCalendar,
} from '../../types/study';
import { CalendarManagerModal } from './CalendarManagerModal';
import { CalendarSidebar } from './CalendarSidebar';
import { EventFormModal } from './EventFormModal';
import { TimeGridView } from './TimeGridView';
import { YearOverviewView } from './YearOverviewView';

interface UnifiedAgendaEntry {
  key: string;
  kind: 'event' | 'task' | 'exam';
  date: string;
  time: string;
  endTime?: string;
  title: string;
  subtitle: string;
  courseId: string;
  accentColor: string;
  visuals?: ResolvedCalendarVisuals;
  occurrenceDate?: string;
  sourceEvent?: CalendarEvent;
  sourceTask?: Task;
  sourceExam?: Exam;
}

export const CalendarPage: React.FC = () => {
  const {
    workspace,
    calendarJumpRequest,
    clearCalendarJumpRequest,
    updatePreferences,
    saveEvent,
    deleteEvent,
    excludeEventOccurrence,
    detachEventOccurrence,
    deleteCalendar,
    dueReminders,
    dismissReminderAlert,
    setActiveNav,
    setSelectedExamId,
    notify,
  } = useWorkspace();

  const todayStr = toLocalDateStr(new Date());
  const firstDayOfWeek = workspace.preferences.firstDayOfWeek;
  const timeFormat = workspace.preferences.timeFormat;
  const startHour = workspace.preferences.calendarStartHour ?? 7;
  const endHour = workspace.preferences.calendarEndHour ?? 22;

  const [viewMode, setViewMode] = useState<CalendarViewMode>(
    workspace.preferences.defaultCalendarView || 'week'
  );
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [cursorMonthDate, setCursorMonthDate] = useState(todayStr);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [showTasksOverlay, setShowTasksOverlay] = useState(true);
  const [showExamsOverlay, setShowExamsOverlay] = useState(true);

  const [eventModalOpen, setEventModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [editingOccurrenceDate, setEditingOccurrenceDate] = useState<string | null>(null);
  const [slotDefaults, setSlotDefaults] = useState<{
    date: string;
    startTime?: string;
    endTime?: string;
    allDay?: boolean;
  }>({ date: todayStr });

  const [deleteEventTarget, setDeleteEventTarget] = useState<{
    event: CalendarEvent;
    occurrenceDate: string;
  } | null>(null);

  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [editingCalendar, setEditingCalendar] = useState<UserCalendar | null>(null);
  const [deleteCalendarTarget, setDeleteCalendarTarget] = useState<UserCalendar | null>(null);

  // Sync view mode when default preference updates (e.g. changed in Settings)
  useEffect(() => {
    if (workspace.preferences.defaultCalendarView) {
      setViewMode(workspace.preferences.defaultCalendarView);
    }
  }, [workspace.preferences.defaultCalendarView]);

  // Handle direct date jump from Dashboard Mini Calendar or Schedule
  useEffect(() => {
    if (!calendarJumpRequest) return;
    setSelectedDate(calendarJumpRequest.date);
    setCursorMonthDate(calendarJumpRequest.date);
    if (calendarJumpRequest.view) {
      setViewMode(calendarJumpRequest.view);
    }
    clearCalendarJumpRequest();
  }, [calendarJumpRequest, clearCalendarJumpRequest]);

  const handleViewChange = (mode: CalendarViewMode) => {
    setViewMode(mode);
    void updatePreferences({ defaultCalendarView: mode });
  };

  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  const weekDates = useMemo(
    () => getWeekRange(selectedDate, firstDayOfWeek).dates,
    [selectedDate, firstDayOfWeek]
  );

  const selectedYear = Number(selectedDate.slice(0, 4)) || new Date().getFullYear();

  // Determine range window for expansion
  const { rangeStart, rangeEnd, monthGridDates, headerTitle } = useMemo(() => {
    const dt = parseLocalDate(cursorMonthDate);
    const year = dt.getFullYear();
    const month = dt.getMonth();
    const firstOfMonth = new Date(year, month, 1, 12, 0, 0);
    const gridStart = getWeekRange(toLocalDateStr(firstOfMonth), firstDayOfWeek).start;
    const gridDates: string[] = [];
    for (let i = 0; i < 42; i++) {
      gridDates.push(addDays(gridStart, i));
    }

    if (viewMode === 'day') {
      return {
        rangeStart: selectedDate,
        rangeEnd: selectedDate,
        monthGridDates: gridDates,
        headerTitle: formatLongDate(selectedDate),
      };
    }

    if (viewMode === 'week') {
      const start = weekDates[0];
      const end = weekDates[weekDates.length - 1];
      const sDt = parseLocalDate(start);
      const eDt = parseLocalDate(end);
      const title =
        sDt.getMonth() === eDt.getMonth()
          ? `${sDt.toLocaleDateString(undefined, { month: 'long' })} ${sDt.getDate()}–${eDt.getDate()}, ${eDt.getFullYear()}`
          : `${sDt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${eDt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
      return {
        rangeStart: start,
        rangeEnd: end,
        monthGridDates: gridDates,
        headerTitle: title,
      };
    }

    if (viewMode === 'year') {
      return {
        rangeStart: `${selectedYear}-01-01`,
        rangeEnd: `${selectedYear}-12-31`,
        monthGridDates: gridDates,
        headerTitle: `${selectedYear}`,
      };
    }

    if (viewMode === 'agenda') {
      return {
        rangeStart: selectedDate,
        rangeEnd: addDays(selectedDate, 45),
        monthGridDates: gridDates,
        headerTitle: `Agenda from ${formatShortDate(selectedDate)}`,
      };
    }

    // Month view
    return {
      rangeStart: gridDates[0],
      rangeEnd: gridDates[gridDates.length - 1],
      monthGridDates: gridDates,
      headerTitle: firstOfMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    };
  }, [cursorMonthDate, firstDayOfWeek, viewMode, selectedDate, weekDates, selectedYear]);

  // Visible calendars filtered events
  const visibleEvents = useMemo(
    () => workspace.events.filter((ev) => isEventCalendarVisible(ev, workspace.calendars)),
    [workspace.events, workspace.calendars]
  );

  const rangeSegments = useMemo(
    () => expandEventsForRange(visibleEvents, rangeStart, rangeEnd),
    [visibleEvents, rangeStart, rangeEnd]
  );

  const visibleTasksInRange = useMemo(() => {
    if (!showTasksOverlay) return [];
    return workspace.tasks.filter(
      (t) => Boolean(t.dueDate) && t.dueDate >= rangeStart && t.dueDate <= rangeEnd
    );
  }, [showTasksOverlay, workspace.tasks, rangeStart, rangeEnd]);

  const visibleExamsInRange = useMemo(() => {
    if (!showExamsOverlay) return [];
    return workspace.exams.filter(
      (ex) => Boolean(ex.date) && ex.date >= rangeStart && ex.date <= rangeEnd
    );
  }, [showExamsOverlay, workspace.exams, rangeStart, rangeEnd]);

  // Unified entries by date (used by Month, Year density, Agenda, and Day list)
  const unifiedEntries = useMemo(() => {
    const list: UnifiedAgendaEntry[] = [];

    for (const seg of rangeSegments) {
      const visuals = resolveEventVisuals(seg.event, workspace.calendars);
      list.push({
        key: seg.segmentKey,
        kind: 'event',
        date: seg.displayDate,
        time: seg.isAllDay ? '' : seg.startTimeLabel,
        endTime: seg.isAllDay ? '' : seg.endTimeLabel,
        title: seg.event.title,
        subtitle: `${seg.event.eventType.replace('_', ' ')}${seg.isRecurringInstance ? ' · recurring' : ''}${seg.isCrossMidnightContinuation ? ' · cont.' : ''}`,
        courseId: seg.event.courseId,
        accentColor: visuals.solid,
        visuals,
        occurrenceDate: seg.occurrenceDate,
        sourceEvent: seg.event,
      });
    }

    for (const task of visibleTasksInRange) {
      list.push({
        key: `task_${task.id}`,
        kind: 'task',
        date: task.dueDate,
        time: task.dueTime,
        title: task.title,
        subtitle: `Task · ${task.status === 'completed' ? 'Completed' : task.priority + ' priority'}`,
        courseId: task.courseId,
        accentColor: task.status === 'completed' ? 'var(--status-success)' : 'var(--status-warning)',
        sourceTask: task,
      });
    }

    for (const exam of visibleExamsInRange) {
      list.push({
        key: `exam_${exam.id}`,
        kind: 'exam',
        date: exam.date,
        time: exam.time,
        title: exam.name,
        subtitle: `${exam.examType} exam`,
        courseId: exam.courseId,
        accentColor: 'var(--status-danger)',
        sourceExam: exam,
      });
    }

    return list.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.time || '00:00').localeCompare(b.time || '00:00');
    });
  }, [rangeSegments, visibleTasksInRange, visibleExamsInRange, workspace.calendars]);

  const entriesByDate = useMemo(() => {
    const map = new Map<string, UnifiedAgendaEntry[]>();
    for (const entry of unifiedEntries) {
      if (!map.has(entry.date)) map.set(entry.date, []);
      map.get(entry.date)!.push(entry);
    }
    return map;
  }, [unifiedEntries]);

  const countsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const [d, list] of entriesByDate.entries()) {
      map.set(d, list.length);
    }
    return map;
  }, [entriesByDate]);

  const selectedDayEntries = entriesByDate.get(selectedDate) || [];

  const shiftPeriod = (dir: -1 | 1) => {
    if (viewMode === 'year') {
      const nextYear = selectedYear + dir;
      const next = `${nextYear}-${selectedDate.slice(5)}`;
      setSelectedDate(next);
      setCursorMonthDate(next);
    } else if (viewMode === 'month') {
      const dt = parseLocalDate(cursorMonthDate);
      dt.setMonth(dt.getMonth() + dir);
      const next = toLocalDateStr(dt);
      setCursorMonthDate(next);
      setSelectedDate(next);
    } else if (viewMode === 'week') {
      const next = addDays(selectedDate, dir * 7);
      setSelectedDate(next);
      setCursorMonthDate(next);
    } else if (viewMode === 'agenda') {
      const next = addDays(selectedDate, dir * 14);
      setSelectedDate(next);
      setCursorMonthDate(next);
    } else {
      const next = addDays(selectedDate, dir);
      setSelectedDate(next);
      setCursorMonthDate(next);
    }
  };

  const openCreateModal = (date = selectedDate, startTime?: string, endTime?: string) => {
    setEditingEvent(null);
    setEditingOccurrenceDate(null);
    setSlotDefaults({ date, startTime, endTime });
    setEventModalOpen(true);
  };

  const openEditModal = (event: CalendarEvent, occurrenceDate: string) => {
    setEditingEvent(event);
    setEditingOccurrenceDate(occurrenceDate);
    setEventModalOpen(true);
  };

  const handleMoveOrResizeEvent = async (
    event: CalendarEvent,
    occurrenceDate: string,
    nextDate: string,
    nextStartTime: string,
    nextEndTime: string
  ) => {
    if (event.recurrence !== 'none' && occurrenceDate !== nextDate) {
      await detachEventOccurrence(event, occurrenceDate, {
        ...event,
        date: nextDate,
        endDate: '',
        startTime: nextStartTime,
        endTime: nextEndTime,
      });
      notify('success', `Moved occurrence to ${formatShortDate(nextDate)} (${nextStartTime}).`);
      return;
    }

    await saveEvent(
      {
        ...event,
        date: event.recurrence === 'none' ? nextDate : event.date,
        startTime: nextStartTime,
        endTime: nextEndTime,
      },
      false
    );
    notify('success', `Updated "${event.title}" to ${nextStartTime}–${nextEndTime}.`);
  };

  const weekdayHeaders =
    firstDayOfWeek === 'monday'
      ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
      : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  const renderEntryCard = (entry: UnifiedAgendaEntry) => {
    const course = courseMap.get(entry.courseId);
    return (
      <div
        key={entry.key}
        className="rounded-xl border p-3.5 flex items-start justify-between gap-3"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: entry.accentColor }}
              aria-hidden="true"
            />
            <span className="text-sm font-semibold truncate">{entry.title}</span>
          </div>
          <div
            className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <span className="capitalize">{entry.subtitle}</span>
            {entry.time ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatTimeDisplay(entry.time, timeFormat)}
                  {entry.endTime && entry.endTime !== '24:00'
                    ? `–${formatTimeDisplay(entry.endTime, timeFormat)}`
                    : ''}
                </span>
              </>
            ) : entry.sourceEvent?.allDay ? (
              <>
                <span aria-hidden="true">·</span>
                <span>All day</span>
              </>
            ) : null}
            {course ? (
              <>
                <span aria-hidden="true">·</span>
                <CourseLabel code={course.code} color={course.color} />
              </>
            ) : null}
            {entry.sourceEvent?.location ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {entry.sourceEvent.location}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {entry.sourceEvent ? (
            <>
              <button
                type="button"
                onClick={() =>
                  openEditModal(entry.sourceEvent!, entry.occurrenceDate || entry.date)
                }
                aria-label={`Edit event ${entry.title}`}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setDeleteEventTarget({
                    event: entry.sourceEvent!,
                    occurrenceDate: entry.occurrenceDate || entry.date,
                  })
                }
                aria-label={`Delete event ${entry.title}`}
                className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center cursor-pointer"
                style={{ color: 'var(--status-danger)' }}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          ) : entry.sourceExam ? (
            <button
              type="button"
              onClick={() => {
                setSelectedExamId(entry.sourceExam!.id);
                setActiveNav('exams');
              }}
              className="px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              Open Exam
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveNav('tasks')}
              className="px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
            >
              View Task
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Upcoming Event In-App Reminders */}
      {dueReminders.length > 0 ? (
        <div className="space-y-2">
          {dueReminders.slice(0, 2).map((alert) => (
            <div
              key={alert.alertKey}
              role="status"
              className="rounded-xl border px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-primary)',
                color: 'var(--text-primary)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-primary)' }} />
                <span className="truncate">
                  <strong>{alert.event.title}</strong>{' '}
                  {alert.minutesUntilStart === 0
                    ? `is starting now (${formatTimeDisplay(alert.event.startTime, timeFormat)})`
                    : `starts in ${alert.minutesUntilStart}m (${formatTimeDisplay(alert.event.startTime, timeFormat)})`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => dismissReminderAlert(alert.alertKey)}
                aria-label="Dismiss event reminder"
                className="p-1 cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* Top Google Calendar-Style Toolbar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle calendar sidebar"
            className="hidden lg:inline-flex min-w-[42px] min-h-[42px] rounded-xl border items-center justify-center cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="lg:hidden min-h-[42px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Calendars</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateModal(selectedDate)}
            className="min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Plus className="w-4 h-4" />
            <span>Create</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedDate(todayStr);
              setCursorMonthDate(todayStr);
            }}
            className="min-h-[42px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            Today
          </button>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              aria-label="Previous period"
              className="min-w-[40px] min-h-[42px] rounded-xl border flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              aria-label="Next period"
              className="min-w-[40px] min-h-[42px] rounded-xl border flex items-center justify-center cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <h2 className="font-editorial text-lg sm:text-xl font-semibold ml-1 truncate">
            {headerTitle}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Date Jump Picker */}
          <label className="sr-only" htmlFor="cal-date-jump">
            Jump to date
          </label>
          <input
            id="cal-date-jump"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (!e.target.value) return;
              setSelectedDate(e.target.value);
              setCursorMonthDate(e.target.value);
            }}
            aria-label="Jump to date"
            className="min-h-[42px] px-3 rounded-xl border text-xs font-mono"
            style={{
              backgroundColor: 'var(--bg-card)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />

          {/* View Switcher */}
          <div
            className="flex items-center gap-1 p-1 rounded-xl border overflow-x-auto"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            {(['day', 'week', 'month', 'year', 'agenda'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => handleViewChange(m)}
                className="px-2.5 sm:px-3 py-1.5 min-h-[34px] rounded-lg text-xs font-medium capitalize cursor-pointer whitespace-nowrap"
                style={{
                  backgroundColor: viewMode === m ? 'var(--bg-elevated)' : 'transparent',
                  color: viewMode === m ? 'var(--accent-primary)' : 'var(--text-secondary)',
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: Collapsible Sidebar + Active View */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {sidebarOpen ? (
          <aside className="hidden lg:block w-64 shrink-0">
            <CalendarSidebar
              selectedDate={selectedDate}
              todayStr={todayStr}
              firstDayOfWeek={firstDayOfWeek}
              showTasksOverlay={showTasksOverlay}
              showExamsOverlay={showExamsOverlay}
              onToggleTasksOverlay={() => setShowTasksOverlay((v) => !v)}
              onToggleExamsOverlay={() => setShowExamsOverlay((v) => !v)}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setCursorMonthDate(d);
              }}
              onJumpToView={(v) => handleViewChange(v)}
              onOpenCreateCalendar={() => {
                setEditingCalendar(null);
                setCalendarModalOpen(true);
              }}
              onOpenEditCalendar={(cal) => {
                setEditingCalendar(cal);
                setCalendarModalOpen(true);
              }}
              onDeleteCalendar={(cal) => setDeleteCalendarTarget(cal)}
            />
          </aside>
        ) : null}

        <div className="flex-1 min-w-0 w-full">
          {viewMode === 'day' || viewMode === 'week' ? (
            <TimeGridView
              dates={viewMode === 'day' ? [selectedDate] : weekDates}
              todayStr={todayStr}
              selectedDate={selectedDate}
              segments={rangeSegments}
              allDayTasks={visibleTasksInRange.filter((t) => !t.dueTime)}
              timedTasks={visibleTasksInRange.filter((t) => Boolean(t.dueTime))}
              allDayExams={visibleExamsInRange.filter((ex) => !ex.time)}
              timedExams={visibleExamsInRange.filter((ex) => Boolean(ex.time))}
              startHour={startHour}
              endHour={endHour}
              timeFormat={timeFormat}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setCursorMonthDate(d);
              }}
              onCreateAtSlot={(d, s, e) => openCreateModal(d, s, e)}
              onEditEvent={openEditModal}
              onDeleteEvent={(ev, occDate) =>
                setDeleteEventTarget({ event: ev, occurrenceDate: occDate })
              }
              onMoveOrResizeEvent={handleMoveOrResizeEvent}
              onOpenExam={(examId) => {
                setSelectedExamId(examId);
                setActiveNav('exams');
              }}
              onOpenTasks={() => setActiveNav('tasks')}
            />
          ) : null}

          {viewMode === 'month' ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div
                className="xl:col-span-8 rounded-2xl border p-3 sm:p-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="grid grid-cols-7 gap-1 mb-2">
                  {weekdayHeaders.map((day) => (
                    <div
                      key={day}
                      className="text-center text-[11px] font-medium py-1"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {day}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1">
                  {monthGridDates.map((dateStr) => {
                    const isCurrentMonth =
                      dateStr.slice(0, 7) === cursorMonthDate.slice(0, 7);
                    const isToday = dateStr === todayStr;
                    const isSelected = dateStr === selectedDate;
                    const items = entriesByDate.get(dateStr) || [];

                    return (
                      <div
                        key={dateStr}
                        onClick={() => setSelectedDate(dateStr)}
                        onDoubleClick={() => openCreateModal(dateStr)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedDate(dateStr);
                          }
                        }}
                        aria-label={`${dateStr}, ${items.length} items`}
                        className="min-h-[66px] sm:min-h-[92px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer"
                        style={{
                          backgroundColor: isSelected
                            ? 'var(--accent-soft)'
                            : isToday
                              ? 'var(--bg-elevated)'
                              : 'transparent',
                          borderColor: isSelected
                            ? 'var(--accent-primary)'
                            : isToday
                              ? 'var(--border-strong)'
                              : 'var(--border-subtle)',
                          opacity: isCurrentMonth ? 1 : 0.45,
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className="text-xs font-mono tabular-nums font-semibold"
                            style={{
                              color: isToday ? 'var(--accent-primary)' : 'var(--text-primary)',
                            }}
                          >
                            {Number(dateStr.slice(8, 10))}
                          </span>
                        </div>

                        {items.length > 0 ? (
                          <div className="space-y-0.5 w-full overflow-hidden">
                            <div className="hidden sm:block space-y-0.5">
                              {items.slice(0, 3).map((item) => {
                                const isBoldEvent = item.visuals?.style === 'bold';
                                return (
                                  <div
                                    key={item.key}
                                    className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] truncate border-l-2"
                                    style={{
                                      backgroundColor: item.visuals
                                        ? item.visuals.background
                                        : 'var(--bg-elevated)',
                                      borderLeftColor: item.accentColor,
                                      color: item.visuals
                                        ? item.visuals.text
                                        : 'var(--text-primary)',
                                    }}
                                  >
                                    {!isBoldEvent ? (
                                      <span
                                        className="w-1.5 h-1.5 rounded-full shrink-0"
                                        style={{ backgroundColor: item.accentColor }}
                                      />
                                    ) : null}
                                    <span className="truncate font-medium">{item.title}</span>
                                  </div>
                                );
                              })}
                              {items.length > 3 ? (
                                <div
                                  className="text-[10px] font-mono px-1"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  +{items.length - 3} more
                                </div>
                              ) : null}
                            </div>
                            <div className="flex sm:hidden items-center gap-1">
                              {items.slice(0, 3).map((item) => (
                                <span
                                  key={item.key}
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: item.accentColor }}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Selected Day Panel */}
              <aside
                className="xl:col-span-4 rounded-2xl border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-lg font-semibold">
                      {formatShortDate(selectedDate)}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                      {selectedDayEntries.length} scheduled item
                      {selectedDayEntries.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openCreateModal(selectedDate)}
                    className="min-h-[38px] px-3 rounded-xl border text-xs font-medium cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    + Event
                  </button>
                </div>

                {selectedDayEntries.length === 0 ? (
                  <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
                    Nothing scheduled for {formatShortDate(selectedDate)}.
                  </p>
                ) : (
                  <div className="space-y-2.5">{selectedDayEntries.map(renderEntryCard)}</div>
                )}
              </aside>
            </div>
          ) : null}

          {viewMode === 'year' ? (
            <YearOverviewView
              year={selectedYear}
              selectedDate={selectedDate}
              todayStr={todayStr}
              firstDayOfWeek={firstDayOfWeek}
              countsByDate={countsByDate}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setCursorMonthDate(d);
                handleViewChange('day');
              }}
              onSelectMonth={(mFirst) => {
                setSelectedDate(mFirst);
                setCursorMonthDate(mFirst);
                handleViewChange('month');
              }}
            />
          ) : null}

          {viewMode === 'agenda' ? (
            unifiedEntries.length === 0 ? (
              <EmptyState
                icon={<CalendarIcon className="w-5 h-5" />}
                title="No upcoming schedule"
                description="Create classes, study sessions, or deadlines—or enable hidden calendars in the sidebar."
                actionLabel="Create Event"
                onAction={() => openCreateModal(selectedDate)}
              />
            ) : (
              <div
                className="rounded-2xl border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-editorial text-lg font-semibold">
                    Upcoming 45 Days
                  </h3>
                  <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    {unifiedEntries.length} items
                  </span>
                </div>
                <div className="space-y-2.5">
                  {unifiedEntries.map((entry) => (
                    <div key={entry.key} className="space-y-1">
                      <div
                        className="text-[11px] font-mono tabular-nums"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatLongDate(entry.date)}
                      </div>
                      {renderEntryCard(entry)}
                    </div>
                  ))}
                </div>
              </div>
            )
          ) : null}
        </div>
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileDrawerOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Calendars and Mini Month"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
        >
          <div
            className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border p-4 space-y-4"
            style={{
              backgroundColor: 'var(--bg-main)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="font-editorial text-lg font-semibold">Calendars &amp; Jump</span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close calendars drawer"
                className="min-w-[40px] min-h-[40px] rounded-xl border flex items-center justify-center"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <CalendarSidebar
              selectedDate={selectedDate}
              todayStr={todayStr}
              firstDayOfWeek={firstDayOfWeek}
              showTasksOverlay={showTasksOverlay}
              showExamsOverlay={showExamsOverlay}
              onToggleTasksOverlay={() => setShowTasksOverlay((v) => !v)}
              onToggleExamsOverlay={() => setShowExamsOverlay((v) => !v)}
              onSelectDate={(d) => {
                setSelectedDate(d);
                setCursorMonthDate(d);
                setMobileDrawerOpen(false);
              }}
              onJumpToView={(v) => {
                handleViewChange(v);
                setMobileDrawerOpen(false);
              }}
              onOpenCreateCalendar={() => {
                setEditingCalendar(null);
                setCalendarModalOpen(true);
              }}
              onOpenEditCalendar={(cal) => {
                setEditingCalendar(cal);
                setCalendarModalOpen(true);
              }}
              onDeleteCalendar={(cal) => setDeleteCalendarTarget(cal)}
            />
          </div>
        </div>
      ) : null}

      <EventFormModal
        open={eventModalOpen}
        initialEvent={editingEvent}
        occurrenceDate={editingOccurrenceDate}
        defaultDate={slotDefaults.date}
        defaultStartTime={slotDefaults.startTime}
        defaultEndTime={slotDefaults.endTime}
        defaultAllDay={slotDefaults.allDay}
        onClose={() => {
          setEventModalOpen(false);
          setEditingEvent(null);
          setEditingOccurrenceDate(null);
        }}
      />

      <CalendarManagerModal
        open={calendarModalOpen}
        initialCalendar={editingCalendar}
        onClose={() => {
          setCalendarModalOpen(false);
          setEditingCalendar(null);
        }}
      />

      {/* Delete Event Dialog (with Single Occurrence vs Entire Series for recurring) */}
      {deleteEventTarget && deleteEventTarget.event.recurrence !== 'none' ? (
        <ModalDialog
          open
          onClose={() => setDeleteEventTarget(null)}
          title="Delete Recurring Event"
          subtitle={`"${deleteEventTarget.event.title}" repeats ${deleteEventTarget.event.recurrence}.`}
          maxWidthClass="max-w-md"
        >
          <div className="space-y-3">
            <button
              type="button"
              onClick={async () => {
                const { event, occurrenceDate } = deleteEventTarget;
                setDeleteEventTarget(null);
                await excludeEventOccurrence(event, occurrenceDate);
                notify('success', `Removed occurrence on ${formatShortDate(occurrenceDate)}.`);
              }}
              className="w-full min-h-[44px] px-4 rounded-xl border text-sm font-medium flex items-center justify-between cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <span>Delete this occurrence only</span>
              <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                {deleteEventTarget.occurrenceDate}
              </span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const { event } = deleteEventTarget;
                setDeleteEventTarget(null);
                await deleteEvent(event.id);
                notify('success', 'Deleted entire recurring series.');
              }}
              className="w-full min-h-[44px] px-4 rounded-xl text-sm font-semibold text-white flex items-center justify-between cursor-pointer"
              style={{ backgroundColor: 'var(--status-danger)' }}
            >
              <span>Delete all events in series</span>
              <Repeat className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setDeleteEventTarget(null)}
              className="w-full min-h-[42px] px-4 rounded-xl border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-card)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Cancel
            </button>
          </div>
        </ModalDialog>
      ) : (
        <ConfirmDialog
          open={Boolean(deleteEventTarget)}
          title="Delete Calendar Event"
          message={`Remove "${deleteEventTarget?.event.title || ''}" from your calendar?`}
          onCancel={() => setDeleteEventTarget(null)}
          onConfirm={async () => {
            if (!deleteEventTarget) return;
            const id = deleteEventTarget.event.id;
            setDeleteEventTarget(null);
            await deleteEvent(id);
            notify('success', 'Event deleted.');
          }}
        />
      )}

      {/* Delete Calendar Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteCalendarTarget)}
        title="Delete Calendar"
        message={`Delete "${deleteCalendarTarget?.name || ''}"? Events assigned to it will remain available under your default calendar.`}
        onCancel={() => setDeleteCalendarTarget(null)}
        onConfirm={async () => {
          if (!deleteCalendarTarget) return;
          const target = deleteCalendarTarget;
          setDeleteCalendarTarget(null);
          await deleteCalendar(target.id);
          notify('success', `Deleted calendar "${target.name}".`);
        }}
      />
    </div>
  );
};
