import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  ConfirmDialog,
  CourseLabel,
  EmptyState,
} from '../../components/UIPrimitives';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  formatMinutesCompact,
  formatShortDate,
  getWeekRange,
  toLocalDateStr,
} from '../../lib/dateUtils';
import { formatClockSeconds } from '../../lib/timerEngine';
import type { FocusSession, FocusSessionType, FocusTimerKind } from '../../types/study';

const COUNTDOWN_PRESETS_MIN = [15, 25, 45, 60, 90];

export const FocusRoomPage: React.FC = () => {
  const {
    workspace,
    timerState,
    timerMetrics,
    setTimerConfig,
    setTimerKind,
    setCountdownDuration,
    skipPomodoroPhase,
    startTimer,
    pauseTimer,
    resumeTimer,
    resetTimer,
    completeTimerSession,
    deleteFocusSession,
    notify,
  } = useWorkspace();

  const [cdHours, setCdHours] = useState(() => Math.floor(timerState.targetSeconds / 3600));
  const [cdMins, setCdMins] = useState(() => Math.floor((timerState.targetSeconds % 3600) / 60));
  const [cdSecs, setCdSecs] = useState(() => timerState.targetSeconds % 60);
  const [deleteTarget, setDeleteTarget] = useState<FocusSession | null>(null);

  useEffect(() => {
    if (timerState.timerKind === 'countdown') {
      setCdHours(Math.floor(timerState.targetSeconds / 3600));
      setCdMins(Math.floor((timerState.targetSeconds % 3600) / 60));
      setCdSecs(timerState.targetSeconds % 60);
    }
  }, [timerState.timerKind, timerState.targetSeconds]);

  const applyCountdownHMS = (h: number, m: number, s: number) => {
    const safeH = Math.max(0, Math.min(23, h));
    const safeM = Math.max(0, Math.min(59, m));
    const safeS = Math.max(0, Math.min(59, s));
    setCdHours(safeH);
    setCdMins(safeM);
    setCdSecs(safeS);
    setCountdownDuration(Math.max(10, safeH * 3600 + safeM * 60 + safeS));
  };

  const todayStr = toLocalDateStr(new Date());
  const weekRange = getWeekRange(todayStr, workspace.preferences.firstDayOfWeek);
  const courseMap = useMemo(
    () => new Map(workspace.courses.map((c) => [c.id, c])),
    [workspace.courses]
  );

  const studySessions = useMemo(
    () =>
      workspace.focusSessions
        .filter((s) => s.sessionType === 'focus' || s.sessionType === 'custom')
        .sort((a, b) => b.endTime.localeCompare(a.endTime)),
    [workspace.focusSessions]
  );

  const minutesToday = useMemo(
    () =>
      studySessions
        .filter((s) => s.localDate === todayStr)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [studySessions, todayStr]
  );

  const minutesThisWeek = useMemo(
    () =>
      studySessions
        .filter((s) => s.localDate >= weekRange.start && s.localDate <= weekRange.end)
        .reduce((sum, s) => sum + s.durationMinutes, 0),
    [studySessions, weekRange]
  );

  const handlePomodoroSubMode = (mode: FocusSessionType) => {
    if (timerState.status !== 'idle') {
      notify('info', 'Reset or complete your active session before switching Pomodoro phase.');
      return;
    }
    const duration =
      mode === 'focus'
        ? workspace.preferences.focusMinutes
        : mode === 'short_break'
          ? workspace.preferences.shortBreakMinutes
          : workspace.preferences.longBreakMinutes;
    setTimerConfig({ mode, targetMinutes: duration, targetSeconds: duration * 60 });
  };

  const ringRadius = 96;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc * (1 - timerMetrics.progressRatio);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Timer Console */}
        <section
          className="lg:col-span-7 rounded-2xl border p-6 space-y-5"
          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
        >
          {/* Primary Instrument Mode Selector */}
          <div
            className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border"
            style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
          >
            {(
              [
                { id: 'pomodoro', label: 'Pomodoro' },
                { id: 'countdown', label: 'Countdown' },
                { id: 'stopwatch', label: 'Stopwatch' },
              ] as Array<{ id: FocusTimerKind; label: string }>
            ).map((kind) => (
              <button
                key={kind.id}
                type="button"
                onClick={() => setTimerKind(kind.id)}
                className="min-h-[38px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
                style={{
                  backgroundColor: timerState.timerKind === kind.id ? 'var(--bg-card)' : 'transparent',
                  color:
                    timerState.timerKind === kind.id
                      ? 'var(--accent-primary)'
                      : 'var(--text-secondary)',
                }}
              >
                {kind.label}
              </button>
            ))}
          </div>

          {/* Pomodoro Phase Selector */}
          {timerState.timerKind === 'pomodoro' ? (
            <div className="space-y-2.5">
              <div
                className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
              >
                {(
                  [
                    { id: 'focus', label: `Focus (${workspace.preferences.focusMinutes}m)` },
                    { id: 'short_break', label: `Short (${workspace.preferences.shortBreakMinutes}m)` },
                    { id: 'long_break', label: `Long (${workspace.preferences.longBreakMinutes}m)` },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePomodoroSubMode(m.id)}
                    className="min-h-[36px] px-2 rounded-lg text-xs font-medium cursor-pointer transition-colors"
                    style={{
                      backgroundColor: timerState.mode === m.id ? 'var(--bg-card)' : 'transparent',
                      color: timerState.mode === m.id ? 'var(--accent-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--text-secondary)' }}>
                <span className="font-mono tabular-nums">
                  Cycle {timerState.pomodoroCycle} of {timerState.cyclesBeforeLongBreak} before long break
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={timerState.autoTransition}
                    onChange={(e) => setTimerConfig({ autoTransition: e.target.checked })}
                  />
                  <span>Auto-start next phase</span>
                </label>
              </div>
            </div>
          ) : null}

          {/* Countdown Presets + H:M:S */}
          {timerState.timerKind === 'countdown' && timerState.status === 'idle' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-center gap-2">
                {COUNTDOWN_PRESETS_MIN.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setCountdownDuration(mins * 60)}
                    className="px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums cursor-pointer"
                    style={{
                      backgroundColor:
                        timerState.targetSeconds === mins * 60
                          ? 'var(--accent-soft)'
                          : 'var(--bg-elevated)',
                      borderColor:
                        timerState.targetSeconds === mins * 60
                          ? 'var(--accent-primary)'
                          : 'var(--border-subtle)',
                      color:
                        timerState.targetSeconds === mins * 60
                          ? 'var(--accent-primary)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    {mins}m
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto">
                <div>
                  <label htmlFor="focus-cd-h" className="block text-[11px] mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Hours
                  </label>
                  <input
                    id="focus-cd-h"
                    type="number"
                    min={0}
                    max={23}
                    value={cdHours}
                    onChange={(e) => applyCountdownHMS(Number(e.target.value) || 0, cdMins, cdSecs)}
                    className="w-full min-h-[40px] px-3 rounded-xl border text-sm font-mono tabular-nums"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div>
                  <label htmlFor="focus-cd-m" className="block text-[11px] mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Minutes
                  </label>
                  <input
                    id="focus-cd-m"
                    type="number"
                    min={0}
                    max={59}
                    value={cdMins}
                    onChange={(e) => applyCountdownHMS(cdHours, Number(e.target.value) || 0, cdSecs)}
                    className="w-full min-h-[40px] px-3 rounded-xl border text-sm font-mono tabular-nums"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>
                <div>
                  <label htmlFor="focus-cd-s" className="block text-[11px] mb-1" style={{ color: 'var(--text-secondary)' }}>
                    Seconds
                  </label>
                  <input
                    id="focus-cd-s"
                    type="number"
                    min={0}
                    max={59}
                    value={cdSecs}
                    onChange={(e) => applyCountdownHMS(cdHours, cdMins, Number(e.target.value) || 0)}
                    className="w-full min-h-[40px] px-3 rounded-xl border text-sm font-mono tabular-nums"
                    style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
                  />
                </div>
              </div>
            </div>
          ) : null}

          {/* SVG Timer Ring */}
          <div className="flex flex-col items-center justify-center py-2">
            <div className="relative w-56 h-56 flex items-center justify-center">
              <svg width={224} height={224} className="-rotate-90">
                <circle
                  cx={112}
                  cy={112}
                  r={ringRadius}
                  fill="none"
                  stroke="var(--border-subtle)"
                  strokeWidth={8}
                />
                <circle
                  cx={112}
                  cy={112}
                  r={ringRadius}
                  fill="none"
                  stroke="var(--accent-primary)"
                  strokeWidth={8}
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  strokeLinecap="round"
                  style={{ transition: 'stroke-dashoffset 250ms linear' }}
                />
              </svg>
              <div className="absolute text-center">
                <div
                  data-testid="focus-timer-clock"
                  className="text-4xl sm:text-5xl font-mono font-semibold tabular-nums tracking-tight"
                >
                  {formatClockSeconds(timerMetrics.displaySeconds)}
                </div>
                <div className="text-xs mt-1 capitalize" style={{ color: 'var(--text-secondary)' }}>
                  {timerState.status === 'idle'
                    ? timerState.timerKind === 'stopwatch'
                      ? 'Stopwatch ready'
                      : 'Ready'
                    : timerState.status === 'running'
                      ? 'Active · Timestamped'
                      : 'Paused (time excluded)'}
                </div>
              </div>
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex flex-wrap items-center justify-center gap-3">
            {timerState.status === 'idle' ? (
              <button
                type="button"
                onClick={startTimer}
                className="min-h-[46px] px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
              >
                <Play className="w-4 h-4" />
                <span>Start Session</span>
              </button>
            ) : timerState.status === 'running' ? (
              <button
                type="button"
                onClick={pauseTimer}
                className="min-h-[46px] px-6 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-strong)' }}
              >
                <Pause className="w-4 h-4" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeTimer}
                className="min-h-[46px] px-6 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--accent-foreground)' }}
              >
                <Play className="w-4 h-4" />
                <span>Resume</span>
              </button>
            )}

            {timerState.status !== 'idle' ? (
              <>
                <button
                  type="button"
                  onClick={() => void completeTimerSession()}
                  className="min-h-[46px] px-5 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--status-success-soft)',
                    borderColor: 'var(--status-success)',
                    color: 'var(--status-success)',
                  }}
                >
                  <Check className="w-4 h-4" />
                  <span>Complete &amp; Log</span>
                </button>
                <button
                  type="button"
                  onClick={resetTimer}
                  className="min-h-[46px] px-4 rounded-xl border text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reset</span>
                </button>
              </>
            ) : null}

            {timerState.timerKind === 'pomodoro' ? (
              <button
                type="button"
                onClick={skipPomodoroPhase}
                className="min-h-[46px] px-4 rounded-xl border text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <SkipForward className="w-4 h-4" />
                <span>Skip Phase</span>
              </button>
            ) : null}
          </div>

          <p className="text-[11px] text-center" style={{ color: 'var(--text-muted)' }}>
            Elapsed time is timestamp-backed across reloads; keep a browser tab open for automated phase chimes.
          </p>

          {/* Session Metadata Linking */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <div>
              <label htmlFor="focus-course" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Course (Optional)
              </label>
              <select
                id="focus-course"
                value={timerState.courseId}
                onChange={(e) => setTimerConfig({ courseId: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="">General Study</option>
                {workspace.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="focus-task" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Linked Task (Optional)
              </label>
              <select
                id="focus-task"
                value={timerState.taskId}
                onChange={(e) => setTimerConfig({ taskId: e.target.value })}
                className="w-full min-h-[42px] px-3 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              >
                <option value="">None</option>
                {workspace.tasks
                  .filter((t) => t.status !== 'completed')
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="focus-notes" className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                Session Notes
              </label>
              <input
                id="focus-notes"
                type="text"
                value={timerState.notes}
                onChange={(e) => setTimerConfig({ notes: e.target.value })}
                placeholder="What are you focusing on in this block?"
                className="w-full min-h-[42px] px-3.5 rounded-xl border text-sm"
                style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
              />
            </div>
          </div>
        </section>

        {/* Session Totals & History */}
        <section className="lg:col-span-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border p-4" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
              <div className="text-2xl font-mono font-semibold tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                {formatMinutesCompact(minutesToday)}
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                Focused Today
              </div>
            </div>
            <div className="rounded-2xl border p-4" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
              <div className="text-2xl font-mono font-semibold tabular-nums">
                {formatMinutesCompact(minutesThisWeek)}
              </div>
              <div className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                Focused This Week
              </div>
            </div>
          </div>

          <div
            className="rounded-2xl border p-5 space-y-3"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <h3 className="font-editorial text-lg font-semibold">Recent Focus Sessions</h3>
            {workspace.focusSessions.length === 0 ? (
              <EmptyState
                icon={<Play className="w-5 h-5" />}
                title="No completed sessions yet"
                description="Start a focus timer and complete it to track real daily and weekly study totals."
              />
            ) : (
              <div className="divide-y max-h-[380px] overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
                {workspace.focusSessions
                  .slice()
                  .sort((a, b) => b.endTime.localeCompare(a.endTime))
                  .slice(0, 15)
                  .map((s) => {
                    const course = courseMap.get(s.courseId);
                    return (
                      <div key={s.id} className="py-3 flex items-start justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-medium flex items-center gap-2 flex-wrap">
                            <span className="font-mono tabular-nums" style={{ color: 'var(--accent-primary)' }}>
                              {s.durationMinutes}m
                            </span>
                            <span className="capitalize">{s.sessionType.replace('_', ' ')}</span>
                            {s.timerMode ? (
                              <span className="text-[10px] font-mono" style={{ color: 'var(--text-muted)' }}>
                                ({s.timerMode})
                              </span>
                            ) : null}
                            {course ? <CourseLabel code={course.code} color={course.color} /> : null}
                          </div>
                          {s.notes ? (
                            <p className="mt-0.5 truncate" style={{ color: 'var(--text-secondary)' }}>
                              {s.notes}
                            </p>
                          ) : null}
                          <div className="mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
                            {formatShortDate(s.localDate)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          aria-label="Delete focus session"
                          className="p-1.5 cursor-pointer shrink-0"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Session Log"
        message="Remove this completed focus session from your history and study totals?"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          await deleteFocusSession(id);
          notify('success', 'Session removed.');
        }}
      />
    </div>
  );
};
