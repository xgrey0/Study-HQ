import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNextRevisionSchedule,
  classifyRevisionDue,
} from '../src/lib/spacedRepetition';

test('SM-2 scheduler progresses intervals on Good reviews and never marks confident prematurely', () => {
  const initial = {
    reviewCount: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    difficultCount: 0,
    confidenceRating: 'learning' as const,
    history: [],
  };

  const r1 = calculateNextRevisionSchedule(initial, 'good', '2026-12-04');
  assert.equal(r1.intervalDays, 1);
  assert.equal(r1.nextReviewDate, '2026-12-05');
  assert.equal(r1.confidenceRating, 'learning');

  const r2 = calculateNextRevisionSchedule(r1, 'good', '2026-12-05');
  assert.equal(r2.intervalDays, 6);
  assert.equal(r2.nextReviewDate, '2026-12-11');
  assert.equal(r2.confidenceRating, 'familiar');

  const r3 = calculateNextRevisionSchedule(r2, 'good', '2026-12-11');
  assert.equal(r3.intervalDays, 15);
  assert.equal(r3.confidenceRating, 'familiar');

  const r4 = calculateNextRevisionSchedule(r3, 'good', '2026-12-26');
  assert.equal(r4.reviewCount, 4);
  assert.equal(r4.confidenceRating, 'confident');
});

test('SM-2 Again rating resets interval to 1 day and drops confidence to learning', () => {
  const item = {
    reviewCount: 4,
    intervalDays: 18,
    easeFactor: 2.5,
    difficultCount: 0,
    confidenceRating: 'confident' as const,
    history: [],
  };

  const next = calculateNextRevisionSchedule(item, 'again', '2026-12-04');
  assert.equal(next.intervalDays, 1);
  assert.equal(next.nextReviewDate, '2026-12-05');
  assert.equal(next.easeFactor, 2.3);
  assert.equal(next.difficultCount, 1);
  assert.equal(next.confidenceRating, 'learning');
});

test('classifyRevisionDue separates overdue, due_today, and upcoming', () => {
  assert.equal(classifyRevisionDue('2026-12-03', '2026-12-04'), 'overdue');
  assert.equal(classifyRevisionDue('2026-12-04', '2026-12-04'), 'due_today');
  assert.equal(classifyRevisionDue('2026-12-05', '2026-12-04'), 'upcoming');
});
