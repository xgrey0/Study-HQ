import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Check, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { CourseLabel } from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  generateWeeklyPlan,
  isTaskOverdue,
  type WeeklyPlanDraftItem,
} from '../../lib/academics';
import {
  addDays,
  formatMinutesCompact,
  formatShortDate,
  getWeekRange,
  parseLocalDate,
  toLocalDateStr,
} from '../../lib/dateUtils';
import { FIELD_LIMITS, generateRecordId } from '../../lib/validation';
import type { CalendarEvent, WeeklyReflection } from '../../types/study';

export const WeeklyResetPage: React.FC = () => {
  const { workspace, saveWeeklyReflection, saveEvent, notify } = useWorkspace();
  const todayStr = toLocalDateStr(new Date());
  const firstDayOfWeek = workspace.preferences.firstDayOfWeek;

  const currentWeek = useMemo(
    () => getWeekRange(todayStr, firstDayOfWeek),
    [todayStr, firstDayOfWeek]
  );
  const nextWeek = useMemo(
    () => getWeekRange(addDays(currentWeek.start, 7), firstDayOfWeek),
    [currentWeek.start, firstDayOfWeek]
  );

  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  // Weekly Summary Metrics
  const completedThisWeek = useMemo(
    () =>
      workspace.tasks.filter(
        (t) =>
          t.status === 'completed' &&
          t.completedAt &&
          t.completedAt.slice(0, 10) >= currentWeek.start &&
          t.completedAt.slice(0, 10) <= currentWeek.end
      ),
    [workspace.tasks, currentWeek]
  );

  const openTasks = useMemo(
    () => workspace.tasks.filter((t) => t.status !== 'completed'),
    [workspace.tasks]
  );

  const overdueTasks = useMemo(
    () => openTasks.filter((t) => isTaskOverdue(t, todayStr)),
    [openTasks, todayStr]
  );

  const approachingExams = useMemo(
    () =>
      workspace.exams.filter(
        (ex) => ex.status === 'upcoming' && ex.date >= todayStr && ex.date <= addDays(todayStr, 14)
      ),
    [workspace.exams, todayStr]
  );

  const studyMinutesThisWeek = useMemo(
    () =>
      workspace.focusSessions
        .filter(
          (s) =>
            (s.sessionType === 'focus' || s.sessionType === 'custom') &&
            s.localDate >= currentWeek.start &&
            s.localDate <= currentWeek.end
        )
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [workspace.focusSessions, currentWeek]
  );

  const reviewsThisWeek = useMemo(
    () =>
      workspace.revisionItems.reduce(
        (sum, r) =>
          sum +
          r.history.filter(
            (h) => h.date >= currentWeek.start && h.date <= currentWeek.end
          ).length,
        0
      ),
    [workspace.revisionItems, currentWeek]
  );

  const neglectedCourses = useMemo(() => {
    const studiedCourseIds = new Set(
      workspace.focusSessions
        .filter(
          (s) =>
            s.localDate >= currentWeek.start &&
            s.localDate <= currentWeek.end &&
            s.courseId
        )
        .map((s) => s.courseId)
    );
    return workspace.courses.filter(
      (c) => c.status === 'active' && !studiedCourseIds.has(c.id)
    );
  }, [workspace.courses, workspace.focusSessions, currentWeek]);

  // Reflection form backed by WeeklyReflection collection
  const existingReflection = useMemo(
    () =>
      workspace.weeklyReflections.find((w) => w.weekStart === currentWeek.start) || null,
    [workspace.weeklyReflections, currentWeek.start]
  );

  const [wentWell, setWentWell] = useState('');
  const [wasDifficult, setWasDifficult] = useState('');
  const [changeNextWeek, setChangeNextWeek] = useState('');
  const [savingReflection, setSavingReflection] = useState(false);

  useEffect(() => {
    if (existingReflection) {
      setWentWell(existingReflection.wentWell);
      setWasDifficult(existingReflection.wasDifficult);
      setChangeNextWeek(existingReflection.changeNextWeek);
    } else {
      setWentWell('');
      setWasDifficult('');
      setChangeNextWeek('');
    }
  }, [existingReflection]);

  const handleSaveReflection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReflection(true);
    try {
      const record: WeeklyReflection = {
        id: existingReflection ? existingReflection.id : `wref_${currentWeek.start}`,
        ownerId: existingReflection?.ownerId || '',
        weekStart: currentWeek.start,
        wentWell: wentWell.trim().slice(0, FIELD_LIMITS.reflectionText),
        wasDifficult: wasDifficult.trim().slice(0, FIELD_LIMITS.reflectionText),
        changeNextWeek: changeNextWeek.trim().slice(0, FIELD_LIMITS.reflectionText),
      };
      await saveWeeklyReflection(record, !existingReflection);
      notify('success', 'Weekly reflection saved.');
    } finally {
      setSavingReflection(false);
    }
  };

  // Variable per-day availability for Next Week Plan Generator (never hardcoded uniform)
  const [dailyMinutes, setDailyMinutes] = useState<number[]>([
    120, 150, 90, 150, 120, 180, 60,
  ]);
  const [draftItems, setDraftItems] = useState<WeeklyPlanDraftItem[] | null>(null);
  const [unscheduledCount, setUnscheduledCount] = useState(0);
  const [committingPlan, setCommittingPlan] = useState(false);

  const handleGeneratePlan = () => {
    const result = generateWeeklyPlan({
      tasks: openTasks,
      weekDates: nextWeek.dates,
      dailyAvailabilityMinutes: dailyMinutes,
      todayStr,
    });
    setDraftItems(result.items);
    setUnscheduledCount(result.unscheduledCount);
  };

  const handleCommitPlanToCalendar = async () => {
    if (!draftItems || draftItems.length === 0) return;
    setCommittingPlan(true);
    try {
      for (const item of draftItems) {
        const evt: CalendarEvent = {
          id: generateRecordId('evt'),
          ownerId: '',
          title: `Study: ${item.title}`,
          date: item.date,
          startTime: item.startTime,
          endTime: item.endTime,
          eventType: 'study_session',
          courseId: item.courseId,
          location: '',
          notes: 'Created from Weekly Reset draft planner',
          recurrence: 'none',
          recurrenceUntil: '',
        };
        await saveEvent(evt, true);
      }
      notify('success', `Added ${draftItems.length} study sessions to next week's calendar.`);
      setDraftItems(null);
    } finally {
      setCommittingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium mb-1" style={{ color: 'var(--text-muted)' }}>
          Week of {formatShortDate(currentWeek.start)} – {formatShortDate(currentWeek.end)}
        </p>
        <h2 className="font-editorial text-2xl font-semibold">Weekly Reset &amp; Reflection</h2>
      </div>

      {/* Review Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Completed', value: String(completedThisWeek.length), sub: 'tasks this week' },
          { label: 'Open Tasks', value: String(openTasks.length), sub: `${overdueTasks.length} overdue` },
          { label: 'Focus Time', value: formatMinutesCompact(studyMinutesThisWeek), sub: 'logged this week' },
          { label: 'Revisions', value: String(reviewsThisWeek), sub: 'cards reviewed' },
          { label: 'Exams (14d)', value: String(approachingExams.length), sub: 'approaching' },
          { label: 'Unfocused', value: String(neglectedCourses.length), sub: 'courses w/ 0m logged' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border p-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="text-xs mb-1" style={{ color: 'var(--text-secondary)' }}>
              {card.label}
            </div>
            <div className="font-mono text-xl font-semibold tabular-nums">{card.value}</div>
            <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {neglectedCourses.length > 0 ? (
        <div
          className="rounded-2xl border p-4 flex flex-wrap items-center gap-3 text-xs"
          style={{
            backgroundColor: 'var(--bg-card)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span className="font-semibold" style={{ color: 'var(--status-warning)' }}>
            Courses needing attention next week:
          </span>
          {neglectedCourses.map((c) => (
            <CourseLabel key={c.id} code={c.code} name={c.name} color={c.color} />
          ))}
        </div>
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Reflection Form */}
        <form
          onSubmit={handleSaveReflection}
          className="lg:col-span-5 rounded-2xl border p-5 space-y-4"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
            <h3 className="font-editorial text-lg font-semibold">End-of-Week Reflection</h3>
          </div>

          <div>
            <label htmlFor="ref-well" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              What went well this week?
            </label>
            <textarea
              id="ref-well"
              rows={3}
              value={wentWell}
              onChange={(e) => setWentWell(e.target.value)}
              placeholder="Concepts mastered, habits that worked, milestones finished..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="ref-diff" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              What was difficult or caused friction?
            </label>
            <textarea
              id="ref-diff"
              rows={3}
              value={wasDifficult}
              onChange={(e) => setWasDifficult(e.target.value)}
              placeholder="Underestimated labs, distracting times, tricky syllabus topics..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label htmlFor="ref-next" className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-secondary)' }}>
              What will I adjust next week?
            </label>
            <textarea
              id="ref-next"
              rows={3}
              value={changeNextWeek}
              onChange={(e) => setChangeNextWeek(e.target.value)}
              placeholder="One concrete adjustment for schedule, energy, or exam prep..."
              className="w-full px-3.5 py-2.5 rounded-xl border text-sm"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <button
            type="submit"
            disabled={savingReflection}
            className="w-full min-h-[44px] rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Check className="w-4 h-4" />
            <span>{savingReflection ? 'Saving...' : 'Save Weekly Reflection'}</span>
          </button>
        </form>

        {/* Variable-Availability Next Week Planner */}
        <div
          className="lg:col-span-7 rounded-2xl border p-5 space-y-5"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <div className="flex items-center gap-2 mb-1">
              <Sparkles className="w-4 h-4" style={{ color: 'var(--accent-primary)' }} />
              <h3 className="font-editorial text-lg font-semibold">
                Next Week Draft Planner ({formatShortDate(nextWeek.start)} – {formatShortDate(nextWeek.end)})
              </h3>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Set realistic study minutes for each day independently, then generate an editable draft plan.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
            {nextWeek.dates.map((dateStr, idx) => {
              const dt = parseLocalDate(dateStr);
              const dayLabel = dt.toLocaleDateString(undefined, { weekday: 'short' });
              return (
                <div
                  key={dateStr}
                  className="rounded-xl border p-2.5"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <label
                    htmlFor={`avail-${idx}`}
                    className="block text-[11px] font-medium mb-1"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {dayLabel} {dateStr.slice(8)}
                  </label>
                  <input
                    id={`avail-${idx}`}
                    type="number"
                    min={0}
                    max={720}
                    step={15}
                    value={dailyMinutes[idx] ?? 0}
                    onChange={(e) => {
                      const val = Math.max(0, Math.min(720, Number(e.target.value) || 0));
                      setDailyMinutes((prev) => prev.map((v, i) => (i === idx ? val : v)));
                    }}
                    className="w-full min-h-[38px] px-2 rounded-lg border text-xs font-mono tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    mins
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleGeneratePlan}
              className="min-h-[44px] px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-primary)',
                color: 'var(--accent-foreground)',
              }}
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate Draft Plan</span>
            </button>
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-secondary)' }}>
              Total availability:{' '}
              {formatMinutesCompact(dailyMinutes.reduce((a, b) => a + b, 0))}
            </span>
          </div>

          {draftItems ? (
            <div className="space-y-3 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  {draftItems.length} study blocks drafted
                  {unscheduledCount > 0 ? ` · ${unscheduledCount} tasks did not fit capacity` : ''}
                </div>
                {draftItems.length > 0 ? (
                  <button
                    type="button"
                    disabled={committingPlan}
                    onClick={() => void handleCommitPlanToCalendar()}
                    className="min-h-[44px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-primary)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    <CalendarPlus className="w-4 h-4" />
                    <span>{committingPlan ? 'Adding...' : 'Add All to Calendar'}</span>
                  </button>
                ) : null}
              </div>

              {draftItems.length === 0 ? (
                <p className="text-xs py-4" style={{ color: 'var(--text-secondary)' }}>
                  No open tasks fit inside the selected daily minutes. Increase daily availability or add tasks first.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {draftItems.map((item) => {
                    const course = item.courseId ? courseMap.get(item.courseId) : undefined;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev
                                  ? prev.map((d) =>
                                      d.id === item.id ? { ...d, title: e.target.value } : d
                                    )
                                  : prev
                              )
                            }
                            aria-label={`Edit planned block ${item.title}`}
                            className="w-full bg-transparent text-sm font-medium border-b border-transparent focus:border-[var(--accent-primary)] outline-none"
                          />
                          <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                            {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                            <span className="font-mono tabular-nums">{item.durationMinutes}m</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="date"
                            value={item.date}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev
                                  ? prev.map((d) =>
                                      d.id === item.id ? { ...d, date: e.target.value } : d
                                    )
                                  : prev
                              )
                            }
                            aria-label={`Date for ${item.title}`}
                            className="min-h-[38px] px-2 rounded-lg border text-xs font-mono"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <input
                            type="time"
                            value={item.startTime}
                            onChange={(e) =>
                              setDraftItems((prev) =>
                                prev
                                  ? prev.map((d) =>
                                      d.id === item.id ? { ...d, startTime: e.target.value } : d
                                    )
                                  : prev
                              )
                            }
                            aria-label={`Start time for ${item.title}`}
                            className="min-h-[38px] px-2 rounded-lg border text-xs font-mono"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-primary)',
                            }}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setDraftItems((prev) =>
                                prev ? prev.filter((d) => d.id !== item.id) : prev
                              )
                            }
                            aria-label={`Remove ${item.title} from draft`}
                            className="min-w-[38px] min-h-[38px] rounded-lg border flex items-center justify-center cursor-pointer"
                            style={{
                              backgroundColor: 'var(--bg-card)',
                              borderColor: 'var(--border-subtle)',
                              color: 'var(--text-muted)',
                            }}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
