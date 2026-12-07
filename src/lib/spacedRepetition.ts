import type {
  RecallRating,
  RevisionConfidence,
  RevisionItem,
} from '../types/study';
import { addDays } from './dateUtils';

/**
 * Deterministic SM-2-inspired spaced repetition algorithm.
 *
 * Behavior:
 * - 'again': resets interval to 1 day, decreases easeFactor by 0.20 (min 1.3), keeps confidence as 'learning'.
 * - 'difficult': multiplies interval by 1.2 (min 1 day), decreases easeFactor by 0.12 (min 1.3), increments difficultCount.
 * - 'good': first review = 1d, second = 6d, thereafter round(interval * easeFactor). Confidence advances to 'familiar' (>= 2 reviews) or 'confident' (>= 4 reviews & interval >= 14d).
 * - 'easy': first review = 4d, thereafter round(interval * easeFactor * 1.3), increases easeFactor by 0.10 (max 4.0).
 *
 * IMPORTANT: A topic is NEVER automatically marked 'confident' merely because its review date arrived;
 * confidence advances only through recorded successful recall sessions.
 */
export function calculateNextRevisionSchedule(
  item: Pick<
    RevisionItem,
    'reviewCount' | 'intervalDays' | 'easeFactor' | 'difficultCount' | 'confidenceRating' | 'history'
  >,
  rating: RecallRating,
  reviewDate: string
): Pick<
  RevisionItem,
  | 'lastReviewedDate'
  | 'nextReviewDate'
  | 'reviewCount'
  | 'intervalDays'
  | 'easeFactor'
  | 'difficultCount'
  | 'confidenceRating'
  | 'history'
> {
  const currentEase = Math.min(4.0, Math.max(1.3, item.easeFactor || 2.5));
  const currentInterval = Math.max(0, item.intervalDays || 0);
  let nextEase = currentEase;
  let nextInterval = 1;
  let nextReviewCount = item.reviewCount + 1;
  let nextDifficultCount = item.difficultCount;
  let nextConfidence: RevisionConfidence = item.confidenceRating;

  switch (rating) {
    case 'again': {
      nextInterval = 1;
      nextEase = Math.max(1.3, Number((currentEase - 0.2).toFixed(2)));
      nextDifficultCount += 1;
      nextConfidence = 'learning';
      break;
    }
    case 'difficult': {
      nextInterval = currentInterval === 0 ? 1 : Math.max(1, Math.round(currentInterval * 1.2));
      nextEase = Math.max(1.3, Number((currentEase - 0.12).toFixed(2)));
      nextDifficultCount += 1;
      nextConfidence = currentInterval >= 6 ? 'familiar' : 'learning';
      break;
    }
    case 'good': {
      if (item.reviewCount === 0 || currentInterval === 0) {
        nextInterval = 1;
      } else if (item.reviewCount === 1 || currentInterval === 1) {
        nextInterval = 6;
      } else {
        nextInterval = Math.max(2, Math.round(currentInterval * currentEase));
      }
      nextEase = Number(Math.min(4.0, Math.max(1.3, currentEase)).toFixed(2));
      if (nextReviewCount >= 4 && nextInterval >= 14) {
        nextConfidence = 'confident';
      } else if (nextReviewCount >= 2 || nextInterval >= 6) {
        nextConfidence = 'familiar';
      } else {
        nextConfidence = 'learning';
      }
      break;
    }
    case 'easy': {
      if (item.reviewCount === 0 || currentInterval === 0) {
        nextInterval = 4;
      } else {
        nextInterval = Math.max(4, Math.round(currentInterval * currentEase * 1.3));
      }
      nextEase = Number(Math.min(4.0, currentEase + 0.1).toFixed(2));
      if (nextReviewCount >= 3 && nextInterval >= 10) {
        nextConfidence = 'confident';
      } else {
        nextConfidence = 'familiar';
      }
      break;
    }
  }

  const nextReviewDate = addDays(reviewDate, nextInterval);
  const nextHistory = [
    ...item.history,
    {
      date: reviewDate,
      rating,
      intervalDays: nextInterval,
      easeFactor: nextEase,
    },
  ].slice(-100);

  return {
    lastReviewedDate: reviewDate,
    nextReviewDate,
    reviewCount: nextReviewCount,
    intervalDays: nextInterval,
    easeFactor: nextEase,
    difficultCount: nextDifficultCount,
    confidenceRating: nextConfidence,
    history: nextHistory,
  };
}

export type RevisionBucket = 'overdue' | 'due_today' | 'upcoming';

export function classifyRevisionDue(nextReviewDate: string, todayStr: string): RevisionBucket {
  if (nextReviewDate < todayStr) return 'overdue';
  if (nextReviewDate === todayStr) return 'due_today';
  return 'upcoming';
}
