import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeActiveElapsedMs,
  computeTimerDisplay,
  createDefaultTimerState,
  formatClockSeconds,
  getNextPomodoroPhase,
  resolveSessionDurationMinutes,
} from '../src/lib/timerEngine';

test('computeTimerDisplay tracks pomodoro countdown accurately and flags completion', () => {
  const state = {
    ...createDefaultTimerState({ focusMinutes: 25 }),
    status: 'running' as const,
    startedAtMs: 1_000_000,
    segmentStartMs: 1_000_000,
    accumulatedActiveMs: 0,
  };

  const mid = computeTimerDisplay(state, 1_000_000 + 600_000); // +10m
  assert.equal(mid.elapsedSeconds, 600);
  assert.equal(mid.remainingSeconds, 900);
  assert.equal(mid.isCompletedCountdown, false);

  const end = computeTimerDisplay(state, 1_000_000 + 1_500_000); // +25m
  assert.equal(end.remainingSeconds, 0);
  assert.equal(end.isCompletedCountdown, true);
});

test('computeActiveElapsedMs excludes paused duration accurately', () => {
  const pausedState = {
    ...createDefaultTimerState({ focusMinutes: 25 }),
    status: 'paused' as const,
    startedAtMs: 1_000_000,
    segmentStartMs: null,
    accumulatedActiveMs: 300_000, // 5m
  };

  assert.equal(computeActiveElapsedMs(pausedState, 9_999_999), 300_000);
});

test('stopwatch mode counts up cleanly from 00:00 and resolves duration', () => {
  const swState = {
    ...createDefaultTimerState(),
    timerKind: 'stopwatch' as const,
    mode: 'custom' as const,
    status: 'running' as const,
    startedAtMs: 0,
    segmentStartMs: 0,
    accumulatedActiveMs: 0,
  };

  const display = computeTimerDisplay(swState, 75_000); // 1m 15s
  assert.equal(display.displaySeconds, 75);
  assert.equal(formatClockSeconds(display.displaySeconds), '01:15');
  assert.equal(display.isCompletedCountdown, false);
  assert.equal(resolveSessionDurationMinutes(swState, 19 * 60_000), 19);
});

test('getNextPomodoroPhase rotates focus -> short_break -> ... -> long_break after N cycles', () => {
  const prefs = { focusMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15 };

  const afterFocus1 = getNextPomodoroPhase('focus', 1, 4, prefs);
  assert.deepEqual(afterFocus1, { nextMode: 'short_break', nextCycle: 1, nextMinutes: 5 });

  const afterBreak1 = getNextPomodoroPhase('short_break', 1, 4, prefs);
  assert.deepEqual(afterBreak1, { nextMode: 'focus', nextCycle: 2, nextMinutes: 25 });

  const afterFocus4 = getNextPomodoroPhase('focus', 4, 4, prefs);
  assert.deepEqual(afterFocus4, { nextMode: 'long_break', nextCycle: 4, nextMinutes: 15 });

  const afterLongBreak = getNextPomodoroPhase('long_break', 4, 4, prefs);
  assert.deepEqual(afterLongBreak, { nextMode: 'focus', nextCycle: 1, nextMinutes: 25 });
});
