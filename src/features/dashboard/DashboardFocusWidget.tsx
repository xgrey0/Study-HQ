import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatClockSeconds } from '../../lib/timerEngine';
import type { FocusTimerKind } from '../../types/study';

const COUNTDOWN_PRESETS_MIN = [15, 25, 45, 60, 90];

export const DashboardFocusWidget: React.FC = () => {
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
    setActiveNav,
  } = useWorkspace();

  const [cdHours, setCdHours] = useState(() => Math.floor(timerState.targetSeconds / 3600));
  const [cdMins, setCdMins] = useState(() => Math.floor((timerState.targetSeconds % 3600) / 60));
  const [cdSecs, setCdSecs] = useState(() => timerState.targetSeconds % 60);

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
    const total = Math.max(10, safeH * 3600 + safeM * 60 + safeS);
    setCountdownDuration(total);
  };

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - timerMetrics.progressRatio);

  const phaseLabel =
    timerState.timerKind === 'stopwatch'
      ? 'Stopwatch'
      : timerState.timerKind === 'countdown'
        ? 'Countdown'
        : timerState.mode === 'short_break'
          ? `Short Break · Cycle ${timerState.pomodoroCycle}/${timerState.cyclesBeforeLongBreak}`
          : timerState.mode === 'long_break'
            ? `Long Break · Cycle ${timerState.pomodoroCycle}/${timerState.cyclesBeforeLongBreak}`
            : `Focus · Cycle ${timerState.pomodoroCycle}/${timerState.cyclesBeforeLongBreak}`;

  return (
    <section
      className="rounded-2xl border p-5 flex flex-col justify-between gap-4"
      style={{
        backgroundColor: 'var(--bg-card)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      {/* Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-editorial text-lg font-semibold">Focus Timer</h3>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {phaseLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveNav('focus')}
          className="text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
          style={{ color: 'var(--accent-primary)' }}
        >
          <span>Focus Room</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div
        className="grid grid-cols-3 gap-1 p-1 rounded-xl border"
        style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
      >
        {(
          [
            { id: 'pomodoro', label: 'Pomodoro' },
            { id: 'countdown', label: 'Countdown' },
            { id: 'stopwatch', label: 'Stopwatch' },
          ] as Array<{ id: FocusTimerKind; label: string }>
        ).map((tab) => {
          const active = timerState.timerKind === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTimerKind(tab.id)}
              className="min-h-[34px] rounded-lg text-xs font-medium cursor-pointer transition-colors"
              style={{
                backgroundColor: active ? 'var(--bg-card)' : 'transparent',
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Countdown Presets & H:M:S Inputs when idle */}
      {timerState.timerKind === 'countdown' && timerState.status === 'idle' ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {COUNTDOWN_PRESETS_MIN.map((mins) => {
              const active = timerState.targetSeconds === mins * 60;
              return (
                <button
                  key={mins}
                  type="button"
                  onClick={() => setCountdownDuration(mins * 60)}
                  className="px-2.5 py-1 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
                    borderColor: active ? 'var(--accent-primary)' : 'var(--border-subtle)',
                    color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {mins}m
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label htmlFor="dash-cd-h" className="block text-[10px] mb-1" style={{ color: 'var(--text-muted)' }}>
                Hours
              </label>
              <input
                id="dash-cd-h"
                type="number"
                min={0}
                max={23}
                value={cdHours}
                onChange={(e) => applyCountdownHMS(Number(e.target.value) || 0, cdMins, cdSecs)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs font-mono tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div>
              <label htmlFor="dash-cd-m" className="block text-[10px] mb-1" style={{ color: 'var(--text-muted)' }}>
                Minutes
              </label>
              <input
                id="dash-cd-m"
                type="number"
                min={0}
                max={59}
                value={cdMins}
                onChange={(e) => applyCountdownHMS(cdHours, Number(e.target.value) || 0, cdSecs)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs font-mono tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div>
              <label htmlFor="dash-cd-s" className="block text-[10px] mb-1" style={{ color: 'var(--text-muted)' }}>
                Seconds
              </label>
              <input
                id="dash-cd-s"
                type="number"
                min={0}
                max={59}
                value={cdSecs}
                onChange={(e) => applyCountdownHMS(cdHours, cdMins, Number(e.target.value) || 0)}
                className="w-full h-9 px-2.5 rounded-lg border text-xs font-mono tabular-nums"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Clock + Ring */}
      <div className="flex items-center gap-4">
        <div className="relative w-[132px] h-[132px] flex items-center justify-center shrink-0">
          <svg width={132} height={132} className="-rotate-90">
            <circle
              cx={66}
              cy={66}
              r={radius}
              fill="none"
              stroke="var(--border-subtle)"
              strokeWidth={6}
            />
            <circle
              cx={66}
              cy={66}
              r={radius}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth={6}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              style={{ transition: 'stroke-dashoffset 250ms linear' }}
            />
          </svg>
          <div className="absolute text-center">
            <div
              data-testid="dashboard-timer-clock"
              className="font-mono text-2xl font-semibold tabular-nums tracking-tight"
            >
              {formatClockSeconds(timerMetrics.displaySeconds)}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {timerState.status === 'idle'
                ? 'Ready'
                : timerState.status === 'running'
                  ? 'Active'
                  : 'Paused'}
            </div>
          </div>
        </div>

        {/* Optional Quick Linking + Controls */}
        <div className="flex-1 min-w-0 space-y-2.5">
          <div>
            <label htmlFor="dash-timer-course" className="sr-only">
              Course
            </label>
            <select
              id="dash-timer-course"
              value={timerState.courseId}
              onChange={(e) => setTimerConfig({ courseId: e.target.value })}
              className="w-full h-9 px-2.5 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">General Study (Optional)</option>
              {workspace.courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="dash-timer-task" className="sr-only">
              Task
            </label>
            <select
              id="dash-timer-task"
              value={timerState.taskId}
              onChange={(e) => setTimerConfig({ taskId: e.target.value })}
              className="w-full h-9 px-2.5 rounded-lg border text-xs"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">No linked task (Optional)</option>
              {workspace.tasks
                .filter((t) => t.status !== 'completed')
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
            </select>
          </div>

          {timerState.timerKind === 'pomodoro' ? (
            <label
              className="flex items-center gap-2 text-[11px] cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <input
                type="checkbox"
                checked={timerState.autoTransition}
                onChange={(e) => setTimerConfig({ autoTransition: e.target.checked })}
              />
              <span>Auto-start next phase</span>
            </label>
          ) : null}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        {timerState.status === 'idle' ? (
          <button
            type="button"
            onClick={startTimer}
            className="flex-1 min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Start</span>
          </button>
        ) : timerState.status === 'running' ? (
          <button
            type="button"
            onClick={pauseTimer}
            className="flex-1 min-h-[40px] px-4 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pause</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={resumeTimer}
            className="flex-1 min-h-[40px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            style={{
              backgroundColor: 'var(--accent-primary)',
              color: 'var(--accent-foreground)',
            }}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Resume</span>
          </button>
        )}

        {timerState.status !== 'idle' ? (
          <>
            <button
              type="button"
              onClick={() => void completeTimerSession()}
              className="min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--status-success-soft)',
                borderColor: 'var(--status-success)',
                color: 'var(--status-success)',
              }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Log</span>
            </button>
            <button
              type="button"
              onClick={resetTimer}
              aria-label="Reset timer"
              className="min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </>
        ) : null}

        {timerState.timerKind === 'pomodoro' ? (
          <button
            type="button"
            onClick={skipPomodoroPhase}
            title="Skip to next Pomodoro phase"
            aria-label="Skip Pomodoro phase"
            className="min-h-[40px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
        Elapsed timing uses wall-clock timestamps; audio chimes depend on an active browser tab.
      </p>
    </section>
  );
};
