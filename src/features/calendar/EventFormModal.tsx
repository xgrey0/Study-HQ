import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ModalDialog } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  CALENDAR_COLOR_PALETTE,
  minutesToTime,
  resolveEventCalendarId,
  timeToMinutes,
} from '../../lib/calendarEngine';
import { toLocalDateStr } from '../../lib/dateUtils';
import {
  FIELD_LIMITS,
  generateRecordId,
  isValidDateInput,
  isValidTimeInput,
} from '../../lib/validation';
import type {
  CalendarColor,
  CalendarEvent,
  CalendarEventType,
  RecurrencePattern,
} from '../../types/study';

interface EventFormModalProps {
  open: boolean;
  initialEvent: CalendarEvent | null;
  occurrenceDate?: string | null;
  defaultDate?: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
  defaultAllDay?: boolean;
  onClose: () => void;
}

const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
  { value: 0, label: 'Sun' },
];

const REMINDER_OPTIONS = [
  { value: -1, label: 'No reminder' },
  { value: 0, label: 'At event time' },
  { value: 5, label: '5 minutes before' },
  { value: 10, label: '10 minutes before' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
];

const COLOR_OPTIONS = Object.keys(CALENDAR_COLOR_PALETTE) as CalendarColor[];

export const EventFormModal: React.FC<EventFormModalProps> = ({
  open,
  initialEvent,
  occurrenceDate,
  defaultDate,
  defaultStartTime,
  defaultEndTime,
  defaultAllDay,
  onClose,
}) => {
  const { workspace, saveEvent, detachEventOccurrence, notify } = useWorkspace();

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:00');
  const [allDay, setAllDay] = useState(false);
  const [eventType, setEventType] = useState<CalendarEventType>('class');
  const [calendarId, setCalendarId] = useState('');
  const [colorOverride, setColorOverride] = useState<CalendarColor | ''>('');
  const [courseId, setCourseId] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [reminderMinutes, setReminderMinutes] = useState<number>(15);
  const [recurrence, setRecurrence] = useState<RecurrencePattern>('none');
  const [recurrenceUntil, setRecurrenceUntil] = useState('');
  const [recurrenceInterval, setRecurrenceInterval] = useState<number>(1);
  const [recurrenceWeekdays, setRecurrenceWeekdays] = useState<number[]>([]);
  const [showFullDetails, setShowFullDetails] = useState(false);
  const [editScope, setEditScope] = useState<'series' | 'occurrence'>('series');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const isRecurringEdit =
    Boolean(initialEvent) &&
    initialEvent!.recurrence !== 'none' &&
    Boolean(occurrenceDate);

  useEffect(() => {
    if (!open) return;
    setError('');
    const defaultCal =
      workspace.calendars.find((c) => c.isDefault)?.id || workspace.calendars[0]?.id || '';

    if (initialEvent) {
      setTitle(initialEvent.title);
      setDate(occurrenceDate || initialEvent.date);
      setEndDate(initialEvent.endDate || '');
      setStartTime(initialEvent.startTime || '09:00');
      setEndTime(initialEvent.endTime || '10:00');
      setAllDay(Boolean(initialEvent.allDay));
      setEventType(initialEvent.eventType);
      setCalendarId(resolveEventCalendarId(initialEvent, workspace.calendars) || defaultCal);
      setColorOverride(initialEvent.color || '');
      setCourseId(initialEvent.courseId);
      setLinkedTaskId(initialEvent.linkedTaskId || '');
      setLocation(initialEvent.location);
      setNotes(initialEvent.notes);
      setReminderMinutes(
        typeof initialEvent.reminderMinutes === 'number'
          ? initialEvent.reminderMinutes
          : workspace.preferences.defaultReminderMinutes ?? 15
      );
      setRecurrence(initialEvent.recurrence);
      setRecurrenceUntil(initialEvent.recurrenceUntil);
      setRecurrenceInterval(initialEvent.recurrenceInterval || 1);
      setRecurrenceWeekdays(initialEvent.recurrenceWeekdays || []);
      setShowFullDetails(true);
      setEditScope('series');
    } else {
      const start = defaultStartTime || '09:00';
      const computedEnd =
        defaultEndTime || minutesToTime(Math.min(23 * 60 + 45, timeToMinutes(start) + 60));
      setTitle('');
      setDate(defaultDate || toLocalDateStr(new Date()));
      setEndDate('');
      setStartTime(start);
      setEndTime(computedEnd);
      setAllDay(Boolean(defaultAllDay));
      setEventType('study_session');
      setCalendarId(defaultCal);
      setColorOverride('');
      setCourseId('');
      setLinkedTaskId('');
      setLocation('');
      setNotes('');
      setReminderMinutes(workspace.preferences.defaultReminderMinutes ?? 15);
      setRecurrence('none');
      setRecurrenceUntil('');
      setRecurrenceInterval(1);
      setRecurrenceWeekdays([]);
      setShowFullDetails(false);
      setEditScope('series');
    }
  }, [
    open,
    initialEvent,
    occurrenceDate,
    defaultDate,
    defaultStartTime,
    defaultEndTime,
    defaultAllDay,
    workspace.calendars,
    workspace.preferences.defaultReminderMinutes,
  ]);

  const toggleWeekday = (day: number) => {
    setRecurrenceWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Event title is required.');
      return;
    }
    if (!date || !isValidDateInput(date)) {
      setError('A valid start date (YYYY-MM-DD) is required.');
      return;
    }
    if (endDate && (!isValidDateInput(endDate) || endDate < date)) {
      setError('End date must be on or after the start date.');
      return;
    }
    if (!allDay) {
      if (!isValidTimeInput(startTime) || !isValidTimeInput(endTime) || !startTime || !endTime) {
        setError('Start and end times are required for timed events.');
        return;
      }
      if ((!endDate || endDate === date) && endTime === startTime) {
        setError('End time must differ from start time.');
        return;
      }
    }
    if (recurrence !== 'none' && recurrenceUntil && !isValidDateInput(recurrenceUntil)) {
      setError('Recurrence end date must be valid YYYY-MM-DD.');
      return;
    }

    const record: CalendarEvent = {
      id: initialEvent ? initialEvent.id : generateRecordId('evt'),
      ownerId: initialEvent?.ownerId || '',
      title: cleanTitle.slice(0, FIELD_LIMITS.eventTitle),
      date:
        isRecurringEdit && editScope === 'series' && initialEvent
          ? initialEvent.date
          : date,
      endDate: endDate || '',
      startTime: allDay ? '' : startTime,
      endTime: allDay ? '' : endTime,
      allDay,
      eventType,
      calendarId,
      color: colorOverride,
      courseId,
      linkedTaskId,
      location: location.trim().slice(0, FIELD_LIMITS.eventLocation),
      notes: notes.trim().slice(0, FIELD_LIMITS.eventNotes),
      reminderMinutes,
      recurrence,
      recurrenceUntil: recurrence === 'none' ? '' : recurrenceUntil,
      recurrenceInterval: recurrence === 'custom' ? recurrenceInterval : 1,
      recurrenceWeekdays: recurrence === 'custom' ? recurrenceWeekdays : [],
      excludedDates: initialEvent?.excludedDates || [],
    };

    setSaving(true);
    try {
      if (isRecurringEdit && editScope === 'occurrence' && initialEvent && occurrenceDate) {
        await detachEventOccurrence(initialEvent, occurrenceDate, {
          ...record,
          date,
        });
        notify('success', 'Updated this occurrence only.');
      } else {
        await saveEvent(record, !initialEvent);
        notify('success', initialEvent ? 'Event updated.' : 'Event added to calendar.');
      }
      onClose();
    } catch {
      // handled in context
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={initialEvent ? 'Edit Event' : 'Create Calendar Event'}
      subtitle={
        initialEvent
          ? 'Update time, calendar, recurrence, or linked study task'
          : 'Quickly schedule a class, study session, or personal commitment'
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {isRecurringEdit ? (
          <div
            className="rounded-xl border p-3 space-y-2 text-xs"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Recurring Event Edit Scope
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="edit-scope"
                  checked={editScope === 'occurrence'}
                  onChange={() => setEditScope('occurrence')}
                />
                <span>This occurrence only ({occurrenceDate})</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  name="edit-scope"
                  checked={editScope === 'series'}
                  onChange={() => setEditScope('series')}
                />
                <span>Entire recurring series</span>
              </label>
            </div>
          </div>
        ) : null}

        {/* Primary Quick-Add Fields */}
        <div>
          <label
            htmlFor="evt-title"
            className="block text-xs font-medium mb-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            Event Title *
          </label>
          <input
            id="evt-title"
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., CS 340 Algorithms Study Block"
            className="w-full min-h-[44px] px-3.5 rounded-xl border text-sm"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="evt-calendar"
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              Calendar
            </label>
            <select
              id="evt-calendar"
              value={calendarId}
              onChange={(e) => setCalendarId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {workspace.calendars.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-1">
            <label
              className="w-full min-h-[44px] px-3 rounded-xl border flex items-center gap-2.5 text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <input
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
              />
              <span>All-day event</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="evt-date"
              className="block text-xs font-medium mb-1.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {allDay ? 'Start Date *' : 'Date *'}
            </label>
            <input
              id="evt-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {!allDay ? (
            <>
              <div>
                <label
                  htmlFor="evt-start"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Start Time
                </label>
                <input
                  id="evt-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div>
                <label
                  htmlFor="evt-end"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  End Time
                </label>
                <input
                  id="evt-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <label
                htmlFor="evt-end-date-allday"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                End Date (Optional for multi-day)
              </label>
              <input
                id="evt-end-date-allday"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          )}
        </div>

        {/* Toggle Full Details */}
        <button
          type="button"
          onClick={() => setShowFullDetails((v) => !v)}
          className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          style={{ color: 'var(--accent-primary)' }}
        >
          {showFullDetails ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Hide additional options</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>More options (recurrence, color, course, task link, reminders)</span>
            </>
          )}
        </button>

        {showFullDetails ? (
          <div className="space-y-4 pt-1">
            {!allDay ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="evt-end-date"
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    End Date (Optional multi-day / overnight)
                  </label>
                  <input
                    id="evt-end-date"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
                <div>
                  <label
                    htmlFor="evt-reminder"
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Reminder
                  </label>
                  <select
                    id="evt-reminder"
                    value={reminderMinutes}
                    onChange={(e) => setReminderMinutes(Number(e.target.value))}
                    className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {REMINDER_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="evt-type"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Category
                </label>
                <select
                  id="evt-type"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as CalendarEventType)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="class">University Class</option>
                  <option value="study_session">Study Session</option>
                  <option value="exam">Exam</option>
                  <option value="deadline">Assignment Deadline</option>
                  <option value="personal">Personal Event</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="evt-course"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Course (Optional)
                </label>
                <select
                  id="evt-course"
                  value={courseId}
                  onChange={(e) => setCourseId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">None</option>
                  {workspace.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="evt-linked-task"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Link Existing Task (Optional)
                </label>
                <select
                  id="evt-linked-task"
                  value={linkedTaskId}
                  onChange={(e) => setLinkedTaskId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">No linked task</option>
                  {workspace.tasks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.status === 'completed' ? '✓ ' : ''}
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="evt-loc"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Location or Meeting Link
                </label>
                <input
                  id="evt-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Room 204 or Zoom URL"
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {/* Event Color Override */}
            <div>
              <span
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Event Color Override
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setColorOverride('')}
                  className="px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer"
                  style={{
                    backgroundColor: colorOverride === '' ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: colorOverride === '' ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Calendar Default
                </button>
                {COLOR_OPTIONS.map((c) => {
                  const pal = CALENDAR_COLOR_PALETTE[c];
                  const active = colorOverride === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColorOverride(c)}
                      aria-label={`Color ${pal.label}`}
                      className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer"
                      style={{
                        backgroundColor: pal.solid,
                        borderColor: active ? 'var(--text-primary)' : 'transparent',
                        outline: active ? '2px solid var(--accent-primary)' : 'none',
                      }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Recurrence */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="evt-rec"
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Recurrence
                </label>
                <select
                  id="evt-rec"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as RecurrencePattern)}
                  className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="none">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Monthly</option>
                  <option value="custom">Custom weekdays</option>
                </select>
              </div>

              {recurrence !== 'none' ? (
                <div>
                  <label
                    htmlFor="evt-until"
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Repeat Until (Optional)
                  </label>
                  <input
                    id="evt-until"
                    type="date"
                    value={recurrenceUntil}
                    onChange={(e) => setRecurrenceUntil(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl border text-sm"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              ) : null}
            </div>

            {recurrence === 'custom' ? (
              <div
                className="rounded-xl border p-3 space-y-2.5"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2 text-xs">
                  <span style={{ color: 'var(--text-secondary)' }}>Repeat every</span>
                  <input
                    type="number"
                    min={1}
                    max={52}
                    value={recurrenceInterval}
                    onChange={(e) =>
                      setRecurrenceInterval(Math.max(1, Math.min(52, Number(e.target.value) || 1)))
                    }
                    className="w-16 h-8 px-2 rounded-lg border text-xs font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span style={{ color: 'var(--text-secondary)' }}>week(s) on:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_OPTIONS.map((w) => {
                    const active = recurrenceWeekdays.includes(w.value);
                    return (
                      <button
                        key={w.value}
                        type="button"
                        onClick={() => toggleWeekday(w.value)}
                        className="px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent-primary)' : 'var(--bg-card)',
                          borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                          color: active ? 'var(--accent-foreground)' : 'var(--text-primary)',
                        }}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div>
              <label
                htmlFor="evt-notes"
                className="block text-xs font-medium mb-1.5"
                style={{ color: 'var(--text-secondary)' }}
              >
                Notes
              </label>
              <textarea
                id="evt-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Syllabus readings, prep checklist, or zoom password..."
                className="w-full px-3.5 py-2 rounded-xl border text-sm"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>
        ) : null}

        {error ? (
          <div
            role="alert"
            className="text-xs rounded-xl p-3 border"
            style={{
              backgroundColor: 'var(--status-danger-soft)',
              borderColor: 'var(--status-danger)',
              color: 'var(--status-danger)',
            }}
          >
            {error}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border text-sm font-medium cursor-pointer"
            style={{
              borderColor: 'var(--border-subtle)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
            }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-xl text-sm font-semibold cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            {saving ? 'Saving...' : initialEvent ? 'Save Changes' : 'Save Event'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
};
