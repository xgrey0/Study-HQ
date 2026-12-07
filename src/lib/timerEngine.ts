import type { FocusSessionType, FocusTimerKind, UserPreferences } from '../types/study';

export interface PersistentTimerState {
  timerKind: FocusTimerKind;
  status: 'idle' | 'running' | 'paused';
  mode: FocusSessionType;
  targetMinutes: number;
  targetSeconds: number; // Used by countdown & pomodoro for exact H:M:S countdowns
  pomodoroCycle: number; // 1-indexed current cycle
  cyclesBeforeLongBreak: number;
  autoTransition: boolean;
  startedAtMs: number | null;
  segmentStartMs: number | null;
  accumulatedActiveMs: number;
  lastLoggedRunId: string | null;
  courseId: string;
  taskId: string;
  examTopicId: string;
  notes: string;
}

export function createDefaultTimerState(
  prefs?: Partial<UserPreferences>
): PersistentTimerState {
  const focusMins = prefs?.focusMinutes ?? 25;
  return {
    timerKind: 'pomodoro',
    status: 'idle',
    mode: 'focus',
    targetMinutes: focusMins,
    targetSeconds: focusMins * 60,
    pomodoroCycle: 1,
    cyclesBeforeLongBreak: prefs?.pomodoroCyclesBeforeLongBreak ?? 4,
    autoTransition: prefs?.pomodoroAutoTransition ?? false,
    startedAtMs: null,
    segmentStartMs: null,
    accumulatedActiveMs: 0,
    lastLoggedRunId: null,
    courseId: '',
    taskId: '',
    examTopicId: '',
    notes: '',
  };
}

export function computeActiveElapsedMs(
  state: Pick<PersistentTimerState, 'status' | 'segmentStartMs' | 'accumulatedActiveMs'>,
  nowMs: number
): number {
  const activeSegment =
    state.status === 'running' && state.segmentStartMs !== null
      ? Math.max(0, nowMs - state.segmentStartMs)
      : 0;
  return state.accumulatedActiveMs + activeSegment;
}

export interface TimerDisplayMetrics {
  elapsedSeconds: number;
  remainingSeconds: number;
  displaySeconds: number; // Remaining for pomodoro/countdown, elapsed for stopwatch
  progressRatio: number; // 0..1
  isCompletedCountdown: boolean;
}

export function computeTimerDisplay(
  state: PersistentTimerState,
  nowMs: number
): TimerDisplayMetrics {
  const elapsedMs = computeActiveElapsedMs(state, nowMs);
  const elapsedSeconds = Math.floor(elapsedMs / 1000);
  const totalTargetSeconds = Math.max(
    1,
    state.targetSeconds || state.targetMinutes * 60
  );

  if (state.timerKind === 'stopwatch') {
    const cycleSecs = 3600;
    return {
      elapsedSeconds,
      remainingSeconds: 0,
      displaySeconds: elapsedSeconds,
      progressRatio: (elapsedSeconds % cycleSecs) / cycleSecs,
      isCompletedCountdown: false,
    };
  }

  const remainingSeconds = Math.max(0, totalTargetSeconds - elapsedSeconds);
  const progressRatio = Math.min(1, elapsedSeconds / totalTargetSeconds);
  const isCompletedCountdown =
    state.status === 'running' && remainingSeconds === 0 && elapsedSeconds >= totalTargetSeconds;

  return {
    elapsedSeconds,
    remainingSeconds,
    displaySeconds: remainingSeconds,
    progressRatio,
    isCompletedCountdown,
  };
}

export function formatClockSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export interface NextPomodoroPhaseResult {
  nextMode: 'focus' | 'short_break' | 'long_break';
  nextCycle: number;
  nextMinutes: number;
}

export function getNextPomodoroPhase(
  currentMode: FocusSessionType,
  currentCycle: number,
  cyclesBeforeLongBreak: number,
  prefs: Pick<UserPreferences, 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes'>
): NextPomodoroPhaseResult {
  const maxCycles = Math.max(1, Math.min(12, cyclesBeforeLongBreak || 4));

  if (currentMode === 'focus') {
    if (currentCycle >= maxCycles) {
      return {
        nextMode: 'long_break',
        nextCycle: currentCycle,
        nextMinutes: prefs.longBreakMinutes || 15,
      };
    }
    return {
      nextMode: 'short_break',
      nextCycle: currentCycle,
      nextMinutes: prefs.shortBreakMinutes || 5,
    };
  }

  if (currentMode === 'long_break') {
    return {
      nextMode: 'focus',
      nextCycle: 1,
      nextMinutes: prefs.focusMinutes || 25,
    };
  }

  // short_break -> next focus cycle
  return {
    nextMode: 'focus',
    nextCycle: currentCycle >= maxCycles ? 1 : currentCycle + 1,
    nextMinutes: prefs.focusMinutes || 25,
  };
}

export function resolveSessionDurationMinutes(
  state: PersistentTimerState,
  activeMs: number
): number {
  if (state.timerKind === 'stopwatch') {
    return Math.max(1, Math.min(600, Math.round(activeMs / 60000)));
  }
  const targetMins = Math.max(
    1,
    Math.round((state.targetSeconds || state.targetMinutes * 60) / 60)
  );
  const elapsedMins = Math.max(1, Math.round(activeMs / 60000));
  return Math.max(1, Math.min(targetMins, elapsedMins));
}
