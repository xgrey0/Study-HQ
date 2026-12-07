import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  MoveVertical,
  Repeat,
  Trash2,
} from 'lucide-react';
import { CourseLabel, ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  computeOverlappingColumns,
  minutesToTime,
  resolveEventVisuals,
  timeToMinutes,
  type ExpandedCalendarSegment,
} from '../../lib/calendarEngine';
import { formatLongDate, formatTimeDisplay, parseLocalDate } from '../../lib/dateUtils';
import type { CalendarEvent, Exam, Task, TimeFormat } from '../../types/study';

interface TimeGridViewProps {
  dates: string[]; // 1 date for Day view, 7 dates for Week view
  todayStr: string;
  selectedDate: string;
  segments: ExpandedCalendarSegment[];
  allDayTasks: Task[];
  timedTasks: Task[];
  allDayExams: Exam[];
  timedExams: Exam[];
  startHour: number;
  endHour: number;
  timeFormat: TimeFormat;
  onSelectDate: (date: string) => void;
  onCreateAtSlot: (date: string, startTime: string, endTime: string) => void;
  onEditEvent: (event: CalendarEvent, occurrenceDate: string) => void;
  onDeleteEvent: (event: CalendarEvent, occurrenceDate: string) => void;
  onMoveOrResizeEvent: (
    event: CalendarEvent,
    occurrenceDate: string,
    nextDate: string,
    nextStartTime: string,
    nextEndTime: string
  ) => Promise<void>;
  onOpenExam: (examId: string) => void;
  onOpenTasks: () => void;
}

const HOUR_HEIGHT = 56; // px per hour

interface DragPreview {
  segmentKey: string;
  mode: 'move' | 'resize';
  targetDate: string;
  startMinutes: number;
  endMinutes: number;
}

export const TimeGridView: React.FC<TimeGridViewProps> = ({
  dates,
  todayStr,
  selectedDate,
  segments,
  allDayTasks,
  timedTasks,
  allDayExams,
  timedExams,
  startHour,
  endHour,
  timeFormat,
  onSelectDate,
  onCreateAtSlot,
  onEditEvent,
  onDeleteEvent,
  onMoveOrResizeEvent,
  onOpenExam,
  onOpenTasks,
}) => {
  const { workspace, saveTask, notify } = useWorkspace();
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  const [inspectedSegment, setInspectedSegment] = useState<ExpandedCalendarSegment | null>(null);
  const [dragPreview, setDragPreview] = useState<DragPreview | null>(null);

  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );
  const taskMap = useMemo(
    () => new Map(workspace.tasks.map((t) => [t.id, t])),
    [workspace.tasks]
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Automatically widen visible hours if an event on visible dates starts earlier or ends later
  const { visibleStartHour, visibleEndHour } = useMemo(() => {
    let minH = startHour;
    let maxH = endHour;
    for (const seg of segments) {
      if (seg.isAllDay) continue;
      minH = Math.min(minH, Math.floor(seg.startMinutes / 60));
      maxH = Math.max(maxH, Math.ceil(seg.endMinutes / 60));
    }
    for (const t of timedTasks) {
      if (t.dueTime) {
        const m = timeToMinutes(t.dueTime);
        minH = Math.min(minH, Math.floor(m / 60));
        maxH = Math.max(maxH, Math.min(24, Math.ceil((m + 30) / 60)));
      }
    }
    for (const ex of timedExams) {
      if (ex.time) {
        const m = timeToMinutes(ex.time);
        minH = Math.min(minH, Math.floor(m / 60));
        maxH = Math.max(maxH, Math.min(24, Math.ceil((m + 90) / 60)));
      }
    }
    return {
      visibleStartHour: Math.max(0, minH),
      visibleEndHour: Math.min(24, Math.max(minH + 1, maxH)),
    };
  }, [startHour, endHour, segments, timedTasks, timedExams]);

  const hours = useMemo(() => {
    const arr: number[] = [];
    for (let h = visibleStartHour; h < visibleEndHour; h++) arr.push(h);
    return arr;
  }, [visibleStartHour, visibleEndHour]);

  const totalGridMinutes = (visibleEndHour - visibleStartHour) * 60;
  const totalGridHeight = (visibleEndHour - visibleStartHour) * HOUR_HEIGHT;

  const formatHourLabel = (h: number) => {
    if (timeFormat === '24h') return `${String(h).padStart(2, '0')}:00`;
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hour12 = h % 12 === 0 ? 12 : h % 12;
    return `${hour12} ${suffix}`;
  };

  // Group all-day items & timed segments by displayDate
  const dayData = useMemo(() => {
    return dates.map((d) => {
      const dayAllDaySegs = segments.filter((s) => s.displayDate === d && s.isAllDay);
      const dayAllDayTasks = allDayTasks.filter((t) => t.dueDate === d);
      const dayAllDayExams = allDayExams.filter((ex) => ex.date === d);

      // Combine timed events + timed tasks + timed exams into a unified overlap layout
      type TimedItem =
        | {
            kind: 'event';
            key: string;
            startMinutes: number;
            endMinutes: number;
            segment: ExpandedCalendarSegment;
          }
        | {
            kind: 'task';
            key: string;
            startMinutes: number;
            endMinutes: number;
            task: Task;
          }
        | {
            kind: 'exam';
            key: string;
            startMinutes: number;
            endMinutes: number;
            exam: Exam;
          };

      const rawTimed: TimedItem[] = [];
      for (const seg of segments) {
        if (seg.displayDate === d && !seg.isAllDay) {
          rawTimed.push({
            kind: 'event',
            key: seg.segmentKey,
            startMinutes: seg.startMinutes,
            endMinutes: Math.max(seg.startMinutes + 20, seg.endMinutes),
            segment: seg,
          });
        }
      }
      for (const t of timedTasks) {
        if (t.dueDate === d && t.dueTime) {
          const startM = timeToMinutes(t.dueTime);
          rawTimed.push({
            kind: 'task',
            key: `task_${t.id}`,
            startMinutes: startM,
            endMinutes: Math.min(1440, startM + 45),
            task: t,
          });
        }
      }
      for (const ex of timedExams) {
        if (ex.date === d && ex.time) {
          const startM = timeToMinutes(ex.time);
          rawTimed.push({
            kind: 'exam',
            key: `exam_${ex.id}`,
            startMinutes: startM,
            endMinutes: Math.min(1440, startM + 90),
            exam: ex,
          });
        }
      }

      const positioned = computeOverlappingColumns(rawTimed);
      return {
        date: d,
        dayAllDaySegs,
        dayAllDayTasks,
        dayAllDayExams,
        positioned,
      };
    });
  }, [dates, segments, allDayTasks, allDayExams, timedTasks, timedExams]);

  const hasAnyAllDayRow = dayData.some(
    (d) =>
      d.dayAllDaySegs.length > 0 || d.dayAllDayTasks.length > 0 || d.dayAllDayExams.length > 0
  );

  // Pointer drag-and-drop & resize controller
  const startPointerInteraction = (
    e: React.PointerEvent<HTMLElement>,
    seg: ExpandedCalendarSegment,
    mode: 'move' | 'resize'
  ) => {
    // Only primary mouse button or touch
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (seg.isCrossMidnightContinuation) return;
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = seg.startMinutes;
    const origEnd = Math.max(origStart + 30, seg.endMinutes);
    const origDuration = Math.max(15, origEnd - origStart);
    const origDayIndex = dates.indexOf(seg.displayDate);

    let moved = false;
    let latestPreview: DragPreview = {
      segmentKey: seg.segmentKey,
      mode,
      targetDate: seg.displayDate,
      startMinutes: origStart,
      endMinutes: origEnd,
    };

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;

      const deltaMinsRaw = (dy / HOUR_HEIGHT) * 60;
      const deltaMinsSnapped = Math.round(deltaMinsRaw / 15) * 15;

      let targetDate = seg.displayDate;
      if (mode === 'move' && dates.length > 1 && gridContainerRef.current) {
        const rect = gridContainerRef.current.getBoundingClientRect();
        const colWidth = rect.width / dates.length;
        const colOffset = Math.round(dx / Math.max(40, colWidth));
        const nextIdx = Math.max(0, Math.min(dates.length - 1, origDayIndex + colOffset));
        targetDate = dates[nextIdx];
      }

      if (mode === 'move') {
        const nextStart = Math.max(
          0,
          Math.min(1440 - origDuration, origStart + deltaMinsSnapped)
        );
        latestPreview = {
          segmentKey: seg.segmentKey,
          mode,
          targetDate,
          startMinutes: nextStart,
          endMinutes: nextStart + origDuration,
        };
      } else {
        const nextEnd = Math.max(origStart + 15, Math.min(1440, origEnd + deltaMinsSnapped));
        latestPreview = {
          segmentKey: seg.segmentKey,
          mode,
          targetDate: seg.displayDate,
          startMinutes: origStart,
          endMinutes: nextEnd,
        };
      }

      setDragPreview({ ...latestPreview });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setDragPreview(null);

      if (!moved) {
        setInspectedSegment(seg);
        return;
      }

      if (
        latestPreview.targetDate !== seg.displayDate ||
        latestPreview.startMinutes !== origStart ||
        latestPreview.endMinutes !== origEnd
      ) {
        void onMoveOrResizeEvent(
          seg.event,
          seg.occurrenceDate,
          latestPreview.targetDate,
          minutesToTime(latestPreview.startMinutes),
          minutesToTime(latestPreview.endMinutes)
        );
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const handleSlotClick = (date: string, e: React.MouseEvent<HTMLDivElement>) => {
    if (dragPreview) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const offsetY = Math.max(0, e.clientY - rect.top);
    const clickedMinutes = visibleStartHour * 60 + (offsetY / HOUR_HEIGHT) * 60;
    const snappedStart = Math.max(0, Math.min(23 * 60, Math.floor(clickedMinutes / 30) * 30));
    const snappedEnd = Math.min(23 * 60 + 55, snappedStart + 60);
    onCreateAtSlot(date, minutesToTime(snappedStart), minutesToTime(snappedEnd));
  };

  const handleNudgeInspected = async (deltaStartMins: number, deltaDurationMins: number) => {
    if (!inspectedSegment) return;
    const ev = inspectedSegment.event;
    const curStart = timeToMinutes(ev.startTime || '09:00');
    const curEnd = Math.max(curStart + 15, timeToMinutes(ev.endTime || '10:00'));
    const duration = Math.max(15, curEnd - curStart + deltaDurationMins);
    const nextStart = Math.max(0, Math.min(23 * 60 + 45 - duration, curStart + deltaStartMins));
    const nextEnd = Math.min(23 * 60 + 59, nextStart + duration);
    await onMoveOrResizeEvent(
      ev,
      inspectedSegment.occurrenceDate,
      inspectedSegment.occurrenceDate,
      minutesToTime(nextStart),
      minutesToTime(nextEnd)
    );
    setInspectedSegment(null);
  };

  const showNowLine =
    nowMinutes >= visibleStartHour * 60 && nowMinutes <= visibleEndHour * 60;
  const nowTopPx = ((nowMinutes - visibleStartHour * 60) / 60) * HOUR_HEIGHT;

  return (
    <div
      className="rounded-2xl border overflow-hidden"
      style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
    >
      <div className="overflow-x-auto">
        <div className={dates.length > 1 ? 'min-w-[760px]' : 'w-full'}>
          {/* Day Headers */}
          <div
            className="grid border-b"
            style={{
              gridTemplateColumns: `64px repeat(${dates.length}, minmax(0, 1fr))`,
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-secondary)',
            }}
          >
            <div className="p-2 text-[10px] font-mono flex items-end justify-end pr-2" style={{ color: 'var(--text-muted)' }}>
              {timeFormat === '12h' ? '12h' : '24h'}
            </div>
            {dates.map((d) => {
              const dt = parseLocalDate(d);
              const isToday = d === todayStr;
              const isSelected = d === selectedDate;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className="py-2.5 px-2 border-l text-center cursor-pointer transition-colors"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div
                    className="text-[11px] font-medium uppercase tracking-wide"
                    style={{ color: isToday ? 'var(--accent-primary)' : 'var(--text-muted)' }}
                  >
                    {dt.toLocaleDateString(undefined, { weekday: 'short' })}
                  </div>
                  <div
                    className="mt-0.5 inline-flex items-center justify-center w-7 h-7 rounded-full text-sm font-mono font-semibold tabular-nums"
                    style={{
                      backgroundColor: isToday ? 'var(--accent-primary)' : 'transparent',
                      color: isToday ? 'var(--accent-foreground)' : 'var(--text-primary)',
                    }}
                  >
                    {dt.getDate()}
                  </div>
                </button>
              );
            })}
          </div>

          {/* All-Day / Tasks / Exams Strip */}
          {hasAnyAllDayRow ? (
            <div
              className="grid border-b"
              style={{
                gridTemplateColumns: `64px repeat(${dates.length}, minmax(0, 1fr))`,
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-elevated)',
              }}
            >
              <div
                className="p-2 text-[10px] font-medium flex items-center justify-end pr-2"
                style={{ color: 'var(--text-muted)' }}
              >
                All day
              </div>
              {dayData.map((col) => (
                <div
                  key={`allday_${col.date}`}
                  className="p-1.5 border-l space-y-1 min-h-[34px]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  {col.dayAllDaySegs.map((seg) => {
                    const visuals = resolveEventVisuals(seg.event, workspace.calendars);
                    return (
                      <button
                        key={seg.segmentKey}
                        type="button"
                        onClick={() => setInspectedSegment(seg)}
                        className="w-full text-left px-2 py-1 rounded-md text-[11px] font-medium truncate border-l-2 cursor-pointer"
                        style={{
                          backgroundColor: visuals.background,
                          borderLeftColor: visuals.border,
                          color: visuals.text,
                        }}
                      >
                        {seg.event.title}
                      </button>
                    );
                  })}
                  {col.dayAllDayExams.map((ex) => (
                    <button
                      key={`ad_ex_${ex.id}`}
                      type="button"
                      onClick={() => onOpenExam(ex.id)}
                      className="w-full text-left px-2 py-1 rounded-md text-[11px] font-medium truncate border-l-2 cursor-pointer"
                      style={{
                        backgroundColor: 'var(--status-danger-soft)',
                        borderLeftColor: 'var(--status-danger)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      Exam: {ex.name}
                    </button>
                  ))}
                  {col.dayAllDayTasks.map((t) => (
                    <button
                      key={`ad_t_${t.id}`}
                      type="button"
                      onClick={onOpenTasks}
                      className="w-full text-left px-2 py-1 rounded-md text-[11px] font-medium truncate border-l-2 cursor-pointer"
                      style={{
                        backgroundColor:
                          t.status === 'completed'
                            ? 'var(--status-success-soft)'
                            : 'var(--status-warning-soft)',
                        borderLeftColor:
                          t.status === 'completed'
                            ? 'var(--status-success)'
                            : 'var(--status-warning)',
                        color: 'var(--text-primary)',
                        textDecoration: t.status === 'completed' ? 'line-through' : 'none',
                      }}
                    >
                      Due: {t.title}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : null}

          {/* Hourly Time Grid */}
          <div
            className="grid relative"
            style={{
              gridTemplateColumns: `64px repeat(${dates.length}, minmax(0, 1fr))`,
              height: `${totalGridHeight}px`,
            }}
          >
            {/* Left Hour Axis */}
            <div className="relative select-none" style={{ backgroundColor: 'var(--bg-secondary)' }}>
              {hours.map((h) => (
                <div
                  key={h}
                  style={{ height: `${HOUR_HEIGHT}px`, borderColor: 'var(--border-subtle)' }}
                  className="border-b pr-2 pt-1 text-right text-[10px] font-mono tabular-nums"
                >
                  <span style={{ color: 'var(--text-muted)' }}>{formatHourLabel(h)}</span>
                </div>
              ))}
            </div>

            {/* Day Columns Container */}
            <div
              ref={gridContainerRef}
              className="grid relative"
              style={{
                gridColumn: `span ${dates.length} / span ${dates.length}`,
                gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))`,
              }}
            >
              {dayData.map((col) => {
                const isTodayCol = col.date === todayStr;
                return (
                  <div
                    key={col.date}
                    onClick={(e) => handleSlotClick(col.date, e)}
                    className="relative border-l cursor-crosshair"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: isTodayCol ? 'rgba(232, 180, 93, 0.03)' : 'transparent',
                    }}
                  >
                    {/* Hour Horizontal Lines */}
                    {hours.map((h) => (
                      <div
                        key={h}
                        style={{ height: `${HOUR_HEIGHT}px`, borderColor: 'var(--border-subtle)' }}
                        className="border-b"
                      />
                    ))}

                    {/* Current Time Indicator */}
                    {isTodayCol && showNowLine ? (
                      <div
                        className="absolute left-0 right-0 z-20 pointer-events-none flex items-center"
                        style={{ top: `${nowTopPx}px` }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full -ml-1.5"
                          style={{ backgroundColor: 'var(--status-danger)' }}
                        />
                        <div
                          className="flex-1 h-[2px]"
                          style={{ backgroundColor: 'var(--status-danger)' }}
                        />
                      </div>
                    ) : null}

                    {/* Positioned Overlapping Event Blocks */}
                    {col.positioned.map(({ item, column, totalColumns }) => {
                      const isDragged =
                        item.kind === 'event' &&
                        dragPreview &&
                        dragPreview.segmentKey === item.segment.segmentKey;

                      const startM = isDragged ? dragPreview.startMinutes : item.startMinutes;
                      const endM = isDragged ? dragPreview.endMinutes : item.endMinutes;
                      const clampedStart = Math.max(visibleStartHour * 60, startM);
                      const clampedEnd = Math.min(visibleEndHour * 60, Math.max(clampedStart + 20, endM));

                      const topPx = ((clampedStart - visibleStartHour * 60) / 60) * HOUR_HEIGHT;
                      const heightPx = Math.max(
                        24,
                        ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT
                      );
                      const leftPct = (column / totalColumns) * 100;
                      const widthPct = 100 / totalColumns;

                      if (item.kind === 'task') {
                        const t = item.task;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenTasks();
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              backgroundColor: 'var(--status-warning-soft)',
                              borderColor: 'var(--status-warning)',
                              color: 'var(--text-primary)',
                            }}
                            className="absolute z-10 rounded-lg border-l-[3px] border px-2 py-1 text-left overflow-hidden cursor-pointer"
                          >
                            <div className="text-[11px] font-semibold truncate">{t.title}</div>
                            <div className="text-[10px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                              Task · {formatTimeDisplay(t.dueTime, timeFormat)}
                            </div>
                          </button>
                        );
                      }

                      if (item.kind === 'exam') {
                        const ex = item.exam;
                        return (
                          <button
                            key={item.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenExam(ex.id);
                            }}
                            style={{
                              top: `${topPx}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                              backgroundColor: 'var(--status-danger-soft)',
                              borderColor: 'var(--status-danger)',
                              color: 'var(--text-primary)',
                            }}
                            className="absolute z-10 rounded-lg border-l-[3px] border px-2 py-1 text-left overflow-hidden cursor-pointer"
                          >
                            <div className="text-[11px] font-semibold truncate">Exam: {ex.name}</div>
                            <div className="text-[10px] font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                              {formatTimeDisplay(ex.time, timeFormat)}
                            </div>
                          </button>
                        );
                      }

                      const seg = item.segment;
                      const visuals = resolveEventVisuals(seg.event, workspace.calendars);
                      const linkedTask = seg.event.linkedTaskId
                        ? taskMap.get(seg.event.linkedTaskId)
                        : null;

                      return (
                        <div
                          key={item.key}
                          onClick={(e) => e.stopPropagation()}
                          onPointerDown={(e) => startPointerInteraction(e, seg, 'move')}
                          style={{
                            top: `${topPx}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 2px)`,
                            width: `calc(${widthPct}% - 4px)`,
                            backgroundColor: visuals.background,
                            borderColor: visuals.border,
                            color: visuals.text,
                            opacity: isDragged ? 0.65 : 1,
                          }}
                          className="absolute z-10 rounded-lg border-l-[3px] border px-2 py-1 text-left overflow-hidden cursor-grab active:cursor-grabbing select-none touch-none group"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <span
                              className={
                                heightPx >= 48
                                  ? 'text-[11px] font-semibold leading-[1.2] line-clamp-2'
                                  : 'text-[11px] font-semibold truncate'
                              }
                            >
                              {seg.event.title}
                            </span>
                            {seg.isRecurringInstance ? (
                              <Repeat className="w-2.5 h-2.5 shrink-0 opacity-75 mt-0.5" />
                            ) : null}
                          </div>

                          {heightPx >= 36 ? (
                            <div
                              className="text-[10px] font-mono tabular-nums truncate"
                              style={{ color: visuals.subtext }}
                            >
                              {formatTimeDisplay(seg.startTimeLabel, timeFormat)} –{' '}
                              {seg.endTimeLabel === '24:00'
                                ? '12:00 AM+'
                                : formatTimeDisplay(seg.endTimeLabel, timeFormat)}
                              {seg.isCrossMidnightContinuation ? ' (cont.)' : ''}
                            </div>
                          ) : null}

                          {heightPx >= 54 && linkedTask ? (
                            <div
                              className="text-[10px] truncate mt-0.5"
                              style={{ color: visuals.subtext }}
                            >
                              {linkedTask.status === 'completed' ? '✓ ' : '• '}
                              {linkedTask.title}
                            </div>
                          ) : null}

                          {/* Bottom Resize Handle */}
                          {!seg.isCrossMidnightContinuation ? (
                            <div
                              onPointerDown={(e) => startPointerInteraction(e, seg, 'resize')}
                              title="Drag to resize duration"
                              className="absolute bottom-0 left-0 right-0 h-2 cursor-ns-resize flex items-center justify-center opacity-0 group-hover:opacity-100 touch-none"
                            >
                              <span
                                className="w-6 h-0.5 rounded-full"
                                style={{
                                  backgroundColor:
                                    visuals.style === 'bold' ? visuals.text : visuals.solid,
                                }}
                              />
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {dragPreview ? (
            <div
              className="px-4 py-2 border-t text-xs font-mono tabular-nums flex items-center justify-between"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-primary)',
              }}
            >
              <span>
                {dragPreview.mode === 'move' ? 'Moving to ' : 'Resizing on '}
                {dragPreview.targetDate}
              </span>
              <span>
                {formatTimeDisplay(minutesToTime(dragPreview.startMinutes), timeFormat)} –{' '}
                {formatTimeDisplay(minutesToTime(dragPreview.endMinutes), timeFormat)}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Accessible Event Inspector & Touch-Friendly Nudge Modal */}
      <ModalDialog
        open={Boolean(inspectedSegment)}
        onClose={() => setInspectedSegment(null)}
        title={inspectedSegment?.event.title || 'Event Details'}
        subtitle={
          inspectedSegment
            ? `${formatLongDate(inspectedSegment.occurrenceDate)}${
                inspectedSegment.isAllDay
                  ? ' · All day'
                  : ` · ${formatTimeDisplay(inspectedSegment.event.startTime, timeFormat)} – ${formatTimeDisplay(inspectedSegment.event.endTime, timeFormat)}`
              }`
            : ''
        }
        maxWidthClass="max-w-md"
      >
        {inspectedSegment ? (
          <div className="space-y-4">
            <div className="space-y-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {inspectedSegment.event.courseId && courseMap.get(inspectedSegment.event.courseId) ? (
                <div>
                  <CourseLabel
                    code={courseMap.get(inspectedSegment.event.courseId)!.code}
                    name={courseMap.get(inspectedSegment.event.courseId)!.name}
                    color={courseMap.get(inspectedSegment.event.courseId)!.color}
                  />
                </div>
              ) : null}
              {inspectedSegment.event.location ? (
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{inspectedSegment.event.location}</span>
                </div>
              ) : null}
              {inspectedSegment.event.recurrence !== 'none' ? (
                <div className="flex items-center gap-1.5">
                  <Repeat className="w-3.5 h-3.5" />
                  <span className="capitalize">Repeats {inspectedSegment.event.recurrence}</span>
                </div>
              ) : null}
              {inspectedSegment.event.notes ? (
                <p
                  className="p-3 rounded-xl border leading-relaxed"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {inspectedSegment.event.notes}
                </p>
              ) : null}
            </div>

            {/* Linked Task Quick Status Toggle */}
            {inspectedSegment.event.linkedTaskId &&
            taskMap.get(inspectedSegment.event.linkedTaskId) ? (
              (() => {
                const t = taskMap.get(inspectedSegment.event.linkedTaskId!)!;
                return (
                  <div
                    className="rounded-xl border p-3 flex items-center justify-between gap-2 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Linked Task
                      </div>
                      <div className="font-medium truncate">{t.title}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const nextStatus = t.status === 'completed' ? 'in_progress' : 'completed';
                        void saveTask(
                          {
                            ...t,
                            status: nextStatus,
                            completedAt:
                              nextStatus === 'completed' ? new Date().toISOString() : '',
                          },
                          false
                        );
                        notify(
                          'success',
                          nextStatus === 'completed'
                            ? `Completed "${t.title}".`
                            : `Reopened "${t.title}".`
                        );
                      }}
                      className="min-h-[36px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      style={{
                        backgroundColor:
                          t.status === 'completed'
                            ? 'var(--status-success-soft)'
                            : 'var(--bg-card)',
                        borderColor: 'var(--border-subtle)',
                        color:
                          t.status === 'completed'
                            ? 'var(--status-success)'
                            : 'var(--text-primary)',
                      }}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.status === 'completed' ? 'Completed' : 'Mark Done'}</span>
                    </button>
                  </div>
                );
              })()
            ) : null}

            {/* Accessible Time & Duration Nudges for Mobile/Keyboard */}
            {!inspectedSegment.isAllDay && !inspectedSegment.isCrossMidnightContinuation ? (
              <div
                className="rounded-xl border p-3 space-y-2"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="text-[11px] font-medium flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                  <Clock className="w-3 h-3" />
                  <span>Quick Adjust Time &amp; Duration</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleNudgeInspected(-15, 0)}
                    className="min-h-[36px] px-2.5 rounded-lg border inline-flex items-center justify-center gap-1 cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <MoveVertical className="w-3 h-3" />
                    <span>Move -15m</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNudgeInspected(15, 0)}
                    className="min-h-[36px] px-2.5 rounded-lg border inline-flex items-center justify-center gap-1 cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    <MoveVertical className="w-3 h-3" />
                    <span>Move +15m</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNudgeInspected(0, -15)}
                    className="min-h-[36px] px-2.5 rounded-lg border cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    Duration -15m
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNudgeInspected(0, 15)}
                    className="min-h-[36px] px-2.5 rounded-lg border cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
                  >
                    Duration +15m
                  </button>
                </div>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => {
                  const seg = inspectedSegment;
                  setInspectedSegment(null);
                  onDeleteEvent(seg.event, seg.occurrenceDate);
                }}
                className="min-h-[42px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  borderColor: 'var(--status-danger)',
                  color: 'var(--status-danger)',
                  backgroundColor: 'var(--status-danger-soft)',
                }}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const seg = inspectedSegment;
                  setInspectedSegment(null);
                  onEditEvent(seg.event, seg.occurrenceDate);
                }}
                className="min-h-[42px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-primary)',
                  color: 'var(--accent-foreground)',
                }}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Event</span>
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
};
